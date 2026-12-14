/* 담당별 토큰 사용량 — 집계·검사·올리기 CLI, 조회 API, 화면 계산. 기록은 모두 지어낸 것이고 임시 폴더에만 만든다. */
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { runCli, collect, weigh, parseArgs, push } from './token-usage.mjs';
import { checkDay, checkDays, shrank, FIELDS, USAGE_ROLES, TokenUsageError } from '../token-usage-store.mjs';
import { createTokenUsageRouter } from '../token-usage-api.mjs';
import { createAdminAuth, emailToKey } from '../admin-authz.mjs';
import { usageView, missingNote, usageRange, lastLabel, million, pctLabel, niceScale } from '../src/components/admin/tokenUsageModel.mjs';

const NOW = new Date('2026-12-13T12:00:00.000Z');
const MARK = 'SECRET-MARK-비밀글';
const SID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DIR = 'fake-project-folder';
const msg = (id, at, t, model = 'claude-opus-5-5') => JSON.stringify({
  type: 'assistant', timestamp: at, sessionId: 'sess-id-should-not-leak',
  message: { id, model, content: [{ type: 'text', text: MARK }], usage: { input_tokens: t[0], cache_creation_input_tokens: t[1] + t[2], cache_creation: { ephemeral_5m_input_tokens: t[1], ephemeral_1h_input_tokens: t[2] }, cache_read_input_tokens: t[3], output_tokens: t[4] } },
});
const name = (n) => JSON.stringify({ type: 'agent-name', agentName: n });

/** 지어낸 홈 폴더. files = { '세션 번호' 또는 '세션 번호/에이전트': [줄…] } */
function fakeHome(files, { folders = [DIR], mode = 0o600 } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tu-'));
  const proj = path.join(home, '.claude', 'projects', DIR); fs.mkdirSync(proj, { recursive: true });
  for (const [k, ls] of Object.entries(files)) {
    const [s, a] = k.split('/');
    const f = a ? path.join(proj, SID(s), 'subagents', `${a}.jsonl`) : path.join(proj, `${SID(s)}.jsonl`);
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ls.join('\n'));
  }
  const ops = path.join(home, 'PriSincera-ops', 'token_usage'); fs.mkdirSync(ops, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(ops, 'config.json'), JSON.stringify({ folders }), { mode });
  return { home, proj, ops, rm: () => fs.rmSync(home, { recursive: true, force: true }) };
}
const run = (h) => collect({ base: path.join(h.home, '.claude', 'projects'), folders: [DIR], now: NOW });
const role = (r, date, who) => r.days.find((d) => d.date === date)?.roles[who];

function fakeDb(seed = {}) {
  const docs = new Map(Object.entries(seed)); const writes = [];
  const q = (o = {}) => ({
    where: (f, op, v) => q({ ...o, w: [...(o.w || []), [op, v]] }), orderBy: (_f, dir = 'asc') => q({ ...o, dir }), limit: (n) => q({ ...o, n }), select: () => q(o),
    get: async () => {
      let r = [...docs].filter(([k]) => (o.w || []).every(([op, v]) => (op === '>=' ? k >= v : k <= v))).sort(([a], [b]) => (a < b ? -1 : 1));
      if (o.dir === 'desc') r.reverse();
      return { docs: r.slice(0, o.n).map(([, d]) => ({ data: () => structuredClone(d) })) };
    },
  });
  return {
    docs, writes, collection: () => ({ ...q(), doc: (id) => ({ id }) }),
    runTransaction: async (fn) => {
      const w = [];
      const r = await fn({ get: async (ref) => ({ exists: docs.has(ref.id), data: () => structuredClone(docs.get(ref.id)) }), set: (ref, d) => w.push([ref.id, d]) });
      for (const [k, d] of w) { docs.set(k, structuredClone(d)); writes.push(k); }
      return r;
    },
  };
}
const v = (n) => Object.fromEntries(FIELDS.map((k) => [k, n]));
const day = (date, n, who = 'Service Operator', updatedAt = '2026-12-13T12:00:00.000Z') => ({ date, updatedAt, roles: { [who]: v(n) } });

