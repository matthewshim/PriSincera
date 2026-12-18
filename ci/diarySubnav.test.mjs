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

// 책 안 v2(report_diary_inbook_v2, 오너 12/17): 메뉴 자리는 책 머리 줄 오른쪽 끝 — D1(히어로 아래 칸)을 대신함, 히어로가 없어져서
const book = read('src/components/relearn/DiaryBook.jsx');
const daily = read('src/pages/DailyView.jsx');

test('자리 — 두 화면 모두 DiaryBook 머리 줄 메뉴, 책 이름·문구는 세 화면 모두 히어로가 맡는다(WL:RYbvqpz8UrUCXFWkn3Dy)', () => {
  assert.match(book, /<div className="dy-bookhead">\s*\{name \? \(\s*<p className="dy-bookname">[\s\S]*?<\/p>\s*\) : <span className="dy-bookname" aria-hidden="true" \/>\}\s*<DiarySubnav current=\{current\} \/>\s*<\/div>\s*\{aside\}\s*<div className="dy-page" data-pg=\{pageKey\}>\{children\}<\/div>/);
  // 소개 화면 머리 줄에는 책 이름 없음 — 히어로 h1 이 맡는다(히어로 4단계 보고서 4장)
  assert.match(landing, /<DiaryBook current="about" pageKey="about" aside=\{tabs\} name=\{false\} className="dy-lbook">/);
  assert.doesNotMatch(landing, /<DiaryBook[^>]*tagline/);
  assert.match(daily, /<DiaryBook current="today" pageKey=\{`day:\$\{date\}`\} name=\{false\}>/);   // 오늘 화면 책 이름 + 문구 1행을 대신함(디자이너 dy4 2판 6-4장)
  assert.doesNotMatch(daily, /<DiaryBook[^>]*tagline/);
  assert.doesNotMatch(landing + daily, /<DiarySubnav /);   // 메뉴는 DiaryBook 한 곳에서만
  // 머리 줄 격자: 이름 · 문구 · 메뉴(3열), <1024 는 1행 이름·메뉴, 2행 문구
  assert.match(css, /\.dy-bookhead \{[^}]*grid-template-columns: auto minmax\(0, 1fr\) auto;/);
  assert.match(css, /\.dy-bookhead \.dy-subnav \{ grid-column: 3; \}/);
  assert.match(css, /@media not all and \(min-width: 1024px\) \{[\s\S]*?\.dy-bookhead \{ grid-template-columns: minmax\(0, 1fr\) auto;[\s\S]*?\.dy-bookname-s \{ grid-column: 1 \/ -1; grid-row: 2; \}/);
});

test('모양 — 글자 15(--dy-f2), 누르는 높이 44, 현재 칸 print + 2px 밑줄, 나머지 print-2(책 판 위 색)', () => {
  assert.match(css, /\.dy-subnav \{[^}]*margin: 0;/);
  assert.match(css, /\.dy-subnav-link \{[^}]*min-height: 44px;[^}]*font-size: var\(--dy-f2\); color: var\(--dy-print-2\)/);
  assert.match(css, /\.dy-subnav-link\[aria-current="page"\] \{ color: var\(--dy-print\); \}/);
  assert.match(css, /\.dy-subnav-link\[aria-current="page"\]::after \{[^}]*height: 2px; background: currentColor;/);
  assert.match(css, /--dy-line: 36px;/); assert.match(css, /--dy-f2: calc\(var\(--dy-line\) \/ 2\.4\);/);   // 36 ÷ 2.4 = 15
  assert.match(css, /^\.rl-app, \.rl-landing, \.dy-subnav \{/m);   // 소개 화면(.rl-landing)에서도 다이어리 토큰이 정의된다
});

test('메뉴 누름 — 링크 + 책 위끝 맞춤(쪽 넘김 없음), 스크롤을 가져간다(WL:RYbvqpz8UrUCXFWkn3Dy, 디자이너 dy4 2판 6-6장)', () => {
  const code = nav.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(code, /flipTo|useNavigate/);   // 소개 ↔ 오늘 쪽 넘김은 여전히 없다
  assert.match(code, /const onNav = \(e\) => \{ if \(isPlainClick\(e\)\) alignBook\(window\); \};/);   // 수정 키·새 탭은 손대지 않는다
  assert.equal((code.match(/<Link to=\{DIARY_(?:BASE|TODAY)\} state=\{KEEP_SCROLL\} onClick=\{onNav\} /g) || []).length, 2);
  const app = read('src/App.jsx');
  assert.match(app, /if \(state\?\.keepScroll\) return;\s*window\.scrollTo\(\{ top: 0, left: 0, behavior: 'instant' \}\);/);
});
