// 운영 체계 — 저장소·API(권한·크기·이력)·CLI·보안 규칙 정적 검사 (가짜 Firestore, 실제 express 라우터)
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'fs';
import express from 'express';
import { validateHtml, putPage, getPage, listHistory, MAX_BYTES, PAGE } from '../opmodel-store.mjs';
import { OPMODEL_VIEW_ROLES, canViewOpmodel } from '../src/data/opmodelAccess.mjs';
import { createOpmodelRouter } from '../opmodel-api.mjs';
import { runCli } from './opmodel.mjs';
import { linkAction, anchorScrollTop, shouldRestore, MAX_RESTORES } from '../src/data/opmodelNav.mjs';

// ── 가짜 Firestore: 경로 문자열 → 문서 ──
function fakeDb() {
  const docs = new Map();
  const docRef = (path) => ({
    path,
    get: async () => ({ id: path.split('/').at(-1), exists: docs.has(path), data: () => structuredClone(docs.get(path)) }),
    collection: (c) => colRef(`${path}/${c}`),
  });
  const colRef = (path) => {
    const q = (order, lim) => ({
      orderBy: (f, dir) => q([f, dir], lim),
      limit: (n) => q(order, n),
      get: async () => {
        let rows = [...docs.entries()].filter(([p]) => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes('/'))
          .map(([p, d]) => ({ id: p.split('/').at(-1), data: () => structuredClone(d) }));
        if (order) rows.sort((a, b) => (order[1] === 'desc' ? -1 : 1) * (a.data()[order[0]] - b.data()[order[0]]));
        if (lim) rows = rows.slice(0, lim);
        return { docs: rows };
      },
    });
    return { doc: (id) => docRef(`${path}/${id}`), ...q() };
  };
  return {
    _docs: docs,
    collection: (c) => colRef(c),
    runTransaction: async (fn) => {
      const writes = [];
      const r = await fn({ get: (ref) => ref.get(), set: (ref, d) => writes.push([ref.path, d]) });
      for (const [p, d] of writes) docs.set(p, structuredClone(d));
      return r;
    },
  };
}
const doc = (body = '<p>운영 체계</p>') => `<!DOCTYPE html><html lang="ko"><head><style>p{color:#fff}</style></head><body>${body}</body></html>`;

test('열람 권한 상수 — 관리자 전체(오너 2026-12-07), 갱신은 별도로 super_admin', () => {
  assert.deepEqual(OPMODEL_VIEW_ROLES, ['super_admin', 'admin']);
  assert.ok(canViewOpmodel('admin') && canViewOpmodel('super_admin') && !canViewOpmodel(undefined));
});

test('본문 검증 — 빈 값·HTML 아님·script·크기 상한(1MiB 미만, Firestore 문서 한도 안)', () => {
  assert.ok(MAX_BYTES < 1024 * 1024);
  assert.equal(validateHtml(doc()), Buffer.byteLength(doc()));
  assert.throws(() => validateHtml(''), /비어/);
  assert.throws(() => validateHtml('<p>조각</p>'), /HTML 문서/);
  assert.throws(() => validateHtml(doc('<script>alert(1)</script>')), /script/);
  assert.throws(() => validateHtml(doc('x'.repeat(MAX_BYTES))), (e) => e.status === 413);
});

test('저장 — 첫 판 v1, 다음 판 v2 + 이전 판은 history/v1 로 그대로', async () => {
  const db = fakeDb();
  await assert.rejects(getPage(db), (e) => e.status === 404);
  const a = await putPage(db, { html: doc('첫 판') }, 'cli:www-76', new Date('2026-12-08T03:00:00Z'));
  assert.deepEqual(a, { version: 1, bytes: Buffer.byteLength(doc('첫 판')), previous: null });
  const b = await putPage(db, { html: doc('둘째 판'), note: 'v0.2' }, 'owner@test');
  assert.equal(b.version, 2); assert.equal(b.previous, 1);
  const cur = await getPage(db);
  assert.equal(cur.version, 2); assert.match(cur.html, /둘째 판/); assert.equal(cur.updatedBy, 'owner@test');
  const h = await listHistory(db);
  assert.equal(h.length, 1); assert.equal(h[0].id, 'v1'); assert.equal(h[0].updatedBy, 'cli:www-76'); assert.ok(h[0].archivedAt);
  assert.match(db._docs.get(`${PAGE.COL}/${PAGE.ID}/history/v1`).html, /첫 판/);
});

