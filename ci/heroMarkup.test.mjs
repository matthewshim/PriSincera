import '../pipeline/src/lib/test-net-block.mjs'; // 외부로 나가는 요청 차단(iwKv) — 이 시험은 파일만 읽는다
/**
 * 서비스 지면 공통 히어로 — design_system §9-1 (WL:kSj3Sbw5W3rbwS0m0yUX, 2026-12-15 오너 지시)
 *
 * ① 지면 h1 은 공통 히어로(src/components/common/heroMarkup.mjs) 안에서만 그린다.
 *    예외는 아래 표에 이유와 함께 둔다 — 새 서비스 지면이 h1 을 직접 그리면 여기서 실패한다.
 * ② 서비스 지면 다섯 곳이 공통 컴포넌트를 쓰고, 옛 지면별 히어로 클래스가 남지 않았다.
 * ③ 문구는 텍스트로만 들어간다 — HTML 문자열은 그리지 않는다.
 * ④ 첫 HTML 조각(PV·BL 목록)이 지면과 같은 마크업이다.
 * 히어로 4단계(WL:BPWtl3Mv2tFh9fBl5lGV, report_hero_stage4_v2): ⑤ 무대·글자 블록 마크업 ⑦ R5 도착 동작 ⑧ R1~R4 값 ⑨ 장면 파일.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { sectionHero, HERO_LOOKS, SVG_SCENES } from '../src/components/common/heroMarkup.mjs';

/** h1 을 직접 그려도 되는 파일 — 서비스 지면(목록·랜딩)이 아닌 화면 */
export const H1_EXCEPTIONS = {
  'src/components/common/heroMarkup.mjs': '공통 히어로 자체',
  'src/components/hero/HeroContent.jsx': '홈 — 옛 히어로(메인 리뉴얼 v2.7 뒤 쓰지 않음, 정리는 후속)',
  'src/components/mainhero/MainHero.jsx': '홈 — 별도 히어로(브랜드 첫 화면, 메인 리뉴얼 v2.7)',
  'src/pages/PlannersViewDetail.jsx': '글 상세 — h1 은 글 제목. 글자 블록·장면은 R2·R3 를 따름',
  'src/pages/BuildersLogDetail.jsx': '글 상세 — h1 은 글 제목. 글자 블록·장면은 R2·R3 를 따름',
  'src/pages/ApiKeyGuide.jsx': '문서형 화면 머리',
  'src/pages/LegalCenter.jsx': '문서형 화면 머리(약관·개인정보)',
  'src/pages/waymark/WaymarkApp.jsx': '앱 화면(Waymark 입장·신청)',
  'src/components/common/ErrorBoundary.jsx': '오류 화면',
  'src/pages/AdminDashboard.jsx': '내부 어드민 — 공개 서비스 지면 아님',
};

/** 서비스 지면(목록·랜딩) — 공통 히어로를 써야 하는 곳 */
/** 다이어리 소개(ReLearnLanding)는 히어로 4단계(WL:BPWtl3Mv2tFh9fBl5lGV)에서 다시 공통 히어로(look dy) — 책 안 v2 의 "책 이름 = 속표지 h1" 예외를 대신함 */
const SERVICE_PAGES = ['src/pages/PlannersView.jsx', 'src/pages/BuildersLog.jsx', 'src/pages/WaymarkLanding.jsx', 'src/pages/SylphioLanding.jsx', 'src/pages/ReLearnLanding.jsx'];
const PAGE_LOOK = { 'src/pages/PlannersView.jsx': 'pv', 'src/pages/BuildersLog.jsx': 'bl', 'src/pages/SylphioLanding.jsx': 'sy', 'src/pages/ReLearnLanding.jsx': 'dy', 'src/pages/WaymarkLanding.jsx': 'wm' };

