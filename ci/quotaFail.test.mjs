/* Q5 실패 표기 복구 판정 — src/components/admin/quotaFail.mjs (2026-12-08)
   시각은 **로컬 생성자**로 만든다: fmtFailAt 이 로컬 시간을 쓰므로 어느 TZ 에서 돌려도
   같은 문자열이 나오게. */
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quotaFailState, failReasonSummary, fmtFailAt } from '../src/components/admin/quotaFail.mjs';

const at = (d, h, m) => new Date(2026, 11, d, h, m).toISOString();
const NOW = new Date(2026, 11, 8, 13, 30);
const R503 = '[GoogleGenerativeAI Error]: Error fetching from https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent: [503 Service Unavailable] The model is overloaded.';

test('복구 — 실패 뒤 시도가 있고 실패로 끝나지 않음(lastAt > lastFailAt)', () => {
  const s = quotaFailState({ lastFailReason: R503, lastFailAt: at(8, 8, 0), lastAt: at(8, 9, 12), lastFailures: 2 }, NOW);
  assert.deepEqual(s, { recovered: true, text: '일시 실패 2건 · 재시도로 복구 (마지막 08:00, 503)' });
});

test('미복구 — 마지막 시도가 실패(lastAt < lastFailAt) → 현재형 경고 문구 그대로', () => {
  /* recordAiCall 이 호출 **앞**에서 lastAt 을 적으므로 실패한 시도 자신은 lastAt 이 더 이르다 */
  const s = quotaFailState({ lastFailReason: R503, lastFailAt: at(8, 8, 0), lastAt: at(8, 7, 59), lastFailures: 1 }, NOW);
  assert.equal(s.recovered, false);
  assert.equal(s.text, `마지막 시도 실패 (오늘 08:00): ${R503}`);
  /* 같은 시각도 복구가 아니다 — '>' 이지 '>=' 가 아니다 */
  assert.equal(quotaFailState({ lastFailReason: 'x', lastFailAt: at(8, 8, 0), lastAt: at(8, 8, 0) }, NOW).recovered, false);
});

test('lastAt 없음 → 복구를 주장하지 않는다(미복구 경고)', () => {
  const s = quotaFailState({ lastFailReason: 'quota exceeded', lastFailAt: at(8, 6, 45), lastAt: null, lastFailures: 1 }, NOW);
  assert.equal(s.recovered, false);
  assert.equal(s.text, '마지막 시도 실패 (오늘 06:45): quota exceeded');
  /* lastFailAt 이 없어도 마찬가지 — 비교할 수 없으면 경고 쪽 */
  assert.equal(quotaFailState({ lastFailReason: 'x', lastAt: at(8, 9, 0) }, NOW).recovered, false);
});

test('어제 문서 — 시각 앞에 날짜가 붙는다(복구·미복구 둘 다)', () => {
  const rec = quotaFailState({ lastFailReason: R503, lastFailAt: at(7, 8, 0), lastAt: at(7, 8, 1), lastFailures: 1 }, NOW);
  assert.equal(rec.text, '일시 실패 1건 · 재시도로 복구 (마지막 어제 08:00, 503)');
  const un = quotaFailState({ lastFailReason: R503, lastFailAt: at(7, 8, 0), lastAt: at(7, 7, 59), lastFailures: 1 }, NOW);
  assert.equal(un.text, `마지막 시도 실패 (어제 08:00): ${R503}`);
  /* 그 전이면 MM-DD */
  assert.equal(fmtFailAt(at(5, 8, 0), NOW), '12-05 08:00');
});

test('사유 요약 — 코드가 있으면 코드만, 없으면 앞 40자, 모델명 숫자는 코드로 안 본다', () => {
  assert.equal(failReasonSummary(R503), '503');
  assert.equal(failReasonSummary('HTTP 429: rate limit'), '429');
  assert.equal(failReasonSummary('gemini-2.5-flash timeout after 400ms wait'), 'gemini-2.5-flash timeout after 400ms wai…');
  assert.equal(failReasonSummary('fetch failed'), 'fetch failed');
  assert.equal(failReasonSummary(null), '');
  assert.equal(quotaFailState({ lastFailReason: null, lastFailAt: at(8, 8, 0) }, NOW), null);
});

test('admin-api /quota/usage 가 판정 재료(lastAt·lastFailures)를 내보낸다', () => {
  const src = readFileSync(new URL('../admin-api.mjs', import.meta.url), 'utf8');
  assert.match(src, /lastAt: \(last && last\.lastAt\) \|\| null/);
  assert.match(src, /lastFailures: \(last && last\.failures\) \|\| 0/);
});
