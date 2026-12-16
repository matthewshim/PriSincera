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
  assert.match(src, /<SectionHero title=\{DIARY_NAME\}/);   // 히어로는 이름 표기만 바꾼다(3판 ⑧)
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
  const stmt = css.match(/\.rl-lp-stmt \{[^}]*\}/)[0];
  assert.doesNotMatch(stmt, /border-left|accent-relearn/);
  const ink = css.match(/\.rl-lp-btn\.is-ink \{[^}]*\}/)[0];
  assert.doesNotMatch(ink, /accent-relearn|cyan|gold/);
});

test('종이 줄은 오늘 기록 칸에만 6%, 항목 사이는 구분선 14%(§1-3-1 개정, 인계 v4b)', () => {
  const css = fs.readFileSync(new URL('../src/components/relearn/ReLearnDiary.css', import.meta.url), 'utf8');
  const lp = fs.readFileSync(new URL('../src/pages/ReLearnLanding.css', import.meta.url), 'utf8');
  assert.match(css, /--dy-rule: color-mix\(in srgb, var\(--dy-rule-ink\) 6%, transparent\);/);
  assert.match(css, /--dy-sep: color-mix\(in srgb, var\(--dy-rule-ink\) 14%, transparent\);/);
  // --dy-rule 은 오늘 기록 칸 배경 한 곳에만 — 선(border)에는 쓰지 않는다
  assert.doesNotMatch(css, /border[\w-]*:[^;]*var\(--dy-rule\)/);
  assert.equal((css.match(/var\(--dy-rule\)/g) || []).length, 1);
  assert.match(css, /\.dy-rec \{[^}]*background-image: repeating-linear-gradient/);
  assert.match(css, /\.dy-pick \{[^}]*border-bottom: 1px solid var\(--dy-sep\)/);
  // 소개 견본도 같은 규칙: 오른쪽(쓰는 면)만 줄, 왼쪽 항목 사이 구분선
  assert.match(lp, /\.rl-lp-items > li \+ li \{ border-top: 1px solid var\(--dy-sep\); \}/);
  assert.match(lp, /\.rl-lp-sample \.rl-lp-pg\.is-run \{ background-image: repeating-linear-gradient/);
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

test('og 이미지 — /relearn·/relearn/today 는 og-diary.png(1200×630), 옛 og-relearn.png 는 공유된 링크용으로 남긴다(PD 12/16)', async () => {
  const { PAGE_META } = await import('../src/data/seoMeta.mjs');
  assert.match(PAGE_META['/relearn'].ogImage, /\/og-diary\.png$/);
  assert.match(PAGE_META['/relearn/today'].ogImage, /\/og-diary\.png$/);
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
