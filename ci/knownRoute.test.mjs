// 없는 주소 404 (WL:N0ekVpXf23gkJTR3G2lc) — 지금 200 을 받는 정상 주소가 404 로 바뀌지 않는지 본다.
// ① 순수 판정(src/data/knownRoute.mjs)을 src/App.jsx 의 <Route path> 전부와 대조한다(라우트를 더하면 여기서 걸린다).
// ② 실제 앱(server.mjs)을 띄워 상태 코드를 본다 — ?lang= 언어 주소, 옛 /relearn 301, .md 응답, 사이트맵·robots 포함.
//    외부 호출 없음(errorHandler.test.mjs 와 같은 env). ②는 dist 가 있을 때만(빌드 뒤).
import '../pipeline/src/lib/test-net-block.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isKnownRoute, EXACT, SUBTREE } from '../src/data/knownRoute.mjs';
import { DIARY_BASE, DIARY_TODAY, diaryDaily } from '../pipeline/src/lib/diaryPath.mjs';
import { mainSitemap, SITE } from '../src/data/sitemap.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HAS_DIST = existsSync(path.join(ROOT, 'dist', 'index.html'));
const json = (f) => JSON.parse(readFileSync(path.join(ROOT, 'src', 'data', f), 'utf8'));
const pv = json('plannersViewMeta.json').filter((n) => n.slug);
const bl = json('buildersLogMeta.json').filter((c) => c.slug);
const slugs = { pvSlugs: new Set(pv.map((n) => n.slug)), blSlugs: new Set(bl.map((c) => c.slug)) };

/* App.jsx 의 라우트 path 를 그대로 읽는다 — 문자열·DIARY_* 식 두 형태. index 라우트는 '/' */
function appRoutes() {
  const src = readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
  const out = ['/'];
  for (const m of src.matchAll(/<Route\s+path=(?:"([^"]+)"|\{(`[^`]*`|[^}]+)\})/g)) {
    if (m[1] !== undefined) { out.push(m[1] === '*' ? '*' : `/${m[1]}`); continue; }
    const e = m[2].trim();
    if (e === 'DIARY_BASE.slice(1)') out.push(DIARY_BASE);
    else if (e === 'DIARY_TODAY.slice(1)') out.push(DIARY_TODAY);
    else if (e === '`${DIARY_BASE.slice(1)}/daily/:date`') out.push(`${DIARY_BASE}/daily/:date`);
    else throw new Error(`App.jsx 라우트 식을 해석하지 못함: ${e} — 이 시험에 형태를 더하세요`);
  }
  return out;
}
/* 라우트 → 실제로 열어 볼 주소 */
const sample = (r) => r
  .replace('/planners-view/:slug', `/planners-view/${pv[0].slug}`)
  .replace('/builders-log/:slug', `/builders-log/${bl[0].slug}`)
  .replace(':date', '2026-12-05')
  .replace(/\/\*$/, '/x/y');

const ROUTES = appRoutes();
/* 서버가 SPA 폴백 앞에서 301 로 넘기는 화면 라우트 — 폴백까지 오지 않는다(아래 301 시험이 본다) */
const SERVER_301 = ['/sylphio/privacy'];
const OPEN = ROUTES.filter((r) => r !== '*' && !SERVER_301.includes(r));

test('App.jsx 의 모든 라우트가 있는 주소로 판정된다(끝 / 도)', () => {
  assert.ok(ROUTES.includes('*'), 'App.jsx 의 path="*" 를 찾지 못함 — 읽기 방식 확인');
  for (const r of SERVER_301) assert.ok(ROUTES.includes(r), `${r} 가 App.jsx 에서 빠졌다 — SERVER_301 정리`);
  assert.ok(OPEN.length >= 20, `라우트 ${OPEN.length}개 — 읽기 방식 확인`);
  for (const r of OPEN) {
    const u = sample(r);
    assert.ok(isKnownRoute(u, slugs), u);
    if (u !== '/') assert.ok(isKnownRoute(`${u}/`, slugs), `${u}/`);
  }
});

test('판정 목록에 App.jsx 에 없는 주소가 끼지 않는다', () => {
  const base = OPEN.map((r) => r.replace(/\/\*$/, ''));
  for (const p of [...EXACT, ...SUBTREE]) assert.ok(base.includes(p), `${p} 는 App.jsx 라우트가 아님`);
});

test('사이트맵의 모든 주소가 있는 주소다', () => {
  const locs = [...mainSitemap({ plannersView: pv, buildersLog: bl }).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].slice(SITE.length) || '/');
  assert.ok(locs.length > 0);
  for (const u of locs) assert.ok(isKnownRoute(u, slugs), u);
});

test('글은 메타에 있는 슬러그 전부 — 없는 슬러그·더 깊은 주소는 404', () => {
  for (const n of pv) assert.ok(isKnownRoute(`/planners-view/${n.slug}`, slugs), n.slug);
  for (const c of bl) assert.ok(isKnownRoute(`/builders-log/${c.slug}`, slugs), c.slug);
  for (const u of ['/planners-view/no-such-note', '/builders-log/no-such-chapter', `/planners-view/${pv[0].slug}/x`, `/builders-log/${bl[0].slug}/x`]) {
    assert.equal(isKnownRoute(u, slugs), false, u);
  }
});

