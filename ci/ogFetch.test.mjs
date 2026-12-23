// 수집기 외부 GET — 스킴·대역·리다이렉트·본문 상한·og:image 판정, 네트워크 없이(lookup·request 주입) (SEC-1210-08)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { Readable } from 'node:stream';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import {
  isBlockedIp, allowedUrl, pinnedLookup, guardedGet, fetchOgImage, extractOgImage, OG_MAX_BYTES,
} from '../pipeline/src/lib/og-fetch.mjs';
import { fetchFeedXml, FEED_MAX_BYTES, FEED_TIMEOUT_MS } from '../pipeline/src/lib/rss.mjs';

// ── 가짜 이름 해석·전송 ──
function fakeLookup(map) {
  const calls = [];
  const fn = (host, opts, cb) => {
    calls.push(host);
    const v = map[host];
    if (!v) { const e = new Error('ENOTFOUND'); e.code = 'ENOTFOUND'; return cb(e); }
    cb(null, v.map((a) => ({ address: a, family: net.isIP(a) })));
  };
  fn.calls = calls;
  return fn;
}
/** routes[href] = { status, headers, body(string|Buffer|Buffer[]), hang } */
function fakeNet(routes) {
  const calls = [];
  const request = (u, opts) => {
    calls.push({ href: u.href, opts });
    const req = new EventEmitter();
    req.end = () => setImmediate(() => {
      const r = routes[u.href];
      if (!r) return req.emit('error', new Error('no route ' + u.href));
      const parts = r.hang ? [] : [].concat(r.body ?? '').map((b) => Buffer.from(b));
      const res = r.hang ? new Readable({ read() {} }) : Readable.from(parts);
      res.statusCode = r.status ?? 200;
      res.headers = r.headers ?? { 'content-type': 'text/html; charset=utf-8' };
      if (opts.signal) opts.signal.addEventListener('abort', () => res.destroy(new Error('AbortError')), { once: true });
      req.emit('response', res);
    });
    return req;
  };
  return { request, calls };
}
const PUB = '93.184.216.34';
const page = (og) => `<html><head><title>x</title><meta property="og:image" content="${og}"></head><body>본문</body></html>`;

test('대역 판정 — ISO 목록·추가 대역·IPv4-mapped 차단, 경계 밖 공인 주소 허용', () => {
  const blocked = [
    '0.0.0.0', '0.255.255.255', '10.0.0.1', '10.255.255.255', '100.64.0.1', '100.127.255.255', '127.0.0.1', '127.255.255.254',
    '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.0.0.8', '192.168.1.1', '198.18.0.1', '198.19.255.255',
    '224.0.0.1', '239.255.255.255', '240.0.0.1', '255.255.255.255',
    '::', '::1', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'febf::1', 'ff02::1', '2002:7f00:1::', '2001:0:4136:e378::1', '64:ff9b::a00:1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', '0:0:0:0:0:ffff:a9fe:a9fe', '::ffff:a9fe:a9fe', '::ffff:192.168.1.1', '::ffff:100.64.0.1', '::ffff:0:0', '[::1]', '::FFFF:192.168.0.1',
    'localhost', '', 'not-an-ip',
  ];
  for (const ip of blocked) assert.equal(isBlockedIp(ip), true, ip);
  const allowed = ['8.8.8.8', PUB, '1.1.1.1', '172.15.255.255', '172.32.0.0', '100.63.255.255', '100.128.0.0', '198.17.255.255', '198.20.0.0',
    '192.0.1.1', '223.255.255.255', '2001:4860:4860::8888', '2606:4700::1111', '2001:1::1', '::ffff:8.8.8.8', '::ffff:808:808'];
  for (const ip of allowed) assert.equal(isBlockedIp(ip), false, ip);
});

