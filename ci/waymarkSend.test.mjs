/* Waymark 대화 보내기와 다시 보내기 — src/pages/waymark/sendFlow.js (2026-12-13)
   네트워크를 쓰지 않는다. 서버 저장소와 화면 상태를 흉내 내고, 밖으로 나가는 요청은 가짜 fetch가 받는다. */
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSendFlow } from '../src/pages/waymark/sendFlow.js';

const CLAUDE = 'https://api.anthropic.com/v1/messages';
const GEMINI = 'https://generativelanguage.googleapis.com/';
const answer = (t) => () => Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: t }] });
const status = (n) => () => Response.json({ error: { message: '업체 응답 원문' } }, { status: n });
const fails = (e) => async () => { throw e; };

let server; let screen; let order; let claude; let bodies; let logs; let n; let send; let over;
const realFetch = globalThis.fetch; const realError = console.error;
beforeEach(() => {
  n = 0; order = []; bodies = []; logs = []; over = {}; claude = answer('답');
  server = []; screen = { messages: [], input: '', error: null, busy: false, notes: [] };
  send = createSendFlow();
  console.error = (...a) => { logs.push(a.map((x) => (x instanceof Error ? x.stack + JSON.stringify(x) : JSON.stringify(x))).join(' ')); };
  globalThis.fetch = async (url, opts) => {
    if (url.startsWith(GEMINI)) { order.push('gemini'); return Response.json({ error: { message: '업체 응답 원문' } }, { status: 500 }); }
    assert.equal(url, CLAUDE, '예상 밖의 전송');
    order.push('claude'); bodies.push(JSON.parse(opts.body).messages[0].content);
    return claude(opts);
  };
});
afterEach(() => { globalThis.fetch = realFetch; console.error = realError; });

const put = (m) => { const x = { id: 'm' + (++n), ...m }; server.push(x); return x; };
const api = {
  addMessage: async (id, text) => { order.push('저장'); if (over.addMessage) await over.addMessage(); return { id: put({ type: 'user_note', text }).id }; },
  aiByokMessage: async (id, tone, text) => { order.push('답 저장'); if (over.aiByokMessage) await over.aiByokMessage(); put({ type: 'ai', text }); },
  aiCompanion: async (id, tone, text) => { order.push('체험'); if (over.aiCompanion) await over.aiCompanion(); put({ type: 'ai', text: '체험 답' }); return { remaining: 4 }; },
};
const type = async (text, o = {}) => {
  screen.input = ''; screen.error = null;
  await send({
    id: 'd1', d: { title: '이직', context: '고민 중' }, messages: screen.messages, text, tone: 'comfort', locale: 'ko', byok: 'anthropic', api,
    readKey: async () => ({ provider: 'anthropic', key: 'test-key' }),
    ui: {
      show: (m) => { screen.messages = [...screen.messages, m]; }, drop: (t) => { screen.messages = screen.messages.filter((m) => m.id !== t); },
      guide: async ({ note } = {}) => { order.push('안내'); if (note) put({ type: 'user_note', text: note }); put({ type: 'ai', crisis: true, text: '안내문' }); screen.messages = [...server]; },
      busy: (b) => { screen.busy = b; }, remaining: () => {}, keyGone: () => screen.notes.push('keyGone'),
      reload: () => { if (!over.noReload) screen.messages = [...server]; }, restore: (t) => { screen.input = screen.input.trim() ? screen.input : t; },
      error: (k) => { screen.error = k; },
    },
    ...o,
  });
};
const mine = (text, list = server) => list.filter((m) => m.type === 'user_note' && m.text === text).length;
const times = (body, text) => body.split(text).length - 1;

