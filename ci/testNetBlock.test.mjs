// 시험이 운영에 연결하지 않는다 (WL:iwKvbFdDMKbpwpCussUZ) — 가짜를 일부러 뺀 시험을 따로 띄워 막히고 실패하는 것을 본다.
// 띄우는 시험은 이름 조회와 연결의 입구에서 막히므로 이 컴퓨터 밖으로 나가지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isLocal, isTestRun, targetOf } from '../pipeline/src/lib/test-net-block.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = (f) => pathToFileURL(path.join(ROOT, f)).href;
const BLOCK = `import '${url('pipeline/src/lib/test-net-block.mjs')}';\n`;

/* 이 시험의 표시를 물려주지 않는다 — 새로 띄운 시험이 스스로 켜지는지 본다 */
function run(body, { runner = true, name = 'x.test.mjs', env = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'netblock-'));
  try {
    const f = path.join(dir, name); fs.writeFileSync(f, body);
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(NODE_TEST_CONTEXT|PRISINCERA_TEST_NET_LOG|NODE_OPTIONS|GEMINI_API_KEY|SMTP_.*)$/.test(k)));
    const r = spawnSync(process.execPath, [...(runner ? ['--test'] : []), f], { cwd: ROOT, env: { ...clean, ...env }, encoding: 'utf8', timeout: 30_000 });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const T = (body) => `import { test } from 'node:test';\ntest('오류를 삼키는 시험', async () => { try { ${body} } catch {} });\n`;

/* 주소는 예약된 .invalid 를 쓴다 — 막기가 고장 나도 실제 서비스로 가지 않는다 */
const CASES = {
  fetch: T(`await fetch('https://x.invalid/');`),
  https: `import https from 'node:https';\n${T(`await new Promise((r) => https.get('https://x.invalid/').on('error', r));`)}`,
  'IP 주소': `import net from 'node:net';\n${T(`await new Promise((r) => net.connect(443, '192.0.2.1').on('error', r));`)}`,
  tls: `import tls from 'node:tls';\n${T(`await new Promise((r) => tls.connect({ host: '192.0.2.1', port: 443 }).on('error', r));`)}`,
  'http2(gRPC 가 쓰는 것)': `import http2 from 'node:http2';\n${T(`await new Promise((r) => http2.connect('https://x.invalid').on('error', r));`)}`,
  '이름 조회': `import { lookup } from 'node:dns/promises';\n${T(`await lookup('x.invalid');`)}`,
  '이름 풀이를 직접 넘긴 연결': `import http from 'node:http';\n${T(`await new Promise((r) => http.get({ host: 'x.invalid', lookup: (n, o, cb) => cb(null, o.all ? [{ address: '192.0.2.1', family: 4 }] : '192.0.2.1', 4) }).on('error', r));`)}`,
  '이어 둔 UDP': `import dgram from 'node:dgram';\n${T(`const s = dgram.createSocket('udp4'); try { await new Promise((r) => s.connect(9, '192.0.2.1', r)); s.send('x'); } finally { s.close(); }`)}`,
  UDP: `import dgram from 'node:dgram';\n${T(`const s = dgram.createSocket('udp4'); try { s.send('x', 9, '192.0.2.1'); } finally { s.close(); }`)}`,
};

for (const [name, body] of Object.entries(CASES)) {
  test(`막힘 — ${name}: 오류를 삼켜도 시험 파일이 실패한다`, () => {
    const r = run(BLOCK + body);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /이 시험 파일은 실패입니다\. 시험 중 밖으로 나가는 (연결|이름 조회|UDP) 막음/);
  });
}

test('파일 하나를 node 로 바로 돌려도 막힌다', () => {
  const r = run(BLOCK + CASES.fetch, { runner: false });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /막음: x\.invalid/);
});

/* 운영 모듈 — 막기 줄을 시험에 적지 않아도 저절로 켜진다. 프로젝트와 주소는 없는 이름으로 둔다 */
const MODULES = {
  Firestore: `import { db } from '${url('pipeline/src/lib/firestore.mjs')}';\n${T(`await db.collection('x').get();`)}`,
  '로그인 확인': `import { auth } from '${url('pipeline/src/lib/firestore.mjs')}';\n${T(`await auth.getUser('x');`)}`,
  저장소: `import { storage } from '${url('pipeline/src/lib/firestore.mjs')}';\n${T(`await storage.bucket('no-such-bucket').file('x').download();`)}`,
  GA4: `import { runReport } from '${url('pipeline/src/lib/ga4-relearn.mjs')}';\n${T(`await runReport({});`)}`,
  메일: `import { verifyConnection } from '${url('pipeline/src/lib/mailer.mjs')}';\n${T(`await verifyConnection();`)}`,
  Gemini: `import { callGemini } from '${url('pipeline/src/lib/gemini.mjs')}';\n${T(`await callGemini('x', 1, {}, { recordUsage: false });`)}`,
};
for (const [name, body] of Object.entries(MODULES)) {
  test(`운영 모듈 — ${name}: 가짜를 빠뜨리면 실패한다`, () => {
    const r = run(body, { env: { HOME: os.tmpdir(), CLOUDSDK_CONFIG: path.join(os.tmpdir(), 'no-gcloud'), GOOGLE_CLOUD_PROJECT: 'test', GCP_PROJECT_ID: 'test', GEMINI_API_KEY: 'not-a-key', SMTP_HOST: 'smtp.invalid', SMTP_USER: 'x', SMTP_PASS: 'x' } });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /\[test-net-block\] 이 시험 파일은 실패입니다/);
  });
}

