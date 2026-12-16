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

test('소개 화면 견본 — 픽은 앱의 그 채널로(채널 기억·GA 2종), 안내 한 줄은 오늘로, 나머지는 누르지 않는다', () => {
  const src = fs.readFileSync(new URL('../src/pages/ReLearnLanding.jsx', import.meta.url), 'utf8');
  const a = src.indexOf('className="rl-lp-sec rl-lp-sample"'), b = src.indexOf('rl-lp-mailsec');
  assert.ok(a > 0 && b > a, '견본 구역');
  const sample = src.slice(a, b);
  // 링크는 픽 항목과 안내 한 줄, 두 곳뿐 — 단추·href 없음
  assert.equal((sample.match(/<Link /g) || []).length, 2);
  assert.doesNotMatch(sample, /<a\s|<button|href=/);
  assert.match(sample, /<Link className="rl-lp-it is-link" to=\{previewPath\} onClick=\{\(\) => openPick\(p\.ch\)\} aria-label=/);
  assert.match(sample, /<Link to=\{APP_PATH\} aria-label=\{t\('relearn\.landing\.loop\.sampleOpen'\)\}>/);
  // 예전 미리보기와 같은 계측
  assert.match(src, /writePref\(PREF_CHANNEL, ch\)/);
  assert.match(src, /trackRelearn\('relearn_channel_select', \{ channel: ch, source: 'landing_preview' \}\)/);
  assert.match(src, /trackRelearn\('relearn_landing_cta', \{ cta: 'preview', channel: ch \}\)/);
  // 히어로·닫는 CTA는 그대로
  assert.match(src, /<SectionHero title="ReLearn"/);
  assert.match(src, /trackRelearn\('relearn_landing_cta', \{ cta: 'closing' \}\)/);
  const want = {
    ko: ['How it works · 다이어리 한 페이지 견본', '오늘의 다이어리 펼치기'],
    en: ['How it works · A sample diary page', "Open today's diary"],
    ja: ['How it works · ダイアリー1ページの見本', '今日のダイアリーを開く'],
  };
  for (const [l, [eb, open]] of Object.entries(want)) {
    const j = JSON.parse(fs.readFileSync(new URL(`../src/locales/${l}.json`, import.meta.url), 'utf8'));
    assert.equal(j.relearn.landing.loop.sampleEyebrow, eb, l);
    assert.equal(j.relearn.landing.loop.sampleOpen, open, l);
    assert.doesNotMatch(open, /→/);                      // 화살표는 그림(aria-hidden)
    assert.equal(j.relearn.landing.loop.steps[1].d.split(/[.。]\s*/).filter(Boolean).length, 3, `${l} 두 번째 설명은 원래 세 문장`);
  }
});

test('다이어리 양면 열은 CSS 실리는 순서와 상관없이 이긴다 — 앱 .rl-split 보다 높은 우선순위', () => {
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  assert.match(css, /\.rl-split\.dy-spread, \.rl-lp-spread\.dy-spread \{ grid-template-columns: minmax\(0, 1\.35fr\) minmax\(0, 1fr\); gap: 0; align-items: stretch; \}/);
  assert.doesNotMatch(css, /^\s*\.dy-spread \{[^}]*grid-template-columns/m);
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

test('종이 줄은 쓰는 면에만 6%, 항목 사이는 구분선 14%(WL:OO7aL5JD7xE2otwH1JIz, 디자이너 12/16)', () => {
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  const lp = fs.readFileSync(new URL('../src/pages/ReLearnLanding.css', import.meta.url), 'utf8');
  assert.match(css, /--dy-rule: color-mix\(in srgb, var\(--dy-rule-ink\) 6%, transparent\);/);
  assert.match(css, /--dy-sep: color-mix\(in srgb, var\(--dy-rule-ink\) 14%, transparent\);/);
  assert.match(css, /\.dy-page:not\(\.is-right\) \{ position: relative; background-image: none; \}/);
  assert.match(css, /\.dy-page \.rl-card-fold \{ border-top: 0; \}/);
  assert.match(css, /\.dy-page \.rl-pk:last-child \{ border-bottom: 0; \}/);
  // --dy-rule 은 종이 줄 배경(펼친 면·휴대폰 시트) 두 곳에만 — 선(border)에는 쓰지 않는다
  assert.doesNotMatch(css, /border[\w-]*:[^;]*var\(--dy-rule\)/);
  assert.equal((css.match(/var\(--dy-rule\)/g) || []).length, 2);
  // 소개 견본도 같은 규칙: 오른쪽(쓰는 면)만 줄, 왼쪽 항목 사이 구분선
  assert.match(lp, /\.rl-lp-items > li \+ li \{ border-top: 1px solid var\(--dy-sep\); \}/);
  assert.match(lp, /\.rl-lp-sample \.rl-lp-pg\.is-run \{ background-image: repeating-linear-gradient/);
});

test('오른쪽 면 — 본문 열은 면 너비 안, 로그인 회고 글씨·체크 획·취소선은 시안(PD 12/16, WL:OO7aL5JD7xE2otwH1JIz)', () => {
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  assert.match(css, /\.dy-page\.is-right \.rl-lb \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(css, /\.dy-page\.is-right \.rl-reflect-area \{ color: var\(--orbit-cyan-light\); \}/);
  assert.match(css, /\.dy-page\.is-right \.rl-ck\.on \{ background: none; border-color: var\(--dy-print-3\); color: var\(--orbit-cyan-light\); \}/);
  assert.match(css, /\.dy-page\.is-right \.rl-ti\.done \.rl-tt \{ text-decoration-color: var\(--orbit-cyan-light\); \}/);
});
