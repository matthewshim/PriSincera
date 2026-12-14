/**
 * ga4-relearn — 어드민 「ReLearn이 쓰이고 있나」 패널의 재료를 **GA4 Data API** 에서 읽는다 (2026-12-08)
 *
 * [왜 GA4 인가]
 * ReLearn 이벤트(학습 보기·궤도 담기·완료·회고 저장)와 메일 링크 표시(utm_source=daily_mail)는
 * 이미 GA4 에 쌓이고 있다 — 새 수집이 없다. "서로 다른 사람 수"도 GA4 가 센다.
 *
 * [인증]
 * Cloud Run 런타임 SA 가 GA4 속성의 **뷰어**여야 한다(오너가 2026-12-08 추가). 로컬 ADC 로는
 * 권한이 없어 실호출은 배포 후 라이브에서만 확인된다. google-auth-library 는 gcp-metrics 와
 * 같은 경로로 이미 들어와 있다(새 패키지 없음).
 *
 * [사람 수는 더할 수 없다]
 * 기간 내 서로 다른 사람 수는 일별 값을 더해 만들 수 없다(같은 사람이 이틀 오면 2가 된다).
 * 그래서 14일·30일·직전 14일·직전 30일은 **따로 질의**한다 — 한 요청에 dateRanges 4개.
 *
 * 화면 문구는 여기 두지 않는다 — 이 파일은 서버 런타임에 실리고, 문구는 클라이언트
 * (src/components/admin/relearnModel.mjs)가 만든다.
 */
import './test-net-block.mjs';   // 시험 중 운영 연결 막기 — 맨 앞에 둔다(운영에서는 꺼져 있다)
import { GoogleAuth } from 'google-auth-library';

export const GA4_PROPERTY_ID = process.env.GA4_PROPERTY_ID || '533055438';
const ENDPOINT = `https://analyticsdata.googleapis.com/v1beta/properties/${GA4_PROPERTY_ID}:runReport`;

/** 루프 4단계 — 순서가 곧 퍼널 순서다 */
export const RELEARN_STAGES = [
  ['view', 'relearn_learn_view'],
  ['add', 'relearn_orbit_add'],
  ['done', 'relearn_complete_toggle'],
  ['ref', 'relearn_reflect_save'],
];
const STAGE_OF = Object.fromEntries(RELEARN_STAGES.map(([k, e]) => [e, k]));
export const MAIL_SOURCE = 'daily_mail';

const PREFIX = { filter: { fieldName: 'eventName', stringFilter: { matchType: 'BEGINS_WITH', value: 'relearn_' } } };
const STAGES = { filter: { fieldName: 'eventName', inListFilter: { values: RELEARN_STAGES.map(([, e]) => e) } } };
const range = (from, to, name) => ({ startDate: `${from}daysAgo`, endDate: to === 0 ? 'today' : `${to}daysAgo`, ...(name ? { name } : {}) });
const users = [{ name: 'totalUsers' }];

/**
 * runReport 요청 6개. days 는 일별 축의 길이(30). 기간 칸은 14/30 고정.
 * 날짜는 GA4 **속성 시간대** 기준이다 — 속성 533055438 은 Etc/GMT-9(= UTC+9, KST)라
 * 대시보드의 KST 축과 같다(응답 metadata.timeZone 실측, PD 2026-12-08).
 */
export function buildRelearnRequests(days = 30) {
  const daily = [range(days - 1, 0)];
  return {
    /* 1. 일별 활동 인원 — relearn_ 으로 시작하는 이벤트를 한 번이라도 낸 사람 */
    daily: { dateRanges: daily, dimensions: [{ name: 'date' }], metrics: users, dimensionFilter: PREFIX, limit: 1000 },
    /* 2. 일별·단계별 인원 — 툴팁 */
    dailyStages: { dateRanges: daily, dimensions: [{ name: 'date' }, { name: 'eventName' }], metrics: users, dimensionFilter: STAGES, limit: 1000 },
    /* 3a. 기간별 활동 인원 — 4개 기간을 따로 센다(더할 수 없다) */
    periodActive: {
      dateRanges: [range(13, 0, 'd14'), range(29, 0, 'd30'), range(27, 14, 'p14'), range(59, 30, 'p30')],
      metrics: users, dimensionFilter: PREFIX,
    },
    /* 3b. 기간별 단계 인원 */
    periodStages: {
      dateRanges: [range(13, 0, 'd14'), range(29, 0, 'd30')],
      dimensions: [{ name: 'eventName' }], metrics: users, dimensionFilter: STAGES,
    },
    /* 4. 다시 온 사람 — 최근 7일, GA4 newVsReturning='returning'.
       시안의 "7일 중 2일 이상"은 GA4 로 바로 낼 수 없어 이 정의로 바꿨다(PD 2026-12-08) */
    returning: { dateRanges: [range(6, 0)], dimensions: [{ name: 'newVsReturning' }], metrics: users, dimensionFilter: PREFIX },
    /* 5. 메일 유입 — 세션 소스 daily_mail 의 일별 세션 */
    mail: {
      dateRanges: daily, dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }], limit: 1000,
      dimensionFilter: { filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'EXACT', value: MAIL_SOURCE } } },
    },
  };
}

