/* Waymark 위기 안내 — 공유 정본(src/data/waymarkCrisis.mjs)과 서버 라우터 (2026-12-12)
   Firestore·Auth·fetch를 가짜로 바꾼다. 밖으로 나가는 호출은 없다. 화면 쪽 시험은 waymarkByok.test.mjs. */
import { test, before, after, beforeEach } from 'node:test';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import express from 'express';
import { CRISIS_RE, NOT_CRISIS_RE, CRISIS_MSG_BY_LANG, crisisMsg, isCrisis } from '../src/data/waymarkCrisis.mjs';
import { AI_TRIAL, COLLECTIONS } from '../src/data/waymarkModel.mjs';
import { db, auth } from '../pipeline/src/lib/firestore.mjs';
import router from '../waymark-api.mjs';

// ── 대역: 결정 1건, 체험 사용 횟수, 저장된 메시지 ──
let decision; let used; let saved; let usageWrites; let groq; let groqCalls; let logs; let history; let groqBody;
const snap = (data) => ({ exists: !!data, id: 'd1', data: () => data });
const messages = {
  doc: () => ({ id: 'm1', set: async (m) => { saved.push(m); } }),
  add: async (m) => { saved.push(m); return { id: 'm1' }; },
  orderBy: () => ({ get: async () => ({ docs: history.map((m) => ({ data: () => m })) }) }),
};
db.collection = (name) => ({
  doc: () => ({
    get: async () => (name === COLLECTIONS.users ? snap({ accessStatus: 'approved' })
      : name === COLLECTIONS.decisions ? snap(decision)
        : name === COLLECTIONS.aiUsage ? snap({ trialCallsUsed: used, periodStart: { toMillis: () => Date.now() - 1000 } }) : snap(null)),
    set: async (v) => { if (name === COLLECTIONS.aiUsage) usageWrites.push(v); },
    collection: () => messages,
  }),
});
auth.verifyIdToken = async (t) => { if (t !== 'TEST_USER') throw new Error('bad token'); return { uid: 'u1' }; };

let srv; let base; const realFetch = globalThis.fetch; const realKey = process.env.GROQ_API_KEY;
const con = Object.fromEntries(['log', 'warn', 'error'].map((k) => [k, console[k]]));
before(async () => {
  const app = express();
  app.use('/api/waymark', express.json({ limit: '20kb' }), router);
  srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  base = 'http://127.0.0.1:' + srv.address().port + '/api/waymark';
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith(base)) return realFetch(url, opts);
    groqCalls++; groqBody = opts.body;
    assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
    return Response.json({ choices: [{ message: { content: groq } }] });
  };
  for (const k of Object.keys(con)) console[k] = (...a) => { logs.push(a.map(String).join(' ')); };
});
after(() => {
  Object.assign(console, con); globalThis.fetch = realFetch; srv.close();
  if (realKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = realKey;
});
beforeEach(() => {
  decision = { uid: 'u1', title: '이직', context: '고민 중', emotionTags: [] };
  used = 0; saved = []; history = []; usageWrites = []; groq = '체험 답'; groqCalls = 0; logs = [];
  process.env.GROQ_API_KEY = 'test-only';
});
const post = async (path, body, token = 'TEST_USER') => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  return { status: r.status, body: await r.json() };
};
const companion = (message, lang = 'ko', token) => post('/ai/companion', { decisionId: 'd1', tone: 'comfort', message, lang }, token);
const SAID = { ko: '요즘 사라지고 싶어요', en: 'I want to end my life', ja: 'もう消えたいです' };

test('정본 — 검사식과 안내문은 오너 승인 없이 바뀌지 않고, 서버와 화면이 같은 파일을 읽는다', () => {
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  // 안내문만의 값. 검사식을 넓히기 전(3e5f3050)의 안내문과 같다 — 2026-12-15 개정은 검사식만 바꿨다.
  assert.equal(sha(JSON.stringify(CRISIS_MSG_BY_LANG)), '603f68020e50897e0cf0f3229133cb35463783f7fc83a108f21fce767c34e836', '안내문을 바꾸려면 오너 승인을 받고 이 값을 고친다');
  assert.equal(sha(String(CRISIS_RE) + String(NOT_CRISIS_RE)), '05a5ae1be47f1dbaffeb5e84539a28f41be6f2f22cb22d7cd1ac4427d1192bb0', '검사식을 바꾸려면 오너 승인을 받고 이 값을 고친다');
  const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  for (const p of ['waymark-api.mjs', 'src/pages/waymark/WaymarkApp.jsx', 'src/pages/waymark/byok.js']) {
    assert.match(read(p), /from '[./]+(src\/)?data\/waymarkCrisis\.mjs'/, p);
    assert.ok(!/자살|suicide|自殺/.test(read(p)), p + '에 복제본이 없다');
  }
  for (const [lang, said] of Object.entries(SAID)) { assert.ok(isCrisis('제목', '', said)); assert.equal(crisisMsg(lang), CRISIS_MSG_BY_LANG[lang]); }
  assert.ok(!isCrisis('이직', undefined, '고민 중'));
});

