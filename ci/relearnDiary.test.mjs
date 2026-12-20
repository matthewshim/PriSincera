import '../pipeline/src/lib/test-net-block.mjs';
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

test('소개 화면 견본(1-12, 3판) — 앱 부품으로 그린 책, 누르는 것은 픽 제목(앱의 그 채널로)과 주 CTA ①(오늘로)뿐', () => {
  const src = fs.readFileSync(new URL('../src/pages/ReLearnLanding.jsx', import.meta.url), 'utf8');
  const a = src.indexOf('{/* ── ② 견본'), b = src.indexOf('className="dy-lspread is-last"');   // 책 안 v2 견본 장
  assert.ok(a > 0 && b > a, '견본 구역');
  const sample = src.slice(a, b);
  assert.match(sample, /<DiarySample date=\{preview\.date\} daily=\{preview\.daily\} trackFeed=\{preview\.trackFeed\} appPath=\{previewPath\} onOpen=\{openPick\} label=\{label\} foot=\{cta\} folios=\{\['iii', 'iv'\]\} \/>/);
  assert.doesNotMatch(src, /is-foot/);   // 견본 위아래에 따로 붙던 머리 줄·발 줄 없음(3판 대조 12/20 A)
  assert.equal((sample.match(/<Link /g) || []).length, 1);
  assert.match(sample, /<Link className="rl-lp-tbtn is-cyan" to=\{APP_PATH\} onClick=\{\(\) => trackRelearn\('relearn_landing_cta', \{ cta: 'sample_open' \}\)\}>\s*\{t\('relearn\.landing\.loop\.sampleOpen'\)\} <Icon name="arrowRight" \/>/);
  assert.match(sample, /<h2 className="dy-lh2 is-label" id="dyChSample" tabIndex=\{-1\}>\{t\('relearn\.landing\.loop\.sampleEyebrow'\)\}<\/h2>/);
  assert.doesNotMatch(src, /rl-lp-tag|rl-lp-notes|rl-lp-open|dy-turn|relearn\.landing\.demo\.sample'/);   // 견본 꼬리표·종이 밖 머리·안내 한 줄·단면 띠는 뺐다(3판)
  const ds = fs.readFileSync(new URL('../src/components/relearn/DiarySample.jsx', import.meta.url), 'utf8');
  // 소개 화면 견본만 한 단계 내림(묶음 h2 아래) — 날짜 h3 · 픽 제목 h4, 둘째 리본 없음(3판)
  assert.match(ds, /<DiaryHead date=\{date\} locale=\{locale\} level=\{3\} \/>/);
  assert.match(ds, /<h4 className="dy-pt" lang=\{lang\}>/);
  assert.doesNotMatch(ds, /<h[23]\b|dy-ribbon/);
  // 견본 제목은 왼쪽 면 맨 위(날짜 줄 앞), CTA ①은 쓰는 칸 맨 끝, 쪽 번호는 양쪽 면 발치 — 모두 견본 면 안(3판 대조 12/20 A)
  assert.match(ds, /<div className="dy-cell dy-c-date">\{label\}<DiaryHead /);
  assert.match(ds, /\{foot && <div className="rl-lp-sfoot">\{foot\}<\/div>\}\s*<\/div>\s*<\/div>\s*<\/div>\s*\);\s*\}\s*$/);
  assert.match(ds, /\{folios && <span className="dy-folio is-l" aria-hidden="true">\{folios\[0\]\}<\/span>\}\s*\{folios && <span className="dy-folio is-r" aria-hidden="true">\{folios\[1\]\}<\/span>\}/);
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
  // 장 탭 3개(머리말·견본·시작, QC-1218-04) — "시작"은 마지막 펼침면 머리(왼쪽 "쓰면 남는 것")로 간다(3판)
  assert.match(src, /const CHAPTERS = \[\s*\{ key: 'preface', id: 'dyChPreface', tone: 'learn' \},\s*\{ key: 'sample', id: 'dyChSample', tone: 'read' \},\s*\{ key: 'start', id: 'dyChKeep', tone: 'speak' \},\s*\];/);
  for (const l of ['ko', 'en', 'ja']) assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(new URL(`../src/locales/${l}.json`, import.meta.url), 'utf8')).relearn.landing.book.tabs), ['preface', 'sample', 'start'], l);
  assert.match(src, /trackRelearn\('relearn_landing_cta', \{ cta: 'closing' \}\)/);
  // 문구는 CM 확정 표(diary_intro_v3_copy, 3판) — 견본 제목은 언어별 제목만, 주 CTA 두 곳은 이름 하나
  const want = {
    ko: ['다이어리 한 페이지 견본', '오늘의 다이어리 펼치기'],
    en: ['A sample diary page', "Open today's diary"],
    ja: ['ダイアリー1ページの見本', '今日のダイアリーを開く'],
  };
  for (const [l, [eb, open]] of Object.entries(want)) {
    const j = JSON.parse(fs.readFileSync(new URL(`../src/locales/${l}.json`, import.meta.url), 'utf8')).relearn.landing;
    assert.equal(j.loop.sampleEyebrow, eb, l);
    assert.equal(j.loop.sampleOpen, open, l);
    assert.equal(j.closing.cta, open, l);
    assert.doesNotMatch(open, /→/);                      // 화살표는 그림(aria-hidden)
    for (const k of ['title', 'lead']) assert.ok(j.how[k], `${l} how.${k}`);
    for (const k of ['title', 'l1', 'l2']) assert.ok(j.keep[k], `${l} keep.${k}`);
    assert.ok(j.mail.guestHint && j.mail.userHint && j.mail.desc, l);
    for (const s of j.loop.steps) assert.ok(!s.d.includes(j.keep.l1) && !s.d.includes(j.keep.l2), `${l} 남는 것 두 줄은 단계 설명에서 옮겨 왔다`);
    assert.doesNotMatch(JSON.stringify([j.how, j.keep, j.loop, j.mail, j.closing]), /@|https?:/, `${l} 새 문구에 메일 주소·외부 링크 없음(관문 A5)`);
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

test('소개 화면 3판 — 펼침면 세 줄·쪽 번호 i–vi, 주 CTA 두 곳은 cyan(책 끝 면 단추·견본 아래 글자 단추), 메일은 그 아래 금색 글자 단추(관문 A1·A2·A3·A4)', () => {
  const src = fs.readFileSync(new URL('../src/pages/ReLearnLanding.jsx', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/pages/ReLearnLanding.css', import.meta.url), 'utf8');
  // 주 CTA ②(책 끝) — cyan 면 단추, 닫는 단추 무채(디자이너 12/15 (나))를 대신함
  assert.match(src, /<Link className="rl-lp-btn is-cyan is-lg haptic-trigger" to=\{APP_PATH\} onClick=\{\(\) => trackRelearn\('relearn_landing_cta', \{ cta: 'closing' \}\)\}>/);
  assert.doesNotMatch(css, /is-ink/);
  // A2: 주 CTA 두 곳은 오늘 화면으로 가는 링크뿐(로그인·구독 호출 없음), A4: 계측 값은 상수
  assert.equal((src.match(/to=\{APP_PATH\}/g) || []).length, 3);   // CTA ①② + 로그인 상태 히어로 단추(WL:81mELE9cVgzvJAT7tefd, 2개에서 늘어남)
  assert.deepEqual([...src.matchAll(/trackRelearn\('relearn_landing_cta', \{ cta: '([a-z_]+)'/g)].map((m) => m[1]).sort(), ['closing', 'mail', 'preview', 'sample_open']);
  // A1: 새 fetch·저장소 키 없음 — 오늘 데이터 둘·구독 확인·구독 요청 그대로
  assert.deepEqual([...src.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1].trim()), ['url', "'/api/subscribe/check'", "'/api/subscribe'"]);
  assert.doesNotMatch(src, /localStorage|sessionStorage/);
  // A3: 메일은 기존 흐름(onMail) 그대로, 비로그인 gold · 로그인 cyan, 로그인 안내는 단추에 묶인 작은 글
  assert.match(src, /className=\{`rl-lp-tbtn \$\{user \? 'is-cyan' : 'is-gold'\} haptic-trigger`\}\s*onClick=\{onMail\}\s*aria-describedby="dyLMailHint"/);
  assert.match(src, /\{!subDone && <p className="rl-lp-mail-note" id="dyLMailHint">\{t\(user \? 'relearn\.landing\.mail\.userHint' : 'relearn\.landing\.mail\.guestHint'\)\}<\/p>\}/);
  assert.doesNotMatch(src, /landing\.mail\.desc/);   // PD 판정 C: 소개 화면은 한 줄만
  assert.ok(src.indexOf("cta: 'closing'") < src.indexOf('onClick={onMail}'), '메일은 주 CTA ② 아래');
  // 펼침면 세 줄(머리말+쓰는 법 · 견본 · 남는 것+시작), 쪽 번호는 묶음을 넘어 이어진다
  assert.deepEqual([...src.matchAll(/dy-folio is-[lr]" aria-hidden="true">([ivx]+)</g)].map((m) => m[1]), ['i', 'ii', 'iii', 'iv', 'v', 'vi']);
  assert.equal((src.match(/className="dy-ribbon"/g) || []).length, 1);   // 리본은 책 머리에만
  for (const [id, h] of [['dyChPreface', 'h2'], ['dyLHowto', 'h2'], ['dyChSample', 'h2'], ['dyChKeep', 'h2'], ['dyChStart', 'h2']]) assert.match(src, new RegExp(`<${h} className="dy-lh2[^"]*" id="${id}"`), id);
  assert.equal((src.match(/<h3 className="dy-lh3">/g) || []).length, 1);   // 3단계(map 한 줄)
  // 묶음 사이는 종이 안 가는 선, 펼침면 높이는 내용대로(최소 640 없음)
  assert.match(css, /\.dy-lsample, \.dy-lspread\.is-last \{ border-top: 1px solid var\(--dy-sep\); \}/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /dy-pageh|dy-l-spread-h/);
  // 색: 문제 제기·본문에 시안 없음, 글자 단추 cyan·gold
  for (const sel of ['dy-lh2', 'dy-lp']) assert.doesNotMatch(css.match(new RegExp(`\\.${sel} \\{[^}]*\\}`))[0], /border-left|accent-relearn|cyan/, sel);
  assert.match(css, /\.rl-lp-tbtn\.is-cyan \{ color: var\(--orbit-cyan-light\); text-decoration-color: color-mix\(in srgb, var\(--accent-relearn\) 45%, transparent\); \}/);
  assert.match(css, /\.rl-lp-tbtn\.is-gold \{ color: var\(--color-gold\);/);
  // 390: 종이 한 줄 — 쪽 카드 틈(margin-top)·둥근 카드 없음, 견본 두 장 사이 틈 0
  const m = css.slice(css.lastIndexOf('@media not all and (min-width: 1024px)'));
  assert.doesNotMatch(m, /\.dy-lpg\.is-r \{ margin-top/);
  assert.match(css, /\.rl-lp-sample \.dy-spread \{ grid-template-rows: auto auto 0 auto 1fr; \}/);
  assert.match(css, /\.rl-lp-sfoot \{ justify-content: flex-start; margin-top: 0; padding-top: var\(--space-md\); \}/);   // 3판 대조 B: CTA ①은 한 줄 기록 바로 아래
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