test('집계 — 중복 id 는 출력이 큰 줄 하나, 하위 에이전트는 부모 담당에, 목록 밖 이름은 기타', async () => {
  const h = fakeHome({
    1: [name('www-00'), msg('a', '2026-12-13T01:00:00Z', [10, 0, 0, 0, 1]), msg('a', '2026-12-13T01:00:01Z', [10, 4, 2, 100, 7]), name('Service Operator')],
    '1/agent-x': [name('Product Director'), msg('b', '2026-12-13T02:00:00Z', [1, 0, 0, 0, 1])],
    2: [name(MARK), msg('c', '2026-12-13T02:00:00Z', [3, 0, 0, 0, 0])],
  });
  try {
    const r = await run(h);
    assert.deepEqual(role(r, '2026-12-13', 'Service Operator'), { input: 11, cacheWrite5m: 4, cacheWrite1h: 2, cacheRead: 100, output: 8, weighted: 65 });   // 10+5+4+5+35 + 1+5
    assert.deepEqual(Object.keys(r.days[0].roles), ['Service Operator', '기타']);
    assert.equal(role(r, '2026-12-13', '기타').input, 3);
  } finally { h.rm(); }
});

test('집계 — 한국 시각 자정으로 날짜를 나누고, 시작일 전·지금보다 뒤·전부 0인 줄은 뺀다', async () => {
  const h = fakeHome({ 1: [
    msg('a', '2026-12-11T14:59:59Z', [1, 0, 0, 0, 0]), msg('b', '2026-12-11T15:00:00Z', [2, 0, 0, 0, 0]),
    msg('c', '2026-12-04T14:59:59Z', [9, 0, 0, 0, 0], 'old-model'), msg('d', '2026-12-13T12:00:01Z', [9, 0, 0, 0, 0]),
    msg('e', '2026-12-12T01:00:00Z', [0, 0, 0, 0, 0], '<synthetic>'), name('Content Marketer'),
  ] });
  try {
    const r = await run(h);
    assert.deepEqual(r.days.map((d) => [d.date, d.roles['Content Marketer'].input]), [['2026-12-11', 1], ['2026-12-12', 2]]);
  } finally { h.rm(); }
});

test('깨진 줄의 글이 출력·결과 파일·저장값 어디에도 없다', async () => {
  const h = fakeHome({ 1: [name('Service Operator'), `{"type":"assistant","usage":1,"text":"${MARK}`, `${MARK} "usage"`, msg('a', '2026-12-13T01:00:00Z', [5, 0, 0, 0, 0]), msg('bad', `${MARK}`, [1, 0, 0, 0, 0])] });
  const out = []; const db = fakeDb();
  try {
    const opt = { home: h.home, out: (s) => out.push(s), now: NOW, getDb: async () => db };
    const r = await runCli(['collect'], opt);
    assert.equal(r.stats.broken, 3);
    await runCli(['push'], opt);
    const file = path.join(h.ops, 'usage.json');
    const all = [out.join('\n'), fs.readFileSync(file, 'utf8'), JSON.stringify([...db.docs])].join('\n');
    for (const s of [MARK, 'sess-id', SID(1), DIR, h.home, '"a"']) assert.ok(!all.includes(s), s);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(Object.keys(db.docs.get('2026-12-13')).sort(), ['date', 'roles', 'updatedAt']);
  } finally { h.rm(); }
});

test('환산 — 모델별 요금, Haiku 5.5 는 캐시를 합친 입력이 10만을 넘으면 5배 요금', () => {
  assert.equal(weigh('claude-opus-5-5', [1, 1, 1, 1, 1]), (4 + 5 + 8 + 0.2 + 20) / 4);
  assert.equal(weigh('claude-haiku-5-5', [100_000, 0, 0, 0, 0]), 2500);
  assert.equal(weigh('claude-haiku-5-5', [1, 0, 0, 100_000, 0]), (0.5 + 5000) / 4);
  for (const m of ['nope', 'constructor', '__proto__']) assert.equal(weigh(m, [1, 1, 1, 1, 1]), null);
});

test('모르는 모델이면 멈춘다 — 이름은 안전한 모양일 때만, 아니면 건수만. 결과 파일도 만들지 않는다', async () => {
  const h = fakeHome({ 1: [msg('a', '2026-12-13T01:00:00Z', [1, 0, 0, 0, 0], 'new-model-9'), msg('b', '2026-12-13T01:00:00Z', [1, 0, 0, 0, 0], `모델 ${MARK}`)] });
  try {
    await assert.rejects(runCli(['collect'], { home: h.home, out: () => {}, now: NOW }), (e) => e instanceof TokenUsageError && /new-model-9 1건/.test(e.message) && /적을 수 없는 모델 1건/.test(e.message) && !e.message.includes(MARK));
    assert.ok(!fs.existsSync(path.join(h.ops, 'usage.json')));
  } finally { h.rm(); }
});

