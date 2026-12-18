// ReLearn 다이어리 날짜 머리(WL:YYMHjsPSwESEq2VJUdlA) — src/components/relearn/diary.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { diaryHead } from '../src/components/relearn/diary.js';

test('날짜 머리: 숫자·연월·요일, 월요일 시작 한 주에서 그날만 표시', () => {
  const h = diaryHead('2026-12-15', 'ko');
  assert.equal(h.day, '15');
  assert.equal(h.yearMonth, '2026년 12월');
  assert.equal(diaryHead('2026-12-15', 'en').yearMonth, 'December 2026');
  assert.equal(diaryHead('2026-12-15', 'ja').yearMonth, '2026年12月');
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

test('다이어리 그림 색 — 시안은 내가 쓴 것(--dy-c*)에만, 금색은 편집자 코멘트 선에만(4판 머리말 · §9-18)', () => {
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  // 그림 토큰(표지·종이·탭 색 등)에는 시안·금색이 없다. 시안은 뜻 토큰 --dy-c* 세 개로만 들어온다
  const tokens = (css.match(/--dy-[a-z0-9-]+:\s*[^;]+;/g) || []).filter((t) => !/^--dy-c(-ink|-soft)?:/.test(t));
  assert.ok(tokens.length > 10);
  for (const t of tokens) assert.doesNotMatch(t, /22D3EE|67E8F9|E5B25D|cyan|gold|accent-relearn/i, t);
  // 금색 로그인 단추(.is-gold)를 다이어리에서 다시 칠하지 않는다. 금색은 편집자 코멘트 선 한 곳
  assert.doesNotMatch(css, /is-gold/);
  assert.equal((css.match(/color-gold/g) || []).length, 1);
  assert.match(css, /\.dy-cm \{[^}]*border-left: 2px solid color-mix\(in srgb, var\(--color-gold\) 55%, transparent\)/);
  // green 은 이 지면에서 쓰지 않는다, 손글씨체 없음
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /color-success|green/i);
  assert.doesNotMatch(css, /font-family/);
});

test('소개 화면 견본(1-12) — 앱 부품으로 그린 책, 누르는 것은 제목 링크(앱의 그 채널로)뿐, 안내 한 줄은 오늘로', () => {
  const src = fs.readFileSync(new URL('../src/pages/ReLearnLanding.jsx', import.meta.url), 'utf8');
  const a = src.indexOf('className="dy-lsample rl-lp-sample"'), b = src.indexOf('className="dy-lspread is-last"');   // 책 안 v2 견본 장
  assert.ok(a > 0 && b > a, '견본 구역');
  const sample = src.slice(a, b);
  assert.match(sample, /<DiarySample date=\{preview\.date\} daily=\{preview\.daily\} trackFeed=\{preview\.trackFeed\} appPath=\{previewPath\} onOpen=\{openPick\} \/>/);
  assert.equal((sample.match(/<Link /g) || []).length, 1);
  assert.match(sample, /<Link to=\{APP_PATH\} aria-label=\{t\('relearn\.landing\.loop\.sampleOpen'\)\}>/);
  const ds = fs.readFileSync(new URL('../src/components/relearn/DiarySample.jsx', import.meta.url), 'utf8');
  // 단추 0(인덱스 탭 없음 — 장 탭은 소개 장 탭 열 한 줄, 디자이너 12/18), 바깥 링크(href) 없음, 링크는 앱으로 가는 제목 하나의 꼴
  assert.equal((ds.match(/<button\b/g) || []).length, 0);
  assert.doesNotMatch(ds, /role="tab(list|panel)?"/);
  assert.match(ds, /const curCh = tabs\[0\];/);
  assert.doesNotMatch(ds, /href=|<a\s/);
  assert.equal((ds.match(/<Link /g) || []).length, 1);
  assert.match(ds, /<Link to=\{appPath\} onClick=\{\(\) => onOpen\(ch\)\}/);
  // 요일 행은 그림 + 숨은 문장(addendum_b 2장)
  assert.match(ds, /className="dy-week" aria-hidden="true"/);
  assert.match(ds, /relearn\.landing\.sample\.weekHint', \{ n \}/);
  // 일본어 기록 줄은 구 단위로 접는다(디자이너 12/16)
  assert.match(fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8'), /:lang\(ja\) \.dy-rec-text \{[^}]*word-break: auto-phrase;/);
  // 숨은 문장은 그림의 체크 수(최대 3)를 읽히고, 0이면 뺀다(CM 12/16)
  assert.match(ds, /const n = at < 0 \? 0 : Math\.min\(3, at \+ 1\)/);
  assert.match(ds, /\{n > 0 && <p className="dy-sr">/);
  // B-3: 쪽지·바닥 줄은 앱과 같은 판정(공개 status 열림)일 때만 — 1단계 "늘 없음"을 대신함(ci/diaryWeekRow.test.mjs 견본 시험)
  assert.match(ds, /\{decOpen && \(/);
  // 옛 견본(Today's Run 패널) 키는 지웠다
  for (const l of ['ko', 'en', 'ja']) {
    const j = JSON.parse(fs.readFileSync(new URL(`../src/locales/${l}.json`, import.meta.url), 'utf8'));
    assert.deepEqual(Object.keys(j.relearn.landing.demo), ['sample', 'reflect', 'ariaPanel'], l);
    assert.equal(j.relearn.landing.sample.tasks.length, 3, l);
    assert.match(j.relearn.landing.sample.weekHint, /\{n\}/, l);
    assert.doesNotMatch(JSON.stringify(j.relearn.landing), /Today's Run|Run Log|Add to Run/, l);
  }
  // 예전 미리보기와 같은 계측
  assert.match(src, /writePref\(PREF_CHANNEL, ch\)/);
  assert.match(src, /trackRelearn\('relearn_channel_select', \{ channel: ch, source: 'landing_preview' \}\)/);
  assert.match(src, /trackRelearn\('relearn_landing_cta', \{ cta: 'preview', channel: ch \}\)/);
  // 히어로·닫는 CTA는 그대로
  assert.match(src, /<SectionHero look="dy" title=\{DIARY_NAME\}/);   // 이름 표기만 바꾼다(3판 ⑧) — 히어로 4단계에서 다시 공통 히어로 h1(책 안 v2 속표지를 대신함)
  assert.match(src, /<h2 className="dy-lh2 is-lead" id="dyChPreface" tabIndex=\{-1\}>/);   // 첫 장 = 머리말
  // 장 탭 3개(머리말·견본·시작) — 메일·시작은 한 펼침면이라 "시작"이 그 펼침면 머리(메일 쪽 제목)로 간다(디자이너 QC-1218-04, 탭 4개를 대신함)
  assert.match(src, /const CHAPTERS = \[\s*\{ key: 'preface', id: 'dyChPreface', tone: 'learn' \},\s*\{ key: 'sample', id: 'dyChSample', tone: 'read' \},\s*\{ key: 'start', id: 'dyChMail', tone: 'speak' \},\s*\];/);
  for (const l of ['ko', 'en', 'ja']) assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(new URL(`../src/locales/${l}.json`, import.meta.url), 'utf8')).relearn.landing.book.tabs), ['preface', 'sample', 'start'], l);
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

test('펼친 면은 두 열 격자, 패널 4개는 한 칸에 겹친다 — 책 높이가 탭마다 흔들리지 않는다(D1)', () => {
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  assert.match(css, /\.dy-spread \{[^}]*grid-template-columns: minmax\(0, 1\.35fr\) minmax\(0, 1fr\);/);
  assert.match(css, /\.dy-panels \{ display: grid; \}/);
  assert.match(css, /\.dy-panel \{ grid-area: 1 \/ 1; min-width: 0; visibility: hidden; \}/);
  assert.match(css, /\.dy-panel\.on \{ visibility: visible; \}/);
  // display:none 으로 숨기면 가장 긴 탭이 높이를 정하지 못한다
  assert.doesNotMatch(css, /\.dy-panel[^{]*\{[^}]*display: none/);
  // 3판 2분할(.rl-split)은 걷혔다
  assert.doesNotMatch(css, /rl-split/);
});

test('소개 화면 색 — 문제 제기에 시안 띠 없음, 닫는 단추는 무채(PD 12/15 (나))', () => {
  const src = fs.readFileSync(new URL('../src/pages/ReLearnLanding.jsx', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/pages/ReLearnLanding.css', import.meta.url), 'utf8');
  assert.match(src, /<Link className="rl-lp-btn is-ink is-lg haptic-trigger" to=\{APP_PATH\}/);
  // 책 안 v2: 문제 공감은 첫 펼침면 오른쪽 쪽(.dy-lh2·.dy-lp) — 시안 띠·시안 글자 없음
  for (const sel of ['dy-lh2', 'dy-lp']) assert.doesNotMatch(css.match(new RegExp(`\\.${sel} \\{[^}]*\\}`))[0], /border-left|accent-relearn|cyan/, sel);
  const ink = css.match(/\.rl-lp-btn\.is-ink \{[^}]*\}/)[0];
  assert.doesNotMatch(ink, /accent-relearn|cyan|gold/);
});

test('가로줄 배경은 없다 — 기록 칸은 윗선만, 항목 사이는 구분선 14%(디자이너 12/16, 인계 v4b "줄은 기록 칸 안에만"을 대신함)', () => {
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  const lp = fs.readFileSync(new URL('../src/pages/ReLearnLanding.css', import.meta.url), 'utf8');
  assert.match(css, /--dy-sep: color-mix\(in srgb, var\(--dy-rule-ink\) 14%, transparent\);/);
  // textarea 글 줄(24)과 36px 배경 줄이 어긋나고, 스크롤하면 더 어긋난다 — 배경 줄을 두지 않는다
  assert.doesNotMatch(css, /repeating-linear-gradient|var\(--dy-rule\)/);
  assert.match(css, /\.dy-rec \{[^}]*border-top: 1px solid var\(--dy-sep\);/);
  assert.match(css, /\.dy-pick \{[^}]*border-bottom: 1px solid var\(--dy-sep\)/);
  // 요일 줄과 첫 할 일 사이 한 단계(md) — 날짜 아래 선 밑 쓰는 면 위 안쪽 여백으로 옮겨 감(구조안 v2 4장), 390 시트는 손잡이 다음이라 좁게
  assert.match(css, /\.dy-todo \{ margin-top: 0; \}/);
  assert.match(css, /\.dy-c-write \{ grid-column: 2; grid-row: 2; padding: var\(--space-md\) /);
  assert.match(css, /\.dy-sheet \.dy-todo \{ margin-top: var\(--space-xs\); \}/);
  // 소개 견본은 앱 부품(.dy-rec·.dy-pick)을 그대로 쓴다 — 견본만의 종이 줄 규칙이 없다
  assert.doesNotMatch(lp, /repeating-linear-gradient/);
});

test('쓰는 면 — 기록 글씨·체크 획·취소선·요일 체크는 시안(내가 한 것, 4판 머리말)', () => {
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  assert.match(css, /--dy-c: var\(--accent-relearn\);/);
  assert.match(css, /--dy-c-ink: var\(--orbit-cyan-light\);/);
  assert.match(css, /\.dy-rec \.rl-reflect-area \{[^}]*color: var\(--dy-c-ink\);/);
  assert.match(css, /\.dy-box \{[^}]*color: var\(--dy-c\);/);
  assert.match(css, /\.dy-task\.done \.dy-tt \{[^}]*text-decoration: line-through; text-decoration-color: var\(--dy-c\);/);
  assert.match(css, /\.dy-day\.ok::after \{[^}]*border-left: 2px solid var\(--dy-c\)/);
});

test('요일 행(4판): 월요일 시작 7일, 주 이동, 월·해 경계', async () => {
  const { weekDays } = await import('../src/components/relearn/diary.js');
  assert.deepEqual(weekDays('2026-12-16'), ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  assert.equal(weekDays('2026-12-20')[0], '2026-12-14');   // 일요일은 그 주의 끝
  assert.equal(weekDays('2026-12-14', -1)[0], '2026-12-07');
  assert.deepEqual(weekDays('2026-12-31', 0).slice(-2), ['2027-01-02', '2027-01-03']);
  assert.deepEqual(weekDays('bad'), []);
});

test('og 이미지 — /thinkers-diary·/thinkers-diary/today 는 og-diary.png(1200×630), 옛 og-relearn.png 는 공유된 링크용으로 남긴다(PD 12/16)', async () => {
  const { PAGE_META } = await import('../src/data/seoMeta.mjs');
  assert.match(PAGE_META['/thinkers-diary'].ogImage, /\/og-diary\.png$/);
  assert.match(PAGE_META['/thinkers-diary/today'].ogImage, /\/og-diary\.png$/);
  const png = fs.readFileSync(new URL('../public/og-diary.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.ok(fs.existsSync(new URL('../public/og-relearn.png', import.meta.url)));
});

test('메일 템플릿의 서비스 이름 사본이 정본 DIARY_NAME 과 같다(파이프라인 이미지는 src/ 를 담지 않는다)', async () => {
  const { DIARY_NAME } = await import('../src/data/diaryBrand.mjs');
  const mail = await import('../pipeline/src/lib/email-template.mjs');
  assert.equal(mail.DIARY_NAME, DIARY_NAME);
});

test('addendum_d: 아이콘 0 · 추천은 찾기 칸 하나 · 새 창 숨은 글 · 어휘 칸 클래스', () => {
  const orbit = fs.readFileSync(new URL('../src/components/relearn/OrbitSection.jsx', import.meta.url), 'utf8');
  const panels = fs.readFileSync(new URL('../src/components/relearn/DiaryPanels.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(orbit, /<Icon\b|rl-osearch-backdrop|relearn\.app\.loop\.recs/, '돋보기 아이콘·가운데 모달·추천 접힘이 없다');
  assert.match(orbit, /className="dy-osearch"[^>]*role="dialog"/, '찾기 칸은 줄 아래 펼침 칸');
  assert.ok(orbit.indexOf('dy-addw') < orbit.indexOf('{fold && ('), '직접 추가 줄이 끝낸 n개 접힘보다 앞');
  assert.match(panels, /relearn\.dy\.newWindow/, '새 창 링크에 숨은 글');
  assert.doesNotMatch(panels, /target="_blank" rel="noopener noreferrer">\{title\}<\/a>/, '숨은 글 없는 새 창 제목 링크가 없다');
  assert.match(panels, /dy-voc-w[\s\S]*dy-voc-rd[\s\S]*dy-voc-m/, '어휘 칸은 클래스로');
  assert.ok(panels.indexOf('{study.explanation}') < panels.indexOf('<pre className="dy-pre">'), '해설은 프롬프트 상자 위');
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  assert.match(css, /\.dy-voc\.has-speak \{ grid-template-columns: auto auto minmax\(7em, 1fr\) auto; \}/, '뜻 칸 최소 7em');
});
