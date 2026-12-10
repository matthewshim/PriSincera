/**
 * 입력 검증 공용 함수 (SEC-1210-06·07) — study-api·pacenote-api·waymark 넛지 메일이 같은 규칙을 쓴다.
 * 순수 함수만 둔다(Firestore 의존 없음). 테스트: ci/inputGuards.test.mjs
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD' 이고 실제 달력 날짜(13월·2/30 거절)인가 */
export function isCalendarDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** KST 기준 오늘 'YYYY-MM-DD' (+days 일) */
export function kstDay(now = Date.now(), days = 0) {
  return new Date(now + 9 * 3600e3 + days * 86400e3).toISOString().slice(0, 10);
}

/** 학습 날짜 — 실제 날짜이고 KST 오늘+1일을 넘지 않는다 */
export function isStudyDate(s, now = Date.now()) {
  return isCalendarDate(s) && s <= kstDay(now, 1);
}

/** 문자열인가(타입 검사 — 문자열이 아니면 호출 쪽이 400) */
export const isString = (v) => typeof v === 'string';

/* Click-to-Orbit 입력 상한 — /add 제목 상한(100자)과 같게 */
export const ORBIT_TASKS_MAX = 10;
export const ORBIT_TEXT_MAX = 100;
const ORBIT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** 오빗 항목 하나 → 텍스트(끝 마침표·말줄임표 제거) — buildOrbitTasks 와 같은 정규화 */
export function orbitText(t) {
  return (typeof t === 'object' && t !== null ? (t.text || '') : t).toString().trim().replace(/[.。…]+$/u, '').trim();
}

/**
 * /add-orbit 입력 검사 → 오류 문구 또는 null.
 *  tasks 배열 1~10개 · 각 텍스트(정규화 뒤) 1~100자 · id 를 주면 ^[A-Za-z0-9_-]{1,64}$ · domain 은 허용 키 또는 없음
 */
export function orbitInputError(ac, domain, domains) {
  if (!ac || typeof ac !== 'object' || !Array.isArray(ac.tasks)) return 'action_challenge.tasks must be an array';
  if (ac.tasks.length < 1 || ac.tasks.length > ORBIT_TASKS_MAX) return `action_challenge.tasks must have 1-${ORBIT_TASKS_MAX} items`;
  for (const t of ac.tasks) {
    const okType = typeof t === 'string' || (typeof t === 'object' && t !== null && !Array.isArray(t) && typeof t.text === 'string');
    if (!okType) return 'each task must be a string or {text: string}';
    const s = orbitText(t);
    if (s.length < 1 || s.length > ORBIT_TEXT_MAX) return `each task must be 1-${ORBIT_TEXT_MAX} characters`;
  }
  if (ac.id !== undefined && ac.id !== null && ac.id !== '' && !(typeof ac.id === 'string' && ORBIT_ID_RE.test(ac.id))) return 'action_challenge.id is invalid';
  if (domain !== undefined && domain !== null && !Object.prototype.hasOwnProperty.call(domains, domain)) return 'domain is invalid';
  return null;
}

/** HTML 이스케이프 — & < > " ' 다섯 문자 */
export function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
