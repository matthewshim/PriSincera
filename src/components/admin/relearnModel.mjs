/* 「ReLearn이 쓰이고 있나」 화면 재료 — 순수 함수만 (2026-12-08)
   서버(/admin/api/relearn/activity)가 준 30일치를 14/30 으로 자르고 문구를 만든다.
   단위 테스트: ci/relearnActivity.test.mjs */

export const STAGES = [
  ['view', '학습 보기'],
  ['add', '궤도에 담기'],
  ['done', '완료 체크'],
  ['ref', '회고 저장'],
];

/* 활동 인원이 이 수 미만이면 %를 만들지 않는다 — 1명 중 1명이 100%로 읽히는 착시.
   20명 이상일 때 %를 붙일지는 아직 정하지 않았다(PD 2026-12-08: 범위 밖) — 지금은 사람 수만 쓴다. */
export const PCT_MIN_BASE = 20;
export const pctAllowed = (base) => Number(base) >= PCT_MIN_BASE;

/** 30일 응답 → n일 보기 */
export function sliceActivity(ga4, n) {
  if (!ga4?.ok) return null;
  const daily = (ga4.daily || []).slice(-n);
  const p = ga4.periods?.[n] || {};
  return {
    n,
    daily,
    active: p.active || 0,
    prev: ga4.periods?.[`prev${n}`] ?? null,
    stages: STAGES.map(([k, label]) => ({ k, label, v: p[k] || 0 })),
    returning7: ga4.returning7 || 0,
    mailSum: daily.reduce((s, d) => s + (d.mail || 0), 0),
  };
}

/**
 * 퍼널 다음 단계 문구. 사람 수는 단계마다 GA4 가 따로 센 값이라 엄밀한 경로 추적이 아니다 —
 * 다음 단계가 더 많을 수도 있다(그 단계로 바로 들어온 사람). 그때 '멈춤'을 음수로 쓰지 않는다.
 */
export function funnelNote(cur, next) {
  if (!cur) return null;
  const stopped = cur - next;
  if (stopped <= 0) return '모두 다음 단계로';
  return `다음 단계로 ${next}명, ${stopped}명은 여기서 멈춤`;
}

/** 구독 순증감 문구 — "14일 순증감 +2 (가입 3 · 해지 1)" */
export function subscriberNetLabel(win, n) {
  if (!win) return '';
  const net = (win.joined || 0) - (win.left || 0);
  const sign = net > 0 ? `+${net}` : net < 0 ? `−${-net}` : '±0';
  return `${n}일 순증감 ${sign} (가입 ${win.joined || 0} · 해지 ${win.left || 0})`;
}

/** 최근 발송 칸 — 최신 로그가 어제(KST)가 아니면 날짜를 제목에 쓴다 */
export function lastSendView(log, todayKst) {
  if (!log) return null;
  const total = Number(log.totalRecipients) || 0;
  const ok = Number(log.successCount) || 0;
  const y = new Date(Date.parse(`${todayKst}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const date = String(log.date || '').slice(0, 10);
  const label = date === y ? '어제 발송' : date === todayKst ? '오늘 발송' : `최근 발송 (${date.slice(5) || '날짜 없음'})`;
  return { label, total, ok, failed: Math.max(0, total - ok) };
}