test('폴더 — 이름 검사, 설정 권한, 심볼릭 링크(폴더·세션 파일·세션 폴더·subagents·그 안의 파일) 거절', async () => {
  for (const bad of ['..', '*', 'a/b', '', '/etc', 'a b']) {
    const h = fakeHome({ 1: [msg('a', '2026-12-13T01:00:00Z', [1, 0, 0, 0, 0])] }, { folders: [bad] });
    try { await assert.rejects(runCli(['collect'], { home: h.home, out: () => {}, now: NOW }), /폴더 이름/); } finally { h.rm(); }
  }
  const open = fakeHome({}, { mode: 0o644 });
  try { await assert.rejects(runCli(['collect'], { home: open.home, out: () => {}, now: NOW }), /권한이 600/); } finally { open.rm(); }

  const links = {
    폴더: (h) => { fs.renameSync(h.proj, `${h.proj}-real`); fs.symlinkSync(`${h.proj}-real`, h.proj); },
    세션파일: (h) => fs.symlinkSync(path.join(h.proj, `${SID(1)}.jsonl`), path.join(h.proj, `${SID(9)}.jsonl`)),
    세션폴더: (h) => fs.symlinkSync(os.tmpdir(), path.join(h.proj, SID(8))),
    subagents: (h) => { fs.mkdirSync(path.join(h.proj, SID(7))); fs.symlinkSync(os.tmpdir(), path.join(h.proj, SID(7), 'subagents')); },
    에이전트파일: (h) => { const d = path.join(h.proj, SID(7), 'subagents'); fs.mkdirSync(d, { recursive: true }); fs.symlinkSync(path.join(h.proj, `${SID(1)}.jsonl`), path.join(d, 'agent-a.jsonl')); },
  };
  for (const [k, make] of Object.entries(links)) {
    const h = fakeHome({ 1: [msg('a', '2026-12-13T01:00:00Z', [1, 0, 0, 0, 0])] });
    try { make(h); await assert.rejects(run(h), (e) => e instanceof TokenUsageError && /심볼릭 링크/.test(e.message), k); } finally { h.rm(); }
  }
});

test('정해진 폴더 밖과 다른 하위 폴더는 읽지 않는다', async () => {
  const h = fakeHome({ 1: [name('Service Operator'), msg('a', '2026-12-13T01:00:00Z', [1, 0, 0, 0, 0])] });
  try {
    const x = msg('z', '2026-12-13T01:00:00Z', [1000, 0, 0, 0, 0]);
    for (const p of [path.join(h.home, '.claude', 'projects', 'other'), path.join(h.proj, 'memory'), path.join(h.proj, SID(1), 'tool-results')]) { fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, `${SID(3)}.jsonl`), x); }
    fs.writeFileSync(path.join(h.proj, 'notes.jsonl'), x);
    const r = await run(h);
    assert.equal(r.stats.files, 1); assert.equal(role(r, '2026-12-13', 'Service Operator').input, 1);
  } finally { h.rm(); }
});

test('올리기 전 검사 — 모르는 항목·역할·음수·소수·범위 밖 날짜·같은 날짜 둘이면 전체를 멈춘다', async () => {
  const ok = day('2026-12-13', 1);
  assert.equal(checkDay(ok, '2026-12-13'), ok);
  const bad = [
    { ...ok, sessionId: 'x' }, { ...ok, date: '2026-12-32' }, { ...ok, date: '2026-12-04' }, { ...ok, date: '2026-12-14' }, { ...ok, updatedAt: '어제' }, { ...ok, roles: {} }, { ...ok, roles: [] },
    { ...ok, roles: { 'www-14': v(1) } }, { ...ok, roles: { 기타: { ...v(1), model: 1 } } }, { ...ok, roles: { 기타: { ...v(1), input: -1 } } }, { ...ok, roles: { 기타: { ...v(1), output: 1.5 } } },
    { ...ok, roles: { 기타: { ...v(1), output: '1' } } }, { ...ok, roles: { 기타: { input: 1 } } },
  ];
  for (const b of bad) {
    const db = fakeDb();
    await assert.rejects(push({ db, days: [day('2026-12-12', 1), b], now: NOW, backup: async () => {} }), TokenUsageError);
    assert.equal(db.writes.length, 0);
  }
  assert.throws(() => checkDays([ok, ok], '2026-12-13'), /두 번/); assert.throws(() => checkDays([], '2026-12-13'), /없습니다/);
});