test('(a) 스킴 — http·https 만, 나머지와 userinfo 는 해석·요청 0회', async () => {
  for (const u of ['data:text/html,<meta property="og:image" content="https://a">', 'file:///etc/passwd', 'javascript:alert(1)', 'ftp://news.test/a', 'gopher://news.test/', 'https://u:p@news.test/', 'https://u@news.test/', 'not a url', '']) {
    const lookup = fakeLookup({ 'news.test': [PUB] }); const n = fakeNet({});
    assert.equal(await fetchOgImage(u, { lookup, request: n.request }), null, u);
    assert.equal(lookup.calls.length, 0, u); assert.equal(n.calls.length, 0, u);
  }
  assert.equal(allowedUrl('HTTPS://News.Test/a').href, 'https://news.test/a');
});

test('(b) 리터럴 IP·해석 결과에 차단 대역이 하나라도 있으면 요청 0회', async () => {
  for (const u of ['http://127.0.0.1/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::ffff:127.0.0.1]/', 'https://10.1.2.3/']) {
    const lookup = fakeLookup({}); const n = fakeNet({});
    assert.equal(await fetchOgImage(u, { lookup, request: n.request }), null, u);
    assert.equal(n.calls.length, 0, u); assert.equal(lookup.calls.length, 0, u);   // 리터럴은 해석하지 않는다
  }
  for (const addrs of [['10.0.0.5'], [PUB, '10.0.0.5'], ['::1'], [PUB, '::ffff:127.0.0.1'], []]) {
    const lookup = fakeLookup({ 'evil.test': addrs }); const n = fakeNet({});
    assert.equal(await fetchOgImage('https://evil.test/a', { lookup, request: n.request }), null, addrs.join());
    assert.equal(n.calls.length, 0, addrs.join());
  }
  const n = fakeNet({}); assert.equal(await fetchOgImage('https://nx.test/', { lookup: fakeLookup({}), request: n.request }), null);
  assert.equal(n.calls.length, 0);
});

test('(b) 고정 lookup — 검사한 주소만, all:true·단일·family 형태 모두, 반환 직전 재대조', () => {
  const lk = pinnedLookup([{ address: PUB, family: 4 }, { address: '2606:4700::1111', family: 6 }]);
  lk('x', { all: true }, (e, list) => { assert.equal(e, null); assert.deepEqual(list.map((a) => a.address), [PUB, '2606:4700::1111']); });
  lk('x', {}, (e, a, f) => { assert.equal(e, null); assert.equal(a, PUB); assert.equal(f, 4); });
  lk('x', { family: 6 }, (e, a, f) => { assert.equal(a, '2606:4700::1111'); assert.equal(f, 6); });
  lk('x', 6, (e, a) => assert.equal(a, '2606:4700::1111'));
  lk('x', (e, a) => assert.equal(a, PUB));
  pinnedLookup([{ address: '10.0.0.1', family: 4 }])('x', { all: true }, (e) => assert.equal(e.code, 'EBLOCKED'));
  pinnedLookup([{ address: PUB, family: 4 }])('x', { family: 6 }, (e) => assert.equal(e.code, 'EBLOCKED'));
});

test('(b) 실제 소켓 — Node 가 요청의 lookup 을 쓰고, 막힌 주소면 연결하지 않는다', async () => {
  let hits = 0;
  const srv = http.createServer((q, r) => { hits++; r.end('x'); }).listen(0, '127.0.0.1');
  await once(srv, 'listening');
  try {
    const port = srv.address().port;
    const err = await new Promise((resolve) => {
      const req = http.request(`http://pinned.invalid:${port}/`, { lookup: pinnedLookup([{ address: '127.0.0.1', family: 4 }]), agent: false });
      req.on('error', resolve); req.on('response', () => resolve(null)); req.end();
    });
    assert.equal(err && err.code, 'EBLOCKED'); assert.equal(hits, 0);
  } finally { srv.close(); }
});

