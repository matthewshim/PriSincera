/* Waymark 본인 키(BYOK) Claude 호출 — src/pages/waymark/byok.js (2026-12-12)
   네트워크를 쓰지 않는다. fetch를 가짜로 바꿔 어디로 몇 번 보내는지 센다.
   핵심 규칙: Claude가 거절하거나 답이 잘리면 체험 AI(우리 서버 → Groq)로 넘기지 않는다. */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ANTHROPIC_MODEL, answerWithByok, callByok } from '../src/pages/waymark/byok.js';

const CLAUDE = 'https://api.anthropic.com/v1/messages';
const TRIAL = '/api/waymark/ai/companion';
const THINK = { type: 'thinking', thinking: '', signature: 'sig' };
const text = (t) => ({ type: 'text', text: t });

let sent; let claude; const realFetch = globalThis.fetch; const realError = console.error;
beforeEach(() => {
  sent = [];
  console.error = () => {};
  globalThis.fetch = async (url, opts) => {
    sent.push({ url, opts });
    if (url === TRIAL) return Response.json({ text: '체험 답', remaining: 5 });
    if (url === CLAUDE) return claude(opts);
    throw new Error('예상 밖의 전송: ' + url);
  };
});
afterEach(() => { globalThis.fetch = realFetch; console.error = realError; });

const ok = (stop_reason, content, extra) => () => Response.json({ type: 'message', role: 'assistant', stop_reason, content, ...extra });
const trial = async () => (await fetch(TRIAL, { method: 'POST' })).json();
/* 화면의 send()와 같은 순서: 호출 → 빈 답 검사 → 저장. 저장한 글을 돌려준다 */
async function reply() {
  let saved = null;
  const fell = await answerWithByok(async () => {
    const t = await callByok('anthropic', 'test-key', '시스템', '사용자 글');
    if (!t) throw Object.assign(new Error('empty'), { status: 502 });
    saved = t;
  }, trial);
  return { saved, fell };
}
const count = (url) => sent.filter((s) => s.url === url).length;
const assertSent = (c, g) => assert.deepEqual([count(CLAUDE), count(TRIAL), sent.length], [c, g, c + g]);

test('정상 — 첫 칸이 생각이어도 글만 모은다. Claude 1회, 체험 AI 0회', async () => {
  claude = ok('end_turn', [THINK, text('첫 문장. '), text('둘째 문장.')]);
  const r = await reply();
  assert.equal(r.saved, '첫 문장. 둘째 문장.');
  assert.equal(r.fell, null);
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
  assert.equal(r.saved, null);
  assert.equal(r.fell.remaining, 5);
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
  assert.equal((await p).fell.remaining, 5);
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

test('화면 연결 — 대화는 answerWithByok 한 곳으로만 넘기고, 첫 한마디는 체험 AI를 부르지 않는다', () => {
  const src = readFileSync(new URL('../src/pages/waymark/WaymarkApp.jsx', import.meta.url), 'utf8');
  assert.match(src, /await answerWithByok\(async \(\) => \{[\s\S]*?\}, \(\) => api\.aiCompanion\(/);
  const opening = src.slice(src.indexOf('const openingRef'), src.indexOf('const sendNote'));
  assert.ok(opening.includes('callByok('));
  assert.ok(!opening.includes('aiCompanion'));
  assert.equal(src.split('api.aiCompanion(').length - 1, 2); // 본인 키 실패 때 1곳, 키 없는 체험 1곳
});