test('push 는 결과 파일을 다시 검사하고, 통과하기 전에는 DB 를 열지 않는다', async () => {
  const h = fakeHome({}); let opened = 0;
  try {
    fs.writeFileSync(path.join(h.ops, 'usage.json'), JSON.stringify([{ ...day('2026-12-13', 1), path: '/x' }]), { mode: 0o600 });
    await assert.rejects(runCli(['push'], { home: h.home, out: () => {}, now: NOW, getDb: async () => { opened++; return fakeDb(); } }), TokenUsageError);
    fs.writeFileSync(path.join(h.ops, 'usage.json'), `{${MARK}`);
    await assert.rejects(runCli(['push'], { home: h.home, out: () => {}, now: NOW, getDb: async () => { opened++; return fakeDb(); } }), (e) => !e.message.includes(MARK));
    assert.equal(opened, 0);
  } finally { h.rm(); }
});

test('저장 — 줄어든 날짜는 남기고, 이름이 기타에서 역할로 바뀌어도 두 번 세지 않는다', async () => {
  const old = '2026-12-12T12:00:00.000Z';
  const db = fakeDb({ '2026-12-10': day('2026-12-10', 9, 'Service Operator', old), '2026-12-11': day('2026-12-11', 5, '기타', old), '2026-12-12': day('2026-12-12', 3, 'Service Operator', old) });
  const r = await push({ db, now: NOW, backup: async () => { throw new Error('보관하면 안 된다'); }, days: [day('2026-12-10', 8), day('2026-12-11', 5, 'Content Marketer'), day('2026-12-12', 3), day('2026-12-13', 1)] });
  assert.deepEqual(r, { saved: ['2026-12-11', '2026-12-13'], same: ['2026-12-12'], kept: ['2026-12-10'] });
  assert.equal(db.docs.get('2026-12-10').roles['Service Operator'].input, 9);
  assert.deepEqual(Object.keys(db.docs.get('2026-12-11').roles), ['Content Marketer']);
  /* 종류 하나만 줄어도 줄어든 것으로 본다. 환산은 요금표가 바뀔 수 있어 비교하지 않는다 */
  const a = day('2026-12-13', 5), b = structuredClone(a); b.roles['Service Operator'].cacheRead = 4; b.roles['Service Operator'].output = 99;
  assert.equal(shrank(b, a), true);
  const c = structuredClone(a); c.roles['Service Operator'].weighted = 1; assert.equal(shrank(c, a), false);
  /* 다시 올리면 마지막 날짜만 집계 시각을 새로 적는다 */
  const again = await push({ db, now: NOW, backup: async () => {}, days: [day('2026-12-12', 3), day('2026-12-13', 1)] });
  assert.deepEqual(again, { saved: ['2026-12-13'], same: ['2026-12-12'], kept: [] });
  await assert.rejects(push({ db, now: NOW, backup: async () => {}, days: [day('2026-12-13', 9, 'Service Operator', old)] }), /더 나중에/);
});

