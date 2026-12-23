// 다이어리 주소 이전 /relearn → /thinkers-diary (WL:hBOB7D93kV4rYUY1Unv1)
// 실제 앱(server.mjs)을 띄워 옛 주소가 새 주소로 한 번에 넘어가는지, 열린 넘김·접두어 혼동이 없는지,
// 새 주소에 보안 헤더·CSP·noindex 가 붙는지 본다. 외부로 나가는 호출 없음(errorHandler.test.mjs 와 같은 env).
import '../pipeline/src/lib/test-net-block.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIARY_BASE, DIARY_TODAY, diaryDaily, isDiaryPath, legacyDiaryTarget } from '../pipeline/src/lib/diaryPath.mjs';
import { PAGE_META, matchStaticPath, resolveMeta } from '../src/data/seoMeta.mjs';
import { buildUnsubscribeUrl } from '../pipeline/src/lib/subscribers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HAS_DIST = existsSync(path.join(ROOT, 'dist', 'index.html'));
let srv; let base;
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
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

const get = (p, headers = {}) => fetch(base + p, { redirect: 'manual', headers });

/* 옛 주소 전 목록 → 새 주소. 하위 경로·쿼리는 그대로, 다시 해석하지 않는다 */
const TABLE = [
  ['/relearn', '/thinkers-diary'],
  ['/relearn/', '/thinkers-diary/'],
  ['/relearn/today', '/thinkers-diary/today'],
  ['/relearn/today?add=signal&utm_source=daily_mail&utm_medium=email&utm_campaign=pick', '/thinkers-diary/today?add=signal&utm_source=daily_mail&utm_medium=email&utm_campaign=pick'],
  ['/relearn/today?add=track%3Acard-2026-12-05-j-01', '/thinkers-diary/today?add=track%3Acard-2026-12-05-j-01'],
  ['/relearn/daily/2026-12-05', '/thinkers-diary/daily/2026-12-05'],
  ['/relearn/daily/2026-12-05?lang=en', '/thinkers-diary/daily/2026-12-05?lang=en'],
  ['/relearn?lang=ja', '/thinkers-diary?lang=ja'],
  ['/relearn/no/such/page', '/thinkers-diary/no/such/page'],
  ['/relearn?next=//evil.example', '/thinkers-diary?next=//evil.example'],
  ['/daily', '/thinkers-diary'],
  ['/daily/2026-12-05', '/thinkers-diary/daily/2026-12-05'],
  ['/daily/anything', '/thinkers-diary'],
  ['/pacenote', '/thinkers-diary'],
  ['/pacenote/2026-12-05', '/thinkers-diary'],
  // /daily·/pacenote 도 쿼리를 원문 그대로 잇는다(QC 12/17)
  ['/daily?utm_source=x&a=%2F', '/thinkers-diary?utm_source=x&a=%2F'],
  ['/daily/2026-12-05?lang=en', '/thinkers-diary/daily/2026-12-05?lang=en'],
  ['/daily/foo?next=//evil.example', '/thinkers-diary?next=//evil.example'],
  ['/pacenote?utm_campaign=old', '/thinkers-diary?utm_campaign=old'],
  ['/pacenote/x/y?z=1', '/thinkers-diary?z=1'],
  // 열린 넘김 시도 — 결과는 늘 /thinkers-diary 로 시작한다
  ['/relearn//evil.example', '/thinkers-diary/evil.example'],
  ['/relearn/%2F%2Fevil.example', '/thinkers-diary/%2F%2Fevil.example'],
  ['/relearn///evil.example/x?y=1', '/thinkers-diary/evil.example/x?y=1'],
];

test('넘김 표 — 옛 주소 전부가 301 한 번으로 새 주소에 닿는다(쿼리 원문 유지, 두 번 넘김 0)', async () => {
  for (const [from, to] of TABLE) {
    const r = await get(from, { host: 'evil.example', referer: 'https://evil.example/' });   // Host·Referer 를 바꿔도 결과는 같다
    assert.equal(r.status, 301, from);
    const loc = r.headers.get('location');
    assert.equal(loc, to, from);
    assert.ok(loc.startsWith(DIARY_BASE) && !loc.startsWith('//'), from);
    const r2 = await get(loc);
    assert.ok(r2.status < 300 || r2.status >= 400, `${from} → ${loc} 이 다시 ${r2.status}`);
  }
});

test('legacyDiaryTarget — 접두어만 바꾸고, 옛 주소가 아니면 null', () => {
  for (const [from, to] of TABLE.filter(([f]) => f.startsWith('/relearn'))) assert.equal(legacyDiaryTarget(from), to, from);
  for (const p of ['/relearnx', '/relearn-foo', '/relearnx/today', '/x/relearn', '', '/']) assert.equal(legacyDiaryTarget(p), null, p);
});

