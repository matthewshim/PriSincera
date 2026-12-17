// 다이어리 D1 — 히어로 아래 칸의 하위 메뉴 "소개 · 오늘" (WL:LoRs2aBcftha3qfIxDhY). 오늘 화면 히어로는 오너 결정 대기(PD 12/17 21시대)
// 오너 "D1 권장안대로 진행해"(PD 전달). 정본: ~/PriSincera-ops/design/2026-12-17_diary_hero_subnav/structure_v1.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const nav = read('src/components/relearn/DiarySubnav.jsx');
const landing = read('src/pages/ReLearnLanding.jsx');
const css = read('src/components/relearn/ReLearnDiary.css');

test('메뉴 — 링크 두 개(소개·오늘), 가운뎃점은 aria-hidden, 지금 칸에 aria-current="page"', () => {
  assert.equal((nav.match(/<Link /g) || []).length, 2);
  assert.match(nav, /<Link to=\{DIARY_BASE\}[^>]*aria-current=\{cur\('about'\)\}/);
  assert.match(nav, /<Link to=\{DIARY_TODAY\}[^>]*aria-current=\{cur\('today'\)\}/);
  assert.match(nav, /className="dy-subnav-dot" aria-hidden="true">·</);
  assert.match(nav, /<nav className="dy-subnav" aria-label=\{t\('relearn\.subnav\.label'\)\}>/);
  assert.match(nav, /current === k \? 'page' : undefined/);
});

test('문구 — 세 언어 이름(CM 확인 12/17)', () => {
  const want = { ko: ['다이어리', '소개', '오늘'], en: ['Diary', 'About', 'Today'], ja: ['ダイアリー', '紹介', '今日'] };
  for (const [loc, [label, about, now]] of Object.entries(want)) {
    const s = JSON.parse(read(`src/locales/${loc}.json`)).relearn.subnav;
    assert.deepEqual(s, { label, about, today: now }, loc);
  }
});

test('소개 화면 — 하위 메뉴는 서브카피 바로 아래, 로그인 CTA 는 메뉴 아래(오늘 화면 자리는 히어로 결정 뒤)', () => {
  assert.match(landing, /<SectionHero title=\{DIARY_NAME\} copy=\{t\('relearn\.hero\.tagline'\)\}>\s*<DiarySubnav key="subnav" current="about" \/>\s*\{!user && \(\s*<button key="cta" className="rl-hero-cta/);
});

test('모양 — 위 간격 24, 글자 15(--dy-f2), 누르는 높이 44, 현재 칸 T1 + 2px 밑줄, 나머지 T2', () => {
  assert.match(css, /\.dy-subnav \{[^}]*margin-top: var\(--space-lg\)/);
  assert.match(css, /\.dy-subnav-link \{[^}]*min-height: 44px;[^}]*font-size: var\(--dy-f2\); color: var\(--text-secondary\)/);
  assert.match(css, /\.dy-subnav-link\[aria-current="page"\] \{ color: var\(--text-primary\); \}/);
  assert.match(css, /\.dy-subnav-link\[aria-current="page"\]::after \{[^}]*height: 2px; background: currentColor;/);
  assert.match(css, /--dy-line: 36px;/); assert.match(css, /--dy-f2: calc\(var\(--dy-line\) \/ 2\.4\);/);   // 36 ÷ 2.4 = 15
  assert.match(css, /^\.rl-app, \.rl-lp-sample, \.rl-lp-close, \.dy-subnav \{/m);   // 소개 화면에서도 --dy-f2 가 정의된다
});
