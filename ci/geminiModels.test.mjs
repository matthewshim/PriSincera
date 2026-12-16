/* 파이프라인 Gemini 모델 목록과 예비 전환 — pipeline/src/lib/gemini.mjs (2026-12-12, 2026-12-17 되돌림)
   네트워크를 쓰지 않는다. fetch 와 Firestore 를 가짜로 바꿔 어느 모델에 무엇을 보내는지 본다. */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../pipeline/src/lib/firestore.mjs';
import { callGemini, GEMINI_MODELS } from '../pipeline/src/lib/gemini.mjs';

const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, warn: console.warn, key: process.env.GEMINI_API_KEY };
let sent; let answer; let writes;
db.collection = (name) => ({ doc: () => ({ set: async (v) => { writes.push({ name, ...v }); } }) });
const ok = () => Response.json({ modelVersion: 'gemini-3.5-flash-lite', candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"ok":true}' }] } }] });
const fail = (status, message) => () => Response.json({ error: { message } }, { status });
beforeEach(() => {
  sent = []; writes = [];
  process.env.GEMINI_API_KEY = 'test-only';
  console.warn = () => {};
  globalThis.setTimeout = (fn) => real.setTimeout(fn, 0);   // 재시도 대기를 건너뛴다
  globalThis.fetch = async (url, opts) => {
    const model = String(url).match(/models\/([^:]+):generateContent/)[1];
    sent.push({ model, body: JSON.parse(opts.body) });
    return answer[model]();
  };
});
afterEach(() => {
  globalThis.fetch = real.fetch; globalThis.setTimeout = real.setTimeout; console.warn = real.warn;
  if (real.key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = real.key;
});
const [FIRST, BACKUP] = GEMINI_MODELS;
const call = (retries = 5) => callGemini('질문', retries, {}, { recordUsage: false });
const models = () => sent.map((s) => s.model);

test('목록 — 12-14 이전 목록으로 되돌렸다', () => {
  assert.deepEqual(GEMINI_MODELS, ['gemini-2.5-flash', 'gemini-3.5-flash-lite']);
});

test('정상 — 1순위만 한 번 부르고, 12-14 이전 생성 설정을 보낸다', async () => {
  answer = { [FIRST]: ok };
  assert.deepEqual(await call(), { ok: true });
  assert.deepEqual(models(), [FIRST]);
  assert.deepEqual(sent[0].body.generationConfig, { temperature: 0.7, topP: 0.9, maxOutputTokens: 8192, responseMimeType: 'application/json' });
});

test('1순위 과부하(503) — 예비 모델로 넘어가 답한다', async () => {
  answer = { [FIRST]: fail(503, 'The model is overloaded.'), [BACKUP]: ok };
  assert.deepEqual(await call(), { ok: true });
  assert.deepEqual(models(), [FIRST, BACKUP]);
});

test('1순위 하루 한도 소진(429) — 예비 모델로 넘어가고, 둘 다 소진이면 멈춘다', async () => {
  const quota = fail(429, 'Quota exceeded: generate_content_free_tier_requests');
  answer = { [FIRST]: quota, [BACKUP]: ok };
  assert.deepEqual(await call(), { ok: true });
  assert.deepEqual(models(), [FIRST, BACKUP]);
  sent = [];
  answer = { [FIRST]: quota, [BACKUP]: quota };
  await assert.rejects(call());
  assert.deepEqual(models(), [FIRST, BACKUP]);
});

test('호출 기록 — 실제로 응답한 모델을 따로 남기고, 호출 수는 한 번만 센다', async () => {
  answer = { [FIRST]: ok };
  await callGemini('질문');
  assert.ok(writes.every((w) => w.name === 'ai_usage'));
  assert.deepEqual(writes.filter((w) => w.byServedModel).map((w) => Object.keys(w.byServedModel)), [['gemini-3_5-flash-lite']]);
  assert.equal(writes.filter((w) => w.calls).length, 1);
  writes = [];
  await call();
  assert.deepEqual(writes, [], 'recordUsage: false 면 아무것도 쓰지 않는다');
});

test('호출 기록 — 응답에 모델 이름이 없으면 건너뛰고, 기록이 실패해도 답은 돌려준다', async () => {
  answer = { [FIRST]: () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"ok":true}' }] } }] }) };
  assert.deepEqual(await callGemini('질문'), { ok: true });
  assert.equal(writes.filter((w) => w.byServedModel).length, 0);
  const collection = db.collection;
  db.collection = () => { throw new Error('기록 실패'); };
  try { assert.deepEqual(await callGemini('질문'), { ok: true }); } finally { db.collection = collection; }
});
