// 검사된 GET 의 압축 본문 — WL:t8N1pA4qcgXQ16QnLD8Z, 관문 A SEC-1223-25(조건 ①~④). 가짜 네트워크만 쓴다.
import '../pipeline/src/lib/test-net-block.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { guardedGet, fetchOgImage, encodingLabel, OG_MAX_BYTES } from '../pipeline/src/lib/og-fetch.mjs';

const PUB = '93.184.216.34';
const lookup = (host, opts, cb) => cb(null, [{ address: PUB, family: 4 }]);

/** 가짜 응답 — parts 는 Buffer 조각 목록, 내보낸 조각 수를 센다 */
function net1(r) {
  const seen = { parts: 0, destroyed: false, acceptEncoding: null };
  const request = (u, opts) => {
    seen.acceptEncoding = opts.headers['Accept-Encoding'];
    const req = new EventEmitter();
    req.end = () => setImmediate(() => {
      const parts = r.parts.slice();
      const res = new Readable({
        read() { const p = parts.shift(); if (p === undefined) { if (!r.noEnd) this.push(null); return; } seen.parts += 1; this.push(p); },
      });
      const d = res.destroy.bind(res);
      res.destroy = (e) => { seen.destroyed = true; return d(e); };
      res.statusCode = r.status ?? 200;
      res.headers = r.headers;
      if (opts.signal) opts.signal.addEventListener('abort', () => res.destroy(new Error('AbortError')), { once: true });
      req.emit('response', res);
    });
    return req;
  };
  return { request, seen };
}
const chunk = (buf, n = 4096) => { const out = []; for (let i = 0; i < buf.length; i += n) out.push(buf.subarray(i, i + n)); return out; };
const FEED = Buffer.from(`<?xml version="1.0"?><rss><channel><title>t</title>${'<item><title>기사</title></item>'.repeat(200)}</channel></rss>`);
const ENCODERS = {
  gzip: (b) => zlib.gzipSync(b), 'x-gzip': (b) => zlib.gzipSync(b), deflate: (b) => zlib.deflateSync(b),
  'deflate(raw)': (b) => zlib.deflateRawSync(b), br: (b) => zlib.brotliCompressSync(b),
};
const header = (k) => (k === 'deflate(raw)' ? 'deflate' : k);
const feedGet = (r, extra = {}) => {
  const n = net1(r); let why = null;
  return guardedGet('https://feed.test/rss', { lookup, request: n.request, maxBytes: 64 * 1024, timeoutMs: 3000, why: (w) => { why = w; }, ...extra })
    .then((res) => ({ res, why, seen: n.seen }));
};

test('1. gzip·x-gzip·deflate(zlib·raw)·br 은 identity 와 같은 본문, 요청 헤더는 identity 그대로', async () => {
  const plain = await feedGet({ headers: { 'content-type': 'application/rss+xml' }, parts: chunk(FEED) });
  assert.ok(plain.res.body.equals(FEED));
  assert.equal(plain.seen.acceptEncoding, 'identity');
  for (const [k, enc] of Object.entries(ENCODERS)) {
    for (const v of [header(k), ` ${header(k).toUpperCase()} `]) {
      const r = await feedGet({ headers: { 'content-type': 'application/rss+xml', 'content-encoding': v }, parts: chunk(enc(FEED), 97) });
      assert.ok(r.res && r.res.body.equals(FEED), `${k} ${v} ${r.why}`);
    }
  }
});

test('2. 폭탄: 풀린 바이트가 상한을 넘는 순간 끊고 too large — 응답도 끊기고 뒤 조각은 안 읽는다', async () => {
  const huge = Buffer.alloc(200 * 1024 * 1024);                      // 200 MiB 0 → 압축하면 수백 KiB 이하
  for (const [k, z] of [['gzip', zlib.gzipSync(huge, { level: 9 })], ['br', zlib.brotliCompressSync(huge)]]) {
    const parts = chunk(z, 1024);
    const t0 = Date.now();
    const r = await feedGet({ headers: { 'content-encoding': k }, parts });
    assert.equal(r.res, null, k);
    assert.equal(r.why, 'too large', k);
    assert.ok(r.seen.destroyed, `${k} 응답 destroy`);
    // br 은 200 MiB 0 이 조각 하나로 줄어 「뒤 조각」 이 없다 — 여러 조각일 때만 본다
    if (parts.length > 1) assert.ok(r.seen.parts < parts.length, `${k} 뒤 조각을 끝까지 읽지 않음 ${r.seen.parts}/${parts.length}`);
    assert.ok(Date.now() - t0 < 2000, k);
  }
});

test('3. 압축 바이트 자체가 상한을 넘으면 too large', async () => {
  const noisy = Buffer.from(Array.from({ length: 200 * 1024 }, (_, i) => (i * 2654435761) >>> 24));   // 잘 안 줄어드는 바이트
  const r = await feedGet({ headers: { 'content-encoding': 'gzip' }, parts: chunk(zlib.gzipSync(noisy, { level: 0 })) });
  assert.equal(r.res, null); assert.equal(r.why, 'too large');
});

