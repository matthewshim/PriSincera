// 대시보드가 읽는 조회의 실패 표시와 오류 글 줄이기 (WL:5IUR7TskuBK03nnFDefT) — 실제 admin-api 라우터에 가짜 Firestore 를 넣는다.
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import { createAdminRouter, jobCell } from '../admin-api.mjs';
import { emailToKey } from '../admin-authz.mjs';
import { redact, maskText, errorSummary, logText } from '../pipeline/src/lib/redact.mjs';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const LEAK = 'SMTP failed for <reader@ex.com> at /app/pipeline/src/lib/mailer.mjs in projects/demo-proj/databases';
const leaks = /reader|ex\.com|mailer|\/app|demo-proj/;

async function withAdmin({ data = {}, counts = {}, fail = null, index = null, live = {} }, fn) {
  const settings = { admins: { [emailToKey('ops@ex.com')]: { email: 'ops@ex.com', role: 'admin' } }, adminEmails: ['ops@ex.com'] };
  const q = (c) => {
    const self = { where: () => self, orderBy: () => self, limit: () => self,
      get: async () => { if (fail) throw fail; const docs = (data[c] || []).map((d) => ({ id: 'x', data: () => d })); return { docs, forEach: (f) => docs.forEach(f) }; },
      count: () => ({ get: async () => { if (fail) throw fail; return { data: () => ({ count: counts[c] ?? 0 }) }; } }) };
    return self;
  };
  const db = { collection: (c) => (c === 'admin_config' ? { doc: () => ({ get: async () => ({ exists: true, data: () => settings }) }) } : q(c)) };
  const storage = { bucket: () => ({ file: () => ({ download: async () => { if (!index) throw new Error(LEAK); return [Buffer.from(JSON.stringify(index))]; } }) }) };
  const auth = { verifyIdToken: async (t) => { if (t !== 'ADMIN') throw new Error('bad'); return { uid: 'u', email: 'ops@ex.com', email_verified: true }; } };
  const app = express();
  app.use('/admin/api', createAdminRouter({ loadLive: async (name) => live[name], loadFirestore: async () => ({ db, auth, storage, COLLECTIONS: { ADMIN_CONFIG: 'admin_config', EMAIL_LOGS: 'email_logs', STUDY_CONTENT: 'study_content' } }) }));
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  const get = async (p, token = 'ADMIN') => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/admin/api${p}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
    const text = await r.text();
    return { status: r.status, text, body: JSON.parse(text) };
  };
  try { await fn(get); } finally { srv.close(); }
}
const kst = (ago = 0) => new Date(Date.now() + 9 * 3600e3 - ago * 86400e3).toISOString().slice(0, 10);

test('가림 — 비밀값·이메일·내부 경로를 가리고 무엇이 깨졌는지는 남긴다', () => {
  const s = maskText(LEAK);
  assert.doesNotMatch(s, leaks);
  assert.match(s, /^SMTP failed for <\[가림\]> at \[가림\] in \[가림\]$/);
  assert.equal(maskText(`GET https://x.test/v1?alt=sse&key=abc123 실패`), 'GET https://x.test/v1?alt=sse&key=[가림] 실패');
  assert.equal(maskText('Authorization: Bearer abc.def-123'), 'Authorization: Bearer [가림]');
  assert.equal(maskText(`"Token ${'a'.repeat(40)}" is an invalid header value`), '"Token [가림]" is an invalid header value');
  assert.equal(maskText('성공 22/30, 실패 8/30'), '성공 22/30, 실패 8/30');
  assert.equal(maskText(null), '');
});

test('가린 뒤에 자른다 — 자르는 자리에 걸린 주소도 남지 않는다', () => {
  for (let pad = 25; pad <= 45; pad++) assert.doesNotMatch(errorSummary(`${'가'.repeat(pad)} reader@example.com 거부`), /reader|example|@/, `화면 ${pad}`);
  for (let pad = 280; pad <= 305; pad++) assert.doesNotMatch(redact(`${'가'.repeat(pad)} reader@example.com 거부`), /reader|example|@/, `저장 ${pad}`);
  assert.ok(redact('가'.repeat(999)).length === 300);
});

test('이미 잘린 채 저장된 옛 글 — 도메인이 잘린 주소도 다시 가린다', () => {
  for (const s of ['거부 reader@', '거부 reader@ex', '거부 reader@example.c']) assert.equal(errorSummary(s), '거부 [가림]');
});

test('화면용 한 줄 — 번호가 있으면 번호만, 없으면 앞 40자, 글이 없으면 null', () => {
  assert.equal(errorSummary('[GoogleGenerativeAI Error]: model gemini-2.5-flash [503 Service Unavailable]'), '오류 503');
  assert.equal(errorSummary('  '), null); assert.equal(errorSummary(null), null);
  assert.equal(errorSummary('토큰 4500 초과'), '토큰 4500 초과');
  assert.equal(errorSummary('나'.repeat(41)), `${'나'.repeat(40)}…`);
  assert.equal(errorSummary('나'.repeat(40)), '나'.repeat(40));
  assert.equal(logText(new Error(LEAK)), redact(LEAK));
});