/** runReport 응답 → 헤더 이름을 키로 한 행 배열. 지표는 숫자로. */
export function reportRows(report) {
  const dh = (report?.dimensionHeaders || []).map((h) => h.name);
  const mh = (report?.metricHeaders || []).map((h) => h.name);
  return (report?.rows || []).map((r) => {
    const o = {};
    dh.forEach((n, i) => { o[n] = r.dimensionValues?.[i]?.value; });
    mh.forEach((n, i) => { o[n] = Number(r.metricValues?.[i]?.value) || 0; });
    return o;
  });
}

const isoOf = (yyyymmdd) => `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;

/**
 * 응답 6개 → 화면 재료. dates 는 서버 KST 축(YYYY-MM-DD, 오래된 것부터).
 * GA4 는 값이 없는 날의 행을 주지 않는다 — 축의 모든 날을 0 으로 깔고 채운다.
 */
export function parseRelearnReports(reports, dates) {
  const blank = () => ({ active: 0, view: 0, add: 0, done: 0, ref: 0, mail: 0 });
  const byDate = Object.fromEntries(dates.map((d) => [d, blank()]));
  for (const r of reportRows(reports.daily)) { const d = byDate[isoOf(r.date || '')]; if (d) d.active = r.totalUsers; }
  for (const r of reportRows(reports.dailyStages)) {
    const d = byDate[isoOf(r.date || '')], k = STAGE_OF[r.eventName];
    if (d && k) d[k] = r.totalUsers;
  }
  for (const r of reportRows(reports.mail)) { const d = byDate[isoOf(r.date || '')]; if (d) d.mail = r.sessions; }

  /* 여러 dateRanges 요청이면 GA4 가 'dateRange' 차원을 붙여 range 의 name 을 돌려준다 */
  const periods = { d14: blank(), d30: blank(), p14: blank(), p30: blank() };
  for (const r of reportRows(reports.periodActive)) if (periods[r.dateRange]) periods[r.dateRange].active = r.totalUsers;
  for (const r of reportRows(reports.periodStages)) {
    const k = STAGE_OF[r.eventName];
    if (periods[r.dateRange] && k) periods[r.dateRange][k] = r.totalUsers;
  }
  const returning7 = reportRows(reports.returning).filter((r) => r.newVsReturning === 'returning')
    .reduce((s, r) => s + r.totalUsers, 0);

  const pick = (p, keys) => Object.fromEntries(keys.map((k) => [k, p[k]]));
  const STAGE_KEYS = ['active', 'view', 'add', 'done', 'ref'];
  return {
    daily: dates.map((date) => ({ date, ...byDate[date] })),
    periods: {
      14: pick(periods.d14, STAGE_KEYS), 30: pick(periods.d30, STAGE_KEYS),
      prev14: periods.p14.active, prev30: periods.p30.active,
    },
    returning7,
  };
}

/**
 * 구독자 요약 — 현재 활성 수와 기간 내 가입·해지 수. 날짜는 KST 로 자른다.
 * 해지자는 30일 뒤 파기된다(purge.mjs) — 30일 해지 수는 경계에서 한두 명 적게 셀 수 있다.
 * 재구독하면 subscribedAt 이 새로 찍히므로 '가입'에 다시 들어간다.
 */
export function subscriberSummary(subs, dates, windows = [14, 30]) {
  const kst = (v) => {
    const t = v ? Date.parse(v) : NaN;
    return Number.isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : null;
  };
  const out = { active: 0, windows: {} };
  for (const s of subs || []) if (s.status === 'active') out.active++;
  for (const n of windows) {
    const from = dates[Math.max(0, dates.length - n)];
    let joined = 0, left = 0;
    for (const s of subs || []) {
      const j = kst(s.subscribedAt), l = kst(s.unsubscribedAt);
      if (j && j >= from) joined++;
      if (l && l >= from) left++;
    }
    out.windows[n] = { joined, left };
  }
  return out;
}

let auth = null;
function getAuth() {
  if (!auth) auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/analytics.readonly'] });
  return auth;
}

/** runReport 1건. 실패는 던진다 — 호출부가 패널 안 경고로 바꾼다 */
export async function runReport(body) {
  const client = await getAuth().getClient();
  const res = await client.request({ url: ENDPOINT, method: 'POST', data: body });
  return res.data;
}

/** 6개 질의를 함께 보내고 파싱한다. 하나라도 실패하면 던진다(반쪽 숫자를 띄우지 않는다) */
export async function fetchRelearnActivity(dates) {
  const reqs = buildRelearnRequests(dates.length);
  const keys = Object.keys(reqs);
  const res = await Promise.all(keys.map((k) => runReport(reqs[k])));
  return parseRelearnReports(Object.fromEntries(keys.map((k, i) => [k, res[i]])), dates);
}
