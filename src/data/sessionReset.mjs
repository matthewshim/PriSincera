/**
 * 세션 비우기 관리 — 상수·판정·알림 고르기·저장 모양 검사 (WL:zSwvW700vJXZqPfqX2ca, 순수 함수만)
 *
 * Mac 의 측정 프로그램(ci/session-reset.mjs)과 대시보드가 함께 쓴다. 시험: ci/sessionReset.test.mjs
 * 숫자는 모두 여기 한 곳에 둔다. 바꾸면 docs/core/admin_console_specification.md 의 표도 함께 고친다.
 */
import { OWNERS } from './worklogModel.mjs';

export const LIMITS = Object.freeze({
  ROOMY: 200_000,                 // 이 미만은 여유
  URGENT: 300_000,                // 이 이상(같으면 포함)은 급함
  BAR_MAX: 370_000,               // 막대 끝 — 자동 요약이 도는 대략의 길이
  WORKING_MS: 10 * 60e3,          // 마지막 활동 뒤 이 시간 이하(같으면 포함)는 일하는 중
  HANDOFF_SLACK_MS: 30 * 60e3,    // 인계 메모가 마지막 활동보다 이만큼 앞서도 새것으로 본다
  LONG_IDLE_MS: 12 * 3600e3,      // 이 시간을 넘게 조용하면 오래 쉼
  URGENT_REPEAT_MS: 2 * 3600e3,   // 급함은 마지막으로 보낸 뒤 이 시간이 지나면(같으면 포함) 다시 보낸다
  STALE_MS: 30 * 60e3,            // 대시보드: 이 시간을 넘게 갱신이 없으면 값을 비운다
  QUIET_FROM: 23 * 60 + 30,       // 알림을 띄우는 시각(한국, 분) — 08:00~23:30, 양 끝 포함
  QUIET_TO: 8 * 60,
  UPLOAD_STOP_MS: 24 * 3600e3,    // 올리기가 인증 오류로 이만큼 이어지면 Mac 알림 한 번
  KEEP_SENT_MS: 7 * 86400e3,      // 보냄 기록을 남겨 두는 기간
});

/** 상태 — 순서가 대시보드의 줄 순서다 */
export const STATES = ['urgent', 'good', 'memo', 'working', 'roomy', 'idle'];
export const STATE_LABEL = {
  urgent: '급함', good: '비우기 좋음', memo: '메모 먼저', working: '일하는 중', roomy: '여유', idle: '오래 쉼',   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
};
export const ROLES = OWNERS;
export const UPLOAD_REASONS = ['auth', 'network', 'server', 'invalid', 'other'];

const ms = (iso) => (typeof iso === 'string' ? Date.parse(iso) : NaN);

/** 인계 메모가 새것인가 — 고친 시각이 마지막 활동 30분 전과 같거나 그 뒤. 파일이 없으면 낡음 */
export function handoffFresh(handoffAt, lastActiveAt) {
  const h = ms(handoffAt), a = ms(lastActiveAt);
  return !Number.isNaN(h) && !Number.isNaN(a) && h >= a - LIMITS.HANDOFF_SLACK_MS;
}

/**
 * 한 세션의 상태.
 * @param {{ tokens: number, lastActiveAt: string, handoffAt: string|null }} s
 * @returns {{ state: string, memoFirst: boolean }} memoFirst 는 급함일 때 "인계 메모 먼저"를 붙일지
 */
export function judge(s, now = new Date()) {
  const idle = now.getTime() - ms(s.lastActiveAt);
  const fresh = handoffFresh(s.handoffAt, s.lastActiveAt);
  if (idle > LIMITS.LONG_IDLE_MS) return { state: 'idle', memoFirst: false };   // 급함보다 앞선다(덧붙임 2-1)
  if (s.tokens >= LIMITS.URGENT) return { state: 'urgent', memoFirst: !fresh };
  if (s.tokens < LIMITS.ROOMY) return { state: 'roomy', memoFirst: false };
  if (idle <= LIMITS.WORKING_MS) return { state: 'working', memoFirst: false };
  return { state: fresh ? 'good' : 'memo', memoFirst: false };
}