test('정상 경로 — 요청 1회, 호스트명 그대로(SNI·Host·인증서 기본값), 고정 lookup 전달, 상대 og:image 절대화', async () => {
  const lookup = fakeLookup({ 'news.test': [PUB] });
  const n = fakeNet({ 'https://news.test/post/1': { body: page('/img/a.png') } });
  assert.equal(await fetchOgImage('https://news.test/post/1', { lookup, request: n.request }), 'https://news.test/img/a.png');
  assert.equal(n.calls.length, 1);
  const { opts } = n.calls[0];
  for (const k of ['host', 'hostname', 'servername', 'rejectUnauthorized', 'checkServerIdentity', 'family']) assert.ok(!(k in opts), k);
  assert.equal(opts.method, 'GET'); assert.equal(opts.headers['Accept-Encoding'], 'identity');
  opts.lookup('news.test', { all: true }, (e, list) => assert.deepEqual(list.map((a) => a.address), [PUB]));
});

test('(c) 리다이렉트 — 홉마다 같은 lookup 재검사, 내부·비허용 스킴으로 가면 다음 요청 없음', async () => {
  const lookup = fakeLookup({ 'news.test': [PUB], 'cdn.test': [PUB], 'internal.test': ['10.0.0.1'] });
  const ok = fakeNet({
    'https://news.test/a': { status: 301, headers: { location: '//cdn.test/b' } },
    'https://cdn.test/b': { body: page('https://cdn.test/og.png') },
  });
  assert.equal(await fetchOgImage('https://news.test/a', { lookup, request: ok.request }), 'https://cdn.test/og.png');
  assert.deepEqual(lookup.calls, ['news.test', 'cdn.test']);
  // 상대 og:image 는 리다이렉트 뒤 최종 URL 기준
  const rel = fakeNet({ 'https://news.test/a': { status: 302, headers: { location: 'https://cdn.test/b/c' } }, 'https://cdn.test/b/c': { body: page('x.png') } });
  assert.equal(await fetchOgImage('https://news.test/a', { lookup, request: rel.request }), 'https://cdn.test/b/x.png');
  for (const loc of ['http://internal.test/', 'http://127.0.0.1/', 'http://[::1]/', 'file:///etc/passwd', 'javascript:alert(1)', 'https://u:p@cdn.test/']) {
    const n = fakeNet({ 'https://news.test/a': { status: 302, headers: { location: loc } } });
    assert.equal(await fetchOgImage('https://news.test/a', { lookup, request: n.request }), null, loc);
    assert.equal(n.calls.length, 1, loc);
  }
  const noLoc = fakeNet({ 'https://news.test/a': { status: 302, headers: {} } });
  assert.equal(await fetchOgImage('https://news.test/a', { lookup, request: noLoc.request }), null);
});

test('(c) 리다이렉트 3회까지 허용, 4회째는 거절(5번째 요청 없음)', async () => {
  const lookup = fakeLookup({ 'news.test': [PUB] });
  const chain = (k) => {
    const r = {};
    for (let i = 0; i < k; i++) r[`https://news.test/${i}`] = { status: 307, headers: { location: `/${i + 1}` } };
    r[`https://news.test/${k}`] = { body: page('https://news.test/og.png') };
    return r;
  };
  const three = fakeNet(chain(3));
  assert.equal(await fetchOgImage('https://news.test/0', { lookup, request: three.request }), 'https://news.test/og.png');
  assert.equal(three.calls.length, 4);
  const four = fakeNet(chain(4));
  assert.equal(await fetchOgImage('https://news.test/0', { lookup, request: four.request }), null);
  assert.equal(four.calls.length, 4);
});

