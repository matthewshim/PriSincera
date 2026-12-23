/**
 * 외부 URL GET 전송 계층 — 수집기(피드·og:image)와 backfill-og 가 함께 쓴다.
 *  - http·https 만, 홉마다 스킴·주소 재검사, 리다이렉트는 수동 최대 3회
 *  - 이름 해석은 한 번(dns.lookup all) → 모든 주소를 차단 대역과 대조 → 통과한 주소로만 소켓을 연다
 *    (요청의 lookup 옵션에 고정 주소를 넘긴다 — 검사와 연결 사이에 다시 해석하지 않는다)
 *  - https 는 URL 의 호스트명 그대로 요청한다 — SNI·Host·인증서 검증은 Node 기본값
 *  - 본문은 스트리밍으로 읽고 상한을 넘으면 끊는다, 전체 제한시간 하나(타이머 → AbortController)
 *  - 요청은 Accept-Encoding: identity. 서버가 무시하고 gzip·x-gzip·deflate·br 로 보내면 node:zlib 로 풀고,
 *    상한은 푼 바이트(와 압축 바이트 따로)로 센다. 그 밖·겹친 값·두 번 압축은 거절(WL:t8N1pA4qcgXQ16QnLD8Z, SEC-1223-25)
 * 의존성 없음(node: 내장만). 전역 fetch 를 쓰지 않는다 — 리다이렉트·이름 해석을 직접 통제하기 위해서다.
 */
import './test-net-block.mjs';   // 시험 중 운영 연결 막기 — 맨 앞에 둔다(운영에서는 꺼져 있다)
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';
import { safeHttpsUrl } from './safe-url.mjs';

const UA = 'PriSignal/1.0 (https://www.prisincera.com)';

