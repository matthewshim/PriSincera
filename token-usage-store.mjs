/**
 * 담당별 토큰 사용량 — 저장 항목과 검사 (WL:FWaIFg7rVyj6XEHHGxyE, 순수 함수)
 *
 * Firestore token_usage_daily/{YYYY-MM-DD} = { date, updatedAt, roles: { 역할: { 종류별 정수 5개, weighted } } }
 * 서버·CLI 전용이라 src/ 밖(레포 루트)에 둔다 — 브라우저 번들에 들어가지 않는다.
 * 올리는 쪽(ci/token-usage.mjs)과 읽는 쪽(token-usage-api.mjs)이 같은 표를 쓴다. 여기 없는 항목은 저장하지 않는다.
 */
import { OWNERS, todayKST } from './src/data/worklogModel.mjs';

export const USAGE_COL = 'token_usage_daily';
export const START_DATE = '2026-12-05';      // 역할별 값이 나오기 시작하는 날
export const OTHER = '기타';                  // 역할 이름이 아닌 세션의 합
export const USAGE_ROLES = [...OWNERS, OTHER];
export const KINDS = ['input', 'cacheWrite5m', 'cacheWrite1h', 'cacheRead', 'output'];
export const FIELDS = [...KINDS, 'weighted'];
export const MAX_DAYS = 92;                  // 한 번에 조회하는 기간

export class TokenUsageError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** 달력에 있는 YYYY-MM-DD 인가 */
export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const isCount = (n) => Number.isSafeInteger(n) && n >= 0;
const isPlain = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const sameKeys = (o, keys) => Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

/** 하루치 검사 — 모르는 항목·역할·값이 하나라도 있으면 던진다. 오류 글에 받은 값을 넣지 않는다. */
export function checkDay(day, today = todayKST()) {
  if (!isPlain(day) || !sameKeys(day, ['date', 'updatedAt', 'roles'])) throw new TokenUsageError('항목이 정해진 모양이 아닙니다');
  if (!isDate(day.date) || day.date < START_DATE || day.date > today) throw new TokenUsageError('날짜가 범위 밖입니다');
  if (typeof day.updatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(day.updatedAt) || Number.isNaN(Date.parse(day.updatedAt))) throw new TokenUsageError(`${day.date}: 집계 시각 모양이 다릅니다`);
  if (!isPlain(day.roles) || !Object.keys(day.roles).length) throw new TokenUsageError(`${day.date}: 담당 값이 없습니다`);
  for (const [role, v] of Object.entries(day.roles)) {
    if (!USAGE_ROLES.includes(role)) throw new TokenUsageError(`${day.date}: 정해진 담당 이름이 아닌 값이 있습니다`);
    if (!isPlain(v) || !sameKeys(v, FIELDS)) throw new TokenUsageError(`${day.date}: 정해진 항목이 아닌 값이 있습니다`);
    if (!FIELDS.every((k) => isCount(v[k]))) throw new TokenUsageError(`${day.date}: 0 이상 정수가 아닌 값이 있습니다`);
  }
  return day;
}

export function checkDays(days, today = todayKST()) {
  if (!Array.isArray(days) || !days.length) throw new TokenUsageError('올릴 날짜가 없습니다');
  days.forEach((d) => checkDay(d, today));
  if (new Set(days.map((d) => d.date)).size !== days.length) throw new TokenUsageError('같은 날짜가 두 번 있습니다');
  return days;
}

/** 담당을 모두 합친 종류별 합계 */
export const dayTotals = (day) => Object.fromEntries(FIELDS.map((k) => [k, Object.values(day.roles).reduce((n, r) => n + r[k], 0)]));

/** 저장된 값보다 줄었는가 — 다섯 종류 가운데 하나라도 작으면 줄어든 것으로 본다 */
export function shrank(next, stored) {
  const a = dayTotals(next), b = dayTotals(stored);
  return KINDS.some((k) => a[k] < b[k]);
}