test('--replace — 이유가 있어야 하고, 그 날짜만 바꾸며, 옛 값을 600 파일로 먼저 남긴다', async () => {
  for (const a of [['push', '--replace', '2026-12-10'], ['push', '--reason', 'x'], ['push', '--replace', 'x', '--reason', 'y'], ['push', '--all', '1'], ['collect', '--replace', '2026-12-10'], []]) assert.throws(() => parseArgs(a), TokenUsageError, a.join(' '));
  const h = fakeHome({}); const old = '2026-12-12T12:00:00.000Z', out = [];
  const db = fakeDb({ '2026-12-10': day('2026-12-10', 9, 'Service Operator', old) });
  try {
    fs.writeFileSync(path.join(h.ops, 'usage.json'), JSON.stringify([day('2026-12-10', 2), day('2026-12-13', 1)]), { mode: 0o600 });
    const r = await runCli(['push', '--replace', '2026-12-10', '--reason', '계산 오류'], { home: h.home, out: (s) => out.push(s), now: NOW, getDb: async () => db });
    assert.deepEqual([r.saved, db.writes], [['2026-12-10'], ['2026-12-10']]);
    const f = fs.readdirSync(h.ops).filter((x) => x.startsWith('replaced_2026-12-10_'));
    assert.equal(f.length, 1);
    assert.equal(fs.statSync(path.join(h.ops, f[0])).mode & 0o777, 0o600);
    assert.equal(JSON.parse(fs.readFileSync(path.join(h.ops, f[0]), 'utf8')).roles['Service Operator'].input, 9);
    assert.ok(out.some((l) => /작업 일지/.test(l)));
  } finally { h.rm(); }
  const db2 = fakeDb({ '2026-12-10': day('2026-12-10', 9, 'Service Operator', old) });
  await assert.rejects(push({ db: db2, days: [day('2026-12-10', 2)], replace: '2026-12-10', now: NOW, backup: async () => { throw new Error('디스크'); } }), /디스크/);
  assert.equal(db2.writes.length, 0);
});

test('API — 로그인 없음 401, 관리자 아님 403, 관리자 200(환산만·no-store), 기간 검사', async () => {
  const toks = { ADMIN: 'ops@ex.com', PLAIN: 'p@ex.com' };
  const adminDb = { collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({ admins: { [emailToKey('ops@ex.com')]: { email: 'ops@ex.com', role: 'admin' } }, adminEmails: ['ops@ex.com'] }) }) }) }) };
  const auth = { verifyIdToken: async (t) => { if (!toks[t]) throw new Error('bad'); return { uid: t, email: toks[t], email_verified: true }; } };
  const db = fakeDb({ '2026-12-12': day('2026-12-12', 7), '2026-12-13': { ...day('2026-12-13', 8), note: MARK } });
  const app = express();
  app.use(createAdminAuth({ loadFirestore: async () => ({ db: adminDb, auth, COLLECTIONS: { ADMIN_CONFIG: 'c' } }) }).requireAdmin);
  app.use('/token-usage', createTokenUsageRouter({ getDb: async () => db }));
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  const call = async (qs, t) => { const r = await fetch(`http://127.0.0.1:${srv.address().port}/token-usage${qs}`, { headers: t ? { authorization: `Bearer ${t}` } : {}, signal: AbortSignal.timeout(10_000) }); return { status: r.status, cache: r.headers.get('cache-control'), body: await r.json() }; };
  const q = '?from=2026-12-13&to=2026-12-13';
  try {
    assert.equal((await call(q)).status, 401); assert.equal((await call(q, 'NOPE')).status, 401); assert.equal((await call(q, 'PLAIN')).status, 403);
    const ok = await call(q, 'ADMIN');
    assert.equal(ok.status, 200); assert.equal(ok.cache, 'no-store');
    assert.deepEqual(ok.body, { from: '2026-12-13', to: '2026-12-13', lastAt: '2026-12-13T12:00:00.000Z', days: [{ date: '2026-12-13', roles: { 'Service Operator': 8 } }] });
    assert.deepEqual((await call('?from=2026-11-01&to=2026-11-02', 'ADMIN')).body.days, []);
    for (const bad of ['', '?from=2026-12-13', '?from=x&to=y', '?from=2026-12-13&to=2026-12-12', '?from=2026-09-01&to=2026-12-13', '?from=2026-12-13&from=2026-12-12&to=2026-12-13']) assert.equal((await call(bad, 'ADMIN')).status, 400, bad);
  } finally { srv.close(); }
  const r = createTokenUsageRouter({ getDb: async () => db });
  assert.deepEqual(r.stack.flatMap((l) => Object.keys(l.route.methods)), ['get']);   // 쓰는 API 는 없다
});

