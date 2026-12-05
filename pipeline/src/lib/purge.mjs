/**
 * purge — 보존 기간이 지난 개인정보 파기 (privacy_data_lifecycle.md §6, 백로그 17-5)
 *
 * 대상(오너·PD 결정 2026-12-05):
 *   ① 해지한 구독자(subscribers, status='unsubscribed') — 해지 후 30일 → 문서 삭제
 *   ② 발송 이력(email_logs)의 수신 주소 — 발송 후 90일 → results[].to 만 지운다(건수·성공 여부는 남김)
 *   ③ 발송 실패 기록(failed_emails) — 생성 후 90일 → 문서 삭제
 *
 * 안전장치:
 *   - PURGE_DRY_RUN 은 기본 true. 환경변수가 정확히 'false' 일 때만 실제로 지운다.
 *   - 한 번 실행에 쓰기 최대 500건(PURGE_CAP). 남은 것은 다음 날 이어서 지운다.
 *   - 시각 필드가 없거나 읽을 수 없는 문서는 건너뛴다(지우지 않는다).
 *   - 로그에는 건수만 남기고 이메일 주소는 남기지 않는다.
 *   - 호출부(pacenote-composer)는 이 단계의 실패로 잡 전체를 실패시키지 않는다.
 */

export const PURGE_CAP = 500;
export const UNSUBSCRIBED_RETENTION_DAYS = 30;
export const EMAIL_LOG_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const READ_LIMIT = 2000;

/** 기본은 dry-run. 'false' 라고 명시했을 때만 실제 파기 */
export function isPurgeDryRun(env = process.env) {
  return String(env.PURGE_DRY_RUN ?? '').trim().toLowerCase() !== 'false';
}

/** Firestore Timestamp · Date · ISO 문자열 · 숫자 → ms. 읽을 수 없으면 null */
export function toMillis(v) {
  if (v == null || v === '') return null;
  if (typeof v.toMillis === 'function') { const n = v.toMillis(); return Number.isFinite(n) ? n : null; }
  if (typeof v.toDate === 'function') { const n = v.toDate().getTime(); return Number.isFinite(n) ? n : null; }
  if (v instanceof Date) { const n = v.getTime(); return Number.isFinite(n) ? n : null; }
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') { const n = Date.parse(v); return Number.isFinite(n) ? n : null; }
  return null;
}

/**
 * 파기 계획 — 순수 함수. docs 는 { id, data } 배열.
 * @returns {{ subscribers: string[], emailLogs: string[], failedEmails: string[], skipped: object, capped: boolean }}
 */
export function planPurge({ subscribers = [], emailLogs = [], failedEmails = [] }, now = Date.now(), cap = PURGE_CAP) {
  const unsubCut = now - UNSUBSCRIBED_RETENTION_DAYS * DAY_MS;
  const logCut = now - EMAIL_LOG_RETENTION_DAYS * DAY_MS;
  const skipped = { noTimestamp: 0 };
  const due = (ms, cut) => {
    if (ms == null) { skipped.noTimestamp++; return false; }
    return ms < cut;
  };

  const subs = subscribers
    .filter(d => d.data?.status === 'unsubscribed')
    .filter(d => due(toMillis(d.data.unsubscribedAt), unsubCut))
    .map(d => d.id);
  const logs = emailLogs
    .filter(d => Array.isArray(d.data?.results) && d.data.results.some(r => r && r.to))
    .filter(d => due(toMillis(d.data.sentAt), logCut))
    .map(d => d.id);
  const failed = failedEmails
    .filter(d => due(toMillis(d.data?.createdAt), logCut))
    .map(d => d.id);

  // 상한: 실패 기록 → 발송 이력 주소 → 해지 구독자 순으로 채운다(오래된 개인정보가 많은 쪽 먼저)
  let room = cap;
  const take = (arr) => { const out = arr.slice(0, Math.max(0, room)); room -= out.length; return out; };
  const failedEmailsT = take(failed);
  const emailLogsT = take(logs);
  const subscribersT = take(subs);
  const capped = failedEmailsT.length + emailLogsT.length + subscribersT.length < failed.length + logs.length + subs.length;
  return { subscribers: subscribersT, emailLogs: emailLogsT, failedEmails: failedEmailsT, skipped, capped };
}