test('잡 격자 — 저장된 원래 글과 모르는 칸은 응답에 없다', async () => {
  const doc = { job: 'composer', date: kst(), status: 'failed', runs: 1, failures: 1, error: LEAK, stack: LEAK, degraded: [{ what: 'SIGNAL 스코어링', count: 4, raw: LEAK }], degradedCount: 4 };
  await withAdmin({ data: { job_runs: [doc] } }, async (get) => {
    const r = await get('/jobs/runs?days=14');
    assert.doesNotMatch(r.text, leaks);
    const { last } = r.body.jobs.find((j) => j.job === 'composer');
    assert.deepEqual(last, { date: kst(), status: 'failed', runs: 1, failures: 1, startedAt: null, error: errorSummary(LEAK), degraded: [{ what: 'SIGNAL 스코어링', count: 4 }], degradedCount: 4 });
    assert.equal(r.body.unavailable, undefined);
    assert.equal(r.body.jobs.find((j) => j.job === 'collector').everRan, false);
  });
  assert.equal(jobCell({ status: 'running', startedAt: '2026-12-14T06:00:00.123Z' }, 'd').startedAt, '2026-12-14T06:00:00.123Z');
  for (const bad of [undefined, null, 'reader@ex.com', '2026-13-40T99:00:00Z', 5, { a: 1 }, '2026-12-14T06:00:00Z <b>']) assert.equal(jobCell({ startedAt: bad }, 'd').startedAt, null);
});

test('학습 수 — 0건은 0, 실패는 null + unavailable', async () => {
  await withAdmin({ counts: { study_content: 0, pacenotes: 0 } }, async (get) => assert.deepEqual((await get('/pristudy/stats')).body, { totalContent: 0, totalLearners: 0 }));
  await withAdmin({ fail: new Error(LEAK) }, async (get) => {
    const r = await get('/pristudy/stats');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { totalContent: null, totalLearners: null, unavailable: true });
  });
});

test('수집 상태 — 오늘 수집 · 기록 없음 · 조회 실패가 서로 다르다', async () => {
  await withAdmin({ index: { dates: [kst(), kst(1)] } }, async (get) => assert.deepEqual((await get('/pipeline/status')).body, { collector: { status: 'success', lastRun: kst() }, totalDates: 2, recentDates: [kst(), kst(1)] }));
  await withAdmin({ index: { dates: [] } }, async (get) => assert.deepEqual((await get('/pipeline/status')).body, { collector: { status: 'pending', lastRun: null }, totalDates: 0, recentDates: [] }));
  await withAdmin({ fail: new Error(LEAK) }, async (get) => {
    const r = await get('/pipeline/status');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { collector: { status: 'unknown', lastRun: null }, totalDates: null, recentDates: [], unavailable: true });
  });
});

test('서버 기록에도 원래 글을 그대로 적지 않는다', async (t) => {
  const written = [];
  for (const m of ['error', 'warn']) t.mock.method(console, m, (...a) => written.push(a.map(String).join(' ')));
  await withAdmin({ fail: new Error(LEAK) }, async (get) => { for (const p of ['/pristudy/stats', '/pipeline/status', '/jobs/runs', '/email/logs', '/builderslog/stats']) await get(p); });
  const mine = written.filter((l) => l.includes('SMTP failed'));
  for (const tag of ['PriStudy Stats', '상태 조회 완전 실패', 'GCS 조회 실패', 'job runs', 'EmailLogs', 'BuildersLog stats']) assert.ok(mine.some((l) => l.includes(tag)), tag);
  for (const l of mine) assert.doesNotMatch(l, leaks);
});

test('로그인하지 않으면 401', async () => {
  await withAdmin({}, async (get) => { for (const p of ['/pristudy/stats', '/pipeline/status', '/jobs/runs', '/quota/usage', '/relearn/activity']) assert.equal((await get(p, 'NOPE')).status, 401, p); });
});

test('AI 한도 — 저장된 마지막 실패 사유도 줄인 글만 싣는다', async () => {
  const doc = { provider: 'gemini', date: kst(), calls: 3, failures: 1, lastFailReason: LEAK, lastFailAt: `${kst()}T00:00:00.000Z` };
  const live = { 'gcp-metrics': { getFirestoreUsage: async () => ({ read: 0, write: 0, unavailable: true }) } };
  await withAdmin({ data: { ai_usage: [doc] }, live }, async (get) => {
    const r = await get('/quota/usage?days=14');
    assert.doesNotMatch(r.text, leaks);
    assert.equal(r.body.providers.find((p) => p.provider === 'gemini').lastFailReason, errorSummary(LEAK));
    assert.equal(r.body.firestore.unavailable, true);
  });
});

test('ReLearn 활동 — GA4·구독자 조회 실패는 ok: false 와 줄인 글', async () => {
  const boom = async () => { throw new Error(LEAK); };
  const live = { 'ga4-relearn': { fetchRelearnActivity: boom, subscriberSummary: () => ({}) }, subscribers: { getAllSubscribers: async () => { throw new Error('[503] upstream'); } } };
  await withAdmin({ live }, async (get) => {
    const { body, text } = await get('/relearn/activity?days=30');
    assert.deepEqual(body.ga4, { ok: false, error: errorSummary(LEAK) });
    assert.deepEqual(body.subscribers, { ok: false, error: '오류 503' });
    assert.doesNotMatch(text, leaks);
  });
});

test('화면 — 실패를 0·대기로 바꾸지 않는다', () => {
  const src = read('src/pages/AdminDashboard.jsx');
  assert.doesNotMatch(src, /priStudyStats\?\.\w+ \|\| 0/);
  assert.doesNotMatch(src, /collector: \{ status: 'pending'/);
  /* 글 목록도 다른 조회와 같은 길로 부른다 — 실패해도 창(alert)으로 막지 않고 영역에 적는다 */
  assert.match(src, /blMeta: '\/builderslog\/meta'/); assert.equal((src.match(/builderslog\/meta/g) || []).length, 1);
  assert.match(src, /pipeline\.unavailable \? '불러오지 못했습니다'/);
});