/**
 * 역할마다 대화 하나 고르기 — 시작 시각이 가장 늦은 것.
 * /clear 를 하면 그 초에 이름이 든 새 파일이 생긴다. 활동 시각으로 고르면 첫 답 전까지 옛 대화가 잡힌다.
 */
export function pickLatest(convs) {
  const by = new Map();
  for (const c of convs) {
    if (!ROLES.includes(c.role) || Number.isNaN(ms(c.startedAt))) continue;
    const cur = by.get(c.role);
    if (!cur || ms(c.startedAt) > ms(cur.startedAt)) by.set(c.role, c);
  }
  return ROLES.filter((r) => by.has(r)).map((r) => by.get(r));
}

/** 한국 시각으로 알림을 띄울 때인가 — 08:00 과 23:30 정각 포함 */
export function inNotifyHours(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600e3);
  const m = k.getUTCHours() * 60 + k.getUTCMinutes();
  return m >= LIMITS.QUIET_TO && m <= LIMITS.QUIET_FROM;
}

/** 29만 — 기준 근처에서 올려 보이지 않게 내린다 */
export const manLabel = (n) => `${Math.floor(n / 10_000)}만`;   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
export const sentKey = (s) => `${s.role}|${s.startedAt}`;

/**
 * 알림 고르기. 밤에는 아무것도 고르지 않는다 — 아침 첫 실행 때 그때 상태로 다시 판정된다(덧붙임 2-2).
 * @param sessions judge 결과가 붙은 세션들 { role, startedAt, tokens, state, memoFirst }
 * @param sent 보냄 기록 { [key]: { good?: iso, urgent?: iso } }
 * @returns {{ items: object[], title: string, body: string, sound: boolean } | null}
 */
export function pickNotices(sessions, sent, now = new Date()) {
  if (!inNotifyHours(now)) return null;
  const items = [];
  for (const s of sessions) {
    const rec = sent[sentKey(s)] || {};
    if (s.state === 'good' && !rec.good) items.push(s);
    if (s.state === 'urgent' && (!rec.urgent || now.getTime() - ms(rec.urgent) >= LIMITS.URGENT_REPEAT_MS)) items.push(s);
  }
  if (!items.length) return null;
  items.sort((a, b) => STATES.indexOf(a.state) - STATES.indexOf(b.state) || b.tokens - a.tokens);
  const urgent = items.some((s) => s.state === 'urgent');
  return {
    items,
    title: urgent ? '세션 비우기 · 급함' : '세션 비우기',   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
    body: items.map((s) => (s.state === 'urgent'
      ? `${s.role}: 급함 (${manLabel(s.tokens)})${s.memoFirst ? ' · 인계 메모 먼저' : ''}`   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
      : `${s.role}: 지금 비우기 좋음 (${manLabel(s.tokens)})`)).join('\n'),   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
    sound: urgent,
  };
}

/** 띄우기에 성공한 뒤에만 부른다. 7일 지난 기록은 지운다 */
export function markSent(sent, items, now = new Date()) {
  const at = now.toISOString(), out = {};
  for (const [k, v] of Object.entries(sent)) {
    const last = Math.max(ms(v.good) || 0, ms(v.urgent) || 0);
    if (now.getTime() - last <= LIMITS.KEEP_SENT_MS) out[k] = v;
  }
  for (const s of items) out[sentKey(s)] = { ...out[sentKey(s)], [s.state]: at };
  return out;
}

/** 보냄 기록을 읽을 수 없을 때 — 지금 대상을 모두 보낸 것으로 적어 10분마다 되풀이하지 않는다 */
export function seedSent(sessions, now = new Date()) {
  return markSent({}, sessions.filter((s) => s.state === 'good' || s.state === 'urgent'), now);
}

export function checkSent(o) {
  const iso = (v) => v === undefined || !Number.isNaN(ms(v));
  if (!isPlain(o) || !Object.entries(o).every(([k, v]) => typeof k === 'string' && k.length < 120 && isPlain(v)
    && Object.keys(v).every((x) => x === 'good' || x === 'urgent') && iso(v.good) && iso(v.urgent))) throw new SessionResetError('보냄 기록 모양이 다릅니다');   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
  return o;
}

