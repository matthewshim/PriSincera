// 오류 문구 응답 노출 정적 검사 (R-7, SEC-1211-07 관문 A E3·E4) — 실제 레포 통과 + 변형별 음성 케이스 + 허용 분기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanSource, scanRepo } from './error-leak-check.mjs';
import { errorStatus, redactSecrets, ERROR_TEXT } from '../src/data/errorResponse.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kinds = (src, o) => scanSource(src, o).map((f) => `${f.line}:${f.kind}:${f.layer}`);

test('실제 레포: 라우터 파일·admin-authz 위반 0', () => {
  assert.deepEqual(scanRepo(ROOT).map((f) => `${f.file}:${f.line}:${f.kind}`), []);
});

test('음성: 응답 인자 안의 변형 7종이 모두 잡힌다 (json·send·status().json·여러 줄)', () => {
  const cases = [
    ['res.status(500).json({ error: err.message });', 'message'],
    ['res.json({ error: e.message });', 'message'],
    ['res.send(`실패: ${error.message}`);', 'message'],
    ['res.status(500).json({ error: String(e) });', 'String()'],
    ['res.status(400).send(`실패: ${e}`);', 'template'],
    ['res.status(500).json({ error: errors.join(", ") });', 'errors.join'],
    ['res.json({ error: e.toString() });', 'toString()'],
    ['res.status(500).json({ error: parseError.message });', 'message'],
    ['res.status(500).json({ error: err?.message });', 'message'],
    ['res.status(200).json({\n  days: 1,\n  error: err.message,\n});', 'message'],
  ];
  for (const [src, kind] of cases) {
    const f = scanSource(src, { router: false });
    assert.ok(f.some((x) => x.kind === kind && x.layer === 'A'), `${kind} 미검출: ${src}`);
  }
});

test('음성(B): 배열에 모았다가 응답하는 우회·필드 대입도 잡힌다', () => {
  assert.deepEqual(kinds('debugErrors.push({ uid, error: e.message });'), ['1:message:B']);
  assert.deepEqual(kinds('email = `DB 기록 없음 (${e.code || e.message})`;'), ['1:message:B']);
  assert.deepEqual(kinds("errors.push(`[m]: ${err.message}`);"), ['1:message:B']);
});

test('허용: instanceof 분기·로그(여러 줄 포함)·주석·redactSecrets·무관한 .message', () => {
  const src = [
    "if (err instanceof WorklogError) return res.status(err.status).json({ error: err.message });",
    "console.error('[x] 실패:', err.message);",
    "console.warn(`[x] ${e}`,",
    "  e.message, String(e));",
    "// res.json({ error: err.message })",
    "/* res.send(e.toString()) */",
    "await recordAiFailure('g', { reason: redactSecrets(err.message) });",
    "res.json({ success: true, messageId: result.messageId, msg: req.body.message });",
    "res.json({ error: '고정 문구' });",
  ].join('\n');
  assert.deepEqual(kinds(src), []);
});

test('router:false(admin-authz) 는 응답 인자만 본다 — 분류 함수의 err.message 읽기는 대상 아님', () => {
  assert.deepEqual(kinds("const m = String((err && err.message) || '');", { router: false }), []);
  assert.deepEqual(kinds("res.status(403).json({ error: err.message });", { router: false }), ['1:message:A']);
});

test('errorStatus: body-parser 4xx 는 그 코드, 그 밖 4xx 도 문구 고정, 나머지 500', () => {
  assert.deepEqual(errorStatus({ type: 'entity.parse.failed', status: 400, message: 'Unexpected end of JSON input' }), [400, ERROR_TEXT.badJson]);
  assert.deepEqual(errorStatus({ type: 'entity.too.large', status: 413 }), [413, ERROR_TEXT.tooLarge]);
  assert.deepEqual(errorStatus({ type: 'charset.unsupported', status: 415 }), [415, ERROR_TEXT.unsupported]);
  assert.deepEqual(errorStatus({ status: 404, message: '내부 경로 /app/x' }), [404, ERROR_TEXT.badRequest]);
  assert.deepEqual(errorStatus(new TypeError('x is not a function')), [500, ERROR_TEXT.internal]);
  assert.deepEqual(errorStatus({ status: 503 }), [500, ERROR_TEXT.internal]);
  assert.deepEqual(errorStatus(null), [500, ERROR_TEXT.internal]);
});

test('redactSecrets (E4): URL 쿼리 키·Bearer·Google·sk-/gsk_ 형식 제거, 일반 문구는 그대로', () => {
  const g = 'AIza' + 'A'.repeat(35);
  const out = redactSecrets(`[GoogleGenerativeAI Error]: Error fetching from https://generativelanguage.googleapis.com/v1beta/models/m:generateContent?alt=sse&key=${g}: [503]`);
  assert.ok(!out.includes(g) && out.includes('key=[redacted]') && out.includes('[503]'));
  assert.equal(redactSecrets('Authorization: Bearer abc.def-123'), 'Authorization: Bearer [redacted]');
  assert.ok(!redactSecrets('bad key gsk_' + 'b'.repeat(40)).includes('b'.repeat(40)));
  assert.ok(!redactSecrets('x sk-ant-' + 'c'.repeat(30)).includes('c'.repeat(30)));
  assert.equal(redactSecrets('모델 과부하 [503] Service Unavailable'), '모델 과부하 [503] Service Unavailable');
});
