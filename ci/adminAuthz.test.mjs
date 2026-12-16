// 어드민 인증·권한 (SEC-1209-05·06·07) — 실제 admin-api 라우터에 가짜 Auth·Firestore 를 넣어 역할별 허용·거부를 본다.
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import express from 'express';
import { createAdminRouter } from '../admin-api.mjs';
import { createWorklogRouter } from '../worklog-api.mjs';
import { createOpmodelRouter } from '../opmodel-api.mjs';
import fs from 'node:fs';
import { normEmail, emailToKey, parseListLimit, createAdminAuth } from '../admin-authz.mjs';

// 가드가 깨져도 /docs/save 가 GitHub 커밋·로컬 쓰기로 가지 않게: 토큰 제거 + 거부 테스트 본문은 검증에서 걸리는 경로.
delete process.env.GITHUB_TOKEN;
const DELETE = Symbol('delete');
const REMOVE = (...v) => ({ [DELETE]: 'arrayRemove', v });

// ── 가짜 Auth·Firestore (이 테스트가 쓰는 만큼만) ──
function fakeBackend({ admins, users, tokens }) {
  const settings = { admins: {}, adminEmails: [] };
  for (const [email, role] of Object.entries(admins)) {
    settings.admins[emailToKey(email)] = { email, role };
    settings.adminEmails.push(email);
  }
  const userMap = new Map(users.map((u) => [u.uid, { ...u }]));
  const calls = [];
  const notFound = () => Object.assign(new Error('no user'), { code: 'auth/user-not-found' });
  const auth = {
    verifyIdToken: async (t) => { if (!tokens[t]) throw new Error('bad token'); return tokens[t]; },
    getUser: async (uid) => { const u = userMap.get(uid); if (!u) throw notFound(); return structuredClone({ ...u, metadata: {} }); },
    getUserByEmail: async (e) => { const u = [...userMap.values()].find((x) => normEmail(x.email) === normEmail(e)); if (!u) throw notFound(); return { ...u, metadata: {} }; },
    updateUser: async (uid, d) => { calls.push(['updateUser', uid, d]); Object.assign(userMap.get(uid), d); },
    deleteUser: async (uid) => { calls.push(['deleteUser', uid]); userMap.delete(uid); },
    createUser: async (d) => { calls.push(['createUser', d.email]); const uid = 'u' + (userMap.size + 1); userMap.set(uid, { uid, ...d }); return { uid, displayName: d.displayName, metadata: {} }; },
  };
  const docRef = {
    get: async () => ({ exists: true, data: () => structuredClone(settings) }),
    set: async (d) => { calls.push(['set']); Object.assign(settings.admins, d.admins); settings.adminEmails = d.adminEmails; },
    update: async (d) => {
      calls.push(['update']);
      for (const [k, v] of Object.entries(d)) {
        if (k.startsWith('admins.') && v?.[DELETE] === 'delete') delete settings.admins[k.slice(7)];
        if (k === 'adminEmails' && v?.[DELETE] === 'arrayRemove') settings.adminEmails = settings.adminEmails.filter((e) => !v.v.includes(e));
      }
    },
  };
  // admin_config 는 설정 문서, 그 밖(pacenotes 등)은 경로만 가진 참조 — recursiveDelete 호출을 기록한다
  const db = {
    collection: (name) => ({ doc: (id) => (name === 'admin_config' ? docRef : { path: `${name}/${id}` }) }),
    recursiveDelete: async (ref) => { calls.push(['recursiveDelete', ref.path]); },
  };
  const FieldValue = { delete: () => ({ [DELETE]: 'delete' }), arrayRemove: REMOVE };
  return { loadFirestore: async () => ({ db, auth, COLLECTIONS: { ADMIN_CONFIG: 'admin_config' }, FieldValue }), userMap, settings, calls };
}

const tok = (email, verified = true) => ({ uid: 'x', email, email_verified: verified });
function world(extra = {}) {
  return fakeBackend({
    admins: { 'owner@ex.com': 'super_admin', 'ops@ex.com': 'admin', ...extra.admins },
    users: [
      { uid: 'u-owner', email: 'owner@ex.com', displayName: 'O' },
      { uid: 'u-ops', email: 'ops@ex.com', displayName: 'P' },
      { uid: 'u-plain', email: 'plain@ex.com', displayName: 'W', password: 'orig' },
      ...(extra.users || []),
    ],
    tokens: {
      SUPER: { ...tok('owner@ex.com'), uid: 'u-owner' },
      SUPER_UPPER: { ...tok('Owner@EX.com'), uid: 'u-owner' },
      ADMIN: { ...tok('ops@ex.com'), uid: 'u-ops' },
      PLAIN: { ...tok('plain@ex.com'), uid: 'u-plain' },
      UNVERIFIED: { ...tok('owner@ex.com', false), uid: 'u-owner' },
      ...extra.tokens,
    },
  });
}