test('이 컴퓨터 안의 서버는 그대로 — 통과하고 아무 말도 하지 않는다', () => {
  const r = run(`${BLOCK}import http from 'node:http';\nimport { test } from 'node:test';\nimport assert from 'node:assert/strict';
test('로컬', async () => { const s = http.createServer((q, a) => a.end('ok')); await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try { for (const h of ['127.0.0.1', 'localhost']) { const r = await fetch('http://' + h + ':' + s.address().port).catch(() => null); if (h === '127.0.0.1') assert.equal(await r.text(), 'ok'); } } finally { s.close(); s.closeAllConnections(); } });\n`);
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /test-net-block\]/);
});

test('시험이 띄운 자식 프로세스의 연결도 막고 시험을 실패시킨다', () => {
  const child = `import '${url('pipeline/src/lib/test-net-block.mjs')}'; await fetch('https://child.invalid/').catch(() => {});`;
  const r = run(`${BLOCK}import { spawnSync } from 'node:child_process';\nimport { test } from 'node:test';\ntest('자식', () => { spawnSync(process.execPath, ['--input-type=module', '-e', ${JSON.stringify(child)}]); });\n`);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /막음: child\.invalid/);
});

test('운영에서는 켜지지 않는다 — 서버·배포 잡·운영 도구', () => {
  for (const f of ['/app/server.mjs', '/app/src/composer.mjs', `${ROOT}/ci/worklog.mjs`, `${ROOT}/ci/report.mjs`]) assert.equal(isTestRun({}, ['node', f]), false, f);
  assert.equal(isTestRun({}, ['node']), false);
  const r = run(`${BLOCK}import net from 'node:net';\nimport dns from 'node:dns';\nconsole.log('입구', net.Socket.prototype.connect.name, dns.lookup.name, process.env.PRISINCERA_TEST_NET_LOG === undefined);\n`, { runner: false, name: 'tool.mjs' });
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /blocked/);
  assert.match(r.out, /입구 \S* ?lookup true/);
});

test('이중 잠금 — Cloud Run 서비스·잡에서는 다른 조건이 모두 맞아도 켜지지 않는다', () => {
  const on = { NODE_TEST_CONTEXT: 'child-v8', PRISINCERA_TEST_NET_LOG: '/tmp/x' };
  assert.equal(isTestRun(on, ['node', '/app/a.test.mjs']), true);
  for (const lock of [{ K_SERVICE: 'web' }, { CLOUD_RUN_JOB: 'composer' }]) {
    assert.equal(isTestRun({ ...on, ...lock }, ['node', '/app/a.test.mjs']), false);
    const r = run(`${BLOCK}import net from 'node:net';\nimport dns from 'node:dns';\nconsole.log('입구', net.Socket.prototype.connect.name, dns.lookup.name);\n`, { runner: false, env: { ...on, ...lock } });   // 연결은 하지 않고 입구가 원래 함수인지만 본다
    assert.equal(r.code, 0, r.out); assert.doesNotMatch(r.out, /blocked/); assert.match(r.out, /입구 .*lookup/);
  }
});

test('판정 — 이 컴퓨터 주소와 연결할 곳', () => {
  for (const h of [undefined, 'localhost', '127.0.0.1', '127.5.5.5', '::1', '[::1]', '::ffff:127.0.0.1']) assert.equal(isLocal(h), true, String(h));
  for (const h of ['firestore.googleapis.com', '10.0.0.1', '192.168.0.2', 'localhost.evil.test', '127.0.0.1.evil.test', '169.254.169.254', 'metadata.google.internal']) assert.equal(isLocal(h), false, h);
  assert.equal(targetOf([443, 'a.test']), 'a.test'); assert.equal(targetOf([{ host: 'a.test', port: 1 }]), 'a.test');
  assert.equal(targetOf([[{ host: 'a.test', port: 1 }, null]]), 'a.test'); assert.equal(targetOf([8080]), 'localhost');
  assert.equal(targetOf(['/tmp/a.sock']), null); assert.equal(targetOf([{ path: '/tmp/a.sock' }]), null);
});

