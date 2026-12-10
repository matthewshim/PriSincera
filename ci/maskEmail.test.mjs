// 로그 이메일 마스킹 — maskEmail 단위, console.* 정적 검사(SEC-1210-18)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { maskEmail } from '../pipeline/src/lib/mask-email.mjs';
import { scan, scanSource } from './log-email-check.mjs';

test('maskEmail — 첫 글자 + *** + @도메인, 이메일이 아니면 ***, 제어 문자 제거', () => {
  assert.equal(maskEmail('alice@example.com'), 'a***@example.com');
  assert.equal(maskEmail('  Bob.Smith+tag@Sub.Example.CO.kr '), 'B***@sub.example.co.kr');
  assert.equal(maskEmail('x@y.z'), 'x***@y.z');
  for (const v of ['', null, undefined, 'no-at-sign', '@example.com', 'alice@', 42, {}]) assert.equal(maskEmail(v), '***', String(v));
  assert.equal(maskEmail('\nalice@example.com'), 'a***@example.com');           // trim
  assert.equal(maskEmail('"a@b"@ex\nample.com'), '****@example.com');             // 첫 글자 비영숫자 → *, 도메인 개행 제거
  assert.equal(maskEmail('a@ex"ample.com<script>'), 'a***@example.comscript');
  for (const v of ['alice@example.com', 'very.long.local.part@example.org']) {
    const m = maskEmail(v); assert.ok(!m.includes(v.split('@')[0].slice(1)), m);
  }
});

test('정적 검사 — 원문 보간·원문 인자는 걸고, maskEmail() 은 통과', () => {
  const bad = [
    'console.log(`x ${email}`)', 'console.error(`x: ${user.email} — y`)', "console.warn('to', to)", 'console.info(`${tokenEmail}`)',
    'console.log(`a ${recipient}`, 1)', 'console.debug("x", sub.email)',
  ];
  for (const s of bad) assert.equal(scanSource(s).length, 1, s);
  const ok = ['console.log(`x ${maskEmail(email)}`)', "console.log('email sent', count)", 'console.log(`${total}건`)', 'console.error(`x ${err.code}`)', 'const email = 1; log(email)'];
  for (const s of ok) assert.equal(scanSource(s).length, 0, s);
});

/* 기존 위반(이번 범위 밖, PD 판단 대기) — 줄 번호가 아니라 파일·식·개수로 고정. 늘거나 새 곳이 생기면 실패한다. */
const BASELINE = { 'pipeline/src/lib/mailer.mjs|to': 3 };

test('저장소 전수 — 4곳(subscribers 69·79·96, mailer 131)은 마스킹, 그 밖 위반은 기준선과 정확히 일치', () => {
  const count = {};
  for (const h of scan('.')) { const k = `${h.file}|${h.expr}`; count[k] = (count[k] || 0) + 1; }
  for (const [k, n] of Object.entries(count)) assert.ok(n <= (BASELINE[k] || 0), `새 위반 ${k} ${n}건`);
  // 기준선과 정확히 같아야 한다 — 검사 범위가 줄어 기존 위반을 못 보게 되는 것도 잡는다(기존 위반을 고치면 기준선을 함께 줄인다)
  assert.deepEqual(count, BASELINE);
  const sub = fs.readFileSync('pipeline/src/lib/subscribers.mjs', 'utf8');
  assert.equal((sub.match(/\[Subscribers\] (재구독|구독 추가|구독 해지): \$\{maskEmail\(email\)\}/g) || []).length, 3);
  const mail = fs.readFileSync('pipeline/src/lib/mailer.mjs', 'utf8');
  assert.match(mail, /렌더링\/발송 실패: \$\{maskEmail\(email\)\} — \$\{err\.code \|\| err\.responseCode \|\| 'error'\}/);
  assert.ok(!/렌더링\/발송 실패:[^\n]*err\.message/.test(mail));
});
