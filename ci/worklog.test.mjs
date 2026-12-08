// 작업 일지 — 모델·저장소·API·CLI 검증 (가짜 Firestore, 실제 express 라우터)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  validateNew, validateNote, validatePatch, canTransition, monthRange, matchDeploy, scrub, TRANSITIONS, STATUSES,
} from '../src/data/worklogModel.mjs';
import { createWorklogRouter } from '../worklog-api.mjs';
import { runCli, parseArgs } from './worklog.mjs';

// ── 가짜 Firestore (이 테스트가 쓰는 만큼만) ──
function fakeDb() {
  const cols = new Map(); let seq = 0;
  const col = (n) => { if (!cols.has(n)) cols.set(n, new Map()); return cols.get(n); };
  const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const applyUpdate = (cur, upd) => {
    const next = structuredClone(cur);
    for (const [k, v] of Object.entries(upd)) {
      const parts = k.split('.'); let o = next;
      for (const p of parts.slice(0, -1)) { o[p] = o[p] && typeof o[p] === 'object' ? o[p] : {}; o = o[p]; }
      o[parts.at(-1)] = structuredClone(v);
    }
    return next;
  };
  const docRef = (n, id) => ({
    id,
    get: async () => { const d = col(n).get(id); return { id, exists: !!d, data: () => structuredClone(d) }; },
    update: async (u) => { if (!col(n).has(id)) throw new Error('NOT_FOUND'); col(n).set(id, applyUpdate(col(n).get(id), u)); },
  });
  const query = (n, filters = []) => ({
    where: (f, op, v) => query(n, [...filters, [f, op, v]]),
    get: async () => ({
      docs: [...col(n).entries()]
        .filter(([, d]) => filters.every(([f, op, v]) => {
          const x = get(d, f);
          return op === '==' ? x === v : op === '>=' ? x >= v : op === '<=' ? x <= v : false;
        }))
        .map(([id, d]) => ({ id, data: () => structuredClone(d) })),
    }),
  });
  return {
    _cols: cols,
    collection: (n) => ({
      ...query(n),
      doc: (id) => docRef(n, id),
      add: async (d) => { const id = `id${++seq}`; col(n).set(id, structuredClone(d)); return { id }; },
    }),
    runTransaction: async (fn) => {
      const writes = [];
      const r = await fn({ get: (ref) => ref.get(), update: (ref, u) => writes.push([ref, u]) });
      for (const [ref, u] of writes) await ref.update(u);
      return r;
    },
  };
}

const base = { date: '2026-12-08', title: '묶음 배포', kind: 'feature', product: 'site', grade: 'P2', owner: 'www-14' };

// ── 모델 ──
test('등록 검증 — 필수값·enum·화면 URL 도메인', () => {
  const v = validateNew({ ...base, screens: [{ label: '홈', url: 'https://www.prisincera.com/' }], extra: 'x' });
  assert.equal(v.status, 'planned'); assert.equal(v.extra, undefined);
  assert.equal(validateNew({ ...base, kind: 'ops' }).kind, 'ops');   // 아침 점검 등 운영 항목(시안 v2 「운영」)
  assert.throws(() => validateNew({ ...base, kind: 'chore' }), /kind/);
  assert.throws(() => validateNew({ ...base, date: '2026-13-01' }), /date/);
  assert.throws(() => validateNew({ ...base, status: 'owner_confirmed' }), /status/);
  assert.throws(() => validateNew({ ...base, screens: [{ label: 'x', url: 'https://evil.example/' }] }), /허용/);
  assert.throws(() => validateNew({ ...base, screens: [{ label: 'x', url: 'javascript:alert(1)' }] }));
  assert.throws(() => validateNew({ ...base, title: 'x'.repeat(121) }), /title/);
});

test('전이표 — 오너 확인은 PATCH 로 불가, 건너뛰기 불가', () => {
  for (const s of STATUSES) for (const t of TRANSITIONS[s] || []) assert.ok(STATUSES.includes(t));
  assert.ok(!Object.values(TRANSITIONS).flat().includes('owner_confirmed'));
  assert.ok(canTransition('deployed', 'qc_passed'));
  assert.ok(!canTransition('planned', 'qc_passed'));
  assert.throws(() => validatePatch({ status: 'owner_confirmed' }, { status: 'qc_passed' }), (e) => e.status === 403);
  assert.throws(() => validatePatch({ status: 'qc_passed' }, { status: 'planned' }), (e) => e.status === 409);
  assert.throws(() => validatePatch({ deleted: false }, { status: 'planned' }));
  assert.throws(() => validatePatch({}, { status: 'planned' }), /바꿀/);
});