test('접두어만 같은 주소 — /relearnx·/relearn-foo 는 넘기지 않고, /thinkers-diary-x·/thinkers-diaryfoo 는 다이어리가 아니다', async () => {
  for (const p of ['/relearnx', '/relearn-foo', '/relearnx/today']) {
    const r = await get(p);
    assert.ok(!(r.headers.get('location') || '').startsWith(DIARY_BASE), `${p} → ${r.headers.get('location')}`);
  }
  for (const p of ['/thinkers-diary-x', '/thinkers-diaryfoo', '/thinkers-diary-x/today']) {
    assert.equal(isDiaryPath(p), false, p);
    assert.equal(matchStaticPath(p), '/', p);
    assert.notEqual(resolveMeta(p).title, resolveMeta(DIARY_BASE).title, p);
    assert.equal(resolveMeta(p).noindex, false, p);
  }
  for (const p of [DIARY_BASE, `${DIARY_BASE}/`, DIARY_TODAY, diaryDaily('2026-12-05')]) assert.equal(isDiaryPath(p.replace(/\/$/, '') || p), true, p);
  // 메뉴 active·테마 판정도 같은 기준(startsWith('/relearn') 없음)
  const header = readFileSync(path.join(ROOT, 'src/components/layout/Header.jsx'), 'utf8');
  assert.doesNotMatch(header, /startsWith\('\/relearn'\)|startsWith\('\/thinkers-diary'\)/);
  assert.equal((header.match(/isDiaryPath\(location\.pathname\)/g) || []).length, 3);
});

test('메타 — 새 주소 키, today 는 noindex, 날짜 지면은 색인', () => {
  assert.ok(PAGE_META[DIARY_BASE] && PAGE_META[DIARY_TODAY]);
  assert.equal(PAGE_META['/relearn'], undefined);
  assert.equal(resolveMeta(DIARY_TODAY).noindex, true);
  assert.equal(resolveMeta(DIARY_BASE).noindex, false);
  assert.equal(resolveMeta(DIARY_TODAY).canonical, 'https://www.prisincera.com/thinkers-diary/today');
});

const SEC = ['content-security-policy', 'strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'cross-origin-opener-policy'];
test('새 주소 — 보안 헤더·CSP 가 다른 지면과 같고, today·날짜 지면은 noindex·소개 랜딩은 hreflang', { skip: !HAS_DIST && 'dist 없음(빌드 뒤 실행)' }, async () => {
  const home = await get('/');
  for (const p of [DIARY_BASE, DIARY_TODAY, diaryDaily('2026-12-05')]) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    for (const h of SEC) assert.equal(r.headers.get(h), home.headers.get(h), `${p} ${h}`);
    const html = await r.text();
    assert.ok(html.includes(`<link rel="canonical" href="https://www.prisincera.com${p}">`), `${p} canonical`);
    // 앱(DIARY_TODAY)과 날짜별 페이지는 noindex(날짜별은 WL:K5KxHnCD1YJOVJORGXTN), 소개 랜딩만 색인
    if (p !== DIARY_BASE) assert.ok(html.includes('<meta name="robots" content="noindex, follow">'), p);
    else {
      assert.ok(!html.includes('name="robots"'), p);
      assert.ok(html.includes(`hreflang="en" href="https://www.prisincera.com${p}?lang=en"`), `${p} hreflang`);
    }
  }
  const redirect = await get('/relearn/today');   // 넘김 응답에도 같은 보안 헤더
  for (const h of SEC) assert.equal(redirect.headers.get(h), home.headers.get(h), `301 ${h}`);
});

test('사이트맵 — 새 주소만 싣는다(날짜별 페이지는 빼고 소개 랜딩만, 상세는 ci/sitemap.test.mjs)', async () => {
  const r = await get('/sitemap.xml');
  assert.equal(r.status, 200);
  const xml = await r.text();
  assert.ok(xml.includes(`<loc>https://www.prisincera.com${DIARY_BASE}</loc>`));
  assert.ok(!xml.includes(`${DIARY_BASE}/daily/`));
  assert.ok(!xml.includes('<loc>https://www.prisincera.com/relearn'));   // 옛 주소 접두어만 — 글 슬러그의 relearn 은 정상
});

test('그대로 둘 것 — API 경로·해지 링크·GA 이름', async () => {
  const r = await get('/api/pacenote/decisions/export');
  assert.notEqual(r.status, 301); assert.equal(r.headers.get('location'), null);
  assert.match(buildUnsubscribeUrl('a@b.c'), /^https:\/\/www\.prisincera\.com\/(api\/unsubscribe\?email=a%40b\.c&token=|thinkers-diary$)/);
  const funnel = readFileSync(path.join(ROOT, 'src/components/relearn/funnel.js'), 'utf8');
  assert.match(funnel, /relearn_/);
});
