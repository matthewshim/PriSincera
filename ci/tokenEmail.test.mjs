// 구독 API 본인 확인 (SEC-1210-04) — 미들웨어를 실제 express 에 붙여 거절·허용과 server.mjs 연결을 본다.
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import { createRequireTokenEmail } from '../src/data/tokenEmail.mjs';

const TOKENS = {
  OK: { email: 'reader@example.com', email_verified: true },
  UNVERIFIED: { email: 'victim@example.com', email_verified: false },
  NO_FLAG: { email: 'victim@example.com' },
  NO_EMAIL: { email_verified: true },
};
const fakeAuth = { verifyIdToken: async (t) => { if (!TOKENS[t]) throw new Error('bad token'); return TOKENS[t]; } };

async function withApp(fn) {
  const reached = [];
  const app = express();
  const guard = createRequireTokenEmail({ loadAuth: async () => fakeAuth });
  const h = (name) => (req, res) => { reached.push([name, req.tokenEmail]); res.status(200).json({ ok: true, email: req.tokenEmail }); };
  app.post('/api/subscribe', guard, h('subscribe'));
  app.get('/api/subscribe/check', guard, h('check'));
  app.post('/api/unsubscribe', guard, h('unsubscribe'));
  // 테스트 서버는 127.0.0.1 에만 연다 — 모든 주소(::)로 열면 같은 포트를 127.0.0.1 에 먼저 잡은 다른 프로세스로
  // 요청이 가서 300초 멈춘다(EpuN 재현). 주소를 주면 바인드가 비동기라 'listening' 을 기다린다. 요청에는 10초 제한시간.
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port;
  const call = async (method, path, token) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(10_000) });
    return { status: r.status, body: await r.json() };
  };
  try { await fn(call, reached); } finally { srv.close(); }
}

const ROUTES = [['POST', '/api/subscribe'], ['GET', '/api/subscribe/check'], ['POST', '/api/unsubscribe']];

test('미인증 이메일 토큰은 세 엔드포인트 모두 403 email_unverified, 핸들러에 닿지 않음', async () => {
  await withApp(async (call, reached) => {
    for (const [m, p] of ROUTES) {
      for (const t of ['UNVERIFIED', 'NO_FLAG']) {
        const r = await call(m, p, t);
        assert.equal(r.status, 403, `${t} ${p}`);
        assert.equal(r.body.code, 'email_unverified');
      }
    }
    assert.equal(reached.length, 0);
  });
});

test('토큰 없음·무효는 401, 이메일 없는 토큰은 403 email_required', async () => {
  await withApp(async (call, reached) => {
    for (const [m, p] of ROUTES) {
      assert.equal((await call(m, p)).status, 401, `none ${p}`);
      assert.equal((await call(m, p, 'NOPE')).status, 401, `bad ${p}`);
      const r = await call(m, p, 'NO_EMAIL');
      assert.equal(r.status, 403); assert.equal(r.body.code, 'email_required');
    }
    assert.equal(reached.length, 0);
  });
});

test('정상(인증된 이메일) 토큰은 통과하고 이메일은 토큰에서 읽는다', async () => {
  await withApp(async (call, reached) => {
    for (const [m, p] of ROUTES) {
      const r = await call(m, p, 'OK');
      assert.equal(r.status, 200, p); assert.equal(r.body.email, 'reader@example.com');
    }
    assert.deepEqual(reached.map(([n]) => n), ['subscribe', 'check', 'unsubscribe']);
  });
});

test('server.mjs — 세 엔드포인트가 이 미들웨어를 쓰고, 옛 인라인 검사 함수가 없다', () => {
  const src = fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ createRequireTokenEmail \} from '\.\/src\/data\/tokenEmail\.mjs';/);
  assert.match(src, /const requireTokenEmail = createRequireTokenEmail\(\{ loadAuth:/);
  assert.doesNotMatch(src, /async function requireTokenEmail/);
  assert.match(src, /app\.post\('\/api\/subscribe', subscribeLimiter, requireTokenEmail,/);
  assert.match(src, /app\.get\('\/api\/subscribe\/check', requireTokenEmail,/);
  assert.match(src, /app\.post\('\/api\/unsubscribe', subscribeLimiter, requireTokenEmail,/);
});
