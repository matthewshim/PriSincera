// 체험형 대시보드 — 파일 검사기, 응답 헤더, 주소 하나만 열리는지, 글 링크 (WL:rDCaIHUQ9tfccHHEkK8c)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import express from 'express';
import { checkTourPage } from './tour-page-check.mjs';
import { TOUR_FILE, TOUR_PATH, scriptHash, tourHandler, tourHeaders } from '../src/data/tourPage.mjs';
import { tourLinkProps } from '../src/data/tourPath.mjs';

const root = new URL('../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const page = (body, head = '') => `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>t</title>${head}</head><body>${body}</body></html>`;

test('실제 파일이 검사를 통과한다', () => assert.deepEqual(checkTourPage(read(TOUR_FILE)), []));

test('검사기 — 허용한 것은 통과', () => {
  const ok = page('<input type="radio" name="t" id="dash-demo-a" checked><label for="dash-demo-a">작업</label><a href="#dash-demo-a">가기</a><a href="/builders-log/x">글로</a><svg width="10" height="4" aria-hidden="true"><rect class="dash-demo-bar" width="50%" height="4" rx="2"/></svg><button type="button" disabled>다음</button>',
    '<style>.dash-demo-bar{fill:red}@font-face{font-family:a;src:url(data:font/woff2;base64,AAAA)}</style><script>document.querySelector("label").focus();</script>');
  assert.deepEqual(checkTourPage(ok, { back: '/builders-log/x' }), []);
});

test('검사기 — 하나라도 있으면 걸린다', () => {
  const bad = {
    '틀': '<iframe></iframe>', '양식': '<form></form>', '그림 태그': '<img src="x">', '주석': '<!-- 메모 -->', '이벤트 속성': '<p onclick="x">a</p>', 'data 속성': '<p data-id="1">a</p>',
    '글 입력': '<input type="text">', '바깥 링크': '<a href="https://example.com">a</a>', '다른 안쪽 링크': '<a href="/other">a</a>', 'js 링크': '<a href="javascript:x">a</a>', '끊긴 링크': '<a href="#dash-demo-none">a</a>',
    '클래스': '<p class="other">a</p>', '숨은 글자 속 이름': '<p aria-label="Firestore 읽기">a</p>', '이메일': '<p>a@example.test</p>', '작업 번호': '<p>WL:abc</p>', '경로': '<p>/Users/a/b</p>', '안쪽 주소': '<p>/api/x</p>',
    '짝': '<p>a', '새로고침': '<meta http-equiv="refresh" content="0">', '따옴표 없는 속성': '<p class=x>a</p>', '스타일 주소': '<p style="background:url(/a.png)">a</p>', '뺀 글': '<p>운영 체계</p>',
  };
  for (const [name, body] of Object.entries(bad)) assert.notDeepEqual(checkTourPage(page(body)), [], name);
  for (const js of ['fetch("a")', 'document.cookie', 'localStorage.a', 'location.hash', 'a.innerHTML=1', 'eval("1")', 'window.open()', 'parent.postMessage(1)', 'sessionStorage.a', '/* 메모 */']) {
    assert.notDeepEqual(checkTourPage(page('', `<script>${js}</script>`)), [], js);
  }
  assert.notDeepEqual(checkTourPage(page('', '<script>a()</script><script>b()</script>')), [], '스크립트 둘');
  assert.notDeepEqual(checkTourPage(page('', '<style>@import "a";</style>')), [], 'import');
  assert.notDeepEqual(checkTourPage(page('').replace('noindex', 'index')), [], 'noindex');
  assert.notDeepEqual(checkTourPage(page(''), { back: '/builders-log/x' }), [], '돌아가는 링크 없음');
});

test('헤더 — 스크립트가 없으면 막고, 있으면 그 해시만 연다', () => {
  const none = tourHeaders(page(''))['Content-Security-Policy'];
  assert.equal(none, "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  const js = 'document.title;\n// 가', html = page('', `<script>${js}</script>`);
  assert.equal(scriptHash(html), `sha256-${createHash('sha256').update(js).digest('base64')}`);
  const csp = tourHeaders(html)['Content-Security-Policy'];
  assert.match(csp, /^sandbox [^;]*\ballow-scripts;/);
  assert.ok(csp.includes(`script-src '${scriptHash(html)}';`));
  assert.ok(!/allow-same-origin|script-src[^;]*unsafe-inline/.test(csp));
});

test('주소 — 정해 둔 하나만 열린다', async () => {
  const app = express(), html = read(TOUR_FILE);
  app.use(tourHandler(html, TOUR_PATH));
  app.use((req, res) => res.status(404).send('없음'));
  const srv = app.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const ask = (path, method = 'GET') => new Promise((ok, no) => http.request({ host: '127.0.0.1', port: srv.address().port, path, method }, (r) => { let b = ''; r.on('data', (c) => { b += c; }).on('end', () => ok({ status: r.statusCode, headers: r.headers, body: b })); }).on('error', no).end());
  try {
    const got = await ask(`${TOUR_PATH}?a=1`);
    assert.equal(got.status, 200);
    assert.equal(got.body, html);
    for (const [k, v] of Object.entries(tourHeaders(html))) assert.equal(got.headers[k.toLowerCase()], v, k);
    assert.match(got.headers['content-type'], /^text\/html; charset=utf-8/);
    assert.equal((await ask(TOUR_PATH, 'HEAD')).status, 200);
    assert.equal((await ask(TOUR_PATH, 'POST')).status, 405);
    for (const p of [`${TOUR_PATH}/`, `/${TOUR_PATH}`, TOUR_PATH.toUpperCase(), TOUR_PATH.replace('.html', '%2ehtml'), TOUR_PATH.replace('.html', ''), '/samples/', '/samples/../samples/dashboard.htm', `/x/..${TOUR_PATH}`, '/src/data/tourPage.html', '/tourPage.html']) assert.equal((await ask(p)).status, 404, p);
  } finally { srv.close(); }
});

test('연결 — 정적 파일보다 앞, 공개 폴더와 색인 목록에는 없다', () => {
  const server = read('server.mjs');
  assert.ok(server.indexOf('app.use(tourHandler(') > 0 && server.indexOf('app.use(tourHandler(') < server.indexOf('app.use(express.static('));
  assert.ok(!fs.existsSync(new URL(`public${TOUR_PATH}`, root)));
  for (const f of ['public/robots.txt', 'public/llms.txt', 'ci/llms-txt.mjs', 'src/data/seoMeta.mjs']) if (fs.existsSync(new URL(f, root))) assert.ok(!read(f).includes(TOUR_PATH), f);
  assert.equal(server.includes(TOUR_PATH), false);   // 사이트맵을 포함해 서버 코드에 주소를 따로 적지 않는다
});

test('글의 링크 — 이 페이지만 새 창', () => {
  assert.deepEqual(tourLinkProps(TOUR_PATH), { target: '_blank', rel: 'noopener' });
  for (const h of ['/relearn', 'https://example.com', '#a', undefined, `${TOUR_PATH}x`]) assert.deepEqual(tourLinkProps(h), {});
  assert.match(read('src/pages/BuildersLogDetail.jsx'), /\{\.\.\.tourLinkProps\(rest\.href\)\}/);
});
