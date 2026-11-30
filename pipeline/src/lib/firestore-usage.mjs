/**
 * firestore-usage — Firestore 사용량을 **Cloud Monitoring 에서** 읽는다
 *
 * [왜 앱 계측이 아닌가]
 * 처음엔 "세지 않는다"고 결정했었다. 근거는 **앱 코드에 계측을 박는 방식**을
 * 전제한 것이었다 — 읽기 호출부가 수십 곳이라 일부만 세게 되고, 그 부분 집계를
 * '사용량'으로 띄우면 **하한을 실측으로 오독**시킨다. 그 논리는 지금도 맞다.
 *
 * 틀린 것은 **선택지를 하나만 보고 전체를 기각한 것**이다. Firestore 는 이미
 * 자기 읽기·쓰기·삭제를 세고 있고 Cloud Monitoring 이 그것을 노출한다.
 * 여기서 읽는 수치는 "우리가 센 것"이 아니라 **Firestore 자신이 센 것**이라
 * 부분 집계 문제가 애초에 생기지 않는다. (2026-11-30 오너 지적으로 재검토)
 *
 * [전제]
 * 서비스 계정에 `roles/monitoring.viewer` 가 필요하다(2026-11-30 부여).
 * 메트릭은 수 분 지연된다 — 일 단위 한도 보기에는 무관하다.
 */
import { GoogleAuth } from 'google-auth-library';

const PROJECT = process.env.GCP_PROJECT_ID || 'prisincera';
const BASE = `https://monitoring.googleapis.com/v3/projects/${PROJECT}/timeSeries`;

/* 무료 티어 일일 한도. **공표값이고 우리가 관측할 수 없다** — Google 이 바꾸면
   틀린다. 화면은 '사용 N / 참고 한도 M' 으로 읽히게 해야 한다(design_system §10-3). */
export const FIRESTORE_FREE_TIER = { read: 50000, write: 20000, delete: 20000 };

const METRICS = [
  { key: 'read', type: 'document/read_count' },
  { key: 'write', type: 'document/write_count' },
  { key: 'delete', type: 'document/delete_count' },
];

let auth = null;
function getAuth() {
  if (!auth) auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/monitoring.read'] });
  return auth;
}

/** KST 기준 '오늘' 의 시작(UTC ISO) — 일일 한도는 KST 로 읽는다(프로젝트 전역 규약) */
function kstDayStartUtc(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  kst.setUTCHours(0, 0, 0, 0);
  return new Date(kst.getTime() - 9 * 3600 * 1000);
}

async function sumMetric(client, type, startTime, endTime) {
  const qs = new URLSearchParams({
    filter: `metric.type="firestore.googleapis.com/${type}"`,
    'interval.startTime': startTime,
    'interval.endTime': endTime,
    'aggregation.alignmentPeriod': '3600s',
    'aggregation.perSeriesAligner': 'ALIGN_SUM',
    'aggregation.crossSeriesReducer': 'REDUCE_SUM',
  });
  const res = await client.request({ url: `${BASE}?${qs}` });
  const series = (res.data && res.data.timeSeries) || [];
  let total = 0;
  for (const s of series) for (const p of s.points || []) {
    total += Number(p.value?.int64Value ?? p.value?.doubleValue ?? 0);
  }
  return total;
}

/**
 * 오늘(KST) 의 Firestore 사용량. 실패하면 **던지지 않고** unavailable 을 돌려준다 —
 * 집계 하나 때문에 대시보드가 통째로 비면 안 된다(G2·G3 와 같은 규약).
 */
export async function getFirestoreUsage() {
  const end = new Date();
  const start = kstDayStartUtc(end);
  try {
    const client = await getAuth().getClient();
    const [read, write, del] = await Promise.all(
      METRICS.map((m) => sumMetric(client, m.type, start.toISOString(), end.toISOString()))
    );
    return {
      since: start.toISOString(),
      read, write, delete: del,
      limits: FIRESTORE_FREE_TIER,
      unavailable: false,
    };
  } catch (err) {
    console.warn('[firestore-usage] 조회 실패:', err.message);
    /* 조회 실패와 '사용량 0' 은 다르다 — 화면이 둘을 구별할 수 있게 플래그를 준다 */
    return { since: start.toISOString(), read: 0, write: 0, delete: 0, limits: FIRESTORE_FREE_TIER, unavailable: true };
  }
}
