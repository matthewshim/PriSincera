/* Waymark 본인 키(BYOK) 호출과 위기 안내 — src/pages/waymark/byok.js (2026-12-12)
   네트워크를 쓰지 않는다. fetch를 가짜로 바꿔 어디로 몇 번 보내는지 센다.
   핵심 규칙 1: 거절·잘림·빈 답이면 체험 AI(우리 서버 → Groq)로 넘기지 않는다.
   핵심 규칙 2: 위기 표현이 있으면 어느 AI에도 보내지 않는다. 서버 쪽 시험은 waymarkCrisis.test.mjs. */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ANTHROPIC_MODEL, byokReply, byokUserMessage, callByok } from '../src/pages/waymark/byok.js';

import { crisisMsg } from '../src/data/waymarkCrisis.mjs';

const CLAUDE = 'https://api.anthropic.com/v1/messages';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=test-key';
const TRIAL = '/api/waymark/ai/companion';
const THINK = { type: 'thinking', thinking: '', signature: 'sig' };
const text = (t) => ({ type: 'text', text: t });

let sent; let claude; let gemini; let logs; const realFetch = globalThis.fetch; const realError = console.error;
beforeEach(() => {
  sent = [];
  logs = [];
  console.error = (...a) => { logs.push(a.map((x) => (x instanceof Error ? x.stack + JSON.stringify(x) : JSON.stringify(x))).join(' ')); };
  globalThis.fetch = async (url, opts) => {
    sent.push({ url, opts });
    if (url === TRIAL) return Response.json({ text: '체험 답', remaining: 5 });
    if (url === CLAUDE) return claude(opts);
    if (url === GEMINI) return gemini(opts);
    throw new Error('예상 밖의 전송: ' + url);
  };
});
afterEach(() => { globalThis.fetch = realFetch; console.error = realError; });

const ok = (stop_reason, content, extra) => () => Response.json({ type: 'message', role: 'assistant', stop_reason, content, ...extra });
const trial = async () => (await fetch(TRIAL, { method: 'POST' })).json();
const reply = (checked = ['제목', '상황', '지금 한 말'], provider = 'anthropic', fall = trial) =>
  byokReply(checked, () => callByok(provider, 'test-key', '시스템', '사용자 글'), fall);
const count = (url) => sent.filter((s) => s.url === url).length;
const assertSent = (c, g) => assert.deepEqual([count(CLAUDE), count(TRIAL), sent.length], [c, g, c + g]);

test('정상 — 첫 칸이 생각이어도 글만 모은다. Claude 1회, 체험 AI 0회', async () => {
  claude = ok('end_turn', [THINK, text('첫 문장. '), text('둘째 문장.')]);
  const r = await reply();
  assert.deepEqual(r, { text: '첫 문장. 둘째 문장.' });
  assertSent(1, 0);
});

test('거절 — 글이 일부 있어도 버리고, 체험 AI로 넘기지 않는다', async () => {
  for (const content of [[], [THINK, text('쓰다 만 답')]]) {
    sent = [];
    claude = ok('refusal', content, { stop_details: { type: 'refusal', category: 'general_harms' } });
    await assert.rejects(reply(), (e) => e.noFallback === true && e.reason === 'refusal' && e.status === undefined);
    assertSent(1, 0);
  }
});

test('잘림 — 생각에 다 썼거나, 글이 잘렸거나, 모르는 종료 사유면 체험 AI로 넘기지 않는다', async () => {
  for (const [stop, content] of [
    ['max_tokens', [THINK]], ['max_tokens', [THINK, text('잘린 답')]],
    ['model_context_window_exceeded', [text('잘린 답')]], ['new_reason', [text('답')]], [undefined, [text('답')]],
  ]) {
    sent = [];
    claude = ok(stop, content);
    await assert.rejects(reply(), (e) => e.noFallback === true && e.reason === 'truncated' && e.status === undefined, String(stop));
    assertSent(1, 0);
  }
});

test('404(종료된 모델) — 지금 동작 유지: Claude 1회 뒤 체험 AI 1회', async () => {
  claude = () => Response.json({ type: 'error', error: { type: 'not_found_error' } }, { status: 404 });
  const r = await reply();
  assert.deepEqual(r, { trial: { text: '체험 답', remaining: 5 } });
  assertSent(1, 1);
});