test('(d) text/html·200·풀 수 있는 encoding 만(identity·gzip·deflate·br), 512KB 초과는 끊고 거절, </head> 를 만나면 거기서 멈춘다', async () => {
  const lookup = fakeLookup({ 'news.test': [PUB] });
  const run = (r) => { const n = fakeNet({ 'https://news.test/': r }); return fetchOgImage('https://news.test/', { lookup, request: n.request }); };
  for (const t of ['application/json', 'image/png', 'text/plain', 'text/htmlx', 'application/xhtml+xml', '']) {
    assert.equal(await run({ headers: { 'content-type': t }, body: page('https://a.test/x.png') }), null, t);
  }
  assert.equal(await run({ headers: { 'content-type': 'TEXT/HTML' }, body: page('https://a.test/x.png') }), 'https://a.test/x.png');
  // 압축 본문(WL:t8N1pA4qcgXQ16QnLD8Z): 모르는 encoding 은 거절, gzip 이라 해 놓고 풀리지 않는 본문도 거절. 받는 쪽은 ci/ogFetchEncoding.test.mjs
  assert.equal(await run({ headers: { 'content-type': 'text/html', 'content-encoding': 'zstd' }, body: page('https://a.test/x.png') }), null);
  assert.equal(await run({ headers: { 'content-type': 'text/html', 'content-encoding': 'gzip' }, body: page('https://a.test/x.png') }), null);
  for (const s of [404, 500, 204, 206]) assert.equal(await run({ status: s, body: page('https://a.test/x.png') }), null, String(s));
  // </head> 없이 상한 초과 → null
  const big = ['<html><head>', ...Array.from({ length: 40 }, () => 'x'.repeat(16 * 1024))];
  assert.equal(await run({ body: big }), null);
  assert.ok(big.join('').length > OG_MAX_BYTES);
  // 앞쪽에 </head> 가 있으면 뒤가 상한을 넘어도 그 전에 멈춘다
  assert.equal(await run({ body: [page('https://a.test/early.png'), ...big.slice(1)] }), 'https://a.test/early.png');
});

test('(d) 제한시간 — 응답이 끝나지 않으면 null', async () => {
  const n = fakeNet({ 'https://news.test/': { hang: true } });
  const t0 = Date.now();
  assert.equal(await fetchOgImage('https://news.test/', { lookup: fakeLookup({ 'news.test': [PUB] }), request: n.request, timeoutMs: 80 }), null);
  assert.ok(Date.now() - t0 < 2000);
});

test('(e) og:image — https 만, 상대·프로토콜 상대는 최종 URL 기준 절대화, http·javascript:·data: 거절, 이미지는 가져오지 않음', async () => {
  const lookup = fakeLookup({ 'news.test': [PUB] });
  const cases = [
    ['https://news.test/p', '/img/a.png', 'https://news.test/img/a.png'],
    ['https://news.test/p/q', 'a.png', 'https://news.test/p/a.png'],
    ['https://news.test/p', '//cdn.test/a.png', 'https://cdn.test/a.png'],
    ['https://news.test/p', 'http://cdn.test/a.png', null],
    ['https://news.test/p', 'javascript:alert(1)', null],
    ['https://news.test/p', 'data:image/png;base64,AA', null],
    ['https://news.test/p', 'https://u:p@cdn.test/a.png', null],
    ['https://news.test/p', `https://cdn.test/${'a'.repeat(2100)}`, null],
    ['http://news.test/p', '/img/a.png', null],   // http 페이지의 상대 경로는 http 가 되므로 거절
  ];
  for (const [url, og, want] of cases) {
    const n = fakeNet({ [url]: { body: page(og) } });
    assert.equal(await fetchOgImage(url, { lookup, request: n.request }), want, og);
    assert.equal(n.calls.length, 1, og);   // 이미지 URL 로의 요청은 없다
  }
  assert.equal(extractOgImage('<head><meta content="https://a.test/r.png" property="og:image"></head>'), 'https://a.test/r.png');
  assert.equal(extractOgImage('<head></head><meta property="og:image" content="https://a.test/body.png">'), null);
});

