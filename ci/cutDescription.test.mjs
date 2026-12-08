// meta description 컷 규칙(B4) — 문장 경계 우선, 없으면 단어 경계 + "…", 150자 이하는 그대로
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutDescription } from '../src/data/seoMeta.mjs';

test('150자 이하는 손대지 않는다(말줄임표를 붙이지 않는다)', () => {
  assert.equal(cutDescription('짧은 설명입니다.'), '짧은 설명입니다.');
});

test('150자 안의 마지막 문장 경계에서 자른다', () => {
  const t = '가'.repeat(90) + '입니다. ' + '나'.repeat(40) + '입니다. ' + '다'.repeat(60);
  const out = cutDescription(t);
  assert.ok(out.endsWith('입니다.'));
  assert.ok(out.length <= 150);
  assert.ok(!out.endsWith('…'));
});

test('영문 마침표는 뒤에 공백이 있어야 문장 끝이다(Node.js·v4.0 은 자르지 않는다)', () => {
  const t = 'word '.repeat(18) + 'built on Node.js and v4.0 tooling ' + 'more words here '.repeat(10);
  const out = cutDescription(t);
  assert.ok(!/Node\.$|v4\.$/.test(out), out);
  assert.ok(out.endsWith('…'));
});

test('일본어 。는 공백 없이도 문장 끝이다', () => {
  const t = 'あ'.repeat(100) + 'です。' + 'い'.repeat(80);
  assert.equal(cutDescription(t), 'あ'.repeat(100) + 'です。');
});

test('문장 경계가 너무 앞이면 단어 경계에서 자르고 … 를 붙인다', () => {
  const t = 'Short. ' + 'alpha beta gamma '.repeat(15);
  const out = cutDescription(t);
  assert.ok(out.endsWith('…') && out.length <= 151 && out.length > 80, out);
  assert.ok(!/\s…$/.test(out));
});

test('공백이 없으면 、에서, 그것도 없으면 150자에서 자른다', () => {
  assert.ok(cutDescription('か'.repeat(100) + '、' + 'き'.repeat(100)).endsWith('、…'.slice(1)));
  assert.equal(cutDescription('さ'.repeat(200)), 'さ'.repeat(150) + '…');
});
