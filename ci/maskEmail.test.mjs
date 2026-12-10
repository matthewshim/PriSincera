// 로그 이메일 마스킹 — maskEmail 단위, console.* 정적 검사(SEC-1210-18)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { maskEmail } from '../pipeline/src/lib/mask-email.mjs';
import { scan, scanSource, targets } from './log-email-check.mjs';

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


test('저장소 전수 — subscribers 3곳·mailer 4곳 마스킹, 위반 0건(예외 목록 없음)', () => {
  // 예외 목록 없음 — 위반이 하나라도 있으면 실패
  assert.deepEqual(scan('.').map((h) => `${h.file}:${h.line} ${h.expr}`), []);
  // 검사 범위 고정 — pipeline/src·src/data·루트 진입점을 실제로 훑는지
  const t = targets('.');
  for (const p of ['pipeline/src/lib/mailer.mjs', 'pipeline/src/lib/subscribers.mjs', 'src/data/tokenEmail.mjs', 'server.mjs']) assert.ok(t.includes(p), p);
  assert.ok(!t.some((p) => p.includes('/tests/') || p.includes('node_modules')));
  const sub = fs.readFileSync('pipeline/src/lib/subscribers.mjs', 'utf8');
  assert.equal((sub.match(/\[Subscribers\] (재구독|구독 추가|구독 해지): \$\{maskEmail\(email\)\}/g) || []).length, 3);
  const mail = fs.readFileSync('pipeline/src/lib/mailer.mjs', 'utf8');
  assert.match(mail, /렌더링\/발송 실패: \$\{maskEmail\(email\)\} — \$\{err\.code \|\| err\.responseCode \|\| 'error'\}/);
  assert.ok(!/렌더링\/발송 실패:[^\n]*err\.message/.test(mail));
  assert.equal((mail.match(/\$\{maskEmail\(to\)\}/g) || []).length, 3);
  // 수신 주소가 붙는 발송 로그(완료·시도 실패·최종 실패·렌더링/발송 실패)에는 err.message 를 남기지 않는다
  const sendLogs = mail.split('\n').filter((l) => /console\.\w+\(/.test(l) && /maskEmail\(/.test(l));
  assert.equal(sendLogs.length, 4);
  for (const l of sendLogs) assert.ok(!/err\.message/.test(l), l.trim());
});