test('4. og: 압축된 큰 페이지 앞쪽 </head> 에서 멈추고 값이 나온다(해제기·응답 끊김)', async () => {
  const html = Buffer.from(`<html><head><meta property="og:image" content="https://a.test/x.png"></head><body>${'x'.repeat(OG_MAX_BYTES * 3)}</body></html>`);
  for (const k of ['gzip', 'br', 'deflate']) {
    const n = net1({ headers: { 'content-type': 'text/html', 'content-encoding': k }, parts: chunk(ENCODERS[k](html), 512) });
    const v = await fetchOgImage('https://news.test/', { lookup, request: n.request });
    assert.equal(v, 'https://a.test/x.png', k);
    assert.ok(n.seen.destroyed, k);
  }
});

test('5. 손상·끊김: 피드(stop 없음)는 부분 본문을 성공으로 넘기지 않는다, og(stop)는 앞부분으로 값을 찾는다, 예외 없음', async () => {
  const gz = zlib.gzipSync(FEED);
  const cut = gz.subarray(0, Math.floor(gz.length / 2));
  const t1 = await feedGet({ headers: { 'content-encoding': 'gzip' }, parts: [cut] });
  assert.equal(t1.res, null); assert.equal(t1.why, 'decode error');
  const br = zlib.brotliCompressSync(FEED);
  const t2 = await feedGet({ headers: { 'content-encoding': 'br' }, parts: [br.subarray(0, Math.floor(br.length / 2))] });
  assert.equal(t2.res, null); assert.equal(t2.why, 'decode error');
  const bad = await feedGet({ headers: { 'content-encoding': 'gzip' }, parts: [Buffer.from('이건 gzip 이 아니다')] });
  assert.equal(bad.res, null); assert.equal(bad.why, 'decode error');
  const badBr = await feedGet({ headers: { 'content-encoding': 'br' }, parts: [Buffer.from([0xff, 0xff, 0xff, 0xff, 0x00, 0x01])] });
  assert.equal(badBr.res, null); assert.equal(badBr.why, 'decode error');
  // og: </head> 까지 든 앞부분만 와도 값을 찾는다(SYNC_FLUSH)
  const html = Buffer.from(`<html><head><meta property="og:image" content="https://a.test/y.png"></head><body>${'본문'.repeat(5000)}</body></html>`);
  const og = zlib.gzipSync(html);
  const n = net1({ headers: { 'content-type': 'text/html', 'content-encoding': 'gzip' }, parts: [og.subarray(0, Math.floor(og.length * 0.6))] });
  assert.equal(await fetchOgImage('https://news.test/', { lookup, request: n.request }), 'https://a.test/y.png');
});

test('6. 모르는 값·겹친 값·두 번 압축은 거절, 사유의 값은 길이부터 보고 안전 문자만', async () => {
  for (const [v, label] of [['zstd', 'zstd'], ['gzip, br', 'gzip, br'], ['compress', 'compress'], ['gzip,gzip', 'gzip,gzip'],
    ['gzip\n[merge-gate] 통과', '(이름 생략)'], ['\u001b[2Kbr', '(이름 생략)'], ['a'.repeat(33), '(이름 생략)'], ['g'.repeat(40) + '\n', '(이름 생략)']]) {
    const r = await feedGet({ headers: { 'content-encoding': v }, parts: [zlib.gzipSync(FEED)] });
    assert.equal(r.res, null, v);
    assert.equal(r.why, `encoded body: ${label}`, JSON.stringify(v));
  }
  const twice = await feedGet({ headers: { 'content-encoding': 'gzip' }, parts: [zlib.gzipSync(zlib.gzipSync(FEED))] });
  assert.equal(twice.res, null); assert.equal(twice.why, 'encoded body: nested');
  assert.equal(encodingLabel('a'.repeat(32)), 'a'.repeat(32));
  assert.equal(encodingLabel('a'.repeat(33)), '(이름 생략)');
});

test('7. 해제기 error 를 받지 않으면 프로세스가 죽는다 — 손상 본문 여러 번에도 uncaught 없음', async () => {
  let uncaught = 0;
  const h = () => { uncaught += 1; };
  process.on('uncaughtException', h);
  try {
    for (let i = 0; i < 20; i += 1) {
      const r = await feedGet({ headers: { 'content-encoding': i % 2 ? 'br' : 'deflate' }, parts: [Buffer.from([i, 0xff, 0x13, 0x37, i])] });
      assert.equal(r.res, null);
    }
    await new Promise((r) => setImmediate(r));
  } finally { process.off('uncaughtException', h); }
  assert.equal(uncaught, 0);
});
