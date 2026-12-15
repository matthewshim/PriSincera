// 콘텐츠 조회수 일자별 — 날짜 값 규칙(중첩 + 구 평면 합산)·KST 날짜·API 연결·내부 방문 제외
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { kstDate, kstDates, viewsOn, viewSeries } from '../src/data/viewSeries.mjs';
import express from 'express';
import { once } from 'node:events';
import { createViewRecorder, slugSet, checkView, SLUG_MAX, VIEW_COLLECTIONS } from '../src/data/contentViews.mjs';

test('viewsOn: 중첩만 · 평면만 · 둘 다(합산) · 없음(0)', () => {
  const doc = {
    totalViews: 20,
    dailyViews: { '2026-12-01': 3, '2026-11-29': 2 },
    'dailyViews.2026-11-20': 4,   // 구 평면 필드만 있는 날
    'dailyViews.2026-11-29': 5,   // 수정 배포 당일: 둘 다
  };
  assert.equal(viewsOn(doc, '2026-12-01'), 3);
  assert.equal(viewsOn(doc, '2026-11-20'), 4);
  assert.equal(viewsOn(doc, '2026-11-29'), 7);
  assert.equal(viewsOn(doc, '2026-11-21'), 0);
  assert.equal(viewsOn({}, '2026-11-21'), 0);
  assert.equal(viewsOn(undefined, '2026-11-21'), 0);
});

test('viewSeries: 날짜 순서 그대로, 빈 날은 0', () => {
  const s = viewSeries({ dailyViews: { '2026-12-02': 1 }, 'dailyViews.2026-11-30': 2 }, ['2026-11-30', '2026-12-01', '2026-12-02']);
  assert.deepEqual(s, [{ date: '2026-11-30', v: 2 }, { date: '2026-12-01', v: 0 }, { date: '2026-12-02', v: 1 }]);
});

test('kstDate/kstDates: UTC 15:00 = KST 다음날 00:00, 30일·오늘로 끝남·연속', () => {
  const t = Date.UTC(2026, 11, 7, 15, 0, 0);          // 2026-12-08 00:00 KST
  assert.equal(kstDate(t - 1), '2026-12-07');
  assert.equal(kstDate(t), '2026-12-08');
  const d = kstDates(30, t);
  assert.equal(d.length, 30);
  assert.equal(d[29], '2026-12-08');
  assert.equal(d[0], '2026-11-09');
  for (let i = 1; i < d.length; i++) assert.equal(Date.parse(d[i]) - Date.parse(d[i - 1]), 86400000);
});

test('admin-api readViewStats 가 공용 규칙(viewSeries 30일)을 쓰고 total·daily 를 유지한다', () => {
  const src = fs.readFileSync(new URL('../admin-api.mjs', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('async function readViewStats'), src.indexOf('async function readViewStats') + 1500);
  assert.match(fn, /import\('\.\/src\/data\/viewSeries\.mjs'\)/);
  assert.match(fn, /kstDates\(30\)/);
  assert.match(fn, /total:/);
  assert.match(fn, /daily: viewsOn\(data, today\)/);
  assert.match(fn, /series: viewSeries\(data, dates\)/);
});

test('shouldRecordView: 내부 플래그·?internal=1·자동화면 보내지 않는다, ?internal=0 은 다시 보낸다', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  Object.defineProperty(globalThis, 'navigator', { value: { webdriver: false }, configurable: true, writable: true });
  const { shouldRecordView, INTERNAL_KEY } = await import('../src/lib/internalTraffic.js');
  assert.equal(shouldRecordView(''), true);
  assert.equal(shouldRecordView('?internal=1'), false);     // 첫 진입부터 제외
  assert.equal(store.get(INTERNAL_KEY), '1');
  assert.equal(shouldRecordView(''), false);                // 플래그 유지
  assert.equal(shouldRecordView('?internal=0'), true);      // 해제
  globalThis.navigator.webdriver = true;
  assert.equal(shouldRecordView(''), false);                // 자동화
  globalThis.navigator.webdriver = false;
});