test('실패 — 글은 대화에 남고 입력창에 돌아온다. 체험 AI 0회, 로그에 글·키·업체 응답이 없다', async () => {
  for (const [make, key] of [[status(401), 'byokBadKey'], [status(403), 'byokBadKey'], [status(402), 'aiRetry'], [status(404), 'aiRetry'], [status(429), 'aiRetry'],
    [status(500), 'aiRetry'], [status(503), 'aiRetry'], [fails(new TypeError('Failed to fetch')), 'aiRetry'], [fails(new DOMException('끊음', 'AbortError')), 'aiRetry']]) {
    server = []; screen.messages = []; order = []; send = createSendFlow(); claude = make;
    await type('내가 쓴 글');
    assert.deepEqual(order, ['저장', 'claude']);
    assert.equal(mine('내가 쓴 글', screen.messages), 1);
    assert.deepEqual([screen.input, screen.error, screen.busy], ['내가 쓴 글', key, false]);
  }
  assert.ok(!/내가 쓴 글|test-key|업체 응답/.test(logs.join('\n')));
});

test('다시 보내기 — 저장은 건너뛰고 AI만 부른다. 저장 1건, 화면 1줄, 본문에 한 번', async () => {
  for (const noReload of [false, true]) {       // 실패 뒤 다시 불러오기가 늦거나 실패해도 같다
    server = []; screen.messages = []; order = []; bodies = []; send = createSendFlow(); over = { noReload };
    claude = status(529); await type('같은 글');
    await type('같은 글');                       // 두 번 이어서 실패해도
    claude = answer('답'); over = {}; await type('같은 글');
    assert.deepEqual(order, ['저장', 'claude', 'claude', 'claude', '답 저장']);
    assert.deepEqual([mine('같은 글'), mine('같은 글', screen.messages), screen.input, screen.error], [1, 1, '', null]);
    assert.deepEqual(bodies.map((b) => times(b, '같은 글')), [1, 1, 1]);
  }
});

test('고친 글은 새 글로 저장한다. 앞의 글은 대화로 들어간다', async () => {
  claude = status(500); await type('처음 글');
  claude = answer('답'); await type('고친 글');
  assert.deepEqual(order, ['저장', 'claude', '저장', 'claude', '답 저장']);
  assert.deepEqual([mine('처음 글'), mine('고친 글')], [1, 1]);
  assert.deepEqual([times(bodies[1], '처음 글'), times(bodies[1], '고친 글')], [1, 1]);
});

test('다른 결정에서 같은 글 — 새 글로 저장한다', async () => {
  claude = status(500); await type('같은 글');
  claude = answer('답'); await type('같은 글', { id: 'd2', messages: [] });
  assert.equal(order.filter((x) => x === '저장').length, 2);
});

test('저장이 실패한 글 — AI를 부르지 않고, 화면에는 입력창에만 남고, 다시 보낼 때 저장한다', async () => {
  over = { addMessage: fails(Object.assign(new Error('HTTP 500'), { status: 500 })) };
  await type('저장 못 한 글');
  assert.deepEqual([order, server.length, screen.messages.length, screen.input, screen.error], [['저장'], 0, 0, '저장 못 한 글', 'aiRetry']);
  over = {}; await type('저장 못 한 글');
  assert.deepEqual(order, ['저장', '저장', 'claude', '답 저장']);
  assert.deepEqual([mine('저장 못 한 글'), mine('저장 못 한 글', screen.messages)], [1, 1]);
});

test('성공한 뒤 같은 글 — 새 글이다', async () => {
  await type('같은 글'); await type('같은 글');
  assert.deepEqual(order, ['저장', 'claude', '답 저장', '저장', 'claude', '답 저장']);
  claude = status(500); await type('또 같은 글'); claude = answer('답'); await type('또 같은 글'); await type('또 같은 글');
  assert.equal(mine('또 같은 글'), 2);          // 실패·다시 보내기 1건 + 성공 뒤 새 글 1건
});

test('답 저장만 실패 — 체험 AI로 넘기지 않고, 다시 보내면 내 글은 한 번만 남는다', async () => {
  over = { aiByokMessage: fails(Object.assign(new Error('HTTP 503'), { status: 503 })) }; await type('내 글');
  assert.equal(screen.error, 'aiRetry');
  over = {}; await type('내 글');
  assert.ok(!order.includes('체험')); assert.equal(mine('내 글'), 1);
});

