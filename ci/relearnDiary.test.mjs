// ReLearn 다이어리 날짜 머리(WL:YYMHjsPSwESEq2VJUdlA) — src/components/relearn/diary.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { diaryHead } from '../src/components/relearn/diary.js';

test('날짜 머리: 숫자·연월·요일, 월요일 시작 한 주에서 그날만 표시', () => {
  const h = diaryHead('2026-12-15', 'ko');
  assert.equal(h.day, '15');
  assert.equal(h.yearMonth, '2026 · 12월');
  assert.equal(h.weekday, '화요일');
  assert.deepEqual(h.week.map((w) => w.letter).join(''), 'MTWTFSS');
  assert.deepEqual(h.week.map((w) => w.on), [false, true, false, false, false, false, false]);
  assert.equal(diaryHead('2026-12-14', 'en').week.findIndex((w) => w.on), 0);   // 월요일
  assert.equal(diaryHead('2026-12-20', 'ja').week.findIndex((w) => w.on), 6);   // 일요일
  assert.equal(diaryHead('2026-12-12', 'en').weekday, 'Saturday');
});

test('날짜 형식이 아니면 그리지 않는다', () => {
  assert.equal(diaryHead('', 'ko'), null);
  assert.equal(diaryHead('2026-12', 'ko'), null);
  assert.equal(diaryHead(undefined, 'ko'), null);
});

test('다이어리 그림 색 — 시안은 담기·회고처럼 내가 쓴 것에만, 로그인 금색은 그대로(승인 범위)', () => {
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  // 그림 토큰에는 시안·금색이 없다
  const tokens = css.match(/--dy-[a-z0-9-]+:\s*[^;]+;/g) || [];
  assert.ok(tokens.length > 10);
  for (const t of tokens) assert.doesNotMatch(t, /22D3EE|67E8F9|E5B25D|cyan|gold/i, t);
  // 금색 로그인 단추(.is-gold)를 다이어리에서 다시 칠하지 않는다
  assert.doesNotMatch(css, /is-gold|color-gold/);
  // 손글씨체 없음
  assert.doesNotMatch(css, /font-family/);
});