async function withApp(be, fn) {
  const app = express();
  app.use('/admin/api', express.json({ limit: '1mb' }), createAdminRouter({ loadFirestore: be.loadFirestore }));
  // 테스트 서버는 127.0.0.1 에만 연다 — 모든 주소(::)로 열면 같은 포트를 127.0.0.1 에 먼저 잡은 다른 프로세스로
  // 요청이 가서 300초 멈춘다(EpuN 재현). 주소를 주면 바인드가 비동기라 'listening' 을 기다린다. 요청에는 10초 제한시간.
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port;
  const call = async (method, path, token, body) => {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    const r = await fetch(`http://127.0.0.1:${port}/admin/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try { await fn(call); } finally { srv.close(); }
}

test('07 — 토큰 없음·무효 401, 미검증 이메일 403, 관리자 아님 403', async () => {
  await withApp(world(), async (call) => {
    assert.equal((await call('GET', '/auth/verify')).status, 401);
    assert.equal((await call('GET', '/auth/verify', 'NOPE')).status, 401);
    assert.equal((await call('GET', '/auth/verify', 'UNVERIFIED')).status, 403);
    assert.equal((await call('GET', '/auth/verify', 'PLAIN')).status, 403);
  });
});

test('07 — 대문자 이메일 토큰도 소문자로 정규화해 관리자로 인식', async () => {
  await withApp(world(), async (call) => {
    const r = await call('GET', '/auth/verify', 'SUPER_UPPER');
    assert.equal(r.status, 200);
    assert.equal(r.body.role, 'super_admin');
    assert.equal(r.body.email, 'owner@ex.com');
  });
});

test('07 — 저장된 맵의 대문자 이메일도 조회 시 정규화', async () => {
  const be = world({ admins: { 'Mixed@EX.com': 'admin' }, tokens: { MIXED: tok('mixed@ex.com') } });
  await withApp(be, async (call) => {
    assert.equal((await call('GET', '/auth/verify', 'MIXED')).body.role, 'admin');
  });
});

test('05 — /docs/save·/subscribers/export: admin 403, 일반 403, 미인증 401', async () => {
  await withApp(world(), async (call) => {
    for (const [m, p] of [['POST', '/docs/save'], ['POST', '/subscribers/export']]) {
      assert.equal((await call(m, p, 'ADMIN', { path: '../not-a-doc', content: 'x' })).status, 403, `admin ${p}`);
      assert.equal((await call(m, p, 'PLAIN', { path: '../not-a-doc', content: 'x' })).status, 403, `plain ${p}`);
      assert.equal((await call(m, p, null, { path: '../not-a-doc', content: 'x' })).status, 401, `anon ${p}`);
    }
  });
});

test('05 — super_admin 은 /docs/save 가드를 통과한다(경로 검증 400 으로 확인, 저장 없음)', async () => {
  await withApp(world(), async (call) => {
    const r = await call('POST', '/docs/save', 'SUPER', { path: '../etc/passwd', content: 'x' });
    assert.equal(r.status, 400);
  });
});

test('대시보드 요약 — /worklog/summary·/opmodel/info 도 로그인·관리자 검사를 통과해야 한다', async () => {
  await withApp(world(), async (call) => {
    for (const p of ['/worklog/summary', '/opmodel/info']) {
      assert.equal((await call('GET', p)).status, 401, `anon ${p}`);
      assert.equal((await call('GET', p, 'NOPE')).status, 401, `invalid ${p}`);
      assert.equal((await call('GET', p, 'UNVERIFIED')).status, 403, `unverified ${p}`);
      assert.equal((await call('GET', p, 'PLAIN')).status, 403, `plain ${p}`);
    }
  });
});

test('대시보드 요약 — 일반 관리자와 슈퍼 관리자는 실제 권한 검사를 지나 200, 일반 사용자는 403', async () => {
  const q = { where: () => q, select: () => q, limit: () => q, get: async () => ({ docs: [] }) };
  const db = {
    collection: () => ({ ...q, doc: () => ({}) }),
    getAll: async () => [{ exists: true, data: () => ({ note: 'v1.7.3 메모', updatedAt: '2026-12-13T12:33:26.596Z' }) }],
  };
  const app = express();
  app.use(createAdminAuth({ loadFirestore: world().loadFirestore }).requireAdmin);   // 역할은 여기서 정해진다 — 손으로 넣지 않는다
  app.use('/worklog', createWorklogRouter({ getDb: async () => db }));
  app.use('/opmodel', createOpmodelRouter({ getDb: async () => db }));
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  const call = async (path, token) => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
    return { status: r.status, body: await r.json() };
  };
  try {
    for (const t of ['ADMIN', 'SUPER']) {
      const w = await call('/worklog/summary', t);
      assert.equal(w.status, 200, t); assert.equal(w.body.days.length, 14);
      assert.deepEqual(await call('/opmodel/info', t), { status: 200, body: { label: 'v1.7.3', updatedAt: '2026-12-13T12:33:26.596Z' } });
    }
    for (const p of ['/worklog/summary', '/opmodel/info']) assert.equal((await call(p, 'PLAIN')).status, 403, p);
  } finally { srv.close(); }
});

test('05 — /admins 는 admin 403, super_admin 200', async () => {
  await withApp(world(), async (call) => {
    assert.equal((await call('GET', '/admins', 'ADMIN')).status, 403);
    const r = await call('GET', '/admins', 'SUPER');
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 2);
  });
});

test('06 — 관리자가 아닌 uid 에 PUT·DELETE 는 404, Auth 사용자 변화 없음', async () => {
  const be = world();
  await withApp(be, async (call) => {
    const before = structuredClone(be.userMap.get('u-plain'));
    const put = await call('PUT', '/admins/u-plain', 'SUPER', { password: 'newpassword1', email: 'evil@ex.com' });
    const del = await call('DELETE', '/admins/u-plain', 'SUPER');
    const ghostPut = await call('PUT', '/admins/u-ghost', 'SUPER', { password: 'newpassword1' });
    const ghostDel = await call('DELETE', '/admins/u-ghost', 'SUPER');
    for (const r of [put, del, ghostPut, ghostDel]) assert.equal(r.status, 404);
    // 존재 여부가 드러나지 않게 같은 문구
    assert.equal(put.body.error, ghostPut.body.error);
    assert.equal(del.body.error, ghostDel.body.error);
    assert.deepEqual(be.userMap.get('u-plain'), before);
    assert.equal(be.calls.filter(([c]) => c === 'updateUser' || c === 'deleteUser').length, 0);
  });
});

test('06 — role 은 admin·super_admin 만 (PUT·POST 400)', async () => {
  const be = world();
  await withApp(be, async (call) => {
    assert.equal((await call('PUT', '/admins/u-ops', 'SUPER', { role: 'owner' })).status, 400);
    assert.equal((await call('POST', '/admins', 'SUPER', { email: 'n@ex.com', password: 'password1', displayName: '', role: 'owner' })).status, 400);
    assert.equal(be.settings.admins[emailToKey('ops@ex.com')].role, 'admin');
  });
});

test('06 — 자기 자신: 역할 변경·이메일 변경·삭제 403, 비밀번호·표시 이름은 허용', async () => {
  const be = world({ admins: { 'second@ex.com': 'super_admin' }, users: [{ uid: 'u-second', email: 'second@ex.com' }] });
  await withApp(be, async (call) => {
    assert.equal((await call('PUT', '/admins/u-owner', 'SUPER', { role: 'admin' })).status, 403);
    assert.equal((await call('PUT', '/admins/u-owner', 'SUPER', { email: 'other@ex.com' })).status, 403);
    assert.equal((await call('DELETE', '/admins/u-owner', 'SUPER')).status, 403);
    assert.equal(be.settings.admins[emailToKey('owner@ex.com')].role, 'super_admin');
    assert.ok(be.userMap.has('u-owner'));
    const ok = await call('PUT', '/admins/u-owner', 'SUPER', { password: 'newpassword1', displayName: 'Owner' });
    assert.equal(ok.status, 200);
    assert.equal(be.userMap.get('u-owner').displayName, 'Owner');
  });
});

test('06 — super_admin 이 1명이면 그 사람의 강등·삭제 403', async () => {
  const be = world();
  await withApp(be, async (call) => {
    assert.equal((await call('PUT', '/admins/u-owner', 'SUPER', { role: 'admin' })).status, 403);
    assert.equal((await call('DELETE', '/admins/u-owner', 'SUPER')).status, 403);
    assert.equal(be.settings.admins[emailToKey('owner@ex.com')].role, 'super_admin');
  });
  // 자기 자신이 아닌 경로로도 확인: 캐시 없이 super_admin 1명(second)을 owner 가 강등·삭제하려는 상황은
  // owner 자신이 super_admin 이라 2명이 된다 — 그래서 '마지막 1명' 은 본인 금지와 겹친다. 계수 자체를 따로 본다.
  const be2 = world({ admins: { 'owner@ex.com': 'admin', 'solo@ex.com': 'super_admin' }, users: [{ uid: 'u-solo', email: 'solo@ex.com' }],
    tokens: { SOLO: { ...tok('solo@ex.com'), uid: 'u-solo' } } });
  await withApp(be2, async (call) => {
    assert.equal((await call('PUT', '/admins/u-solo', 'SOLO', { role: 'admin' })).status, 403);
    assert.equal((await call('DELETE', '/admins/u-solo', 'SOLO')).status, 403);
  });
});

test('06 — super_admin 2명이면 다른 super_admin 강등은 허용, admin 삭제도 허용', async () => {
  const be = world({ admins: { 'second@ex.com': 'super_admin' }, users: [{ uid: 'u-second', email: 'second@ex.com' }] });
  await withApp(be, async (call) => {
    assert.equal((await call('PUT', '/admins/u-second', 'SUPER', { role: 'admin' })).status, 200);
    assert.equal(be.settings.admins[emailToKey('second@ex.com')].role, 'admin');
    assert.equal((await call('DELETE', '/admins/u-ops', 'SUPER')).status, 200);
    assert.ok(!be.userMap.has('u-ops'));
    assert.ok(!be.settings.admins[emailToKey('ops@ex.com')]);
  });
});

test('06 — 이메일만 바꾸면 기존 역할 유지(super_admin 이 admin 으로 떨어지지 않음)', async () => {
  const be = world({ admins: { 'second@ex.com': 'super_admin' }, users: [{ uid: 'u-second', email: 'second@ex.com' }] });
  await withApp(be, async (call) => {
    const r = await call('PUT', '/admins/u-second', 'SUPER', { email: 'Second2@EX.com' });
    assert.equal(r.status, 200);
    assert.ok(!be.settings.admins[emailToKey('second@ex.com')]);
    assert.equal(be.settings.admins[emailToKey('second2@ex.com')].role, 'super_admin');
  });
});

test('06 — 500 응답에 내부 오류 문구를 싣지 않는다', async () => {
  const be = world();
  const { loadFirestore } = be;
  be.loadFirestore = async () => { const f = await loadFirestore(); return { ...f, auth: { ...f.auth, deleteUser: async () => { throw new Error('INTERNAL secret-ish detail'); } } }; };
  await withApp(be, async (call) => {
    const r = await call('DELETE', '/admins/u-ops', 'SUPER');
    assert.equal(r.status, 500);
    assert.doesNotMatch(JSON.stringify(r.body), /INTERNAL|secret-ish/);
  });
});

test('06 — 계정 삭제는 그 uid 의 pacenotes 하위 전부를 먼저 지우고 계정을 지운다(다이어리 결정 기록 포함, ISO (마))', async () => {
  const be = world({ admins: { 'second@ex.com': 'super_admin' }, users: [{ uid: 'u-second', email: 'second@ex.com' }] });
  await withApp(be, async (call) => {
    assert.equal((await call('DELETE', '/admins/u-ops', 'SUPER')).status, 200);
    const seq = be.calls.filter(([c]) => c === 'recursiveDelete' || c === 'deleteUser');
    assert.deepEqual(seq, [['recursiveDelete', 'pacenotes/u-ops'], ['deleteUser', 'u-ops']]);
  });
});

test('06 — 데이터 지우기가 실패하면 계정을 지우지 않는다(다시 시도 가능), 응답에 내부 문구 0', async () => {
  const be = world();
  const { loadFirestore } = be;
  be.loadFirestore = async () => { const f = await loadFirestore(); return { ...f, db: { ...f.db, recursiveDelete: async () => { throw new Error('INTERNAL rd detail'); } } }; };
  await withApp(be, async (call) => {
    const r = await call('DELETE', '/admins/u-ops', 'SUPER');
    assert.equal(r.status, 500);
    assert.doesNotMatch(JSON.stringify(r.body), /INTERNAL|rd detail/);
    assert.ok(be.userMap.has('u-ops'));
    assert.equal(be.calls.filter(([c]) => c === 'deleteUser').length, 0);
  });
});

test('user-data — 지우는 범위는 pacenotes/{uid} 하나(하위 컬렉션 포함), 꼴이 틀린 uid 는 거부', async () => {
  const { deleteUserData, USER_DATA_ROOTS } = await import('../user-data.mjs');
  assert.deepEqual(USER_DATA_ROOTS, ['pacenotes']);
  const got = [];
  const db = { collection: (n) => ({ doc: (id) => ({ path: `${n}/${id}` }) }), recursiveDelete: async (r) => { got.push(r.path); } };
  await deleteUserData(db, 'abc_DEF-1');
  assert.deepEqual(got, ['pacenotes/abc_DEF-1']);
  for (const bad of ['', '../x', 'a/b', null, 'a'.repeat(129)]) await assert.rejects(deleteUserData(db, bad));
  assert.deepEqual(got, ['pacenotes/abc_DEF-1']);
});

// ── 관문 B 수정 필요 반영 (SEC-1209-05 보강, R-7, R-4) ──
const API_SRC = fs.readFileSync(new URL('../admin-api.mjs', import.meta.url), 'utf8');
const handler = (sig) => { const i = API_SRC.indexOf(sig); assert.ok(i >= 0, sig); const j = API_SRC.indexOf('\n});', i); return API_SRC.slice(i, j); };

test('05 보강 — 목록 limit 은 정수 1~100, 그 밖(-1·100000·abc·없음)은 50', () => {
  for (const bad of ['-1', '100000', 'abc', undefined, '', '0', '101', '1.5', '1e2', ' 5', ['5', '6']]) assert.equal(parseListLimit(bad), 50, String(bad));
  for (const [raw, n] of [['1', 1], ['50', 50], ['100', 100], ['007', 7]]) assert.equal(parseListLimit(raw), n);
});

test('05 보강 — GET /subscribers 는 parseListLimit 로만 limit 을 정한다', () => {
  const h = handler("router.get('/subscribers',");
  assert.match(h, /const limit = parseListLimit\(req\.query\.limit\)/);
  assert.doesNotMatch(h, /parseInt\(req\.query\.limit\)/);
});

test('R-7 — /docs/save·/daily/tracks/run 의 500 응답에 err.message 없음(서버 로그에는 남김)', () => {
  for (const sig of ["router.post('/docs/save',", "router.post('/daily/tracks/run',"]) {
    const h = handler(sig);
    const res500 = h.match(/res\.status\(500\)\.json\([^;]*\);/g) || [];
    assert.ok(res500.length >= 1, sig);
    for (const r of res500) assert.doesNotMatch(r, /err\.message/, `${sig} ${r}`);
    assert.match(h, /console\.error\([^;]*err/, `${sig} 로그`);
  }
});

test('R-4 — 관리자 맵 fallback 발동 시 [ADMIN_FALLBACK] 으로 console.error', async () => {
  const seen = []; const orig = console.error;
  console.error = (...a) => { seen.push(a.join(' ')); };
  try {
    const boom = { loadFirestore: async () => ({ db: { collection: () => { throw new Error('firestore down'); } }, auth: { verifyIdToken: async () => tok('owner@ex.com') }, COLLECTIONS: { ADMIN_CONFIG: 'admin_config' } }) };
    const empty = { loadFirestore: async () => ({ db: { collection: () => ({ doc: () => ({ get: async () => ({ exists: false }) }) }) }, auth: {}, COLLECTIONS: { ADMIN_CONFIG: 'admin_config' } }) };
    for (const be of [boom, empty]) {
      const map = await createAdminAuth(be).getAdminMap();
      assert.deepEqual(Object.keys(map), ['matthew.shim@prisincera.com']);
    }
  } finally { console.error = orig; }
  assert.equal(seen.filter((l) => l.startsWith('[ADMIN_FALLBACK]')).length, 2);
});