const EMAIL_IN_TEXT_RE = /[^\s<>()"',;:@]+@[^\s<>()"',;:@]+\.[^\s<>()"',;:@]+/g;

/** 문자열 안의 이메일 주소를 [redacted] 로 (SMTP 오류 문구는 "<user@domain> recipient rejected" 처럼 주소를 되풀이한다) */
export const redactEmails = (s) => String(s).replace(EMAIL_IN_TEXT_RE, '[redacted]');

/** results[].to 를 지우고, error 문자열 안의 주소도 가린 사본 */
export function redactResults(results) {
  return (results || []).map(r => {
    if (!r || typeof r !== 'object') return r;
    const { to, ...rest } = r; // eslint-disable-line no-unused-vars
    if (typeof rest.error === 'string') rest.error = redactEmails(rest.error);
    return rest;
  });
}

/**
 * 본 작업(compose)의 성패와 무관하게 파기(purge)를 돌린다. 파기 실패는 onPurgeError 로만 알리고
 * 삼킨다. 본 작업이 실패했으면 파기를 마친 뒤 그 오류를 다시 던진다(잡은 failed 로 기록된다).
 */
export async function composeThenPurge(compose, purge, { onPurgeError = () => {} } = {}) {
  let composeErr = null;
  try { await compose(); } catch (err) { composeErr = err; }
  try { await purge(); } catch (err) { onPurgeError(err); }
  if (composeErr) throw composeErr;
}

const snapToDocs = (snap) => snap.docs.map(d => ({ id: d.id, data: d.data(), ref: d.ref }));

/**
 * 실행. db 와 컬렉션 이름을 받는다(테스트가 가짜 db 를 넘길 수 있게).
 * @returns {Promise<{ dryRun: boolean, planned: object, written: number, capped: boolean, skipped: object }>}
 */
export async function runPurge(db, COLLECTIONS, { dryRun = isPurgeDryRun(), now = Date.now(), cap = PURGE_CAP, log = console.log } = {}) {
  const logCutIso = new Date(now - EMAIL_LOG_RETENTION_DAYS * DAY_MS).toISOString();
  const [subsSnap, logsSnap, failedSnap] = await Promise.all([
    db.collection(COLLECTIONS.SUBSCRIBERS).where('status', '==', 'unsubscribed').limit(READ_LIMIT).get(),
    db.collection(COLLECTIONS.EMAIL_LOGS).where('sentAt', '<', logCutIso).limit(READ_LIMIT).get(),
    db.collection(COLLECTIONS.FAILED_EMAILS).where('createdAt', '<', logCutIso).limit(READ_LIMIT).get(),
  ]);
  const docs = { subscribers: snapToDocs(subsSnap), emailLogs: snapToDocs(logsSnap), failedEmails: snapToDocs(failedSnap) };
  const plan = planPurge(docs, now, cap);
  const planned = { subscribers: plan.subscribers.length, emailLogs: plan.emailLogs.length, failedEmails: plan.failedEmails.length };
  const tag = dryRun ? '[purge][DRY-RUN]' : '[purge]';
  log(`${tag} 대상 — 해지 구독자 ${planned.subscribers} · 발송 이력 주소 ${planned.emailLogs} · 실패 기록 ${planned.failedEmails}`
    + ` · 시각 없음 건너뜀 ${plan.skipped.noTimestamp}${plan.capped ? ` · 상한 ${cap} 도달(나머지는 다음 실행)` : ''}`);

  if (dryRun) return { dryRun: true, planned, written: 0, capped: plan.capped, skipped: plan.skipped };

  const byId = (arr) => new Map(arr.map(d => [d.id, d]));
  const subsM = byId(docs.subscribers), logsM = byId(docs.emailLogs), failedM = byId(docs.failedEmails);
  const batch = db.batch();
  let written = 0;
  for (const id of plan.failedEmails) { batch.delete(failedM.get(id).ref); written++; }
  for (const id of plan.emailLogs) {
    const d = logsM.get(id);
    batch.update(d.ref, { results: redactResults(d.data.results), recipientsPurgedAt: new Date(now).toISOString() });
    written++;
  }
  for (const id of plan.subscribers) { batch.delete(subsM.get(id).ref); written++; }
  if (written) await batch.commit();
  log(`${tag} 완료 — ${written}건 처리`);
  return { dryRun: false, planned, written, capped: plan.capped, skipped: plan.skipped };
}