// ── API: 실제 admin-api 앞단과 같은 express.json(1mb) 뒤에 마운트 ──
async function withApi(role, fn, db = fakeDb()) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use((req, _res, next) => { if (role) { req.adminUser = { email: `${role}@test` }; req.adminRole = role; } next(); });
  app.use('/opmodel', createOpmodelRouter({ getDb: async () => db }));
  // 테스트 서버는 127.0.0.1 에만 연다 — 모든 주소(::)로 열면 같은 포트를 127.0.0.1 에 먼저 잡은 다른 프로세스로
  // 요청이 가서 300초 멈춘다(EpuN 재현). 주소를 주면 바인드가 비동기라 'listening' 을 기다린다. 요청에는 10초 제한시간.
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port;
  const call = async (method, body, type = 'text/html; charset=utf-8') => {
    const r = await fetch(`http://127.0.0.1:${port}/opmodel`, { method, headers: body != null ? { 'content-type': type } : {}, body, signal: AbortSignal.timeout(10_000) });
    return { status: r.status, body: await r.json(), cache: r.headers.get('cache-control') };
  };
  try { return await fn(call, db); } finally { srv.close(); }
}

test('API — 일반 관리자 GET 200·PUT 403, super_admin PUT 200 → 이력 이동', async () => {
  const db = fakeDb();
  await withApi('super_admin', async (call) => {
    assert.equal((await call('GET')).status, 404);                 // 문서 없음
    const r = await call('PUT', doc('첫 판'));
    assert.equal(r.status, 200); assert.equal(r.body.version, 1);
    assert.equal((await call('PUT', doc('둘째 판'))).body.version, 2);
  }, db);
  await withApi('admin', async (call) => {
    const g = await call('GET');
    assert.equal(g.status, 200); assert.match(g.body.html, /둘째 판/); assert.equal(g.body.version, 2);
    assert.equal(g.cache, 'no-store');
    const p = await call('PUT', doc('관리자가 바꿈'));
    assert.equal(p.status, 403);
  }, db);
  assert.equal((await getPage(db)).version, 2);                    // 403 은 아무것도 쓰지 않았다
  assert.equal((await listHistory(db)).length, 1);
});

test('API — 역할 없는 요청 403, 크기 초과 413(앞단 json 파서에 잘리지 않음), JSON 본문 415, script 400', async () => {
  await withApi(null, async (call) => { assert.equal((await call('GET')).status, 403); });
  await withApi('super_admin', async (call) => {
    const near = doc('가'.repeat(300_000));                          // 약 900KB(1mb json 한도 근처) — 통과해야 한다
    assert.ok(Buffer.byteLength(near) > 850_000);
    assert.equal((await call('PUT', near)).status, 200);
    assert.equal((await call('PUT', doc('x'.repeat(MAX_BYTES)))).status, 413);
    assert.equal((await call('PUT', doc('x'.repeat(MAX_BYTES * 2)))).status, 413);
    assert.equal((await call('PUT', JSON.stringify({ html: doc() }), 'application/json')).status, 415);
    assert.equal((await call('PUT', doc('<script>x()</script>'))).status, 400);
  });
});

test('API — 비로그인은 실제 admin-api 의 requireAdmin 이 401', async () => {
  const { default: adminRouter } = await import('../admin-api.mjs');
  const app = express();
  app.use('/admin/api', express.json({ limit: '1mb' }), adminRouter);
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port;
  try {
    for (const method of ['GET', 'PUT']) {
      const r = await fetch(`http://127.0.0.1:${port}/admin/api/opmodel`, { method, headers: { 'content-type': 'text/html' }, body: method === 'PUT' ? doc() : undefined, signal: AbortSignal.timeout(10_000) });
      assert.equal(r.status, 401, method);
    }
  } finally { srv.close(); }
});

test('CLI — put·get·history, 본문은 파일 인자로만', async () => {
  const db = fakeDb(); const out = []; const files = { '/x/v1.html': doc('첫 판'), '/x/v2.html': doc('둘째 판') }; const written = {};
  const io = { db, out: (s) => out.push(s), by: 'cli:test', readFile: (p) => files[p], writeFile: (p, s) => { written[p] = s; } };
  assert.equal((await runCli(['put', '/x/v1.html'], io)).version, 1);
  assert.equal((await runCli(['put', '/x/v2.html', '--note', 'v0.2'], io)).previous, 1);
  await runCli(['get', '--out', '/x/back.html'], io);
  assert.match(written['/x/back.html'], /둘째 판/);
  assert.equal((await runCli(['history'], io)).length, 1);
  assert.ok(out.some((l) => l.includes('이전 v1 는 history 로')));
  await assert.rejects(runCli(['put'], io), /put <file.html>/);
  await assert.rejects(runCli(['nope'], io), /명령/);
});