test('그사이 답이 와 있으면 새 글이다 — 답이 저장된 뒤 연결만 끊긴 경우', async () => {
  over = { aiCompanion: async () => { put({ type: 'ai', text: '늦은 답' }); throw new TypeError('Failed to fetch'); } };
  await type('내 글', { byok: null });
  over = {}; await type('내 글', { byok: null });
  assert.equal(order.filter((x) => x === '저장').length, 2);
});

test('위기 표현 — 처음이든 다시 보내기든 검사가 먼저고 외부 전송 0회. 이미 저장된 글을 또 저장하지 않는다', async () => {
  await type('요즘 사라지고 싶어요');
  assert.deepEqual([order, mine('요즘 사라지고 싶어요')], [['안내'], 1]);
  order = []; claude = status(500); await type('내 글');
  // 실패한 뒤 상황에 위기 표현이 더해진 경우
  await type('내 글', { d: { title: '이직', context: '자살 생각이 나요' } });
  assert.deepEqual(order, ['저장', 'claude', '안내']);
  assert.equal(mine('내 글'), 1);
});

test('AI 답에 위기 표현 — 안내로 바꾸고, 다음의 같은 글은 새 글이다', async () => {
  claude = answer('자살'); await type('내 글');
  assert.deepEqual(order, ['저장', 'claude', '안내']);
  claude = answer('답'); await type('내 글');
  assert.equal(mine('내 글'), 2);
});

test('체험 대화 — 성공은 예전과 같고, 실패하면 저장 1건으로 다시 보낸다. 안내는 체험용 그대로', async () => {
  const trial = { byok: null };
  await type('첫 글', trial);
  assert.deepEqual(order, ['저장', '체험']);
  for (const [s, key] of [[402, 'aiCapReached'], [503, 'aiUnavailable'], [502, 'aiRetry']]) {
    over = { aiCompanion: fails(Object.assign(new Error('x'), { status: s })) }; await type('체험 글' + s, trial);
    assert.deepEqual([screen.error, screen.input], [key, '체험 글' + s]);
    over = {}; await type('체험 글' + s, trial);
    assert.equal(mine('체험 글' + s), 1);
  }
  assert.ok(!order.includes('claude'));
});

test('Gemini 키 — 실패하면 체험 AI 0회, 다시 보내도 저장 1건', async () => {
  const gem = { byok: 'gemini', readKey: async () => ({ provider: 'gemini', key: 'test-key' }) };
  await type('내 글', gem); await type('내 글', gem);
  assert.deepEqual([order, mine('내 글'), screen.input, screen.error], [['저장', 'gemini', 'gemini'], 1, '내 글', 'aiRetry']);
  assert.ok(!/내 글|test-key|업체 응답/.test(logs.join('\n')));
});

test('저장된 키를 읽지 못하면 — 어느 키든 체험 AI로 넘기지 않는다', async () => {
  for (const byok of ['anthropic', 'gemini']) for (const readKey of [async () => null, fails(new Error('idb'))]) { order = []; await type('글' + (++n), { byok, readKey }); assert.deepEqual(order, ['저장']); assert.equal(screen.error, 'aiRetry'); }
});

test('화면 연결 — 새로 쓴 글은 덮어쓰지 않고, 다른 결정으로 옮긴 뒤에는 그 화면을 건드리지 않는다', () => {
  const src = readFileSync(new URL('../src/pages/waymark/WaymarkApp.jsx', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf('  const send = async'), src.indexOf('  const connectByok'));
  assert.ok(part.includes('restore: here((said) => setNote((cur) => (cur.trim() ? cur : said)))'));
  for (const k of ['drop', 'reload', 'error']) assert.match(part, new RegExp(k + ': here\\('), k);
  assert.ok(part.includes('if (idRef.current === id) fn(...a);'));
  assert.ok(src.includes('if (!sendFlow.current) sendFlow.current = createSendFlow();'));
});
