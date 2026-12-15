/**
 * test-net-block — 시험 중에는 이 컴퓨터 밖으로 나가는 연결을 모두 막는다.
 *
 * 왜: 개발자 Mac 에는 구글 로그인이 있어, 가짜를 빠뜨린 시험이 운영을 읽거나 쓰고도 조용히 통과할 수 있다.
 * 언제: `node --test` 로 돌 때(NODE_TEST_CONTEXT), `*.test.mjs` 를 직접 돌릴 때, 또는 그 시험이 띄운 자식일 때만 켜진다.
 *       운영 서버·배포 잡·운영 도구(worklog, report …)에서는 아무 일도 하지 않는다.
 *       Cloud Run 안(K_SERVICE·CLOUD_RUN_JOB)에서는 위 조건이 맞아도 켜지 않는다(이중 잠금).
 * 어떻게: 소켓과 이름 조회의 입구를 막는다. Firestore(gRPC)·로그인·저장소·GA4·Gemini·메일·GitHub 이 모두 여기를 지난다.
 *       127.0.0.1 과 ::1, 유닉스 소켓은 허용한다(시험이 띄우는 서버).
 * 실패: 막힌 연결이 하나라도 있으면 코드가 오류를 삼켜도 그 시험 파일은 실패로 끝난다(종료 코드 1).
 *
 * 밖으로 나가는 모듈은 이 파일을 **맨 앞에서** import 한다(ci/testNetBlock.test.mjs 가 빠진 곳을 찾는다).
 */
import net from 'node:net';
import dns from 'node:dns';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';

const LOG_ENV = 'PRISINCERA_TEST_NET_LOG';   // 자식 프로세스의 막힌 연결을 시험 본체에 알리는 파일
const DONE = Symbol.for('prisincera.testNetBlock');

/** Cloud Run 서비스·잡 안에서는 다른 조건이 맞아도 켜지 않는다 — 환경 값이 잘못 들어가 운영 연결이 막히지 않게 */
const onCloudRun = (env) => Boolean(env.K_SERVICE || env.CLOUD_RUN_JOB);

export const isTestRun = (env = process.env, argv = process.argv) => !onCloudRun(env) && Boolean(
  env.NODE_TEST_CONTEXT || env[LOG_ENV] || /\.test\.[cm]?js$/.test(argv[1] || ''));

export const isLocal = (host) => {
  const h = String(host ?? 'localhost').toLowerCase().replace(/^\[|\]$/g, '');
  return h === '' || h === 'localhost' || h === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)
    || /^::ffff:127\./.test(h) || h === '0.0.0.0' || h === '::';
};

/** Socket#connect 의 인자 → 연결할 곳. 유닉스 소켓이면 null */
export function targetOf(args) {
  let a = args;
  if (Array.isArray(a[0])) [a] = a;   // net.connect 는 정리한 배열을 한 번 싸서 넘긴다
  const [o, h] = a;
  if (o && typeof o === 'object') return o.path ? null : (o.host ?? 'localhost');
  if (typeof o === 'string' && !/^\d+$/.test(o)) return null;
  return typeof h === 'string' ? h : 'localhost';
}

function install() {
  if (globalThis[DONE]) return;
  const root = !process.env[LOG_ENV];
  if (root) process.env[LOG_ENV] = path.join(os.tmpdir(), `test-net-block-${process.pid}-${Date.now()}.log`);
  const log = process.env[LOG_ENV];
  globalThis[DONE] = true;

  const refuse = (what, host) => {
    const line = `시험 중 밖으로 나가는 ${what} 막음: ${host}`;
    try { fs.appendFileSync(log, `${line}\n`); } catch { /* 아래 종료 코드가 남는다 */ }
    process.exitCode = 1;
    /* gRPC 처럼 오래 다시 시도하는 코드가 시험을 붙잡지 않게 — 곧 끝낸다 */
    setTimeout(() => { report(); process.exit(1); }, 3000).unref();
    return Object.assign(new Error(`${line} — 가짜를 넘겨 주십시오.`), { code: 'ETESTNETBLOCK' });
  };

  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function blockedConnect(...args) {
    const host = targetOf(args);
    if (host === null || isLocal(host)) return connect.apply(this, args);
    /* 이름 풀이를 직접 넘긴 연결(og-fetch 의 주소 고정) — 풀린 주소가 이 컴퓨터일 때만 보낸다 */
    const box = Array.isArray(args[0]) ? args[0] : args, opt = box[0];
    if (typeof opt?.lookup === 'function' && !net.isIP(String(host))) {
      box[0] = { ...opt, lookup: (name, o, cb) => opt.lookup(name, o, (err, addr, fam) => {
        const out = err ? null : [addr].flat().map((x) => x?.address ?? x).find((x) => !isLocal(x));
        return out ? cb(refuse('연결', `${name} → ${out}`)) : cb(err, addr, fam);
      }) };
      return connect.apply(this, args);
    }
    const err = refuse('연결', host);
    process.nextTick(() => this.destroy(err));
    return this;
  };

  const guardCb = (o, k) => {
    const real = o[k];
    if (typeof real !== 'function') return;
    o[k] = function blockedDns(host, ...rest) {
      if (isLocal(host) || net.isIP(String(host))) return real.call(this, host, ...rest);
      const err = refuse('이름 조회', host), cb = rest.at(-1);
      if (typeof cb !== 'function') throw err;
      process.nextTick(cb, err);
      return undefined;
    };
  };
  const guardPromise = (o, k) => {
    const real = o[k];
    if (typeof real !== 'function') return;
    o[k] = function blockedDns(host, ...rest) {
      if (isLocal(host) || net.isIP(String(host))) return real.call(this, host, ...rest);
      return Promise.reject(refuse('이름 조회', host));
    };
  };
  const names = ['lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCname', 'resolveMx', 'resolveNs', 'resolveSrv', 'resolveTxt'];
  for (const k of names) {
    guardCb(dns, k); guardPromise(dns.promises, k);
    if (k !== 'lookup') { guardCb(dns.Resolver.prototype, k); guardPromise(dns.promises.Resolver.prototype, k); }
  }
  const send = dgram.Socket.prototype.send;
  dgram.Socket.prototype.send = function blockedSend(...args) {
    const host = args.slice(1).filter((x) => typeof x === 'string').at(-1);   // 첫 인자는 보낼 내용
    if (isLocal(host)) return send.apply(this, args);
    throw refuse('UDP', host);
  };
  const udpConnect = dgram.Socket.prototype.connect;   // 먼저 이어 두고 주소 없이 보내는 길
  dgram.Socket.prototype.connect = function blockedUdpConnect(port, host, ...rest) {
    if (typeof host !== 'string' || isLocal(host)) return udpConnect.call(this, port, host, ...rest);
    throw refuse('UDP', host);
  };
  syncBuiltinESMExports();

  let told = false;
  function report() {
    if (!root || told) return;
    let lines = [];
    try { lines = fs.readFileSync(log, 'utf8').trim().split('\n'); fs.unlinkSync(log); } catch { return; }   // 막힌 것이 없으면 파일도 없다
    told = true;
    process.exitCode = 1;
    console.error(`\n[test-net-block] 이 시험 파일은 실패입니다. ${[...new Set(lines)].join(' / ')}`);
  }
  process.on('exit', report);
}

if (isTestRun()) install();
