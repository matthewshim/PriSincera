// 정적 파일 Cache-Control (QC-1210-01) — 판정 함수 + 실제 express.static 응답 헤더 + server.mjs 연결 확인.
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import http from 'node:http';
import { staticCacheControl, HASHED_ASSET_RE } from '../src/data/staticCache.mjs';

const YEAR = 'public, max-age=31536000, immutable';
const DAY = 'public, max-age=86400';
const SHORT = 'public, max-age=300';

test('판정 — 해시 산출물만 1년, 해시 없는 js·css 는 no-cache', () => {
  assert.equal(staticCacheControl('/app/dist/assets/index-BxY_3k-a.js'), YEAR);
  assert.equal(staticCacheControl('/app/dist/assets/SylphioLanding-vsMgY3Pb.js'), YEAR);
  assert.equal(staticCacheControl('/app/dist/assets/index-Dq1w2e3r.css'), YEAR);
  assert.equal(staticCacheControl('/app/dist/firebase-messaging-sw.js'), 'no-cache');
  assert.equal(staticCacheControl('/app/dist/assets/plain.js'), 'no-cache');           // assets 아래라도 해시 없으면
  assert.equal(staticCacheControl('/app/dist/vendor/lib-abcdefgh.js'), 'no-cache');   // assets 밖이면 해시 모양이어도
});

test('판정 — 해시 없는 텍스트 5분, 이미지 1일 유지, 폰트·오디오는 null(기본 maxAge)', () => {
  for (const f of ['robots.txt', 'llms.txt', 'content/logs/a.md', 'content/planners-view/b.md', 'site.webmanifest',
    'waymark-manifest.webmanifest', 'x.json', 'sitemap.xml', 'navercf719ce1573486a5da3fa5b104a18751.html', 'home-fallback.html',
    'prerender/bl/a.ko.html', 'docs-html/core/x.html']) {
    assert.equal(staticCacheControl(`/app/dist/${f}`), SHORT, f);
  }
  for (const f of ['og-image.png', 'a.jpg', 'favicon.ico', 'favicon.svg', 'daily-og.webp', 'images/x.gif']) assert.equal(staticCacheControl(`/app/dist/${f}`), DAY, f);
  for (const f of ['fonts/Inter.woff2', 'audio/a.mp3', 'noext']) assert.equal(staticCacheControl(`/app/dist/${f}`), null, f);
});

test('판정 — 실제 빌드 산출물(dist)이 있으면 assets 의 js·css 는 전부 해시로 인식', { skip: !fs.existsSync(new URL('../dist/assets', import.meta.url)) }, () => {
  const dir = new URL('../dist/assets/', import.meta.url);
  const files = fs.readdirSync(dir).filter((f) => /\.(js|css)$/.test(f));
  assert.ok(files.length > 0);
  for (const f of files) assert.ok(HASHED_ASSET_RE.test(`/app/dist/assets/${f}`), f);
});

test('express.static — 실제 응답 헤더(index.html 처리는 server.mjs 와 같은 분기)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'static-cache-'));
  const files = { 'index.html': '<html>', 'robots.txt': 'User-agent: *', 'content/logs/a.md': '# a', 'assets/index-AbCd1234.js': 'x',
    'firebase-messaging-sw.js': 'self', 'og.png': 'png', 'audio/a.mp3': 'mp3', 'site.webmanifest': '{}' };
  for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), c); }
  const app = express();
  app.use(express.static(root, {
    index: false, maxAge: '1d',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      else { const cc = staticCacheControl(filePath); if (cc) res.setHeader('Cache-Control', cc); }
    },
  }));
  // 테스트 서버는 127.0.0.1 에만 연다 — 모든 주소(::)로 열면 같은 포트를 127.0.0.1 에 먼저 잡은 다른 프로세스로
  // 요청이 가서 300초 멈춘다(EpuN 재현). 주소를 주면 바인드가 비동기라 'listening' 을 기다린다. 요청에는 10초 제한시간.
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port;
  try {
    const get = async (p, h = {}) => { const r = await fetch(`http://127.0.0.1:${port}/${p}`, { headers: h, signal: AbortSignal.timeout(10_000) }); await r.arrayBuffer(); return r; };
    const expect = { 'index.html': 'no-cache, no-store, must-revalidate', 'robots.txt': SHORT, 'content/logs/a.md': SHORT,
      'assets/index-AbCd1234.js': YEAR, 'firebase-messaging-sw.js': 'no-cache', 'og.png': DAY, 'audio/a.mp3': 'public, max-age=86400',
      'site.webmanifest': SHORT };
    for (const [p, cc] of Object.entries(expect)) assert.equal((await get(p)).headers.get('cache-control'), cc, p);
    // no-cache 는 ETag 재검증으로 304
    const first = await get('firebase-messaging-sw.js');
    const etag = first.headers.get('etag'); assert.ok(etag);
    // fetch 는 조건부 요청에 자체 캐시 헤더를 붙이므로 http 로 직접 보낸다
    const status = await new Promise((ok, ko) => http.get({ host: '127.0.0.1', port, path: '/firebase-messaging-sw.js', headers: { 'if-none-match': etag }, signal: AbortSignal.timeout(10_000) }, (r) => { r.resume(); ok(r.statusCode); }).on('error', ko));
    assert.equal(status, 304);
  } finally { srv.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('server.mjs — express.static setHeaders 가 staticCacheControl 을 쓰고, 옛 .js/.css 일괄 immutable 분기가 없다', () => {
  const src = fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ staticCacheControl \} from '\.\/src\/data\/staticCache\.mjs';/);
  const i = src.indexOf('app.use(express.static(DIST_DIR'); assert.ok(i > 0);
  const block = src.slice(i, src.indexOf('}));', i));
  assert.match(block, /filePath\.endsWith\('index\.html'\)/);
  assert.match(block, /const cc = staticCacheControl\(filePath\);/);
  assert.doesNotMatch(block, /filePath\.endsWith\('\.js'\) \|\| filePath\.endsWith\('\.css'\)/);
});