test('API — 열람 역할이 아니면 403(DB 도 열지 않는다), 조회 실패는 가린 글만 기록에 남긴다', async (t) => {
  let opened = 0;
  const app = express();
  app.use((req, _res, next) => { req.adminRole = req.get('x-role') || undefined; next(); });   // 로그인 확인을 지난 뒤의 상태
  app.use('/token-usage', createTokenUsageRouter({ getDb: async () => { opened++; throw new Error('거절 reader@ex.com at /app/pipeline/src/lib/firestore.mjs'); } }));
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  const call = async (role) => { const r = await fetch(`http://127.0.0.1:${srv.address().port}/token-usage?from=2026-12-13&to=2026-12-13`, { headers: role ? { 'x-role': role } : {}, signal: AbortSignal.timeout(10_000) }); return { status: r.status, cache: r.headers.get('cache-control'), body: await r.json() }; };
  const log = t.mock.method(console, 'error', () => {});
  try {
    for (const role of [null, 'viewer', 'editor', 'ADMIN', 'super-admin']) {
      const r = await call(role);
      assert.equal(r.status, 403, String(role)); assert.equal(r.cache, 'no-store'); assert.deepEqual(Object.keys(r.body), ['error']);
    }
    assert.equal(opened, 0);
    for (const role of ['admin', 'super_admin']) { const r = await call(role); assert.equal(r.status, 500); assert.deepEqual(r.body, { error: '사용량을 불러오지 못했습니다' }); }
    assert.equal(opened, 2);
    const said = log.mock.calls.flatMap((c) => c.arguments).join(' ');
    assert.match(said, /\[token-usage\] 거절 \[가림\]/); assert.doesNotMatch(said, /reader|ex\.com|\/app|firestore\.mjs/);
  } finally { srv.close(); }
});

test('보안 규칙 — token_usage_daily 는 클라이언트가 직접 읽고 쓰지 못한다', () => {
  const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/token_usage_daily\/\{date\} \{ allow read, write: if false; \}/);
  assert.equal((rules.match(/token_usage_daily/g) || []).length, 1);
});

test('화면 계산 — 담당 묶음, 최근 7일 점유율, 빠진 날은 0과 다르게, 갱신 멈춤', () => {
  assert.equal(usageView({ days: [] }, NOW), null); assert.equal(usageView(null, NOW), null);
  const w = usageView({ days: [
    { date: '2026-12-05', roles: { 'Product Director': 90e6 } }, { date: '2026-12-11', roles: { 'Application Developer': 1e6, 'Application Developer 2': 2e6 } },
    { date: '2026-12-13', roles: { 'Product Director': 5e6, 기타: 0.5e6, 'Service Operator': 1.5e6 } },
  ] }, NOW);
  assert.equal(w.days.length, 9); assert.equal(w.days[1].missing, true); assert.equal(w.days[6].by.ad, 3e6);
  assert.equal(w.etcLabel, '그 외 1명과 기타');
  assert.equal(missingNote(w.days), ' –는 집계가 없는 날입니다.');
  const full = usageView({ days: ['2026-12-11', '2026-12-12', '2026-12-13'].map((date) => ({ date, roles: { 'Product Director': 1e6 } })) }, NOW);
  assert.equal(missingNote(full.days), '');   // 빠진 날이 없으면 붙이지 않는다
  assert.deepEqual(w.share.map((r) => [r.role, r.group, pctLabel(r.pct)]), [['Product Director', 'pd', '50.0%'], ['Application Developer 2', 'ad', '20.0%'], ['Service Operator', 'etc', '15.0%'], ['Application Developer', 'ad', '10.0%'], ['기타', 'etc', '5.0%']]);
  assert.deepEqual(niceScale(74).ticks, [0, 20, 40, 60, 80]); assert.deepEqual(niceScale(0.3).ticks, [0, 0.1, 0.2, 0.3]);
  assert.deepEqual([million(0), million(1e3), million(9.94e6), million(53.4e6)], ['0', '<0.1', '9.9', '53']);
  assert.deepEqual(usageRange(new Date('2026-12-13T15:30:00Z')), { from: '2026-12-01', to: '2026-12-14' });
  assert.deepEqual(lastLabel('2026-12-13T12:35:00Z', new Date('2026-12-15T00:35:00Z')), { text: '마지막 집계 12/13 21:35', stale: false });
  assert.equal(lastLabel('2026-12-13T12:35:00Z', new Date('2026-12-15T00:36:00Z')).stale, true);
  assert.equal(lastLabel('').text, '마지막 집계 없음');
});

test('담당 이름은 작업 일지의 역할 이름과 같다', () => { assert.equal(USAGE_ROLES.length, 11); assert.equal(USAGE_ROLES.at(-1), '기타'); });