test('상세 지면 두 곳의 view POST 가 shouldRecordView 뒤에 있다', () => {
  for (const [f, api] of [['src/pages/PlannersViewDetail.jsx', '/api/plannersview/'], ['src/pages/BuildersLogDetail.jsx', '/api/builderslog/']]) {
    const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    const i = src.indexOf(api);
    assert.ok(i > 0, f);
    const before = src.slice(Math.max(0, i - 200), i);
    assert.match(before, /if \(shouldRecordView\(window\.location\.search\)\) \{\s*fetch\(`$/, f);
    assert.equal(src.split(api).length - 1, 1, `${f}: view POST 는 한 곳`);
  }
});

test('view POST 는 slug 하나에 묶인 별도 effect — 언어를 바꿔도 다시 보내지 않는다', () => {
  for (const [f, api, dep] of [['src/pages/PlannersViewDetail.jsx', '/api/plannersview/', '[currentSlug]'], ['src/pages/BuildersLogDetail.jsx', '/api/builderslog/', '[slug]']]) {
    const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    const i = src.indexOf(api);
    const effStart = src.lastIndexOf('useEffect(', i);
    const depsAt = src.indexOf('}, [', i);
    const deps = src.slice(depsAt + 3, src.indexOf(']', depsAt) + 1);
    assert.equal(deps, dep, `${f}: POST effect deps`);
    assert.ok(!src.slice(effStart, depsAt).includes('.md'), `${f}: 본문(.md) 로딩과 분리된 effect`);
    assert.ok(!/locale/.test(src.slice(effStart, depsAt + deps.length + 4)), `${f}: POST effect 에 locale 없음`);
  }
});

test('대시보드 집계 호출은 서로 독립 — /pristudy/stats 실패가 조회수 호출을 막지 않는다', () => {
  const src = fs.readFileSync(new URL('../src/pages/AdminDashboard.jsx', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('async function loadPriStudyStats'), src.indexOf('async function loadDailyContent'));
  assert.doesNotMatch(fn, /await fetchApi\('\/pristudy\/stats'\)/);
  assert.match(fn, /Promise\.allSettled\(names\.map\(\(k\) => fetchApi\(DASH_SOURCES\[k\]\)\)\)/);
  const list = src.slice(src.indexOf('const DASH_SOURCES = {'), src.indexOf('const settled ='));
  for (const p of ['/pristudy/stats', '/builderslog/stats', '/plannersview/stats']) assert.ok(list.includes(`'${p}'`), p);
});

// ── SEC-1210-05: 조회수 기록은 발행 메타 slug 만, limiter 는 전역 하나 ──

const BL = JSON.parse(fs.readFileSync(new URL('../src/data/buildersLogMeta.json', import.meta.url), 'utf8'));
const PV = JSON.parse(fs.readFileSync(new URL('../src/data/plannersViewMeta.json', import.meta.url), 'utf8'));

test('checkView: 메타 slug 전부 통과 · 모르는 slug 404 · 형식·길이 400 · 섹션 400', () => {
  const known = { builderslog: slugSet(BL), plannersview: slugSet(PV) };
  assert.ok(BL.length > 0 && PV.length > 0);
  for (const x of BL) assert.deepEqual(checkView('builderslog', x.slug, known), { ok: true }, x.slug);
  for (const x of PV) assert.deepEqual(checkView('plannersview', x.slug, known), { ok: true }, x.slug);
  assert.equal(checkView('builderslog', 'no-such-article', known).status, 404);
  assert.equal(checkView('plannersview', BL[0].slug, known).status, 404);        // 다른 섹션의 slug
  for (const bad of ['', 'a.b', 'a/b', '../x', 'a b', 'x'.repeat(SLUG_MAX + 1), null, undefined, 5]) {
    assert.equal(checkView('builderslog', bad, known).status, 400, String(bad));
  }
  assert.equal(checkView('nope', BL[0].slug, known).status, 400);
  assert.equal(checkView('builderslog', BL[0].slug, {}).status, 404);           // 목록 없음 = 기록 안 함
  assert.deepEqual(slugSet([{ slug: 'a' }, { slug: '' }, {}, null, { slug: 3 }]), new Set(['a']));
});

test('createViewRecorder: 실제 express — 알려진 slug 만 increment, 모르는 slug 는 Firestore 를 부르지 않는다', async () => {
  const writes = []; let loads = 0;
  const FieldValue = { increment: (n) => ({ inc: n }) };
  const db = { collection: (c) => ({ doc: (id) => ({ set: async (d, o) => { writes.push([c, id, d, o]); } }) }) };
  const rec = createViewRecorder({
    loadFirestore: async () => { loads++; return { db, FieldValue }; },
    known: { builderslog: new Set(['known-a']), plannersview: new Set(['known-b']) },
    now: () => Date.UTC(2026, 11, 9, 15, 0, 0),   // KST 2026-12-10 00:00
  });
  const app = express();
  app.post('/api/builderslog/:slug/view', rec('builderslog'));
  app.post('/api/plannersview/:slug/view', rec('plannersview'));
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port;
  const post = async (p) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', signal: AbortSignal.timeout(10_000) }); return { status: r.status, body: await r.json() }; };
  try {
    assert.deepEqual(await post('/api/builderslog/known-a/view'), { status: 200, body: { success: true } });
    assert.equal((await post('/api/plannersview/known-b/view')).status, 200);
    assert.equal((await post('/api/builderslog/known-b/view')).status, 404);
    assert.equal((await post('/api/builderslog/random-slug-123/view')).status, 404);
    assert.equal((await post(`/api/builderslog/${'x'.repeat(SLUG_MAX + 1)}/view`)).status, 400);
    assert.equal((await post('/api/builderslog/a.b/view')).status, 400);
    assert.equal(loads, 2);                                                         // 거절 4건은 Firestore 를 안 불렀다
    assert.deepEqual(writes.map((w) => [w[0], w[1]]), [[VIEW_COLLECTIONS.builderslog, 'known-a'], [VIEW_COLLECTIONS.plannersview, 'known-b']]);
    assert.deepEqual(writes[0][2], { totalViews: { inc: 1 }, dailyViews: { '2026-12-10': { inc: 1 } } });
    assert.deepEqual(writes[0][3], { merge: true });
  } finally { srv.close(); }
});

test('server.mjs: view 라우트가 contentViews 를 쓰고 메타로 허용 목록을 만들며 apiLimiter 를 다시 걸지 않는다', () => {
  const src = fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ createViewRecorder, slugSet \} from '\.\/src\/data\/contentViews\.mjs';/);
  assert.match(src, /known: \{ builderslog: slugSet\(buildersLog\), plannersview: slugSet\(plannersView\) \}/);
  const routes = src.split('\n').filter((l) => /^app\.post\('\/api\/(builderslog|plannersview)\/:slug\/view'/.test(l));
  assert.equal(routes.length, 2);
  for (const l of routes) assert.doesNotMatch(l, /apiLimiter/, l);
  assert.match(src, /app\.use\('\/api\/', apiLimiter\);/);                          // 전역 한도는 그대로
  assert.doesNotMatch(src, /async function recordContentView/);                     // 옛 핸들러 제거
});
