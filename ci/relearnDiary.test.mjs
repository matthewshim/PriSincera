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

test('소개 화면 견본 — 보기만 한다(링크·단추 없음), 새 문구는 세 언어에 다 있다', () => {
  const src = fs.readFileSync(new URL('../src/pages/ReLearnLanding.jsx', import.meta.url), 'utf8');
  const a = src.indexOf('className="rl-lp-sec rl-lp-sample"'), b = src.indexOf('rl-lp-mailsec');
  assert.ok(a > 0 && b > a, '견본 구역');
  const sample = src.slice(a, b);
  assert.doesNotMatch(sample, /<Link|<a\s|<button|onClick|href=/);
  // 히어로·닫는 CTA는 그대로
  assert.match(src, /<SectionHero title="ReLearn"/);
  assert.match(src, /trackRelearn\('relearn_landing_cta', \{ cta: 'closing' \}\)/);
  const want = {
    ko: ["마음에 드는 하나를 Today's Run에 더합니다. 담으면 체크 칸이 됩니다.", 'How it works · 다이어리 한 페이지 견본'],
    en: ["Add the one you like to Today's Run. Once added, it becomes a checkbox.", 'How it works · A sample diary page'],
    ja: ["気に入ったものを一つToday's Runに加えます。加えるとチェック欄になります。", 'How it works · ダイアリー1ページの見本'],
  };
  for (const [l, [d, eb]] of Object.entries(want)) {
    const j = JSON.parse(fs.readFileSync(new URL(`../src/locales/${l}.json`, import.meta.url), 'utf8'));
    assert.equal(j.relearn.landing.loop.steps[1].d, d, l);
    assert.equal(j.relearn.landing.loop.sampleEyebrow, eb, l);
  }
});

test('소개 화면 색 — 문제 제기에 시안 띠 없음, 닫는 단추는 무채(PD 12/15 (나))', () => {
  const src = fs.readFileSync(new URL('../src/pages/ReLearnLanding.jsx', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/pages/ReLearnLanding.css', import.meta.url), 'utf8');
  assert.match(src, /<Link className="rl-lp-btn is-ink is-lg haptic-trigger" to=\{APP_PATH\}/);
  const stmt = css.match(/\.rl-lp-stmt \{[^}]*\}/)[0];
  assert.doesNotMatch(stmt, /border-left|accent-relearn/);
  const ink = css.match(/\.rl-lp-btn\.is-ink \{[^}]*\}/)[0];
  assert.doesNotMatch(ink, /accent-relearn|cyan|gold/);
});