/** 차단 대역 — 루프백·사설·링크로컬·CGNAT·예약·멀티캐스트·브로드캐스트·변환(6to4·Teredo·NAT64) */
export const BLOCKED_V4 = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['224.0.0.0', 4], ['240.0.0.0', 4], ['255.255.255.255', 32],
];
export const BLOCKED_V6 = [
  ['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
  ['2002::', 16], ['2001::', 32], ['64:ff9b::', 96],
];
const blockList = new net.BlockList();
for (const [a, p] of BLOCKED_V4) blockList.addSubnet(a, p, 'ipv4');
for (const [a, p] of BLOCKED_V6) blockList.addSubnet(a, p, 'ipv6');

/**
 * IP 가 차단 대역이면 true(IP 가 아니어도 true).
 * IPv4-mapped(::ffff:a.b.c.d · ::ffff:XXXX:XXXX)는 net.BlockList 가 v4 규칙으로 대조한다(Node 내장 동작 —
 * ci/ogFetch.test.mjs 가 두 표기 모두 고정 검사한다).
 */
export function isBlockedIp(ip) {
  const a = String(ip || '').replace(/^\[|\]$/g, '').toLowerCase();
  const fam = net.isIP(a);
  if (!fam) return true;
  return blockList.check(a, fam === 4 ? 'ipv4' : 'ipv6');
}

/** http·https 만 — 그 밖(data: file: javascript: ftp: …)과 userinfo 는 거절 */
export function allowedUrl(raw, base) {
  let u;
  try { u = base === undefined ? new URL(String(raw)) : new URL(String(raw), base); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.username || u.password || !u.hostname) return null;
  return u;
}

/** 이름 해석 한 번 + 전수 검사. 리터럴 IP 는 해석 없이 검사. 하나라도 막히면 null. */
export async function resolveChecked(hostname, lookup = dns.lookup) {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return isBlockedIp(host) ? null : [{ address: host, family: net.isIP(host) }];
  const addrs = await new Promise((resolve, reject) =>
    lookup(host, { all: true, verbatim: true }, (err, list) => (err ? reject(err) : resolve(list))));
  const list = Array.isArray(addrs) ? addrs : [];
  if (!list.length || list.some((x) => !x || isBlockedIp(x.address))) return null;
  return list.map((x) => ({ address: x.address, family: x.family || net.isIP(x.address) }));
}

/**
 * 요청의 lookup 옵션 — 검사를 통과한 주소만 돌려준다. 다시 해석하지 않는다.
 * all:true(autoSelectFamily) 이면 전부, 아니면 첫 주소. 반환 직전에 한 번 더 대조한다.
 */
export function pinnedLookup(addrs) {
  return (_hostname, opts, cb) => {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    const fam = typeof opts === 'number' ? opts : opts && opts.family;
    let list = addrs.filter((x) => !isBlockedIp(x.address));
    if (fam === 4 || fam === 6) list = list.filter((x) => x.family === fam);
    if (!list.length) {
      const e = new Error('blocked address'); e.code = 'EBLOCKED';
      return cb(e);
    }
    if (opts && opts.all) return cb(null, list.map((x) => ({ address: x.address, family: x.family })));
    return cb(null, list[0].address, list[0].family);
  };
}

function defaultRequest(u, opts) {
  return (u.protocol === 'https:' ? https : http).request(u, opts);
}

function send(request, u, addrs, headers, signal) {
  return new Promise((resolve, reject) => {
    const req = request(u, { method: 'GET', headers, lookup: pinnedLookup(addrs), signal, agent: false });
    req.on('response', resolve);
    req.on('error', reject);
    req.end();
  });
}

const REDIRECT = new Set([301, 302, 303, 307, 308]);

/** 받는 content-encoding → 해제기 종류. 여기 없는 값(쉼표로 겹친 값 포함)은 거절한다 */
const DECODERS = { gzip: 'gzip', 'x-gzip': 'gzip', deflate: 'deflate', br: 'br' };

/** 사유에 남길 encoding 값 — 길이부터 보고(32자), 안전한 문자만. 아니면 이름 생략(로그 줄 위조 방지) */
export function encodingLabel(v) {
  const s = String(v);
  if (s.length > 32) return '(이름 생략)';
  return /^[a-z0-9._, -]+$/.test(s) ? s : '(이름 생략)';
}

const decodeError = () => { const e = new Error('decode error'); e.code = 'decode error'; return e; };

/**
 * 해제기. partial=true(og stop 경로)만 끊긴 스트림의 앞부분을 내보내고(SYNC_FLUSH), 그 밖은 끝까지 온전해야 한다(Z_FINISH).
 * deflate 는 첫 두 바이트로 zlib 포장 여부를 가린다(포장 없으면 raw).
 */
function makeDecoder(kind, first, partial) {
  if (kind === 'br') {
    return zlib.createBrotliDecompress(partial ? { finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH } : {});
  }
  const opts = partial ? { finishFlush: zlib.constants.Z_SYNC_FLUSH } : {};
  if (kind === 'gzip') return zlib.createGunzip(opts);
  const wrapped = first.length >= 2 && (first[0] & 0x0f) === 8 && ((first[0] << 8) | first[1]) % 31 === 0;
  return wrapped ? zlib.createInflate(opts) : zlib.createInflateRaw(opts);
}

/**
 * 본문을 상한까지 읽는다. 넘으면 끊고 null. stop(buf) 가 true 면 거기서 멈추고 그때까지를 돌려준다.
 * kind 가 있으면 풀면서 읽는다 — 상한은 푼 바이트로 세고 압축 바이트도 따로 센다. 넘거나 멈추면 응답·해제기를 함께 끊고
 * 그 뒤 조각은 버린다. 해제기 오류는 decode error 로 거절한다(error 이벤트를 늘 받는다).
 */
function readBody(res, maxBytes, stop, kind) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0; let raw = 0; let done = false; let resEnded = false; let dec = null; let firstOut = true;
    const kill = () => { res.destroy(); if (dec) dec.destroy(); };
    const finish = (v) => { if (done) return; done = true; kill(); resolve(v); };
    const fail = (e) => { if (done) return; done = true; kill(); reject(e); };
    const onOut = (c) => {
      if (done) return;
      if (dec && firstOut) {
        firstOut = false;
        if (c.length >= 2 && c[0] === 0x1f && c[1] === 0x8b) { const e = new Error('nested'); e.code = 'encoded body: nested'; return fail(e); }
      }
      size += c.length;
      if (size > maxBytes) return finish(null);
      chunks.push(c);
      if (stop && stop(Buffer.concat(chunks, size))) finish(Buffer.concat(chunks, size));
    };
    const onEnd = () => { if (!done) { done = true; if (dec) dec.destroy(); resolve(Buffer.concat(chunks, size)); } };
    if (!kind) {
      res.on('data', onOut);
      res.on('end', () => { resEnded = true; onEnd(); });
    } else {
      res.on('data', (c) => {
        if (done) return;
        raw += c.length;
        if (raw > maxBytes) return finish(null);
        if (!dec) {
          try { dec = makeDecoder(kind, c, !!stop); } catch { return fail(decodeError()); }
          dec.on('data', onOut);
          dec.on('end', onEnd);
          dec.on('error', () => fail(decodeError()));
        }
        dec.write(c);
      });
      res.on('end', () => { resEnded = true; if (done) return; if (dec) dec.end(); else onEnd(); });
    }
    res.on('error', (e) => fail(e));
    res.on('close', () => { if (!done && !resEnded) fail(new Error('closed')); });   // end 없이 닫힘
  });
}