const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p) : /\.(jsx|mjs|js)$/.test(n) ? [p] : [];
});
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const H1 = /<h1[\s>]|\bh\(\s*['"]h1['"]|createElement\(\s*['"]h1['"]/;

/** files: { 경로: 내용 } → 예외 밖에서 h1 을 그리는 파일 목록 */
export function strayH1(files, exceptions = H1_EXCEPTIONS) {
  return Object.entries(files).filter(([p, s]) => !exceptions[p] && H1.test(stripComments(s))).map(([p]) => p);
}

const SRC = Object.fromEntries(walk('src').map((p) => [p.replace(/\\/g, '/'), readFileSync(p, 'utf8')]));

test('① 지면 h1 은 공통 히어로 안에서만 — 예외 표 밖의 h1 은 실패', () => {
  assert.deepEqual(strayH1(SRC), [], '새 서비스 지면은 SectionHero 를 쓰고, 문서형·앱 화면이면 H1_EXCEPTIONS 에 이유와 함께 넣는다');
  for (const p of Object.keys(H1_EXCEPTIONS)) assert.ok(existsSync(p), `예외 표의 파일이 없다: ${p}`);
});

test('① 일부러 어긴 입력 — 새 지면이 h1 을 직접 그리면 잡는다(JSX·createElement 둘 다)', () => {
  const bad = {
    'src/pages/NewLanding.jsx': 'export default () => <div><h1 className="x">New</h1></div>;',
    'src/pages/NewList.mjs': "export const v = (h) => h('h1', null, 'New');",
    'src/pages/Ok.jsx': '/* <h1> 는 주석 */ export default () => <SectionHero title="Ok" />;',
  };
  assert.deepEqual(strayH1(bad), ['src/pages/NewLanding.jsx', 'src/pages/NewList.mjs']);
});

test('② 서비스 지면 다섯 곳이 공통 히어로를 저마다의 꼴로 쓰고, 옛 히어로 클래스가 남지 않았다', () => {
  for (const p of SERVICE_PAGES) {
    const s = SRC[p];
    assert.match(s, /import SectionHero from '\.\.\/components\/common\/SectionHero'/, p);
    assert.match(s, new RegExp(`<SectionHero look="${PAGE_LOOK[p]}"`), p);
    assert.ok(!/hero-ready/.test(stripComments(s)), `${p}: body.hero-ready 는 공통 컴포넌트가 붙인다`);
  }
  const old = /pvl-hero|log-hero-section|hero-heading|hero-paragraph|rl-hero-title|rl-hero-tagline|wm-hero-title|wm-hero-sub|className="tagline/;
  for (const p of [...SERVICE_PAGES, 'ci/prerender-articles.mjs']) {
    const s = p.startsWith('ci/') ? readFileSync(p, 'utf8') : SRC[p];
    assert.ok(!old.test(stripComments(s)), `${p}: 옛 지면별 히어로 클래스`);
  }
});

/** 히어로 칸만 잘라 본다 — 같은 버튼이 지면 아래(닫는 CTA)에도 있으면 그쪽이 대신 맞아 버린다 */
const heroOf = (s) => { const a = s.indexOf('<SectionHero'), b = s.indexOf('</SectionHero>'); assert.ok(a >= 0 && b > a, 'SectionHero 칸'); return s.slice(a, b); };

test('② 히어로 아래 칸의 버튼 동작은 그대로 — 로그인·체험 신청·다운로드(관문 B ①)', () => {
  const rl = stripComments(SRC['src/pages/ReLearnLanding.jsx']);
  // 히어로 4단계: 로그인 CTA 는 다시 히어로 아래 칸(책 안 v2 속표지에서 옮김) — 동작·문구·클래스는 그대로(승인 항목 A3)
  assert.match(heroOf(rl), /<SectionHero look="dy" title=\{DIARY_NAME\} copy=\{t\('relearn\.hero\.tagline'\)\}>\s*\{!user \? \(\s*<button key="cta" className="rl-hero-cta haptic-trigger" onClick=\{onHeroLogin\}>/);
  assert.match(rl, /const onHeroLogin = \(\) => \{\s*trackRelearn\('relearn_login_cta'\);\s*loginWithGoogle\(\)\.then\(\(\) => navigate\(APP_PATH\)\)/);
  const wm = heroOf(stripComments(SRC['src/pages/WaymarkLanding.jsx']));
  assert.match(wm, /<button type="button" className="wm-btn wm-btn-primary" onClick=\{tryBeta\}>/);
  assert.match(wm, /<Link to="\/builders-log\/introducing-waymark" className="wm-btn wm-btn-ghost">/);
  const sy = heroOf(stripComments(SRC['src/pages/SylphioLanding.jsx']));
  assert.match(sy, /<a\s+href="#"\s+onClick=\{handleAlert\}\s+className="btn-primary"\s+id="btn-download-mac"\s*>/);
  assert.ok(!/target=|rel=/.test(sy), 'Sylphio 히어로 링크에 target·rel 이 새로 생기지 않았다');
});

test('②-2 다이어리 히어로 단추 두 상태 — 비로그인 로그인 단추 · 로그인 cyan "오늘의 한 줄 적기"(WL:81mELE9cVgzvJAT7tefd, 관문 A SEC-1220-08 L1~L4)', () => {
  const rl = heroOf(stripComments(SRC['src/pages/ReLearnLanding.jsx']));
  const dv = heroOf(stripComments(readFileSync('src/pages/DailyView.jsx', 'utf8')));
  // 비로그인: 로그인 단추 그대로(문구·클래스·동작)
  assert.match(dv, /\{!user \? \(\s*<button key="cta" className="rl-hero-cta haptic-trigger" onClick=\{\(\) => onLogin\(isToday \? 'today_hero' : 'past_hero'\)\}>\s*\{t\('relearn\.hero\.loginCta'\)\}/);
  // 로그인: 같은 자리·같은 클래스에 is-cyan, 문구는 언어팩 고정(L2). 행선지는 사이트 안 경로·같은 화면 초점뿐(L1)
  assert.match(rl, /\) : \(\s*<Link key="cta" className="rl-hero-cta is-cyan haptic-trigger" to=\{APP_PATH\} onClick=\{\(\) => trackRelearn\('relearn_hero_write', \{ from: 'landing' \}\)\}>\s*\{t\('relearn\.hero\.writeCta'\)\}\s*<\/Link>\s*\)\}/);
  assert.match(dv, /\) : isToday \? \(\s*<button key="cta" type="button" className="rl-hero-cta is-cyan haptic-trigger" onClick=\{\(\) => \{ trackRelearn\('relearn_hero_write', \{ from: 'today' \}\); setWriteReq\(\(n\) => n \+ 1\); \}\}>\s*\{t\('relearn\.hero\.writeCta'\)\}/);
  assert.match(dv, /\) : \(\s*<Link key="cta" className="rl-hero-cta is-cyan haptic-trigger" to=\{DIARY_TODAY\} onClick=\{\(\) => trackRelearn\('relearn_hero_write', \{ from: 'past' \}\)\}>\s*\{t\('relearn\.hero\.writeCta'\)\}/);
  for (const x of [rl, dv]) {
    assert.equal((x.match(/key="cta"/g) || []).length, x === rl ? 2 : 3);   // 두 상태 중 하나만 그 자리에
    assert.doesNotMatch(x, /https?:|user\.(email|displayName)|href=/);   // L1·L2
  }
  // L3: 쓰는 칸으로는 초점·스크롤만 — 저장·전송·storage 없음
  const tl = stripComments(readFileSync('src/components/relearn/TodayLoop.jsx', 'utf8'));
  // 요청 효과(시트 열기) → 초점 효과(열린 상태가 커밋된 뒤, WL:PWJ2nIaWVSs6BY7s46zZ) 두 덩어리
  const a = tl.indexOf('if (!writeReq) return;'), b = tl.indexOf('}, [focusReq, open]);');
  assert.ok(a > 0 && b > a, 'writeReq 효과');
  const eff = tl.slice(a, b);
  assert.match(eff, /setOpen\(true\);\s*setFocusReq\(writeReq\);\s*\}, \[writeReq\]\);/);
  assert.match(eff, /if \(!focusReq \|\| !open\) return undefined;/);   // 시트가 열린 뒤에만 초점
  assert.match(eff, /setFocusReq\(0\);/);   // 한 번만 — 시트를 다시 열 때는 초점을 옮기지 않는다
  assert.match(eff, /area\.focus\(\{ preventScroll: true \}\);/);
  assert.match(eff, /document\.activeElement === area/);   // 초점이 옮겨 가지 않으면 쓰는 면까지 스크롤
  assert.match(eff, /closest\('\.dy-c-write'\)\?\.scrollIntoView/);
  assert.doesNotMatch(eff, /fetch|onSave|onReflectSave|Storage|trackRelearn/);
  assert.match(stripComments(readFileSync('src/pages/DailyView.jsx', 'utf8')), /writeReq=\{writeReq\}/);
  // 문구: 세 언어에 있고 이메일·링크 없음
  for (const l of ['ko', 'en', 'ja']) {
    const v = JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8')).relearn.hero.writeCta;
    assert.ok(typeof v === 'string' && v.length > 0 && !/@|https?:/.test(v), l);
  }
  const css = readFileSync('src/pages/ReLearn.css', 'utf8');
  assert.match(css, /\.rl-hero-cta\.is-cyan \{\s*color: var\(--orbit-cyan-light\);\s*background: color-mix\(in srgb, var\(--accent-relearn\) 18%, transparent\);\s*border-color: color-mix\(in srgb, var\(--accent-relearn\) 45%, transparent\);\s*\}/);
});

test('③ 문구는 텍스트로만 — HTML 문자열·요소가 아닌 값은 글자 그대로 또는 빈 값', () => {
  const html = renderToStaticMarkup(sectionHero(h, { title: '<img src=x onerror=alert(1)>', copy: '<b>굵게</b>\n둘째 줄' }));
  assert.ok(!/<img|<b>/.test(html), '태그가 그대로 들어갔다');
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.equal(renderToStaticMarkup(sectionHero(h, { title: { __html: '<i>x</i>' } })), '<header class="section-hero"><h1 class="section-hero-title"></h1></header>');
  const src = readFileSync('src/components/common/heroMarkup.mjs', 'utf8') + readFileSync('src/components/common/SectionHero.jsx', 'utf8');
  assert.ok(!src.includes('dangerouslySetInnerHTML') && !/\bfetch\(|<script/.test(src));
});

test('③ 아래 칸은 요소로 받고, 서브카피가 없으면 p 를 그리지 않는다', () => {
  const html = renderToStaticMarkup(sectionHero(h, { title: 'T', copy: 'C', children: [h('div', { key: 'a', className: 'cta' }, 'go'), null] }));
  assert.equal(html, '<header class="section-hero"><h1 class="section-hero-title">T</h1><p class="section-hero-copy">C</p><div class="cta">go</div></header>');
  assert.equal(renderToStaticMarkup(sectionHero(h, { title: 'T' })), '<header class="section-hero"><h1 class="section-hero-title">T</h1></header>');
});

const DIST = 'dist';
const hasDist = existsSync(join(DIST, 'prerender', 'manifest.json'));
test('④ PV·BL 목록 첫 HTML 조각의 히어로가 지면과 같은 마크업', { skip: !hasDist && 'dist 없음' }, () => {
  const manifest = JSON.parse(readFileSync(join(DIST, 'prerender', 'manifest.json'), 'utf8'));
  const loc = Object.fromEntries(['ko', 'en', 'ja'].map((l) => [l, JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8'))]));
  for (const l of ['ko', 'en', 'ja']) {
    for (const [route, props] of [
      ['/planners-view', { look: 'pv', title: "Planner's View", sr: loc[l].plannersView.heroLabel, copy: loc[l].plannersView.heroParagraph }],
      ['/builders-log', { look: 'bl', title: "Builder's Log", copy: loc[l].buildersLog.heroParagraph }]]) {
      const body = readFileSync(join(DIST, 'prerender', manifest[route][l]), 'utf8');
      const want = renderToStaticMarkup(sectionHero(h, props));   // 히어로 4단계 꼴 — 조각은 무대 still(BL 장면 자리는 빈 칸, 지면이 채운다)
      assert.ok(body.includes(want), `${route} ${l}`);
      assert.equal((body.match(/<h1[\s>]/g) || []).length, 1, `${route} ${l} h1 은 하나`);
    }
  }
});

/* 히어로 4단계(WL:pYYeOewMjDdCeg1dSr73 의 3단계 꼴을 대신함, WL:BPWtl3Mv2tFh9fBl5lGV) — 무대(그림 층)와 글자 블록 분리 */
test('⑤ 꼴 — 무대는 aria-hidden·data-arrive, 글자 블록은 무대 다음의 실제 글자, 모르는 꼴은 공통 마크업', () => {
  assert.deepEqual(HERO_LOOKS, ['pv', 'bl', 'sy', 'dy', 'wm']);
  assert.deepEqual(SVG_SCENES, ['bl', 'sy', 'dy']);
  for (const look of HERO_LOOKS) {
    const html = renderToStaticMarkup(sectionHero(h, { look, title: 'T', copy: 'a\nb', children: [h('a', { key: 'x', href: '/x' }, 'go')] }));
    assert.match(html, new RegExp(`^<header class="section-hero section-hero--${look}"><div class="section-hero-stage" aria-hidden="true" data-arrive="still">`), look);
    assert.ok(html.endsWith('<div class="section-hero-text"><h1 class="section-hero-title">T</h1><p class="section-hero-copy"><span class="section-hero-copy-l1">a</span><span class="section-hero-copy-l2">b</span></p><a href="/x">go</a></div></header>'), look);
    assert.equal((html.match(/<h1/g) || []).length, 1);
    assert.equal((html.match(/aria-hidden="true"/g) || []).length, 1, look);   // 무대 하나만 — 글자 블록은 숨기지 않는다
    assert.equal(html.includes(`<div class="section-hero-scene" data-scene="${look}"></div>`), SVG_SCENES.includes(look) || look === 'wm', look);
    assert.equal(html.includes('section-hero-floor'), look === 'wm', look);   // 바닥판은 장면 그림 안, wm 만 CSS
    assert.equal(html.includes('section-hero-dim'), look === 'pv', look);
    assert.doesNotMatch(html, /section-hero-(plate|art|band|label|cells|wave)/);   // 3단계 꼴이 남지 않았다
  }
  // PV — 래스터 <picture>(avif·webp, v4 ≤599 S · ≤768 M · ≤1279 L · 1900 이상 1920 · 그 밖 1440), 대체 글 빈 값, "주간"은 h1 바로 뒤 sr-only
  const pv = renderToStaticMarkup(sectionHero(h, { look: 'pv', title: 'T', sr: '<b>주간</b>', copy: 'a' }));
  const srcs = [...pv.matchAll(/<source (?:media="([^"]+)" )?srcSet="\/hero\/pv_(\w+)\.(avif|webp)"/g)].map((m) => `${m[1] || '-'} ${m[2]} ${m[3]}`);
  assert.deepEqual(srcs, ['(max-width: 599px) S avif', '(max-width: 599px) S webp', '(max-width: 768px) M avif', '(max-width: 768px) M webp',
    '(max-width: 1279px) L avif', '(max-width: 1279px) L webp', '(min-width: 1900px) 1920 avif', '(min-width: 1900px) 1920 webp', '- 1440 avif']);
  assert.ok(pv.includes('<picture class="section-hero-pic"><source media="(max-width: 599px)" srcSet="/hero/pv_S.avif" type="image/avif"/>'));
  assert.match(pv, /<img src="\/hero\/pv_1440\.webp" alt="" width="1440" height="600" decoding="async" fetchPriority="high"\/><\/picture>/);
  assert.ok(pv.includes('<h1 class="section-hero-title">T</h1><p class="u-sr-only">&lt;b&gt;주간&lt;/b&gt;</p><p class="section-hero-copy">'));
  assert.equal(renderToStaticMarkup(sectionHero(h, { look: 'zz', title: 'T', copy: 'a\nb' })), '<header class="section-hero"><h1 class="section-hero-title">T</h1><p class="section-hero-copy">a\nb</p></header>');
  assert.match(renderToStaticMarkup(sectionHero(h, { look: 'bl', title: 'T', arrive: 'x' })), /data-arrive="still"/);
  assert.match(renderToStaticMarkup(sectionHero(h, { look: 'bl', title: 'T', arrive: 'play' })), /data-arrive="play"/);
});

const HERO_CSS = stripComments(readFileSync('src/components/common/SectionHero.css', 'utf8'));
const LOOK_SEL = '.section-hero--pv, .section-hero--bl, .section-hero--sy, .section-hero--dy, .section-hero--wm';
const ruleOf = (css, sel) => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };

test('⑧ R1~R4 — 높이 600/520 · 제목 140/120 · 글자 x 컨테이너 왼쪽(390 은 24) · 폭 560 · 가림막 85% · 바닥판 72/48 · 왼쪽 정렬 단색 제목', () => {
  const vars = ruleOf(HERO_CSS, `${LOOK_SEL}, .article-hero`);   // 값은 목록·글 상세 히어로가 같이 쓴다(WL:RUCJUC5VpJjjdFsh9Z7h)
  for (const v of ['--hero-h: 600px;', '--hero-floor: 72px;', '--hero-top: 140px;', '--hero-x: max(var(--space-lg), calc(50vw - var(--container) / 2));', '--hero-w: 560px;',
    '--hero-scrim: color-mix(in srgb, var(--bg-void) 85%, transparent);']) assert.ok(vars.includes(v), v);
  const d = ruleOf(HERO_CSS, LOOK_SEL);
  for (const v of ['height: var(--hero-h);', 'margin: 0 0 var(--space-2xl);', 'text-align: left;']) assert.ok(d.includes(v), v);
  const m = HERO_CSS.slice(HERO_CSS.indexOf('@media (max-width: 768px)'));
  assert.ok(m.includes('--hero-h: 520px; --hero-floor: 48px; --hero-top: 120px; --hero-x: var(--space-lg);'));
  assert.ok(m.includes('linear-gradient(180deg, var(--hero-scrim) 0, var(--hero-scrim) 280px, transparent 380px)'));
  const title = ruleOf(HERO_CSS, '.section-hero-text > .section-hero-title');
  for (const v of ['font-size: var(--fs-display);', 'font-weight: 500;', 'white-space: nowrap;', 'color: var(--hero-c);', 'background: none;']) assert.ok(title.includes(v), v);
  assert.doesNotMatch(title, /gradient/);
  assert.match(ruleOf(HERO_CSS, '.section-hero-text'), /top: var\(--hero-top\); left: calc\(var\(--hero-x\) - \(50vw - 50%\)\); width: min\(var\(--hero-w\)/);
  assert.match(HERO_CSS, /\.section-hero-scrim \{ background: linear-gradient\(90deg, var\(--hero-scrim\) 0, var\(--hero-scrim\) var\(--hero-x\), transparent calc\(var\(--hero-x\) \+ var\(--hero-focus\)\)\); \}/);
  for (const [lk, c] of [['sy', 'sylphio'], ['dy', 'relearn'], ['wm', 'waymark']]) assert.ok(HERO_CSS.includes(`.section-hero--${lk} { --hero-c: var(--accent-${c}); }`), lk);
  // 지면 CSS 는 히어로 글자·높이를 다시 정하지 않는다(값은 이 파일 하나)
  for (const p of walk('src').filter((f) => /\.css$/.test(f) && !f.endsWith('SectionHero.css'))) {
    assert.doesNotMatch(readFileSync(p, 'utf8'), /\.section-hero(-title|-copy|-text|-stage|--)/, p);
  }
});

test('⑦ R5 도착 동작 — @keyframes 0(transition+@starting-style), 재생 때만 전이, still·reduced-motion 은 끝 상태, 글자는 정지, 합계 1.2s 이내', () => {
  const css = HERO_CSS;
  assert.doesNotMatch(css, /@keyframes|animation\s*:/);
  assert.equal((css.match(/@starting-style/g) || []).length, 5);   // PV·BL·Sylphio·Diary 한 덩어리씩(Waymark 는 동작 없음) + 다이어리 오늘 줄 한 줄씩(769 이상, WL:vCC7eFgKJkJz8EDrgk0w)
  {  // 오늘 줄 2~3줄 — 줄마다 차례로, 합 1.2s 이내(2줄 0.6×2, 3줄 0.4×3). 1줄은 묶음 전체 규칙 그대로
    const at = css.indexOf('@media (min-width: 769px)'), row = css.slice(at, css.indexOf('@media (prefers-reduced-motion', at));
    assert.ok(at > 0 && /@starting-style/.test(row), '오늘 줄 덩어리는 769 이상 안');
    assert.match(row, /\.dy-today:has\(> path \+ path\) > path \{\s*clip-path: inset\(-20%\); transition: clip-path 0\.6s var\(--ease-smooth\) calc\(var\(--dy-k, 0\) \* 0\.6s\);/);
    assert.match(row, /\.dy-today:has\(> path \+ path \+ path\) > path \{\s*transition-duration: 0\.4s; transition-delay: calc\(var\(--dy-k, 0\) \* 0\.4s\);/);
    for (const [n, d] of [[2, 0.6], [3, 0.4]]) assert.ok(n * d <= 1.2 + 1e-9, `${n}줄 합`);
  }
  for (const m of css.matchAll(/([^{}]+)\{[^{}]*\btransition:\s*(?![\s]|none)[^;]+;/g)) {
    assert.match(m[1], /data-arrive="play"/, `재생 때만 전이: ${m[1].trim()}`);
  }
  assert.match(css, /\.section-hero-stage\[data-arrive="still"\] \* \{ transition: none; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.section-hero-stage \* \{ transition-duration: 0s; transition-delay: 0s; \}/);
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {   // 글자 블록·바닥판에는 투명도·전이를 걸지 않는다 — LCP 후보, 바닥판 정지
    if (/section-hero-(title|copy|text|floor)/.test(m[1])) assert.doesNotMatch(m[2], /opacity|transition/, m[1].trim());
  }
  // 합계 — BL 마지막 단계(--i 6) 0.6s + fast 0.3s = 0.9s, X 는 --i 4 + fast 지연 + fast = 1.0s, Sylphio·Diary 는 0.9s + fast = 1.2s, PV slow 1.0s
  const bl = readFileSync('src/components/common/scenes/bl_1440.svg', 'utf8');
  const maxI = Math.max(...[...bl.matchAll(/--i:(\d+)/g)].map((x) => Number(x[1])));
  assert.ok(maxI * 0.1 + 0.3 <= 1.2, `BL 마지막 단계 ${maxI}`);
  assert.match(css, /\.hs-sy-sub \{ transition: opacity var\(--duration-fast\) var\(--ease-out\) 0\.9s; \}/);
  assert.match(css, /\.section-hero-scene \.dy-today \{ clip-path: inset\(-20%\); transition: clip-path var\(--duration-slow\) var\(--ease-smooth\); \}/);
  // clip-path 전이는 끝 값을 같은 규칙에 적어야 돈다 — 끝이 none 이면 inset() 과 보간되지 않아 그냥 끝 상태로 뛴다(12/18 실측에서 Sylphio·다이어리 동작이 없던 원인)
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*\btransition:\s*clip-path[^{}]*)\}/g)) assert.match(m[2], /\bclip-path:\s*inset\(/, m[1].trim());
  assert.doesNotMatch(css, /hs-dy-tip/);   // 펜·빛점은 끝 상태 그대로(디자이너 dy3)
  const idx = readFileSync('src/styles/index.css', 'utf8');
  assert.match(idx, /--duration-fast:\s*0\.3s/); assert.match(idx, /--duration-slow:\s*1(\.0)?s/);
});

test('⑬ 다이어리 휴대폰 — 가림막·단추 어둠은 768 이하의 다이어리에서만, 공통 값은 그대로(WL:vCC7eFgKJkJz8EDrgk0w)', () => {
  const at = HERO_CSS.indexOf('@media (max-width: 768px)');
  const m = HERO_CSS.slice(at);
  assert.match(m, /\.section-hero-scrim \{ background: linear-gradient\(180deg, var\(--hero-scrim\) 0, var\(--hero-scrim\) 280px, transparent 380px\); \}/);   // 다른 지면
  assert.match(m, /\.section-hero--dy \.section-hero-scrim \{\s*inset: 69px 0 var\(--hero-floor\);\s*background: linear-gradient\(90deg, rgb\(8 5 3 \/ \.92\) 0, rgb\(8 5 3 \/ \.55\) 40px, rgb\(8 5 3 \/ \.12\) 100px, transparent 200px\);\s*\}/);
  assert.match(m, /\.section-hero--dy \.section-hero-text > \.rl-hero-cta \{ box-shadow: inset 0 0 0 100vmax color-mix\(in srgb, var\(--bg-void\) 58%, transparent\); \}/);
  assert.doesNotMatch(HERO_CSS.slice(0, at), /\.section-hero--dy \.section-hero-(scrim|text)/);   // 769 이상은 손대지 않는다
});

test('⑩ 부가 요소(below) — 769 이상은 글자 블록 안, 768 이하는 히어로 아래 520 + 16·x 24(디자이너 판정 12/18 수정 1·2)', () => {
  const sy = stripComments(SRC['src/pages/SylphioLanding.jsx']), wm = stripComments(SRC['src/pages/WaymarkLanding.jsx']);
  assert.match(sy, /<SectionHero look="sy"[^>]*below=\{<p className="u-fineprint">\{d\.heroSysReq\}<\/p>\}>/);
  assert.match(wm, /<SectionHero look="wm"[^>]*below=\{<div className="wm-chip">/);
  assert.equal((sy.match(/heroSysReq/g) || []).length, 1); assert.equal((wm.match(/waymark\.hero\.chip/g) || []).length, 1);   // 두 자리 그리기는 컴포넌트가 한다
  const jsx = readFileSync('src/components/common/SectionHero.jsx', 'utf8');
  assert.match(jsx, /className: 'section-hero-below is-in'/); assert.match(jsx, /className: 'section-hero-below is-out'/);
  assert.match(HERO_CSS, /\.section-hero-below\.is-out \{ display: none; \}/);
  const m = HERO_CSS.slice(HERO_CSS.indexOf('@media (max-width: 768px)'));
  assert.match(m, /\.section-hero-text > \.section-hero-below\.is-in \{ display: none; \}/);
  assert.match(m, /\.section-hero-below\.is-out \{[^}]*display: block;[^}]*left: calc\(var\(--space-lg\) - \(50vw - 50%\)\);[^}]*margin: calc\(var\(--space-md\) - var\(--space-2xl\)\) 0 var\(--space-2xl\);/);
});

test('⑨ 장면 파일 — 꼴마다 구간 표의 폭 전부(v4 S·M·L·1440·1920, 다이어리는 언어별 + ja Sn), 그림 층 표식(hs-*)이 있고 스크립트·외부 참조·이벤트 속성이 없다, PV 래스터 용량 한도', async () => {
  const dir = 'src/components/common/scenes';
  const { bandOf } = await import('../src/components/common/heroBands.mjs');
  const files = (lk) => (lk === 'dy' ? ['ko', 'en', 'ja'].map((l) => `dy_${l}`) : [lk === 'sy' ? 'sy_d' : lk]);   // 다이어리 손글씨는 언어별
  const widths = (lk) => { const t = bandOf(lk); return [...t.rows.map(([, w]) => w), t.base]; };
  const pairs = (lk) => [...widths(lk).flatMap((x) => files(lk).map((f) => [x, f])), ...(lk === 'dy' ? [['Sn', 'dy_ja']] : [])];
  const used = new Set();
  for (const lk of SVG_SCENES) {
    for (const [w, f] of pairs(lk)) {
      const p = join(dir, `${f}_${w}.svg`);
      used.add(`${f}_${w}.svg`);
      assert.ok(existsSync(p), p);
      const svg = readFileSync(p, 'utf8');
      assert.match(svg, /^<svg[\s\S]*<\/svg>\s*$/, p);
      assert.doesNotMatch(svg, /<script|<foreignObject|<image|@font-face|\bon[a-z]+\s*=|(?:href|src)\s*=\s*["'](?!#)/i, p);
      if (lk === 'dy') assert.doesNotMatch(svg, /<text|font-family/, p);   // 손글씨는 글꼴 윤곽(path) — 글꼴을 싣지 않는다(디자이너 dy3, ISO C6). Sylphio 자막은 <text> 그림
      const hooks = { bl: [/class="hs-a"/, /class="hs-pick"/, /class="hs-x"/], sy: [/class="hs-sy-wave"/, /class="hs-sy-sub"/], dy: [/class="dy-today"/] }[lk];   // 다이어리 v6 는 전달본 바이트 그대로(ISO H1) — 표식 dy-today
      for (const hook of hooks) assert.match(svg, hook, p);
      if (lk === 'sy') assert.equal(/class="hs-sy-flow"/.test(svg), !['S', 'M'].includes(w), p);   // 휴대폰 S·M 은 흐름선 없음(소리 표시는 오버레이 마이크 막대, 디자이너 4절 ③④)
      const vb = { S: '0 0 600 520', M: '0 0 768 520', L: '0 0 1280 600', 1440: '0 0 1440 600', 1920: '0 0 1920 600', Sn: '0 0 600 520' }[w];
      assert.match(svg, new RegExp(`^<svg[^>]*viewBox="${vb}"[^>]*preserveAspectRatio="${['S', 'M', 'L', 'Sn'].includes(w) ? (lk === 'dy' && w !== 'L' ? 'xMaxYMax' : 'xMinYMax') : 'xMidYMax'} slice"`), p);
      // 다이어리 S·M·Sn 은 오른쪽 고정(xMaxYMax) — 책이 글자 뒤를 채우고 넓을수록 왼쪽 면이 더 펼쳐진다(WL:vCC7eFgKJkJz8EDrgk0w).
      // 12/20 "가운데 고정 xMidYMax"(WL:81mELE9cVgzvJAT7tefd)를 대신함 — 그때 책은 폭을 채우지 않는 물체였다. L 은 그대로 xMinYMax
    }
  }
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.svg')).sort(), [...used].sort());   // 쓰지 않는 장면 파일이 남지 않는다(옛 dy_*_390 등)
  const scene = readFileSync('src/components/common/HeroScene.jsx', 'utf8');
  assert.match(scene, /import \{ sceneQueries, sceneBand, sceneFile \} from '\.\/heroBands\.mjs';/);
  assert.match(scene, /\}, \[look, locale\]\);/);   // 언어가 바뀌면 손글씨도 바꾼다
  assert.match(scene, /import\.meta\.glob\('\.\/scenes\/\*\.svg', \{ query: '\?raw', import: 'default' \}\)/);
  const PV_W = [['S', 60], ['M', 60], ['L', 120], [1440, 120], [1920, 120]];   // AVIF 한도(KB) — WebP 는 같은 이름으로 있기만 하면 된다
  assert.deepEqual(readdirSync('public/hero').sort(), PV_W.flatMap(([w]) => [`pv_${w}.avif`, `pv_${w}.webp`]).sort());   // 옛 pv_390 이 남지 않는다
  assert.deepEqual(readdirSync('tools/hero-scenes/pv').sort(), PV_W.map(([w]) => `pv_${w}.svg`).sort());
  for (const [w, kb] of PV_W) {
    for (const fmt of ['avif', 'webp']) {
      const p = `public/hero/pv_${w}.${fmt}`;
      assert.ok(existsSync(p), p);
      if (fmt === 'avif') assert.ok(statSync(p).size <= kb * 1024, `${p} ${statSync(p).size}`);
    }
  }
});

test('⑥ 재생 판정 — 첫 히어로 재생, SPA 이동은 기록 없을 때만, 값은 고정 "1", 저장소 오류는 조용히', async () => {
  const { decideArrive, _resetFirstHero } = await import('../src/components/common/heroArrive.mjs');
  const src = stripComments(readFileSync('src/components/common/heroArrive.mjs', 'utf8'));
  assert.match(src, /store\.setItem\(k, '1'\)/);
  assert.doesNotMatch(src, /Date\.now|uid|email|gtag|fetch\(/);
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m }; };
  _resetFirstHero(); const s = mem();
  assert.equal(decideArrive('pv', s), 'play');   // ① 첫 히어로
  assert.equal(decideArrive('pv', s), 'still');  // 기록 있음
  assert.equal(decideArrive('bl', s), 'play');   // ② 다른 서비스 처음
  assert.deepEqual([...s.m.values()], ['1', '1']);
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  _resetFirstHero(); assert.equal(decideArrive('sy', bad), 'play');
  assert.equal(decideArrive('sy', bad), 'still');
  // reduced-motion — 첫 히어로여도 끝 상태, 기록은 남긴다
  _resetFirstHero(); const r = mem();
  assert.equal(decideArrive('bl', r, true), 'still');
  assert.equal(r.m.get('hero-arrived:bl'), '1');
  _resetFirstHero(); assert.equal(decideArrive('sy', bad, true), 'still');
  assert.equal(decideArrive('zz', mem()), 'still');   // 꼴 없음 — 대상 아님
});

test('⑪ 폭 구간 표 — 네 지면(다이어리·BL·Sylphio·PV) 모두 v4(경계값 전부), PV 래스터도 같은 표, ja 다이어리 389 미만 Sn(WL:RYbvqpz8UrUCXFWkn3Dy·WL:BPWtl3Mv2tFh9fBl5lGV)', async () => {
  const { sceneBand, sceneFile, sceneQueries, BANDS, BAND_OF } = await import('../src/components/common/heroBands.mjs');
  /** 폭 w 에서 미디어 쿼리 판정 — max-width·min-width 두 꼴만 쓴다 */
  const at = (w) => (q) => { const m = q.match(/\((max|min)-width: ([\d.]+)px\)/); return m[1] === 'max' ? w <= +m[2] : w >= +m[2]; };
  const dy = { 360: 'S', 389: 'S', 390: 'S', 599: 'S', 600: 'M', 768: 'M', 769: 'L', 960: 'L', 1279: 'L', 1280: '1440', 1440: '1440', 1899: '1440', 1900: '1920', 1920: '1920' };
  for (const [w, b] of Object.entries(dy)) {
    assert.equal(sceneBand('dy', at(+w), 'ko'), b, `dy ko ${w}`);
    assert.equal(sceneBand('dy', at(+w), 'en'), b, `dy en ${w}`);
    assert.equal(sceneBand('dy', at(+w), 'ja'), +w < 389 ? 'Sn' : b, `dy ja ${w}`);
  }
  assert.equal(sceneBand('dy', at(388.98), 'ja'), 'Sn');
  assert.equal(sceneFile('dy', 'Sn', 'ja'), './scenes/dy_ja_Sn.svg');
  assert.equal(sceneFile('dy', 'L', 'xx'), './scenes/dy_ko_L.svg');   // 모르는 언어는 ko
  assert.ok(sceneQueries('dy', 'ja').includes('(max-width: 388.98px)'));
  assert.ok(!sceneQueries('dy', 'ko').includes('(max-width: 388.98px)'));
  // BL·Sylphio·PV — 다이어리와 같은 v4, 언어 무관(ja 도 Sn 없음)
  assert.deepEqual(BAND_OF, { dy: 'v4', bl: 'v4', sy: 'v4', pv: 'v4' });
  assert.deepEqual(Object.keys(BANDS), ['v4']);   // 옛 R1(768 이하 390)은 남지 않는다
  for (const lk of ['bl', 'sy', 'pv']) {
    for (const [w, b] of Object.entries(dy)) for (const l of ['ko', 'en', 'ja']) assert.equal(sceneBand(lk, at(+w), l), b, `${lk} ${l} ${w}`);
    assert.ok(!sceneQueries(lk, 'ja').includes('(max-width: 388.98px)'));
  }
  assert.equal(sceneFile('sy', 'S'), './scenes/sy_d_S.svg');
  assert.equal(sceneFile('bl', 'M', 'ja'), './scenes/bl_M.svg');
  const pv = readFileSync('src/components/common/heroMarkup.mjs', 'utf8');   // PV 래스터 <picture> 는 같은 표의 줄을 그대로 쓴다(미디어 쿼리를 따로 적지 않는다)
  assert.match(pv, /import \{ BANDS \} from '\.\/heroBands\.mjs';/);
  assert.match(pv, /\.\.\.BANDS\.v4\.rows\.flatMap\(/);
  assert.doesNotMatch(pv, /media: '\(/);
  const hc = readFileSync('src/components/common/SectionHero.css', 'utf8');   // S·M·L 왼쪽 아래 고정, 1280 이상 가운데 아래
  assert.match(hc, /\.section-hero-pic img \{[^}]*object-position: 0% 100%;/);
  assert.match(hc, /@media \(min-width: 1280px\) \{ \.section-hero-pic img \{ object-position: 50% 100%; \} \}/);
  assert.equal(BANDS.v4.rows[2][0], '(max-width: 1279px)');   // L 의 끝 = CSS 경계 1280 − 1
});

test('⑫ 글 상세 히어로(ArticleHero) — 목록 장면 흐리게 · 최소 600/520 · 장면 아래 붙음 · 경로 96/76 · 글자 끝 + 32(휴대폰 24 + 띠 92) + 바닥판 · 지면·조각 같은 마크업(WL:RUCJUC5VpJjjdFsh9Z7h)', async () => {
  const { heroStage } = await import('../src/components/common/heroMarkup.mjs');
  const st = renderToStaticMarkup(heroStage(h, 'bl', 'play', { blur: true }));
  assert.match(st, /^<div class="section-hero-stage" aria-hidden="true" data-arrive="play"><div class="section-hero-scene" data-scene="bl"><\/div><span class="section-hero-blur"><\/span><span class="section-hero-scrim"><\/span>/);
  assert.doesNotMatch(renderToStaticMarkup(heroStage(h, 'bl', 'play')), /section-hero-blur/);   // 목록은 흐림 없음
  assert.match(renderToStaticMarkup(heroStage(h, 'pv', 'x', { blur: true })), /data-arrive="still"/);
  const a = ruleOf(HERO_CSS, '\n.article-hero');   // 줄 머리의 규칙(위 값 규칙의 ", .article-hero {" 가 아니라)
  for (const v of ['--hero-crumb: 96px;', '--hero-band: 0px;', '--hero-tail: var(--space-xl);', 'min-height: var(--hero-h);', 'margin: 0 0 var(--space-2xl);',
    'padding: var(--hero-crumb) 0 calc(var(--hero-tail) + var(--hero-band) + var(--hero-floor));']) assert.ok(a.includes(v), v);
  assert.doesNotMatch(a, /(?:^|[;{\s])height:/);   // 높이는 고정하지 않는다(최소값만)
  assert.match(HERO_CSS, /\.article-hero > \.section-hero-stage \{ top: auto; bottom: 0; height: var\(--hero-h\); \}/);
  assert.match(HERO_CSS, /\.section-hero-blur \{ background: color-mix\(in srgb, var\(--bg-void\) 45%, transparent\); \}/);
  assert.match(HERO_CSS, /\.article-hero-text \{ position: relative; width: min\(var\(--hero-w\), 100%\); \}/);
  const m = HERO_CSS.slice(HERO_CSS.indexOf('@media (max-width: 768px)'));
  assert.match(m, /\.article-hero \{ --hero-crumb: 76px; --hero-band: 92px; --hero-tail: var\(--space-lg\); margin-bottom: var\(--space-xl\); \}/);
  assert.match(m, /\.section-hero--pv, \.section-hero--bl, \.section-hero--sy, \.section-hero--dy, \.section-hero--wm, \.article-hero \{\s*--hero-h: 520px;/);
  // 지면 — 두 글 화면이 ArticleHero 로 경로 줄·header 를 감싼다, 조각도 같은 마크업
  for (const [f, lk, crumb, hero] of [['src/pages/PlannersViewDetail.jsx', 'pv', 'pv-crumb', 'pv-hero'], ['src/pages/BuildersLogDetail.jsx', 'bl', 'detail-crumb', 'detail-hero']]) {
    const src = stripComments(readFileSync(f, 'utf8'));
    assert.match(src, new RegExp(`<ArticleHero look="${lk}">\\s*<nav className="${crumb}"[\\s\\S]*?<header className="${hero}">[\\s\\S]*?<\\/header>\\s*<\\/ArticleHero>`), f);
  }
  const pre = readFileSync('ci/prerender-articles.mjs', 'utf8');
  for (const lk of ['pv', 'bl']) assert.ok(pre.includes(`h('div', { className: 'article-hero article-hero--${lk}' }, heroStage(h, '${lk}', 'still', { blur: true }), h('div', { className: 'article-hero-text' },`), lk);
  const comp = readFileSync('src/components/common/ArticleHero.jsx', 'utf8');
  assert.match(comp, /heroStage\(createElement, look, arrive, \{ blur: true \}\)/);
  assert.match(comp, /const arrive = useHeroArrive\(look\);/);   // 목록과 같은 꼴 열쇠 — 목록에서 넘어오면 끝 상태
  assert.match(readFileSync('src/components/common/HeroScene.jsx', 'utf8'), /:is\(\.section-hero--\$\{look\}, \.article-hero--\$\{look\}\) \.section-hero-scene/);
});
