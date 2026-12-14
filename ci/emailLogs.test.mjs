// 발송 이력 응답 (WL:8gXqacukQJwzGoyCYwdu) — 실제 admin-api 라우터에 가짜 Firestore 를 넣어 본다.
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import { createAdminRouter } from '../admin-api.mjs';
import { emailToKey } from '../admin-authz.mjs';

const ROW = { date: '2026-12-14', subject: '오늘의 소식', totalRecipients: 3, successCount: 2, sentAt: '2026-12-13T23:00:00.000Z' };
const STORED = {
  ...ROW, status: 'completed', failedCount: 1, startedAt: '2026-12-13T22:59:00.000Z', note: 'later@ex.com',
  results: [{ to: 'reader@ex.com', success: true, error: null }, { to: 'gone@ex.com', success: false, error: '550 <gone@ex.com> mailbox unavailable' }],
};

async function withLogs({ docs = [], fail = null }, fn) {
  const asked = [];
  const settings = { admins: { [emailToKey('ops@ex.com')]: { email: 'ops@ex.com', role: 'admin' } }, adminEmails: ['ops@ex.com'] };
  const logs = { orderBy: (f, dir) => ({ limit: (n) => ({ get: async () => {
    asked.push([f, dir, n]);
    if (fail) throw fail;
    return { docs: docs.slice(0, n).map((d, i) => ({ id: `daily-${i}`, data: () => d })) };
  } }) }) };
  const db = { collection: (c) => (c === 'email_logs' ? logs : { doc: () => ({ get: async () => ({ exists: true, data: () => settings }) }) }) };
  const auth = { verifyIdToken: async (t) => { if (t !== 'ADMIN') throw new Error('bad'); return { uid: 'u', email: 'ops@ex.com', email_verified: true }; } };
  const app = express();
  app.use('/admin/api', createAdminRouter({ loadFirestore: async () => ({ db, auth, COLLECTIONS: { ADMIN_CONFIG: 'admin_config', EMAIL_LOGS: 'email_logs' } }) }));
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  const get = async (q = '', token = 'ADMIN') => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/admin/api/email/logs${q}`, { headers: token ? { authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(10_000) });
    return { status: r.status, cache: r.headers.get('cache-control'), text: await r.text() };
  };
  try { await fn(get, asked); } finally { srv.close(); }
}

test('화면이 쓰는 5칸만 — 주소·오류 글·그 밖의 칸은 나가지 않는다', async () => {
  await withLogs({ docs: [STORED] }, async (get) => {
    const r = await get('?limit=20');
    assert.equal(r.status, 200);
    assert.equal(r.cache, 'no-store');
    assert.deepEqual(JSON.parse(r.text), { logs: [ROW] });
    assert.doesNotMatch(r.text, /@|mailbox|results|error|note/);
  });
});

test('칸이 비었거나 모양이 다르면 null — 객체가 그대로 실리지 않는다', async () => {
  await withLogs({ docs: [{ date: '2026-12-14', subject: { to: 'a@ex.com' }, totalRecipients: '3', sentAt: undefined }] }, async (get) => {
    assert.deepEqual(JSON.parse((await get()).text).logs, [{ date: '2026-12-14', subject: null, totalRecipients: null, successCount: null, sentAt: null }]);
  });
});

test('0건과 실패가 구별되고, 실패 원인은 응답에 없고 기록에는 가려서 남는다', async (t) => {
  await withLogs({ docs: [] }, async (get) => assert.deepEqual(JSON.parse((await get()).text), { logs: [] }));
  const written = [];
  t.mock.method(console, 'error', (...a) => written.push(a.join(' ')));
  await withLogs({ fail: new Error('denied for reader@ex.com key=abcdef123 ?key=abcdef123') }, async (get) => {
    const r = await get();
    assert.equal(r.status, 200);
    assert.equal(r.cache, 'no-store');
    assert.deepEqual(JSON.parse(r.text), { logs: [], unavailable: true });
  });
  const line = written.find((l) => l.includes('[Admin EmailLogs]'));
  assert.ok(line.includes('denied for'));
  assert.doesNotMatch(line, /reader@ex\.com|\?key=abcdef123/);
});

test('limit 은 정수 1~100 만, 그 밖은 20', async () => {
  await withLogs({ docs: [] }, async (get, asked) => {
    for (const q of ['?limit=20', '?limit=1', '?limit=100', '', '?limit=0', '?limit=101', '?limit=-5', '?limit=5abc', '?limit=1e2', '?limit=2.5', '?limit=', '?limit=5&limit=9', '?limit[a]=5']) await get(q);
    assert.deepEqual(asked.map((a) => a[2]), [20, 1, 100, ...Array(10).fill(20)]);
    assert.ok(asked.every((a) => a[0] === 'sentAt' && a[1] === 'desc'));
  });
});

test('로그인하지 않으면 401 이고 조회도 하지 않는다', async () => {
  await withLogs({ docs: [STORED] }, async (get, asked) => {
    for (const tok of [null, 'NOPE']) assert.equal((await get('', tok)).status, 401);
    assert.equal(asked.length, 0);
  });
});

test('화면 — 실패면 "불러오지 못했습니다", 0건이면 "발송 이력이 없습니다"', () => {
  const src = fs.readFileSync(new URL('../src/pages/AdminDashboard.jsx', import.meta.url), 'utf8');
  assert.ok(src.includes("mark('mail', !data.unavailable)"));
  assert.match(src, /got\.mail === false && \(\s*<EmptyRow[^>]*lead="발송 이력을 불러오지 못했습니다\."/);
  assert.match(src, /got\.mail && emailLogs\.length === 0 && \(\s*<EmptyRow[^>]*lead="발송 이력이 없습니다/);
});
