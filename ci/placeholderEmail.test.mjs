// placeholder 이메일 예시 도메인 검사 (WL:ekDKkv4Whvp31MnV3GUq) — 실제 레포 통과 + 음성 케이스 + 값 미출력
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanCode, scanJson, scanTree, formatFinding } from './placeholder-email.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAKE = 'x@corp.invalid'; // 회사 도메인 형태의 가짜 값(RFC 2606 .invalid)

test('실제 레포: src 의 placeholder 이메일은 모두 예시 도메인', () => {
  assert.deepEqual(scanTree(ROOT).map(formatFinding), []);
});

test('예시 도메인은 통과 (속성·객체 키·json 키)', () => {
  assert.equal(scanCode('<input placeholder="name@example.com" />', 'a.jsx').length, 0);
  assert.equal(scanCode("const d = { simPlaceholder: 'me@mail.example.org' };", 'b.js').length, 0);
  assert.equal(scanJson({ form: { emailPlaceholder: 'you@example.net' } }, 'c.json').length, 0);
});

test('음성: 회사 도메인 형태는 실패하고, 메시지에 값이 나오지 않는다', () => {
  const found = [
    ...scanCode(`<input type="email"\n  required placeholder="${FAKE}" />`, 'src/x.jsx'),
    ...scanCode(`placeholder={t('k', '${FAKE}')}`, 'src/y.jsx'),
    ...scanCode(`const d = { simPlaceholder: '${FAKE}' };`, 'src/z.js'),
    ...scanJson({ admin: { emailPlaceholder: FAKE, label: FAKE } }, 'src/locales/xx.json'),
  ];
  assert.deepEqual(found.map((f) => `${f.file} ${f.where}`), ['src/x.jsx 2행', 'src/y.jsx 1행', 'src/z.js 1행', 'src/locales/xx.json admin.emailPlaceholder']);
  for (const f of found) { const msg = formatFinding(f); assert.ok(!msg.includes(FAKE) && !msg.includes('corp.invalid'), '메시지에 값 노출'); }
});

test('placeholder 가 아닌 곳의 주소는 이 검사 대상이 아니다 (공개 연락처는 범위 밖)', () => {
  assert.equal(scanCode(`<a href="mailto:${FAKE}">문의</a>`, 'f.jsx').length, 0);
  assert.equal(scanJson({ footer: { contact: FAKE } }, 'g.json').length, 0);
});