test('메타를 못 읽어 슬러그 목록이 비면 글 주소를 404 로 만들지 않는다', () => {
  assert.equal(isKnownRoute('/planners-view/anything', {}), true);
  assert.equal(isKnownRoute('/builders-log/anything', {}), true);
});

test('없는 주소 — 404', () => {
  const NO = ['/connect', '/waymark/guide', '/no-such-page', '/sylphiox', '/sylphio/x', '/legal/x', '/guide', '/guide/x',
    `${DIARY_BASE}/foo`, `${DIARY_BASE}/daily`, `${DIARY_BASE}/daily/abc`, `${DIARY_BASE}/daily/2026-12-05/x`, `${DIARY_BASE}x`,
    '/waymarkx', '/waymark/appx', '/signalx', '/admin/x', '/en', '/en/planners-view', '/ja/builders-log'];
  for (const u of NO) assert.equal(isKnownRoute(u, slugs), false, u);
});

// ── ② 실제 앱 ──
let srv; let base;
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
before(async () => {
  if (!HAS_DIST) return;
  const port = await freePort();
  const env = { PATH: process.env.PATH, HOME: process.env.HOME || ROOT, PORT: String(port),
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:1', STORAGE_EMULATOR_HOST: 'http://127.0.0.1:1', GCE_METADATA_HOST: '127.0.0.1:9', GCP_PROJECT_ID: 'test',
    PRISINCERA_TEST_NET_LOG: process.env.PRISINCERA_TEST_NET_LOG };
  srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(base + '/robots.txt'); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error('server did not start');
});
after(() => { if (srv) srv.kill(); });
const get = (p) => fetch(base + p, { redirect: 'manual' });
const SKIP = { skip: !HAS_DIST && 'dist 없음(빌드 뒤 실행)' };

test('실제 앱 — 모든 라우트 × 언어(없음·?lang=en·?lang=ja)가 200 HTML, robots noindex 없음(앱·날짜 제외)', SKIP, async () => {
  /* 날짜 지면은 오프라인에서 Firestore 재시도로 한 번에 40초 넘게 걸려 diaryPath.test 의 한 건으로 맡긴다 */
  const urls = OPEN.filter((r) => !r.includes(':date')).map(sample);
  assert.ok(urls.length >= 20);
  for (const u of urls) {
    for (const q of ['', '?lang=en', '?lang=ja']) {
      const r = await get(u + q);
      assert.equal(r.status, 200, u + q);
      assert.match(r.headers.get('content-type') || '', /^text\/html/, u + q);
      const html = await r.text();
      if (u !== DIARY_TODAY) assert.ok(!html.includes('name="robots"'), `${u + q} noindex 가 붙음`);
    }
  }
});

test('실제 앱 — 없는 주소는 404 HTML + noindex, 쿼리·끝 / 가 붙어도', SKIP, async () => {
  for (const u of ['/connect', '/no-such-page', '/no-such-page/', '/no-such-page?lang=en', '/planners-view/no-such-note', '/builders-log/no-such-chapter?lang=ja', `${DIARY_BASE}/daily/abc`, '/waymark/guide']) {
    const r = await get(u);
    assert.equal(r.status, 404, u);
    assert.match(r.headers.get('content-type') || '', /^text\/html/, u);
    const html = await r.text();
    assert.ok(html.includes('<meta name="robots" content="noindex, follow">'), `${u} noindex`);
    assert.ok(!html.includes('hreflang='), `${u} hreflang`);
  }
});

test('실제 앱 — 옛 주소 301 은 그대로(404 판정 앞에서 넘긴다)', SKIP, async () => {
  for (const [from, to] of [['/relearn', DIARY_BASE], ['/relearn/today', DIARY_TODAY], ['/relearn/daily/2026-12-05?lang=en', `${diaryDaily('2026-12-05')}?lang=en`],
    ['/daily', DIARY_BASE], ['/pacenote', DIARY_BASE], ['/sylphio/privacy', '/legal/sylphio']]) {
    const r = await get(from);
    assert.equal(r.status, 301, from);
    assert.equal(r.headers.get('location'), to, from);
  }
});

test('실제 앱 — .md·사이트맵·robots·llms.txt 는 200, 없는 .md 는 404', SKIP, async () => {
  const md = readdirSync(path.join(ROOT, 'dist', 'content', 'logs')).filter((f) => f.endsWith('.md'));
  assert.ok(md.length > 0, 'dist/content/logs 에 .md 없음');
  for (const f of [md[0], md.find((x) => x.endsWith('_en.md')), md.find((x) => x.endsWith('_ja.md'))].filter(Boolean)) {
    const r = await get(`/content/logs/${f}`);
    assert.equal(r.status, 200, f);
    assert.ok(!(r.headers.get('content-type') || '').startsWith('text/html'), `${f} 가 HTML 로 나감`);
  }
  for (const [u, type] of [['/sitemap.xml', /^application\/xml/], ['/sitemap-posts.xml', /^application\/xml/], ['/robots.txt', /^text\/plain/], ['/llms.txt', /^text\/plain/]]) {
    const r = await get(u);
    assert.equal(r.status, 200, u);
    assert.match(r.headers.get('content-type') || '', type, u);
  }
  assert.equal((await get('/content/logs/no-such-chapter.md')).status, 404);
});