test('밖으로 나가는 서버·파이프라인 모듈은 막기를 맨 앞에서 부른다 — 새 모듈도 여기서 걸린다', () => {
  const OUT = /(?:from|import\()\s*'(?:firebase-admin|google-auth-library|@google\/|@google-cloud\/|@octokit\/|nodemailer|web-push|rss-parser|node:https?'|node:http2|node:tls|node:net')|(?<![.\w])fetch\(/;
  const dirs = ['.', 'pipeline/src', 'pipeline/src/lib', 'pipeline/src/services', 'pipeline/src/repositories', 'src/data'];
  /* 손으로만 돌리는 일회성 도구 — 시험이 불러오지 않는다 */
  const MANUAL = /^(test-|vite\.config|pipeline\/src\/(migrate-|init-))/;
  const bad = [];
  for (const d of dirs) for (const n of fs.readdirSync(path.join(ROOT, d))) {
    const f = path.posix.join(d, n);
    if (!/\.mjs$/.test(n) || MANUAL.test(f) || n === 'test-net-block.mjs') continue;
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    if (OUT.test(src) && !/^\s*import '[./\w-]*\/test-net-block\.mjs';/.test(src)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

/* 밖으로 나갈 수 있는 것 — node: 를 붙이든 안 붙이든, 따옴표가 어느 쪽이든, import·동적 import·require 모두. 위 OUT 식의 패키지도 */
const NET = /(?<![.\w])fetch\b|(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"](?:(?:node:)?(?:https?|http2|net|tls|dgram|dns(?:\/promises)?)['"]|(?:firebase-admin|google-auth-library|nodemailer|web-push|rss-parser)['"/]|@google\/|@google-cloud\/|@octokit\/)/;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('시험 파일 점검의 판정 — 이름을 어떻게 써도 밖으로 나갈 수 있는 것을 알아챈다(SEC-1215-14)', () => {
  const yes = [
    "import https from 'https';", 'import https from "https";', "import http from 'http';", "import * as net from 'net';", "import tls from 'tls';",
    "import dns from 'dns';", "import { lookup } from 'dns/promises';", "import dgram from 'dgram';", "import http2 from 'http2';",
    "import https from 'node:https';", 'import net from "node:net";', "const https = require('https');", 'const net = require("net");',
    "const { request } = require('node:http');", "const m = await import('https');", 'const m = await import("node:tls");', "import 'net';",
    "import admin from 'firebase-admin';", 'import { getFirestore } from "firebase-admin/firestore";', "const nodemailer = require('nodemailer');",
    "const w = await import('web-push');", "import { Octokit } from '@octokit/rest';", "import { Storage } from '@google-cloud/storage';",
    "import { GoogleAuth } from 'google-auth-library';", "import Parser from 'rss-parser';", 'await fetch(url);',
  ];
  const no = [
    "import fs from 'node:fs';", "import path from 'path';", "import { test } from 'node:test';", "import x from './net.mjs';", "import y from 'netlify-cli';",
    "import z from 'https-proxy-agent-free';", "const a = 'https';", "obj.fetch(x);", "import admin from './firebase-admin-fake.mjs';",
  ];
  for (const s of yes) assert.ok(NET.test(strip(s)), s);
  for (const s of no) assert.ok(!NET.test(strip(s)), s);
  assert.ok(!NET.test(strip("// import https from 'https';\n/* require('net') */")), '주석은 보지 않는다');
});

test('시험 파일 — 밖으로 나갈 수 있는 것은 모두 막기가 켜진다(새 시험도 여기서 걸린다)', () => {
  const walk = (start) => {   // 시험 파일에서 import 로 닿는 레포 파일 전부
    const seen = new Set(), todo = [start];
    while (todo.length) {
      const f = todo.pop();
      if (seen.has(f) || !fs.existsSync(f) || !fs.statSync(f).isFile()) continue;
      seen.add(f);
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/^\s*(?:import|export)\s[^;]*?['"](\.[^'"]+)['"]|^import ['"](\.[^'"]+)['"]|(?:import|require)\(\s*['"](\.[^'"]+)['"]\s*\)/gm)) todo.push(path.resolve(path.dirname(f), m[1] || m[2] || m[3]));
    }
    return [...seen];
  };
  const bad = [];
  for (const n of fs.readdirSync(path.join(ROOT, 'ci')).filter((x) => x.endsWith('.test.mjs'))) {
    const all = walk(path.join(ROOT, 'ci', n));
    if (all.some((f) => f.endsWith('/test-net-block.mjs'))) continue;
    if (all.some((f) => NET.test(strip(fs.readFileSync(f, 'utf8'))))) bad.push(n);
  }
  assert.deepEqual(bad, [], "첫 줄에 import '../pipeline/src/lib/test-net-block.mjs'; 를 넣어 주십시오");
});