test('보안 규칙 — admin_pages·history 는 읽기·쓰기 모두 false, 전역 catch-all 도 false', () => {
  const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const block = rules.match(/match \/admin_pages\/\{page\} \{([\s\S]*?)\n    \}/);
  assert.ok(block, 'admin_pages 블록');
  assert.match(block[1], /allow read, write: if false;/);
  assert.match(block[1], /match \/history\/\{rev\} \{ allow read, write: if false; \}/);
  assert.doesNotMatch(block[1], /if (?!false)/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  // admin_pages 경로를 여는 다른 규칙이 없어야 한다(규칙은 OR 로 합쳐진다)
  assert.equal((rules.match(/admin_pages/g) || []).length, 1);
});

// ── 문서 안 링크(목차 앵커) — Qv6Y ──
test('링크 판단: #앵커는 클릭만 스크롤, 가운데 클릭은 막기만', () => {
  assert.deepEqual(linkAction('#start', 'click'), { kind: 'anchor', id: 'start' });
  assert.deepEqual(linkAction('#%EC%9A%B4%EC%98%81', 'click'), { kind: 'anchor', id: '운영' });
  assert.deepEqual(linkAction('#%E0%A4', 'click'), { kind: 'anchor', id: '%E0%A4' });
  assert.deepEqual(linkAction('#', 'click'), { kind: 'anchor', id: '' });
  assert.deepEqual(linkAction('#start', 'auxclick'), { kind: 'none' });
});
test('링크 판단: http/https 만 새 탭, 나머지는 아무것도 안 함', () => {
  assert.deepEqual(linkAction('https://example.com/a', 'click'), { kind: 'open', url: 'https://example.com/a' });
  assert.deepEqual(linkAction('HTTP://example.com', 'click'), { kind: 'open', url: 'HTTP://example.com' });
  for (const h of ['javascript:alert(1)', 'data:text/html,x', '/admin', 'docs/x.md', '//evil.example', 'mailto:a@b.c', '', null])
    assert.deepEqual(linkAction(h, 'click'), { kind: 'none' }, String(h));
  assert.deepEqual(linkAction('https://example.com', 'auxclick'), { kind: 'none' });
});
test('앵커 위치: 고정 헤더 + 12px 만큼 위를 띄우고 0 아래로 내려가지 않는다', () => {
  assert.equal(anchorScrollTop({ frameTop: 120, targetTop: 900, scrollY: 0, headerHeight: 71 }), 120 + 900 - 71 - 12);
  assert.equal(anchorScrollTop({ frameTop: -400, targetTop: 300, scrollY: 1000, headerHeight: 60 }), 828);
  assert.equal(anchorScrollTop({ frameTop: 10, targetTop: 0, scrollY: 0, headerHeight: 71 }), 0);
});
test('이탈 복원: srcdoc 를 벗어나면 최대 ${MAX_RESTORES}회 다시 넣는다', () => {
  assert.equal(shouldRestore('about:srcdoc', 0), false);
  assert.equal(shouldRestore('https://www.prisincera.com/admin#start', 0), true);
  assert.equal(shouldRestore('about:blank', MAX_RESTORES - 1), true);
  assert.equal(shouldRestore('about:blank', MAX_RESTORES), false);
});
test('OpModel iframe: sandbox 는 allow-same-origin 하나뿐(allow-scripts 금지), 링크 가로채기 연결 — 공용 SandboxDoc(R6)', () => {
  const op = fs.readFileSync(new URL('../src/components/admin/OpModel.jsx', import.meta.url), 'utf8');
  // OpModel 은 자체 iframe 없이 공용 뷰어만 쓴다(보고서 뷰어와 같은 코드, 복사 금지)
  assert.match(op, /import SandboxDoc from '\.\/SandboxDoc'/);
  assert.match(op, /<SandboxDoc html=\{page\.html\}/);
  assert.doesNotMatch(op, /<iframe|sandbox=|linkAction|shouldRestore/);
  const src = fs.readFileSync(new URL('../src/components/admin/SandboxDoc.jsx', import.meta.url), 'utf8');
  const code = src.replace(/^\s*(\*|\/\*\*|\/\/).*$/gm, '');   // 주석 줄 제외
  const sb = [...code.matchAll(/sandbox="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(sb, ['allow-same-origin']);
  assert.doesNotMatch(code, /allow-scripts/);
  assert.match(src, /addEventListener\('click', onDocClick\)/);
  assert.match(src, /addEventListener\('auxclick', onDocClick\)/);
  assert.match(src, /shouldRestore\(d\.URL, restores\)/);
});

// ── 2026-12-11 라이브 결함(운영 체계·보고서 화면 아래쪽 잘림) 회귀 ──
// 원인: 효과 안 `let doc = null` 이 바깥 doc(넣을 HTML)을 가려 첫 줄 guard `doc == null` 이 TDZ 를 가리켰고,
// 앱 전체 빌드의 minifier 가 이를 상수로 접어 효과 본문(높이 측정·ResizeObserver·링크 가로채기·복원)을 지웠다.
// 단독 빌드로는 재현되지 않아, 산출물 검사(ci/bundle-check.mjs, postbuild)와 소스 검사를 둘 다 둔다.
import { checkSandboxChunk, SANDBOX_MARKERS } from './bundle-check.mjs';
test('SandboxDoc — 효과 안에서 바깥 doc 을 다시 선언하지 않고, 복원은 CSP 를 거친 doc 문자열을 넣는다', () => {
  const src = fs.readFileSync(new URL('../src/components/admin/SandboxDoc.jsx', import.meta.url), 'utf8');
  const eff = src.slice(src.indexOf('useEffect(() => {'), src.indexOf('}, [doc, measure, sizer, onDocClick]);'));
  assert.ok(eff.length > 100);
  assert.match(eff, /^useEffect\(\(\) => \{\n\s+if \(doc == null\) return undefined;/);
  assert.doesNotMatch(eff, /\b(?:let|const|var)\s+doc\b/);
  assert.match(eff, /el\.setAttribute\('srcdoc', doc\)/);
});
test('nty3 B — 높이 측정: 커질 때 허용 오차 없음, max(html 상자·html scrollHeight·body scrollHeight) 올림, 안쪽 높이 기준, 상한(SEC-1211-08)', async () => {
  const src = fs.readFileSync(new URL('../src/data/sandboxMeasure.mjs', import.meta.url), 'utf8');
  assert.match(src, /const need = Math\.ceil\(Math\.max\(box, de\.scrollHeight, body\)\);/);
  assert.match(src, /const box = de\.getBoundingClientRect\(\)\.height;/);
  assert.match(src, /const body = d\.body \? d\.body\.scrollHeight : 0;/);
  assert.match(src, /if \(need > cur\) target = clamp\(need\);/);   // 커질 때는 바로
  assert.match(src, /if \(cur - fit > 2\) target = clamp\(fit\);/);  // 줄 때만 허용 오차
  assert.match(src, /const cur = el\.clientHeight;/);                 // 테두리 뺀 안쪽 높이와 비교
  const { FRAME_MAX_H, FRAME_MIN_H, FRAME_CHANGE_LIMIT } = await import('../src/data/sandboxMeasure.mjs');
  assert.ok(FRAME_MAX_H >= 200000, '1MB 보고서 규모(약 19만px)를 자르지 않음');
  assert.ok(FRAME_MAX_H < 33554400, 'Chrome 레이아웃 한도보다 작음');
  assert.ok(FRAME_MIN_H > 0 && FRAME_CHANGE_LIMIT > 0 && FRAME_CHANGE_LIMIT <= 50);
  // SandboxDoc 은 이 모듈만 쓰고, 로드·창 크기 변경 때 횟수를 초기화한다
  const sd = fs.readFileSync(new URL('../src/components/admin/SandboxDoc.jsx', import.meta.url), 'utf8');
  assert.match(sd, /const sizer = useMemo\(\(\) => createFrameSizer\(\(\) => frame\.current\), \[\]\);/);
  assert.match(sd, /sizer\.reset\(\); measure\(\);/);
  assert.match(sd, /const onResize = \(\) => \{ sizer\.reset\(\); measure\(\); \};/);
  assert.doesNotMatch(sd, /el\.style\.height\s*=/);                  // 높이 지정은 모듈에서만
});

test('bundle-check — 빈 효과(12/11 운영 산출물 모양)는 실패, 표지가 다 있으면 통과', () => {
  const prod1211 = 'return d.useEffect(()=>{},[o,i,s]),k.jsx("iframe",{ref:n,className:"opm-frame",sandbox:"allow-same-origin",srcDoc:o})';
  const miss = checkSandboxChunk(prod1211);
  assert.ok(miss.includes('ResizeObserver') && miss.includes('빈 useEffect'), miss.join());
  const good = 'const H="<style>html,body{overflow:hidden!important}</style>";d.useEffect(()=>{if(o==null)return;new ResizeObserver(i);r.addEventListener("auxclick",s);c.setAttribute("srcdoc",o);l.fonts.ready.then(i)},[o,i,s])';
  assert.deepEqual(checkSandboxChunk(good), []);
  assert.equal(SANDBOX_MARKERS.length, 5);
  // 스크롤 차단 style 이 번들에서 빠지면 실패(WL:nty3y4vmrhpNmDxyPGLO)
  assert.deepEqual(checkSandboxChunk(good.replace('overflow:hidden!important', 'overflow:auto')), ['overflow:hidden!important']);
});