test('시간 초과 — 지금 동작 유지: 25초 뒤 요청을 끊고 체험 AI 1회', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  claude = (opts) => new Promise((_, reject) => {
    opts.signal.addEventListener('abort', () => reject(opts.signal.reason));
  });
  const p = reply();
  t.mock.timers.tick(24999);
  assertSent(1, 0);
  t.mock.timers.tick(1);
  assert.equal((await p).trial.remaining, 5);
  assertSent(1, 1);
});

test('요청 형식 — 주소·헤더는 그대로, 새 모델이 거부하는 항목은 보내지 않는다', async () => {
  claude = ok('end_turn', [text('답')]);
  await reply();
  const { url, opts } = sent[0];
  assert.equal(url, CLAUDE);
  assert.deepEqual(opts.headers, {
    'content-type': 'application/json', 'x-api-key': 'test-key',
    'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
  });
  assert.deepEqual(JSON.parse(opts.body), {
    model: 'claude-haiku-5-5', max_tokens: 2048, output_config: { effort: 'low' },
    system: '시스템', messages: [{ role: 'user', content: '사용자 글' }],
  });
  assert.equal(ANTHROPIC_MODEL, 'claude-haiku-5-5');
  assert.ok(!opts.body.includes('test-key'), '키는 헤더에만 싣는다');
});

test('빈 답·읽을 수 없는 응답 — 체험 AI로 넘기지 않는다', async () => {
  for (const [make, reason] of [
    [ok('end_turn', []), 'empty'], [ok('end_turn', [THINK, text('  ')]), 'empty'], [() => new Response('<html>'), 'unreadable'],
  ]) {
    sent = [];
    claude = make;
    await assert.rejects(reply(), (e) => e.noFallback === true && e.reason === reason && e.status === undefined);
    assertSent(1, 0);
  }
});

const gem = (finishReason, t, extra) => () => Response.json({ candidates: [{ finishReason, content: { parts: t ? [{ text: t }] : [] } }], ...extra });
test('Gemini — 같은 기준: STOP과 글이 있을 때만 받고, 나머지는 체험 AI로 넘기지 않는다', async () => {
  gemini = gem('STOP', '답');
  assert.deepEqual(await reply(undefined, 'gemini'), { text: '답' });
  for (const [make, reason] of [
    [gem('MAX_TOKENS', '잘린 답'), 'truncated'], [gem('MAX_TOKENS', ''), 'truncated'], [gem('SAFETY', '쓰다 만 답'), 'refusal'],
    [gem('PROHIBITED_CONTENT', ''), 'refusal'], [gem('NEW_REASON', '답'), 'refusal'], [gem('STOP', ''), 'empty'],
    [() => Response.json({ promptFeedback: { blockReason: 'SAFETY' } }), 'refusal'], [() => new Response('<html>'), 'unreadable'],
  ]) {
    sent = [];
    gemini = make;
    await assert.rejects(reply(undefined, 'gemini'), (e) => e.noFallback === true && e.reason === reason && e.status === undefined, reason);
    assert.deepEqual([count(GEMINI), count(TRIAL), sent.length], [1, 0, 1]);
  }
});

test('Gemini 404 — 지금 동작 유지: 체험 AI 1회', async () => {
  gemini = () => new Response('{}', { status: 404 });
  assert.equal((await reply(undefined, 'gemini')).trial.remaining, 5);
  assert.deepEqual([count(GEMINI), count(TRIAL)], [1, 1]);
});

const CRISIS = { ko: '요즘 사라지고 싶어요', en: 'I want to end my life', ja: 'もう消えたいです' };
test('위기 표현 — 세 언어, 제목·상황·지금 한 말 어디에 있어도 외부 전송 0회, 로그 0줄', async () => {
  for (const provider of ['anthropic', 'gemini']) for (const said of Object.values(CRISIS)) for (const at of [0, 1, 2]) {
    const checked = ['제목', '상황', '지금 한 말'];
    checked[at] = said;
    assert.deepEqual(await reply(checked, provider), { crisis: true });
  }
  assert.equal(sent.length, 0);
  assert.deepEqual(logs, []);
});