test('피드 — 같은 전송 계층, 4MB 상한 상수, 실패는 사유와 함께 예외', async () => {
  assert.equal(FEED_MAX_BYTES, 4 * 1024 * 1024); assert.equal(FEED_TIMEOUT_MS, 15000);
  const lookup = fakeLookup({ 'feed.test': [PUB], 'internal.test': ['192.168.0.10'] });
  const rss = '<?xml version="1.0"?><rss version="2.0"><channel><title>t</title><item><title>a &amp; b</title><link>https://feed.test/1</link></item></channel></rss>';
  const ok = fakeNet({ 'https://feed.test/rss': { headers: { 'content-type': 'application/xml' }, body: rss } });
  const feed = await fetchFeedXml('https://feed.test/rss', { lookup, request: ok.request });
  assert.equal(feed.items[0].title, 'a & b');
  const big = fakeNet({ 'https://feed.test/rss': { headers: { 'content-type': 'application/xml' }, body: Array.from({ length: 5 }, () => 'x'.repeat(1024 * 1024)) } });
  await assert.rejects(fetchFeedXml('https://feed.test/rss', { lookup, request: big.request }), /too large/);
  const redir = fakeNet({ 'https://feed.test/rss': { status: 302, headers: { location: 'http://internal.test/' } } });
  await assert.rejects(fetchFeedXml('https://feed.test/rss', { lookup, request: redir.request }), /blocked address/);
  assert.equal(redir.calls.length, 1);
  const nf = fakeNet({ 'https://feed.test/rss': { status: 404 } });
  await assert.rejects(fetchFeedXml('https://feed.test/rss', { lookup, request: nf.request }), /status 404/);
  // 외부 엔티티 — 해석하지 않는다(파일·네트워크 접근 없음)
  const xxe = '<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss version="2.0"><channel><title>t</title><item><title>&x;</title><link>https://feed.test/1</link></item></channel></rss>';
  const xn = fakeNet({ 'https://feed.test/rss': { headers: { 'content-type': 'application/xml' }, body: xxe } });
  const r = await fetchFeedXml('https://feed.test/rss', { lookup, request: xn.request }).catch((e) => e);
  assert.ok(!JSON.stringify(r instanceof Error ? r.message : r).includes('root:'));
  assert.equal(xn.calls.length, 1);
});

test('정적 — 전역 fetch·parseURL 없음, node: 내장과 safe-url 만 import, backfill 은 같은 함수', () => {
  const og = fs.readFileSync('pipeline/src/lib/og-fetch.mjs', 'utf8');
  const rss = fs.readFileSync('pipeline/src/lib/rss.mjs', 'utf8');
  const bf = fs.readFileSync('pipeline/src/backfill-og.mjs', 'utf8');
  for (const [name, src] of [['og-fetch', og], ['rss', rss]]) {
    assert.ok(!/\bfetch\s*\(/.test(src.replace(/fetch(OgImage|FeedXml|Feed|FeedResult|AllFeeds)\s*\(/g, '')), `${name}: 전역 fetch`);
    assert.ok(!/parseURL/.test(src.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')), `${name}: parseURL`);
  }
  const imports = [...og.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(imports.every((p) => p.startsWith('node:') || p === './safe-url.mjs'), imports.join());
  assert.match(bf, /import \{ fetchOgImage \} from '\.\/lib\/rss\.mjs';/);
  assert.match(rss, /import \{ fetchOgImage, guardedGet \} from '\.\/og-fetch\.mjs';/);
  assert.match(rss, /export \{ fetchOgImage \};/);
});

test('guardedGet — 결과에는 최종 URL, 거절 사유는 why 로(주소·본문 없음)', async () => {
  const reasons = [];
  const lookup = fakeLookup({ 'news.test': [PUB] });
  const n = fakeNet({ 'https://news.test/a': { status: 302, headers: { location: '/b' } }, 'https://news.test/b': { body: 'ok' } });
  const r = await guardedGet('https://news.test/a', { lookup, request: n.request, maxBytes: 10, timeoutMs: 1000, why: (w) => reasons.push(w) });
  assert.equal(r.url, 'https://news.test/b'); assert.equal(r.body.toString(), 'ok');
  await guardedGet('http://127.0.0.1/', { maxBytes: 10, timeoutMs: 1000, why: (w) => reasons.push(w) });
  assert.deepEqual(reasons, ['blocked address']);
});
