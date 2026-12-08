import fs from 'node:fs';
/**
 * purge 단위 테스트 — Firestore 없이 가짜 db 로 돈다.
 * 실행: node src/tests/test-purge.mjs
 */
import { purgeOnce, PURGE_RUN_JOB } from '../purge-run.mjs';
import { composeThenPurge, isPurgeDryRun, toMillis, planPurge, redactResults, redactEmails, runPurge, PURGE_CAP } from '../lib/purge.mjs';

let pass = 0, fail = 0;
function assert(cond, name) { if (cond) { pass++; console.log(`  PASS ${name}`); } else { fail++; console.log(`  FAIL ${name}`); } }

const NOW = Date.parse('2026-12-05T00:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86400000);
const iso = (n) => daysAgo(n).toISOString();
const ts = (n) => ({ toDate: () => daysAgo(n) }); // Firestore Timestamp 흉내

console.log('\n[플래그] PURGE_DRY_RUN');
assert(isPurgeDryRun({}) === true, '미설정이면 dry-run');
assert(isPurgeDryRun({ PURGE_DRY_RUN: 'true' }) === true, "'true' 면 dry-run");
assert(isPurgeDryRun({ PURGE_DRY_RUN: '0' }) === true, "'0' 같은 모호한 값도 dry-run");
assert(isPurgeDryRun({ PURGE_DRY_RUN: ' FALSE ' }) === false, "'false'(대소문자·공백 무시)일 때만 실제 파기");

console.log('\n[시각 읽기]');
assert(toMillis(ts(1)) === daysAgo(1).getTime(), 'Timestamp(toDate)');
assert(toMillis(iso(2)) === daysAgo(2).getTime(), 'ISO 문자열');
assert(toMillis(null) === null && toMillis('') === null && toMillis('nope') === null && toMillis({}) === null, '읽을 수 없으면 null');

console.log('\n[계획]');
const docs = {
  subscribers: [
    { id: 's-old', data: { status: 'unsubscribed', unsubscribedAt: ts(31) } },
    { id: 's-new', data: { status: 'unsubscribed', unsubscribedAt: ts(29) } },
    { id: 's-active', data: { status: 'active', unsubscribedAt: null } },
    { id: 's-nots', data: { status: 'unsubscribed' } },
  ],
  emailLogs: [
    { id: 'l-old', data: { sentAt: iso(91), results: [{ to: 'a@example.com', success: true }] } },
    { id: 'l-new', data: { sentAt: iso(89), results: [{ to: 'a@example.com', success: true }] } },
    { id: 'l-done', data: { sentAt: iso(120), results: [{ success: true }] } },
    { id: 'l-nots', data: { results: [{ to: 'a@example.com' }] } },
  ],
  failedEmails: [
    { id: 'f-old', data: { createdAt: iso(100) } },
    { id: 'f-new', data: { createdAt: iso(10) } },
  ],
};
const p = planPurge(docs, NOW);
assert(p.subscribers.join() === 's-old', '해지 30일 지난 구독자만 (29일·활성·시각 없음 제외)');
assert(p.emailLogs.join() === 'l-old', '90일 지난 발송 이력만, 이미 지운 것·시각 없는 것 제외');
assert(p.failedEmails.join() === 'f-old', '90일 지난 실패 기록만');
assert(p.skipped.noTimestamp === 2, '시각 없는 문서는 건너뛴 수로 센다');
assert(p.capped === false, '상한 미도달');

const many = { failedEmails: Array.from({ length: 600 }, (_, i) => ({ id: `f${i}`, data: { createdAt: iso(100) } })), subscribers: docs.subscribers };
const pc = planPurge(many, NOW);
assert(pc.failedEmails.length + pc.emailLogs.length + pc.subscribers.length === PURGE_CAP && pc.capped, `한 번에 최대 ${PURGE_CAP}건, capped 표시`);

console.log('\n[주소 지우기]');
const red = redactResults([{ to: 'a@example.com', success: false, error: 'x' }, null]);
assert(!('to' in red[0]) && red[0].success === false && red[0].error === 'x' && red[1] === null, 'to 만 지우고 나머지는 남김');

const smtp = redactResults([{ to: 'User.Name+x@sub.example.co.kr', success: false, error: '550 5.1.1 <User.Name+x@sub.example.co.kr> recipient rejected; also bob@example.com' }]);
assert(!/@/.test(JSON.stringify(smtp)) && smtp[0].error.includes('[redacted]') && smtp[0].error.startsWith('550 5.1.1'), 'error 문자열 안의 주소도 0건(나머지 문구는 유지)');
assert(redactEmails('no address here') === 'no address here', '주소 없는 문구는 그대로');

console.log('\n[실행 — 가짜 db]');
function fakeDb(data) {
  const ops = [];
  const mk = (col) => (d) => ({ id: d.id, data: () => d.data, ref: { col, id: d.id } });
  const colMap = { subscribers: 'subscribers', email_logs: 'emailLogs', failed_emails: 'failedEmails' };
  return {
    ops,
    collection(name) {
      const q = { where: () => q, limit: () => q, get: async () => ({ docs: (data[colMap[name]] || []).map(mk(name)) }) };
      return q;
    },
    batch() {
      return { delete: (ref) => ops.push(['delete', ref.col, ref.id]), update: (ref, v) => ops.push(['update', ref.col, ref.id, v]), commit: async () => ops.push(['commit']) };
    },
  };
}
const C = { SUBSCRIBERS: 'subscribers', EMAIL_LOGS: 'email_logs', FAILED_EMAILS: 'failed_emails' };
const logs = [];
const dbDry = fakeDb(docs);
const r1 = await runPurge(dbDry, C, { dryRun: true, now: NOW, log: (m) => logs.push(m) });
assert(r1.dryRun && r1.written === 0 && dbDry.ops.length === 0, 'dry-run 은 아무것도 쓰지 않는다');
assert(r1.planned.subscribers === 1 && r1.planned.emailLogs === 1 && r1.planned.failedEmails === 1, 'dry-run 도 대상 건수는 보고');
assert(logs.every(m => !m.includes('@')), '로그에 이메일 주소가 없다');

const dbReal = fakeDb(docs);
const r2 = await runPurge(dbReal, C, { dryRun: false, now: NOW, log: () => {} });
const kinds = dbReal.ops.map(o => o.slice(0, 3).join(':'));
assert(r2.written === 3, '실제 실행: 3건 처리');
assert(kinds.includes('delete:failed_emails:f-old') && kinds.includes('delete:subscribers:s-old'), '실패 기록·해지 구독자 삭제');
const upd = dbReal.ops.find(o => o[0] === 'update');
assert(upd && upd[2] === 'l-old' && upd[3].results.every(r => !('to' in r)) && upd[3].recipientsPurgedAt, '발송 이력은 주소만 지우고 표시를 남김');
assert(dbReal.ops.at(-1)[0] === 'commit', '한 배치로 커밋');

const dbEmpty = fakeDb({});
const r3 = await runPurge(dbEmpty, C, { dryRun: false, now: NOW, log: () => {} });
assert(r3.written === 0 && dbEmpty.ops.length === 0, '대상 없으면 커밋도 없음');

console.log('\n[풀 갱신과 독립 실행]');
{
  const ev = [];
  let thrown = null;
  try {
    await composeThenPurge(async () => { ev.push('compose'); throw new Error('Gemini 503'); }, async () => { ev.push('purge'); });
  } catch (e) { thrown = e; }
  assert(ev.join() === 'compose,purge' && thrown?.message === 'Gemini 503', 'Gemini 실패 경로에서도 purge 호출, 그 뒤 원래 오류를 다시 던짐');
}
{
  const ev = []; const perr = [];
  await composeThenPurge(async () => { ev.push('compose'); }, async () => { ev.push('purge'); throw new Error('db'); }, { onPurgeError: (e) => perr.push(e.message) });
  assert(ev.join() === 'compose,purge' && perr.join() === 'db', 'purge 실패는 onPurgeError 로만 — 잡은 성공 유지');
}
{
  const perr = []; let thrown = null;
  try { await composeThenPurge(async () => { throw new Error('A'); }, async () => { throw new Error('B'); }, { onPurgeError: (e) => perr.push(e.message) }); } catch (e) { thrown = e; }
  assert(thrown?.message === 'A' && perr.join() === 'B', '둘 다 실패하면 본 작업 오류를 던지고 purge 오류는 보고만');
}

console.log('\n[단독 진입점 purge-run]');
{
  const lg = []; const d = fakeDb(docs);
  const r = await purgeOnce(d, C, { env: {}, now: NOW, log: (m) => lg.push(m) });
  assert(r.dryRun && d.ops.length === 0, 'PURGE_DRY_RUN 미설정이면 dry-run — 쓰기 없음');
  assert(lg.some(m => m.includes('[purge-run] 결과') && m.includes('해지 구독자 1') && m.includes('처리 0건')), '결과 건수를 로그로 남김');
  assert(lg.every(m => !m.includes('@')), '진입점 로그에도 이메일 주소가 없다');
}
{
  const d = fakeDb(docs);
  const r = await purgeOnce(d, C, { env: { PURGE_DRY_RUN: 'false' }, now: NOW, log: () => {} });
  assert(!r.dryRun && r.written === 3 && d.ops.at(-1)[0] === 'commit', "PURGE_DRY_RUN='false' 일 때만 실제 파기(isPurgeDryRun 그대로)");
}
{
  const d = fakeDb(docs);
  const r = await purgeOnce(d, C, { env: { PURGE_DRY_RUN: '0' }, now: NOW, log: () => {} });
  assert(r.dryRun && d.ops.length === 0, "모호한 값('0')은 dry-run");
}
{
  const src = fs.readFileSync(new URL('../purge-run.mjs', import.meta.url), 'utf8');
  assert(!/gemini|composePool|pacenote_daily_pool/i.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), '진입점은 Gemini·풀 갱신을 부르지 않는다');
  assert(PURGE_RUN_JOB === 'purge-run', "job_runs 기록은 'purge-run' 이름 — 페이스노트 잡 기록을 덮지 않음");
}

console.log('\n---------------------------');
console.log(`결과: ${pass} 통과 / ${fail} 실패`);
console.log('---------------------------');
if (fail) process.exit(1);