/**
 * 검사된 GET. 성공 시 { url: 최종 URL, status, headers, body: Buffer }, 그 밖은 null(예외 없음).
 * @param {object} o accept, maxBytes, timeoutMs, maxRedirects, stop, okType(contentType→bool), lookup, request,
 *                  why(사유 문자열 — 로그용, 주소·본문은 담지 않는다)
 */
export async function guardedGet(raw, o = {}) {
  const {
    accept = '*/*', maxBytes, timeoutMs, maxRedirects = 3, stop, okType,
    lookup = dns.lookup, request = defaultRequest, why = () => {},
  } = o;
  const fail = (reason) => { why(reason); return null; };
  // AbortSignal.timeout 은 unref 타이머라 다른 일이 없으면 기다리지 않고 프로세스가 끝날 수 있다 — ref 타이머로 두고 끝나면 지운다
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const signal = ac.signal;
  const headers = { 'User-Agent': UA, Accept: accept, 'Accept-Encoding': 'identity' };
  try {
    let cur = allowedUrl(raw);
    for (let hop = 0; cur; hop++) {
      const addrs = await resolveChecked(cur.hostname, lookup);
      if (!addrs) return fail('blocked address');
      const res = await send(request, cur, addrs, headers, signal);
      if (REDIRECT.has(res.statusCode)) {
        res.destroy();
        if (hop >= maxRedirects) return fail('too many redirects');
        if (!res.headers.location) return fail(`status ${res.statusCode}`);
        cur = allowedUrl(res.headers.location, cur);
        continue;
      }
      const encRaw = String(res.headers['content-encoding'] ?? '');
      const enc = encRaw.trim().toLowerCase() || 'identity';
      const kind = enc === 'identity' ? null : DECODERS[enc];
      if (res.statusCode !== 200 || kind === undefined || (okType && !okType(String(res.headers['content-type'] || '').toLowerCase()))) {
        res.destroy();
        return fail(res.statusCode !== 200 ? `status ${res.statusCode}` : kind === undefined ? `encoded body: ${encodingLabel(encRaw.length > 32 ? encRaw : enc)}` : 'content-type');
      }
      const body = await readBody(res, maxBytes, stop, kind);
      return body ? { url: cur.href, status: res.statusCode, headers: res.headers, body } : fail('too large');
    }
    return fail('url not allowed');
  } catch (e) {
    return fail(signal.aborted ? 'timeout' : e && (e.code || e.name) ? String(e.code || e.name) : 'error');
  } finally {
    clearTimeout(timer);
  }
}

export const OG_MAX_BYTES = 512 * 1024;
export const OG_TIMEOUT_MS = 8000;
const HEAD_END = /<\/head\s*>/i;

/** <head> 안의 og:image 값(속성 순서 양방향). 없으면 null. */
export function extractOgImage(html) {
  const m = HEAD_END.exec(html);
  const head = m ? html.slice(0, m.index) : html.slice(0, 15000);
  const og = head.match(/<meta\s+(?:property|name)=["']og:image["']\s+content=["']([^"']+)["']/i)
    || head.match(/<meta\s+content=["']([^"']+)["']\s+(?:property|name)=["']og:image["']/i);
  return og ? og[1] : null;
}

/**
 * 아티클 URL 의 og:image — text/html 만 읽고(512KB, 8초), 값은 safeHttpsUrl(최종 URL 기준 절대화·https 만).
 * 이미지 자체는 가져오지 않는다. 실패는 모두 null.
 */
export async function fetchOgImage(url, deps = {}) {
  const r = await guardedGet(url, {
    accept: 'text/html', maxBytes: OG_MAX_BYTES, timeoutMs: OG_TIMEOUT_MS,
    okType: (t) => /^text\/html(?:\s*;|$)/.test(t),
    stop: (buf) => HEAD_END.test(buf.toString('latin1')),
    ...deps,
  });
  if (!r) return null;
  const raw = extractOgImage(r.body.toString('utf8'));
  return raw ? safeHttpsUrl(raw, r.url) : null;
}