/**
 * 올리기가 인증 오류로 하루 넘게 멈췄으면 알림 하나(한 번만, 키는 멈추기 시작한 시각).
 * @param upload { failSince?: iso, reason?: string } — upload 가 남기는 상태
 */
export function pickUploadNotice(upload, sent, now = new Date()) {
  if (!inNotifyHours(now) || !upload || upload.reason !== 'auth' || Number.isNaN(ms(upload.failSince))) return null;
  if (now.getTime() - ms(upload.failSince) <= LIMITS.UPLOAD_STOP_MS) return null;
  const key = `upload|${upload.failSince}`;
  if (sent[key]) return null;
  return { key, title: '세션 비우기', body: '숫자 올리기 멈춤(재로그인 필요)', sound: false };   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
}

// ─── 저장 모양 (Firestore session_reset/current, Mac status.json 이 같다) ───

export const STATUS_COL = 'session_reset';
export const STATUS_DOC = 'current';
const SESSION_FIELDS = ['state', 'memoFirst', 'tokens', 'startedAt', 'lastActiveAt', 'handoffAt', 'compactions'];
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export class SessionResetError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const isPlain = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const isIso = (v) => typeof v === 'string' && ISO_RE.test(v) && !Number.isNaN(Date.parse(v));
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;

/** 정한 항목만 — 모르는 키·역할·값이 하나라도 있으면 던진다. 오류 글에 받은 값을 넣지 않는다 */
export function checkStatus(doc) {
  if (!isPlain(doc) || Object.keys(doc).length !== 2 || !isIso(doc.updatedAt) || !isPlain(doc.sessions)) throw new SessionResetError('상태 모양이 다릅니다');   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
  for (const [role, s] of Object.entries(doc.sessions)) {
    if (!ROLES.includes(role)) throw new SessionResetError('정해진 역할 이름이 아닌 값이 있습니다');   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
    if (!isPlain(s) || Object.keys(s).length !== SESSION_FIELDS.length || !SESSION_FIELDS.every((k) => Object.hasOwn(s, k))) throw new SessionResetError('정해진 항목이 아닌 값이 있습니다');   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
    if (!STATES.includes(s.state) || typeof s.memoFirst !== 'boolean' || !isCount(s.tokens) || !isCount(s.compactions)
      || !isIso(s.startedAt) || !isIso(s.lastActiveAt) || !(s.handoffAt === null || isIso(s.handoffAt))) throw new SessionResetError('값 모양이 다릅니다');   // i18n-ok: 어드민 대시보드·Mac 알림 전용(ko 단일 운영)
  }
  return doc;
}

// ─── 대시보드 ───

/**
 * API 응답 → 화면 값. 갱신이 30분을 넘게 없으면 stale — 상태 글자와 개수는 비운다(줄 순서는 마지막 상태로).
 * @returns {{ stale: boolean, updatedAt: string, rows: object[], counts: { urgent: number, good: number }, attention: number } | null}
 */
export function sessionView(doc, now = new Date()) {
  if (!doc || !isPlain(doc.sessions)) return null;
  const stale = Number.isNaN(ms(doc.updatedAt)) || Number(now) - ms(doc.updatedAt) > LIMITS.STALE_MS;   // now 는 Date 나 ms
  const rows = ROLES.filter((r) => isPlain(doc.sessions[r])).map((role) => ({ role, ...doc.sessions[role] }))
    .sort((a, b) => STATES.indexOf(a.state) - STATES.indexOf(b.state) || b.tokens - a.tokens || ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
  const n = (st) => rows.filter((r) => r.state === st).length;
  return {
    stale, updatedAt: doc.updatedAt || '', rows,
    counts: stale ? null : { urgent: n('urgent'), good: n('good'), memo: n('memo') },
    attention: n('urgent') + n('good') + n('memo'),
  };
}

/** 막대 길이(0~1)와 세로선 자리 */
export const barRatio = (tokens) => Math.max(0, Math.min(1, tokens / LIMITS.BAR_MAX));
export const BAR_MARKS = [LIMITS.ROOMY / LIMITS.BAR_MAX, LIMITS.URGENT / LIMITS.BAR_MAX];