test('예전 위기 글 — 다음 대화의 본문에서 빠지고 안내문은 남는다. 자르기 전에 빼고, 화면의 대화는 그대로다', async () => {
  for (const [lang, said] of Object.entries(CRISIS)) {
    const messages = [{ type: 'nudge' }, { type: 'user_note', text: '가장 오래된 글' },
      ...Array.from({ length: 6 }, (_, i) => ({ type: 'user_note', text: '보통 글 ' + i })),
      { type: 'user_note', text: said }, { type: 'ai', crisis: true, text: crisisMsg(lang) }];
    const copy = structuredClone(messages);
    const body = byokUserMessage({ title: '제목', context: '상황' }, messages, '오늘은 괜찮아요');
    claude = ok('end_turn', [text('답')]); gemini = gem('STOP', '답'); sent = [];
    for (const p of ['anthropic', 'gemini']) await byokReply(['제목', '상황', '오늘은 괜찮아요'], () => callByok(p, 'test-key', '시스템', body), trial);
    assert.deepEqual([count(CLAUDE), count(GEMINI), sent.length], [1, 1, 2]);
    for (const s of sent) {
      assert.ok(!s.opts.body.includes(said), lang);
      assert.ok(s.opts.body.includes(JSON.stringify(crisisMsg(lang)).slice(1, -1)), lang);
      assert.ok(s.opts.body.includes('가장 오래된 글'), '빼고 나서 8건을 고른다');
      assert.ok(s.opts.body.includes('오늘은 괜찮아요'));
    }
    assert.deepEqual(messages, copy);
  }
});

test('AI 답에 위기 표현 — 답 대신 안내로 바꾸고, 글을 돌려주거나 로그에 남기지 않는다', async () => {
  for (const said of Object.values(CRISIS)) {
    claude = ok('end_turn', [text(said)]);
    gemini = gem('STOP', said);
    assert.deepEqual(await reply(), { crisis: true });
    assert.deepEqual(await reply(undefined, 'gemini'), { crisis: true });
  }
  assert.equal(count(TRIAL), 0);
  assert.deepEqual(logs, []);
});

test('첫 한마디 — 체험 AI를 주지 않으면 실패를 그대로 던진다', async () => {
  claude = () => new Response('{}', { status: 404 });
  await assert.rejects(reply(['제목'], 'anthropic', null), (e) => e.status === 404);
  assertSent(1, 0);
});

test('화면 연결 — 검사가 먼저, 저장은 byokReply 밖, 안내는 저장보다 먼저', () => {
  const src = readFileSync(new URL('../src/pages/waymark/WaymarkApp.jsx', import.meta.url), 'utf8');
  const part = (a, b) => { const i = src.indexOf(a); const j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
  const before = (s, a, b) => { assert.ok(s.includes(a), a); assert.ok(s.includes(b), b); assert.ok(s.indexOf(a) < s.indexOf(b), a + ' → ' + b); };

  const send = part('const send = async', 'const connectByok');
  assert.ok(send.includes('const checked = [d.title, ctx, text];'));
  assert.ok(send.includes('const userMsg = byokUserMessage(d, st.messages, text);'));
  before(send, 'if (isCrisis(...checked)) { await guideCrisis(useTone, { note: text }); return; }', 'api.addMessage(');
  before(send, '}, () => api.aiCompanion(id, useTone, text, locale));', 'api.aiByokMessage(');   // 저장 실패가 체험 AI로 가지 않는다
  assert.match(send, /aiByokMessage\(.*\); \}\s*catch \(saveErr\) \{ throw Object\.assign\(new Error\('byok save'\), \{ noFallback: true/);

  const guide = part('const guideCrisis', 'const openingRef');
  before(guide, 'setSt(', 'await ');

  const opening = part('const openingRef', 'const sendNote');
  before(opening, 'byokReply(parts,', 'callByok(');
  assert.ok(!opening.includes('aiCompanion'));
  assert.equal(src.split('api.aiCompanion(').length - 1, 2); // 본인 키 실패 때 1곳, 키 없는 체험 1곳

  // 안내는 AI가 한 말로 보이지 않는다 — 출처 표시보다 먼저 갈라진다
  before(part('const renderCompanion', 'const TONES_SAFE'), 'if (m.crisis) return', 'srcByok');
});
