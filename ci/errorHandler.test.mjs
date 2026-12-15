// 마지막 오류 처리기 — 실제 앱(server.mjs)을 NODE_ENV 없이 띄워 요청을 보낸다 (SEC-1211-07 관문 A E1·E2)
// 외부로 나가는 호출 없음: Firestore·GCS 는 닿지 않는 로컬 주소, 메타데이터 서버는 127.0.0.1:9.
// 본문 해석 오류는 라우터 앞(express.json)에서 나므로 데이터 계층까지 가지 않는다.
import '../pipeline/src/lib/test-net-block.mjs';   // 띄우는 서버의 연결도 막는다 — 아래 env 로 이어 준다
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ERROR_TEXT } from '../src/data/errorResponse.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let srv; let base;
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

before(async () => {
  const port = await freePort();
  const env = { PATH: process.env.PATH, HOME: process.env.HOME || ROOT, PORT: String(port),
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:1', STORAGE_EMULATOR_HOST: 'http://127.0.0.1:1', GCE_METADATA_HOST: '127.0.0.1:9', GCP_PROJECT_ID: 'test',
    PRISINCERA_TEST_NET_LOG: process.env.PRISINCERA_TEST_NET_LOG };
  assert.equal(env.NODE_ENV, undefined);   // E2: NODE_ENV 미설정 고정
  srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(base + '/robots.txt'); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error('server did not start');
});
after(() => { if (srv) srv.kill(); });

const LEAKS = ['    at ', 'node_modules', '/app/', 'SyntaxError', 'Unexpected', ROOT];
async function hit(p, { body, type = 'application/json' }) {
  const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': type }, body });
  const text = await r.text();
  for (const s of LEAKS) assert.ok(!text.includes(s), `${p}: 응답에 '${s === ROOT ? '<레포 경로>' : s}'`);
  assert.match(r.headers.get('content-type') || '', /^application\/json/, `${p}: JSON 아님`);
  return { status: r.status, json: JSON.parse(text) };
}

test('깨진 JSON → 400 고정 JSON (공개 API·인증 전 /admin/api·waymark)', async () => {
  for (const p of ['/api/study/x', '/admin/api/stats', '/admin/api/admins', '/api/waymark/decisions']) {
    const r = await hit(p, { body: '{"a":' });
    assert.equal(r.status, 400, p); assert.deepEqual(r.json, { error: ERROR_TEXT.badJson });
  }
});

test('큰 본문 → 413 고정 JSON (/api/study 5kb, /admin/api 1mb 상한)', async () => {
  const big = (n) => JSON.stringify({ a: 'x'.repeat(n) });
  for (const [p, n] of [['/api/study/x', 6 * 1024], ['/admin/api/stats', 1100 * 1024]]) {
    const r = await hit(p, { body: big(n) });
    assert.equal(r.status, 413, p); assert.deepEqual(r.json, { error: ERROR_TEXT.tooLarge });
  }
});

test('잘못된 Content-Type·Content-Encoding(지원 안 하는 charset·인코딩) → 415 고정 JSON', async () => {
  for (const p of ['/api/study/x', '/admin/api/stats']) {
    const r = await hit(p, { body: '{}', type: 'application/json; charset=latin1' });
    assert.equal(r.status, 415, p); assert.deepEqual(r.json, { error: ERROR_TEXT.unsupported });
    const r2 = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', 'content-encoding': 'compress' }, body: '{}' });
    const t2 = await r2.text();
    assert.equal(r2.status, 415, p); assert.deepEqual(JSON.parse(t2), { error: ERROR_TEXT.unsupported });
    for (const x of LEAKS) assert.ok(!t2.includes(x));
  }
});

test('깨진 퍼센트 인코딩 GET(경로 파라미터 해석 실패) → 400 고정 JSON — 수정 전에는 GET 으로도 경로가 노출됐다(ISO 관문 B 권고)', async () => {
  const r = await fetch(base + '/api/study/daily/%E0%A4%A');
  const text = await r.text();
  for (const s of LEAKS) assert.ok(!text.includes(s), `응답에 '${s === ROOT ? '<레포 경로>' : s}'`);
  assert.equal(r.status, 400);
  assert.match(r.headers.get('content-type') || '', /^application\/json/);
  assert.deepEqual(JSON.parse(text), { error: ERROR_TEXT.badRequest });
});
