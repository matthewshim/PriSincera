import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
// 다이어리 요일 줄 오너 수정 2건(WL:rySy9NyRIMSN2FaZj4f0) — "오늘로"를 요일 줄 끝으로, 요일마다 날짜 숫자
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(p, 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

test('"오늘로" — 리본 자리 꼬리표를 대신해 ≥1024 요일 줄 끝·<1024 날짜 줄, 오늘이 아니거나 다른 주일 때 보임(구조안 v1)', () => {
  const dv = noComments(read('src/pages/DailyView.jsx'));
  assert.doesNotMatch(dv, /dy-totoday/);
  assert.match(dv, /\{isToday && <span className="dy-ribbon" aria-hidden="true" \/>\}/);
  assert.match(dv, /const \[weekOff, setWeekOff\] = useState\(0\);/);
  assert.match(dv, /useEffect\(\(\) => \{ setWeekOff\(0\); \}, \[date\]\);/);
  // <1024 날짜 줄: 날짜 머리 → 오늘로 → 설정 단추
  assert.match(dv, /<DiaryHead date=\{date\} locale=\{locale\} label=\{isToday \? formatDay\(date, locale\) : t\('relearn\.app\.pastTitle', \{ date: formatDay\(date, locale\) \}\)\} \/><ToToday place="m" date=\{date\} todayStr=\{todayStr\} offset=\{weekOff\} onOffset=\{setWeekOff\} \/>\{acct\('m'\)\}/);
  assert.match(dv, /<WeekRow [^>]*offset=\{weekOff\} onOffset=\{setWeekOff\}/);
  const wr = noComments(read('src/components/relearn/WeekRow.jsx'));
  assert.match(wr, /const show = date !== todayStr \|\| offset !== 0;/);
  assert.match(wr, /if \(!show && place === 'm'\) return null;/);
  // 숨긴 자리(pc): visibility(is-off) + aria-hidden + tabindex -1
  assert.match(wr, /\$\{show \? '' : ' is-off'\}/);
  assert.match(wr, /\.\.\.\(show \? \{\} : \{ 'aria-hidden': 'true', tabIndex: -1 \}\)/);
  assert.match(wr, /aria-label=\{t\('relearn\.app\.toTodayAria'\)\}/);
  // 오늘을 보며 다른 주 → 이번 주로(이동 없음)
  assert.match(wr, /if \(date !== todayStr\) return;[\s\S]*?e\.preventDefault\(\);[\s\S]*?onOffset\(0\);/);
  // › 뒤, nav 안 마지막. 화살표 묶음(data-k) 밖
  assert.match(wr, /›<\/button>\s*<ToToday place="pc" date=\{date\} todayStr=\{todayStr\} offset=\{offset\} onOffset=\{onOffset\} \/>\s*<\/nav>/);
  assert.doesNotMatch(wr, /dy-totd[^>]*data-k/);
  assert.match(wr, /if \(!e\.target\.closest\?\.\('\[data-k\]'\)\) return;/);
  assert.doesNotMatch(wr, /useState\(0\)/);   // 펼친 주는 셸이 가진다
  const css = noComments(read('src/components/relearn/ReLearnDiary.css'));
  assert.doesNotMatch(css, /\.dy-totoday/);
  assert.match(css, /\.dy-totd\.is-off \{ visibility: hidden; \}/);
  assert.match(css, /\.dy-totd\.is-m \{ display: none; \}/);
  assert.match(css, /\.dy-totd\.is-pc \{ display: none; \}\s*\.dy-totd\.is-m \{ display: inline-flex; flex: none; height: 44px;/);
});

test('"오늘로" 문구 — en "Today", 낭독 이름 toTodayAria(en "Go to today", 화면 글자를 품는다) — CM 확정', () => {
  const L = Object.fromEntries(['ko', 'en', 'ja'].map((l) => [l, JSON.parse(read(`src/locales/${l}.json`)).relearn.app]));
  assert.deepEqual([L.ko.toToday, L.en.toToday, L.ja.toToday], ['오늘로', 'Today', '今日へ']);
  assert.deepEqual([L.ko.toTodayAria, L.en.toTodayAria, L.ja.toTodayAria], ['오늘로', 'Go to today', '今日へ']);
  for (const l of ['ko', 'en', 'ja']) assert.ok(L[l].toTodayAria.toLowerCase().includes(L[l].toToday.toLowerCase()), l);
});

test('요일마다 날짜 숫자 — 그림(aria-hidden), 이름은 aria-label 이 그대로 맡는다', () => {
  const wr = noComments(read('src/components/relearn/WeekRow.jsx'));
  assert.match(wr, /<span className="dy-dw" aria-hidden="true">\{dow\}<\/span>/);
  assert.match(wr, /<span className="dy-dn" aria-hidden="true">\{Number\(String\(iso\)\.slice\(8, 10\)\)\}<\/span>/);
  // 누를 수 있는 날과 못 누르는 날 모두 같은 얼굴, 이름(aria-label)은 기존 그대로
  assert.equal((wr.match(/<DayFace dow=\{dow\[i\]\} iso=\{iso\} \/>/g) || []).length, 2);
  assert.match(wr, /aria-label=\{name\} aria-current/);
  // 소개 견본도 같은 얼굴
  const ds = read('src/components/relearn/DiarySample.jsx');
  assert.match(ds, /import \{ DayFace \} from '\.\/WeekRow';/);
  assert.match(ds, /<DayFace dow=\{dow\[i\]\} iso=\{iso\} \/>/);
  const css = noComments(read('src/components/relearn/ReLearnDiary.css'));
  // 두 줄(18+18) · 밑줄 숫자 아래 37 · 표시는 숫자에만 · 390 도 52
  assert.match(css, /\.dy-dw, \.dy-dn \{ display: block; line-height: var\(--leading-snug\); \}/);
  assert.match(css, /\.dy-dw \{ color: var\(--dy-print-3\); \}/);
  assert.match(css, /\.dy-dn \{ color: var\(--dy-print-2\); font-variant-numeric: tabular-nums; \}/);
  assert.match(css, /\.dy-day\.td \.dy-dn, \.dy-day\.on \.dy-dn \{ color: var\(--dy-print\); font-weight: 600; \}/);
  assert.doesNotMatch(css, /\.dy-day\.td, \.dy-day\.on \{/);
  assert.match(css, /\.dy-day\.on::before \{[^}]*top: 37px;/);
  assert.equal((css.match(/\.dy-week \{[^}]*height: 52px;/g) || []).length, 2);
});

test('날짜 숫자는 ISO 의 일(앞 0 없음)', async () => {
  // DayFace 의 숫자 식과 같은 식 — 월 경계·한 자리 날
  const n = (iso) => Number(String(iso).slice(8, 10));
  assert.equal(n('2026-12-01'), 1);
  assert.equal(n('2026-11-30'), 30);
  assert.equal(n('2027-01-04'), 4);
});

// ── B-3: 비로그인 지난 날짜(solo) — 두 면 그대로, 쓰는 칸만 뺀다(구조안 2026-12-17_solo_weekrow v1 C안, PD 확정) ──
test('solo — 펼친 두 면·제본은 늘 그리고 쓰는 칸만 조건부, 한 칸 격자 규칙은 없다', () => {
  const view = fs.readFileSync(new URL('../src/pages/DailyView.jsx', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  assert.match(view, /<DiaryBook current="today" pageKey=\{`day:\$\{date\}`\} name=\{false\}>\s*<div className="dy-spread">/);   // 표지 판은 DiaryBook(책 안 v2)
  assert.match(view, /<span className="dy-paper is-right" aria-hidden="true" \/>\s*<span className="dy-stitch" aria-hidden="true" \/>/);
  assert.match(view, /\{!solo && \(\s*<div className="dy-cell dy-c-write">/);
  assert.doesNotMatch(view, /dy-spread\$\{solo/);
  assert.doesNotMatch(css, /\.dy-spread\.solo/);
  assert.match(css, /\.dy-c-week \{ grid-column: 2; grid-row: 1;/);
});

// ── B-3: 소개 견본 2단계 — 앱과 같은 판정(GET /api/diary/status)으로 쪽지·바닥 줄을 보인다(addendum_b 2장) ──
test('견본 — 열림 판정은 공개 status 의 불리언 true 만, 쪽지·바닥 줄은 그림(단추 0), 390 쪽지 숨김', () => {
  const ds = fs.readFileSync(new URL('../src/components/relearn/DiarySample.jsx', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  assert.match(ds, /fetch\('\/api\/diary\/status'/);
  assert.match(ds, /setOpen\(d\?\.decisions === true\)/);
  assert.match(ds, /\{decOpen && \(\s*<section className="dy-slip is-sample"/);
  assert.match(ds, /\{decOpen && \(\s*<div className="dy-floor is-sample" aria-hidden="true">/);
  const slip = ds.slice(ds.indexOf('dy-slip is-sample'), ds.indexOf('<div className="dy-todo">'));
  const floor = ds.slice(ds.indexOf('dy-floor is-sample'));
  assert.doesNotMatch(slip + floor.slice(0, 400), /<button/);
  assert.match(css, /@media not all and \(min-width: 1024px\) \{ \.dy-slip\.is-sample \{ display: none; \} \}/);
});