test('월 범위·배포 매칭·토큰 지우기', () => {
  assert.deepEqual(monthRange('2026-02'), { start: '2026-02-01', end: '2026-02-28' });
  assert.throws(() => monthRange('2026-2'));
  const items = [
    { id: 'a', status: 'planned', links: { mergeSha: 'ab4235d' } },
    { id: 'b', status: 'in_progress', links: { branch: 'feat/x' } },
    { id: 'c', status: 'qc_passed', links: { mergeSha: 'ab4235d' } },   // 이미 지난 단계 — 건드리지 않음
    { id: 'd', status: 'planned', deleted: true, links: { mergeSha: 'ab4235d' } },
  ];
  assert.deepEqual(matchDeploy(items, { sha: 'ab4235dffff', commits: [{ sha: '1111111', msg: 'merge: x (feat/x)' }] }), ['a', 'b']);
  assert.equal(scrub('token ghp_ABCDEFGHIJKLMNOP1234 leaked'), 'token [redacted] leaked');
});

// ── API (실제 express 라우터 + 가짜 인증) ──
async function withApi(role, fn, db = fakeDb()) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.adminUser = { email: `${role}@test` }; req.adminRole = role; next(); });
  app.use('/worklog', createWorklogRouter({ getDb: async () => db }));
  const srv = app.listen(0); const port = srv.address().port;
  const call = async (method, path, body) => {
    const r = await fetch(`http://127.0.0.1:${port}/worklog${path}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  try { return await fn(call, db); } finally { srv.close(); }
}

test('API — 등록 → 전이 → QC 통과 → 오너 pass, history 기록', async () => {
  await withApi('super_admin', async (call) => {
    const c = await call('POST', '/', { ...base, branch: 'feat/x' });
    assert.equal(c.status, 201); const id = c.body.id;
    assert.equal((await call('POST', `/${id}/owner-qa`, { state: 'pass' })).status, 409); // QC 전에는 불가
    assert.equal((await call('PATCH', `/${id}`, { status: 'qc_passed' })).status, 409);    // 건너뛰기 불가
    assert.equal((await call('PATCH', `/${id}`, { status: 'deployed', mergeSha: 'ab4235d', revision: 'prisincera-web-00985-cf7' })).status, 200);
    assert.equal((await call('PATCH', `/${id}`, { status: 'qc_passed' })).status, 200);
    const list = await call('GET', '/?month=2026-12');
    assert.equal(list.body.qaPending.length, 1);
    const ok = await call('POST', `/${id}/owner-qa`, { state: 'pass', note: '확인' });
    assert.equal(ok.status, 200); assert.equal(ok.body.status, 'owner_confirmed');
    const after = await call('GET', '/?month=2026-12');
    const it = after.body.items[0];
    assert.deepEqual(it.history.map((h) => h.to), ['planned', 'deployed', 'qc_passed', 'owner_confirmed']);
    assert.equal(it.links.revision, 'prisincera-web-00985-cf7');
    assert.equal(after.body.qaPending.length, 0);
  });
});

test('API — 오너 이슈는 상태를 두고 표시만, 일반 admin 은 오너 버튼 불가', async () => {
  const db = fakeDb();
  let id;
  await withApi('super_admin', async (call) => {
    id = (await call('POST', '/', { ...base, status: 'in_progress' })).body.id;
    await call('PATCH', `/${id}`, { status: 'deployed' });
    await call('PATCH', `/${id}`, { status: 'qc_passed' });
  }, db);
  await withApi('admin', async (call) => {
    const r = await call('POST', `/${id}/owner-qa`, { state: 'pass' });
    assert.equal(r.status, 403);
    assert.equal((await call('PATCH', `/${id}`, { status: 'owner_confirmed' })).status, 403);
  }, db);
  await withApi('super_admin', async (call) => {
    const r = await call('POST', `/${id}/owner-qa`, { state: 'issue', note: '모바일에서 깨짐' });
    assert.equal(r.body.status, 'qc_passed');
    const l = await call('GET', '/?month=2026-12');
    assert.equal(l.body.qaPending[0].ownerQa.state, 'issue');
    assert.equal((await call('POST', `/${id}/owner-qa`, { state: 'maybe' })).status, 400);
  }, db);
});

test('API — 잘못된 입력은 4xx, 소프트 삭제 뒤 조회에서 빠짐, 없는 id 404', async () => {
  await withApi('admin', async (call) => {
    assert.equal((await call('POST', '/', { ...base, grade: 'P9' })).status, 400);
    assert.equal((await call('GET', '/?month=12-2026')).status, 400);
    assert.equal((await call('PATCH', '/nope', { title: 'x' })).status, 404);
    const id = (await call('POST', '/', base)).body.id;
    assert.equal((await call('PATCH', `/${id}`, { deleted: true })).status, 200);
    assert.equal((await call('GET', '/?month=2026-12')).body.items.length, 0);
    assert.equal((await call('PATCH', `/${id}`, { title: 'x' })).status, 404);
  });
});

test('API — 저장소 오류는 500 으로 감추고 토큰 모양은 로그에 남기지 않는다', async () => {
  const boom = { collection: () => { throw new Error('backend down ghp_SECRETTOKEN123456789'); } };
  const logs = []; const orig = console.error; console.error = (...a) => logs.push(a.join(' '));
  try {
    await withApi('admin', async (call) => {
      const r = await call('GET', '/?month=2026-12');
      assert.equal(r.status, 500);
      assert.ok(!JSON.stringify(r.body).includes('ghp_'));
    }, boom);
  } finally { console.error = orig; }
  assert.ok(logs.length && logs.every((l) => !l.includes('ghp_SECRET')));
});

// ── CLI ──
test('CLI — add·status·list 가 같은 규칙으로 동작', async () => {
  const db = fakeDb(); const out = [];
  const it = await runCli(['add', '--date', '2026-12-08', '--title', '작업 일지 MVP', '--kind', 'feature', '--product', 'admin',
    '--grade', 'P1', '--owner', 'www-14', '--slot', '11:00', '--branch', 'feat/worklog-api',
    '--screen', '작업 일지|https://www.prisincera.com/admin'], { db, out: (s) => out.push(s), by: 'cli:test' });
  assert.equal(it.screens[0].label, '작업 일지');
  await runCli(['status', it.id, 'deployed', '--sha', 'abc1234', '--revision', 'prisincera-web-00990-abc', '--deployed-at', '2026-12-08T11:02:00+09:00'], { db, out: (s) => out.push(s) });
  await assert.rejects(runCli(['status', it.id, 'owner_confirmed'], { db, out: () => {} }), /오너/);
  await runCli(['status', it.id, 'qc_passed'], { db, out: (s) => out.push(s) });
  const r = await runCli(['list', '--month', '2026-12', '--qa'], { db, out: (s) => out.push(s) });
  assert.equal(r.qaPending.length, 1);
  assert.ok(out.some((l) => l.includes('prisincera-web-00990-abc')));
  await assert.rejects(runCli(['nope'], { db, out: () => {} }), /명령/);
  assert.throws(() => parseArgs(['add', '--date']), /값이 없습니다/);
});

// ── 등록 메모(--note) — planned 등록 때 출처·근거를 history 첫 줄에 남긴다 ──
test('등록 메모 검증 — 선택값, 1~200자, 토큰 모양 지움', () => {
  assert.equal(validateNote(undefined), '');
  assert.equal(validateNote(''), '');
  assert.equal(validateNote('  출처 https://www.prisincera.com/admin  '), '출처 https://www.prisincera.com/admin');
  assert.equal(validateNote('x'.repeat(200)).length, 200);
  assert.throws(() => validateNote('x'.repeat(201)), /note 길이는 1~200자/);
  assert.throws(() => validateNote('   '), /note 길이는 1~200자/);
  assert.throws(() => validateNote(42), /note 는 문자열/);
  assert.equal(validateNote('토큰 ghp_ABCDEFGHIJKLMNOP 붙음'), '토큰 [redacted] 붙음');
});

test('CLI — add --note 는 planned 등록의 history 첫 줄에 남고, 없으면 note 키가 없다', async () => {
  const db = fakeDb(); const out = [];
  const it = await runCli(['add', '--date', '2026-12-14', '--title', '월요일 개선 후보', '--kind', 'ops', '--product', 'admin',
    '--grade', 'P2', '--owner', 'www-76', '--note', '출처: 12/8 운영 점검 https://www.prisincera.com/admin'],
  { db, out: (s) => out.push(s), by: 'cli:test' });
  assert.equal(it.status, 'planned');
  assert.equal(it.history.length, 1);
  assert.deepEqual({ ...it.history[0], at: '' }, { from: '', to: 'planned', at: '', by: 'cli:test', note: '출처: 12/8 운영 점검 https://www.prisincera.com/admin' });
  assert.equal('note' in it, false, '메모는 최상위 필드가 아니라 history 에만');
  const stored = db._cols.get('worklog_items').get(it.id);
  assert.equal(stored.history[0].note, it.history[0].note);
  // 이후 전이에서도 첫 줄이 유지된다
  await runCli(['status', it.id, 'in_progress', '--note', '착수'], { db, out: () => {} });
  const after = db._cols.get('worklog_items').get(it.id);
  assert.equal(after.history[0].note, it.history[0].note);
  assert.equal(after.history[1].note, '착수');
  // 메모 없이 등록 — 기존 모양 그대로
  const plain = await runCli(['add', ...['--date', '2026-12-14', '--title', '메모 없음', '--kind', 'ops', '--product', 'admin', '--grade', 'P3', '--owner', 'www-76']], { db, out: () => {} });
  assert.equal('note' in plain.history[0], false);
  // 길이 초과면 아무것도 저장하지 않는다
  const before = db._cols.get('worklog_items').size;
  await assert.rejects(runCli(['add', '--date', '2026-12-14', '--title', 't', '--kind', 'ops', '--product', 'admin', '--grade', 'P3', '--owner', 'www-76', '--note', 'x'.repeat(201)], { db, out: () => {} }), /note 길이/);
  assert.equal(db._cols.get('worklog_items').size, before);
});

test('API — POST note 는 history 첫 줄, 초과는 400', async () => {
  await withApi('admin', async (call) => {
    const c = await call('POST', '/', { ...base, note: '근거 https://www.prisincera.com/admin' });
    assert.equal(c.status, 201);
    assert.equal(c.body.history[0].note, '근거 https://www.prisincera.com/admin');
    assert.equal((await call('POST', '/', { ...base, note: 'x'.repeat(201) })).status, 400);
    assert.equal((await call('POST', '/', { ...base, note: 7 })).status, 400);
  });
});