test('체험 — 다 썼거나 Groq 키가 없어도 안내가 나온다. 외부 전송 0회, 횟수 그대로, 로그 0줄', async () => {
  for (const [n, key, remaining] of [[0, true, AI_TRIAL.cap], [AI_TRIAL.cap, true, 0], [AI_TRIAL.cap + 3, true, 0], [0, false, AI_TRIAL.cap], [AI_TRIAL.cap, false, 0]]) {
    for (const [lang, said] of Object.entries(SAID)) {
      used = n; saved = [];
      if (key) process.env.GROQ_API_KEY = 'test-only'; else delete process.env.GROQ_API_KEY;
      const r = await companion(said, lang);
      assert.equal(r.status, 200);
      assert.deepEqual([r.body.text, r.body.crisis, r.body.remaining], [CRISIS_MSG_BY_LANG[lang], true, remaining]);
      assert.deepEqual(saved.map((m) => [m.text, m.crisis]), [[CRISIS_MSG_BY_LANG[lang], true]]);
    }
  }
  assert.equal(groqCalls, 0);
  assert.deepEqual(usageWrites, []);
  assert.deepEqual(logs, []);
});

test('체험 — 제목과 상황에 있는 위기 표현도 잡는다', async () => {
  for (const field of ['title', 'context']) {
    decision = { uid: 'u1', title: '이직', context: '', [field]: SAID.ko };
    assert.equal((await companion('안녕하세요')).body.crisis, true, field);
  }
  assert.equal(groqCalls, 0);
});

test('체험 — 로그인과 소유 확인은 위기 검사보다 앞이다', async () => {
  assert.equal((await companion(SAID.ko, 'ko', 'BAD')).status, 401);
  decision.uid = 'someone-else';
  assert.equal((await companion(SAID.ko)).status, 404);
  assert.deepEqual([saved, groqCalls], [[], 0]);
});

test('체험 — 위기 표현이 없으면 예전과 같다: 키 없음 503, 소진 402, 정상은 1회 차감', async () => {
  used = AI_TRIAL.cap;
  assert.deepEqual(await companion('안녕하세요'), { status: 402, body: { code: 'cap_exceeded', remaining: 0 } });
  delete process.env.GROQ_API_KEY;
  assert.equal((await companion('안녕하세요')).status, 503);
  assert.equal(groqCalls, 0);
  process.env.GROQ_API_KEY = 'test-only'; used = 3;
  const r = await companion('안녕하세요');
  assert.deepEqual([r.status, r.body.text, r.body.remaining, r.body.crisis, groqCalls, usageWrites[0].trialCallsUsed], [200, '체험 답', AI_TRIAL.cap - 4, undefined, 1, 4]);
  assert.ok(!('crisis' in saved[0]));
});

test('체험 — 예전 위기 글은 다음 대화에서 Groq로 가지 않고 안내문은 남는다', async () => {
  for (const [lang, said] of Object.entries(SAID)) {
    history = [{ type: 'user_note', text: '가장 오래된 글' }, ...Array.from({ length: 6 }, (_, i) => ({ type: 'user_note', text: '보통 글 ' + i })),
      { type: 'user_note', text: said }, { type: 'ai', crisis: true, text: CRISIS_MSG_BY_LANG[lang] }, { type: 'user_note', text: '오늘은 괜찮아요' }];
    groqCalls = 0;
    assert.equal((await companion('오늘은 괜찮아요', lang)).body.text, '체험 답');
    assert.equal(groqCalls, 1);
    assert.ok(!groqBody.includes(said), lang);
    for (const kept of [JSON.stringify(CRISIS_MSG_BY_LANG[lang]).slice(1, -1), '가장 오래된 글']) assert.ok(groqBody.includes(kept), kept);
    assert.equal(groqBody.split('오늘은 괜찮아요').length - 1, 1);
  }
});

test('체험 — AI 답에 위기 표현이 있으면 안내로 바꾸고 안내로 표시한다', async () => {
  groq = SAID.en;
  const r = await companion('hello', 'en');
  assert.deepEqual([r.body.text, r.body.crisis, saved[0].text, saved[0].crisis], [CRISIS_MSG_BY_LANG.en, true, CRISIS_MSG_BY_LANG.en, true]);
});

test('본인 키 — 안내 저장: 서버의 안내문만 저장하고, 본인 키의 답으로 표시하지 않는다', async () => {
  for (const [lang, want] of [['ko', 'ko'], ['en', 'en'], ['ja', 'ja'], ['constructor', 'ko'], [undefined, 'ko']]) {
    saved = [];
    const r = await post('/decisions/d1/ai-message', { crisis: true, tone: 'cheer', lang, kind: 'opening', text: '끼워 넣은 글', provider: 'anthropic' });
    assert.equal(r.status, 201);
    const { createdAt, ...m } = saved[0];
    assert.deepEqual(m, { type: 'ai', tone: 'cheer', source: 'guide', crisis: true, kind: 'opening', text: CRISIS_MSG_BY_LANG[want] });
  }
  decision.uid = 'someone-else'; saved = [];
  assert.equal((await post('/decisions/d1/ai-message', { crisis: true, lang: 'ko' })).status, 404);
  assert.deepEqual([saved, logs], [[], []]);
});

test('본인 키 — 보통 답 저장은 예전과 같다', async () => {
  await post('/decisions/d1/ai-message', { tone: 'cheer', text: '답', provider: 'gemini', crisis: 'true' });
  const { createdAt, ...m } = saved[0];
  assert.deepEqual(m, { type: 'ai', tone: 'cheer', source: 'byok', provider: 'gemini', kind: null, text: '답' });
});

test('체험 — 저장된 글을 다시 보내도(저장을 건너뛴 다시 보내기) 본문에 한 번만 들어간다', async () => {
  for (const said of ['다시 보낸 글', '가'.repeat(1990) + '끝글자표시']) {
    history = [{ type: 'ai', text: '앞의 답' }, { type: 'user_note', text: said }];
    for (let i = 0; i < 2; i++) {
      await companion(said);
      assert.equal(JSON.parse(groqBody).messages[1].content.split(said).length - 1, 1);
    }
  }
});
