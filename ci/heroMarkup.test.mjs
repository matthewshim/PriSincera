import '../pipeline/src/lib/test-net-block.mjs'; // 외부로 나가는 요청 차단(iwKv) — 이 시험은 파일만 읽는다
/**
 * 서비스 지면 공통 히어로 — design_system §9-1 (WL:kSj3Sbw5W3rbwS0m0yUX, 2026-12-15 오너 지시)
 *
 * ① 지면 h1 은 공통 히어로(src/components/common/heroMarkup.mjs) 안에서만 그린다.
 *    예외는 아래 표에 이유와 함께 둔다 — 새 서비스 지면이 h1 을 직접 그리면 여기서 실패한다.
 * ② 서비스 지면 다섯 곳이 공통 컴포넌트를 쓰고, 옛 지면별 히어로 클래스가 남지 않았다.
 * ③ 문구는 텍스트로만 들어간다 — HTML 문자열은 그리지 않는다.
 * ④ 첫 HTML 조각(PV·BL 목록)이 지면과 같은 마크업이다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { sectionHero, blHeroCells } from '../src/components/common/heroMarkup.mjs';

/** h1 을 직접 그려도 되는 파일 — 서비스 지면(목록·랜딩)이 아닌 화면 */
export const H1_EXCEPTIONS = {
  'src/components/common/heroMarkup.mjs': '공통 히어로 자체',
  'src/components/hero/HeroContent.jsx': '홈 — 별도 히어로(브랜드 첫 화면)',
  'src/pages/PlannersViewDetail.jsx': '글 상세 — h1 은 글 제목',
  'src/pages/BuildersLogDetail.jsx': '글 상세 — h1 은 글 제목',
  'src/pages/ApiKeyGuide.jsx': '문서형 화면 머리',
  'src/pages/LegalCenter.jsx': '문서형 화면 머리(약관·개인정보)',
  'src/pages/DailyView.jsx': '앱 화면(ReLearn 오늘·지난 날짜)',
  'src/pages/ReLearnLanding.jsx': '다이어리 소개 — 책 안 속표지의 책 이름(책 안 v2, 12/15 공통 히어로 적용을 대신함, 오너 12/17)',
  'src/pages/waymark/WaymarkApp.jsx': '앱 화면(Waymark 입장·신청)',
  'src/components/common/ErrorBoundary.jsx': '오류 화면',
  'src/pages/AdminDashboard.jsx': '내부 어드민 — 공개 서비스 지면 아님',
};

/** 서비스 지면(목록·랜딩) — 공통 히어로를 써야 하는 곳 */
/** 다이어리 소개(ReLearnLanding)는 책 안 v2(WL:LoRs2aBcftha3qfIxDhY)로 빠졌다 — 오늘 화면과 같은 책(DiaryBook), 옛 히어로 클래스 검사는 그대로 */
const SERVICE_PAGES = ['src/pages/PlannersView.jsx', 'src/pages/BuildersLog.jsx', 'src/pages/WaymarkLanding.jsx', 'src/pages/SylphioLanding.jsx'];
const BOOK_PAGES = ['src/pages/ReLearnLanding.jsx'];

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

test('② 서비스 지면 네 곳이 공통 히어로를 쓰고(다이어리 소개는 책 안), 옛 히어로 클래스가 남지 않았다', () => {
  for (const p of SERVICE_PAGES) {
    const s = SRC[p];
    assert.match(s, /import SectionHero from '\.\.\/components\/common\/SectionHero'/, p);
    assert.match(s, /<SectionHero\s/, p);
    assert.ok(!/hero-ready/.test(stripComments(s)), `${p}: body.hero-ready 는 공통 컴포넌트가 붙인다`);
  }
  const old = /pvl-hero|log-hero-section|hero-heading|hero-paragraph|rl-hero-title|rl-hero-tagline|wm-hero-title|wm-hero-sub|className="tagline/;
  for (const p of BOOK_PAGES) assert.ok(!/SectionHero/.test(stripComments(SRC[p])), `${p}: 책 안 화면은 공통 히어로를 쓰지 않는다`);
  for (const p of BOOK_PAGES) assert.match(SRC[p], /document\.body\.classList\.add\('hero-ready'\);\s*return \(\) => document\.body\.classList\.remove\('hero-ready'\);/, `${p}: GNB 신호는 화면이 직접(공통 히어로가 없어서)`);
  for (const p of [...SERVICE_PAGES, ...BOOK_PAGES, 'ci/prerender-articles.mjs']) {
    const s = p.startsWith('ci/') ? readFileSync(p, 'utf8') : SRC[p];
    assert.ok(!old.test(stripComments(s)), `${p}: 옛 지면별 히어로 클래스`);
  }
});

/** 히어로 칸만 잘라 본다 — 같은 버튼이 지면 아래(닫는 CTA)에도 있으면 그쪽이 대신 맞아 버린다 */
const heroOf = (s) => { const a = s.indexOf('<SectionHero'), b = s.indexOf('</SectionHero>'); assert.ok(a >= 0 && b > a, 'SectionHero 칸'); return s.slice(a, b); };

test('② 히어로 아래 칸의 버튼 동작은 그대로 — 로그인·체험 신청·다운로드(관문 B ①)', () => {
  const rl = stripComments(SRC['src/pages/ReLearnLanding.jsx']);
  // 책 안 v2(WL:LoRs2aBcftha3qfIxDhY): 로그인 CTA 는 속표지 쪽(책 이름·문구 아래) — 동작·문구·클래스는 그대로(승인 항목 A3)
  const cover = rl.slice(rl.indexOf('className="dy-lpg is-l dy-lcover"'), rl.indexOf('className="dy-lpg is-r"'));
  assert.match(cover, /<h1 className="dy-ltitle" id="dyChCover" tabIndex=\{-1\}>\{DIARY_NAME\}<\/h1>[\s\S]*\{!user && \(\s*<button className="rl-hero-cta haptic-trigger" onClick=\{onHeroLogin\}>/);
  assert.match(rl, /const onHeroLogin = \(\) => \{\s*trackRelearn\('relearn_login_cta'\);\s*loginWithGoogle\(\)\.then\(\(\) => navigate\(APP_PATH\)\)/);
  const wm = heroOf(stripComments(SRC['src/pages/WaymarkLanding.jsx']));
  assert.match(wm, /<button type="button" className="wm-btn wm-btn-primary" onClick=\{tryBeta\}>/);
  assert.match(wm, /<Link to="\/builders-log\/introducing-waymark" className="wm-btn wm-btn-ghost">/);
  const sy = heroOf(stripComments(SRC['src/pages/SylphioLanding.jsx']));
  assert.match(sy, /<a\s+href="#"\s+onClick=\{handleAlert\}\s+className="btn-primary"\s+id="btn-download-mac"\s*>/);
  assert.ok(!/target=|rel=/.test(sy), 'Sylphio 히어로 링크에 target·rel 이 새로 생기지 않았다');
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
    const chapters = JSON.parse(readFileSync('src/data/buildersLogMeta.json', 'utf8'));
    for (const [route, props] of [
      ['/planners-view', { look: 'pv', title: "Planner's View", label: loc[l].plannersView.heroLabel, copy: loc[l].plannersView.heroParagraph }],
      ['/builders-log', { look: 'bl', title: "Builder's Log", copy: loc[l].buildersLog.heroParagraph, cells: blHeroCells(chapters) }]]) {
      const body = readFileSync(join(DIST, 'prerender', manifest[route][l]), 'utf8');
      const want = renderToStaticMarkup(sectionHero(h, props));   // 히어로 3단계 꼴(WL:pYYeOewMjDdCeg1dSr73) — 조각은 그림 층 still
      assert.ok(body.includes(want), `${route} ${l}`);
      assert.equal((body.match(/<h1[\s>]/g) || []).length, 1, `${route} ${l} h1 은 하나`);
    }
  }
});

/* 히어로 3단계(WL:pYYeOewMjDdCeg1dSr73) — 꼴별 그림 층·글자 층 분리, 재생 판정(ISO SEC-1217-14) */
test('⑤ 꼴 — 장면·그림 층은 aria-hidden·data-arrive, 글자(라벨·h1·p)는 판 안 그림 층 다음의 실제 글자, 모르는 꼴은 공통 마크업', () => {
  for (const look of ['pv', 'bl', 'sy']) {
    const html = renderToStaticMarkup(sectionHero(h, { look, title: 'T', copy: 'C' }));
    assert.match(html, new RegExp(`^<header class="section-hero section-hero--${look}">`), look);
    assert.match(html, /<div class="section-hero-plate"><div class="section-hero-art" aria-hidden="true" data-arrive="still">/, look);
    assert.match(html, /<\/div><h1 class="section-hero-title">T<\/h1><p class="section-hero-copy"><span class="section-hero-copy-l1">(<span class="section-hero-band"[^>]*><\/span>)?C<\/span><\/p><\/div><\/header>$/, look);   // 글자는 그림 층 다음, 판 안
    assert.equal((html.match(/<h1/g) || []).length, 1);
    assert.equal((html.match(/aria-hidden="true"/g) || []).length, 2, look);   // 장면+그림 층(PV·BL) / 그림 층+자막 띠(Sylphio)
  }
  // 장면 — PV 서가(책 9+8권·선반), BL 바깥 치수선(기준선·범위선 둘·A—A′). Sylphio 는 장면 없음
  const pv = renderToStaticMarkup(sectionHero(h, { look: 'pv', title: 'T', label: '주간', copy: 'a\nb' }));
  assert.match(pv, /^<header class="section-hero section-hero--pv"><div class="section-hero-art section-hero-scene" aria-hidden="true" data-arrive="still"><span class="section-hero-case"><\/span>/);
  assert.equal((pv.match(/<i><\/i>/g) || []).length, 17);
  assert.ok(pv.includes('<span class="section-hero-label">주간</span><h1 class="section-hero-title">T</h1>'));   // 라벨은 글자 층(실제 텍스트)
  assert.ok(pv.includes('<p class="section-hero-copy"><span class="section-hero-copy-l1">a</span><span class="section-hero-copy-l2">b</span></p>'));
  const bl = renderToStaticMarkup(sectionHero(h, { look: 'bl', title: 'T', copy: 'a\nb', cells: blHeroCells([{ date: '2026-12-15' }, { date: '2026-12-06' }]) }));
  assert.equal((bl.match(/class="section-hero-line is-/g) || []).length, 9);   // 선마다 따로: 장면 3 + 표제란 6
  for (const [cls, d] of [['is-base', 0], ['is-dim-l', 1], ['is-dim-r', 1], ['is-t', 2], ['is-l', 2], ['is-r', 2], ['is-b', 3], ['is-x', 3], ['is-y', 3]]) {
    assert.ok(bl.includes(`<span class="section-hero-line ${cls}" style="--d:${d}"></span>`), cls);   // 기준선 → 범위선 → 표제란 윗변·옆변 → 아랫변·칸
  }
  assert.ok(bl.includes('<span class="section-hero-dimlabel">A — A′</span>'));
  assert.ok(bl.includes('<span class="section-hero-cells"><span>SHEET 2</span><span>REV 26.12.15</span></span>'));   // SHEET = 장 수, REV = 최근 장 날짜
  assert.deepEqual(blHeroCells([]), ['SHEET 0']);   // 장이 없으면 REV 없음
  assert.deepEqual(blHeroCells([{ date: 'x' }]), ['SHEET 1']);
  assert.ok(bl.includes('<span class="section-hero-copy-l2">b</span>'));
  assert.equal(renderToStaticMarkup(sectionHero(h, { look: 'bl', title: 'T', cells: ['<b>x</b>', {}] })).includes('&lt;b&gt;x&lt;/b&gt;'), true);   // 칸도 텍스트만
  const sy = renderToStaticMarkup(sectionHero(h, { look: 'sy', title: 'T', copy: 'a\nb', arrive: 'play' }));
  assert.doesNotMatch(sy, /section-hero-scene/);
  assert.match(sy, /data-arrive="play"><div class="section-hero-wavebox"><svg class="section-hero-wave"[^>]*><path d="M0 /);
  assert.ok(sy.includes('<span class="section-hero-copy-l1"><span class="section-hero-band" aria-hidden="true" data-arrive="play"></span>a</span><span class="section-hero-copy-l2">b</span>'));
  assert.equal(renderToStaticMarkup(sectionHero(h, { look: 'zz', title: 'T', copy: 'a\nb' })), '<header class="section-hero"><h1 class="section-hero-title">T</h1><p class="section-hero-copy">a\nb</p></header>');
  assert.match(renderToStaticMarkup(sectionHero(h, { look: 'pv', title: 'T', arrive: 'x' })), /data-arrive="still"/);
});

test('⑦ 도착 동작 CSS — @keyframes 0(transition+@starting-style), still 은 transition 없음, reduced-motion 은 지연까지 0, 표지 색 = coverColor(무연재, 1편)', async () => {
  const css = stripComments(readFileSync('src/components/common/SectionHero.css', 'utf8'));
  assert.doesNotMatch(css, /@keyframes|animation\s*:/);
  assert.equal((css.match(/@starting-style/g) || []).length, 3);   // PV·BL·Sylphio 한 덩어리씩
  for (const m of css.matchAll(/([^{}]+)\{[^{}]*\btransition:\s*(?![\s]|none)[^;]+;/g)) {
    assert.match(m[1], /data-arrive="play"/, `재생 때만 전이: ${m[1].trim()}`);
  }
  assert.match(css, /\.section-hero-art\[data-arrive="still"\],\s*\.section-hero-art\[data-arrive="still"\] \*,\s*\.section-hero-band\[data-arrive="still"\] \{ transition: none; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^}]*transition-delay: 0s;[^}]*\}/);
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {   // 글자(제목·서브카피·라벨)에는 투명도를 걸지 않는다 — LCP 후보
    if (/section-hero-(title|copy|label)/.test(m[1]) && !/section-hero-(band|art)/.test(m[1])) assert.doesNotMatch(m[2], /opacity/, m[1].trim());
  }
  const { coverColor } = await import('../src/data/pvCover.mjs');
  assert.match(css, new RegExp(`\\.section-hero--pv \\.section-hero-cover \\{[^}]*background: ${coverColor(undefined, 1)};`));
  assert.match(css, /mask-image: linear-gradient\(90deg, black 46%, transparent 54%\)/);
  assert.match(css, /--accent-sylphio\) 22%/);   // 파장 세기 22%(상한 30%)
  // BL 표제란 머리 'TITLE' 은 그림 표기 — 대체 글 '' 로 화면 읽기에서 뺀다(QC-1218-02)
  assert.match(css, /content: 'TITLE' \/ '';/);
  assert.doesNotMatch(css, /content: 'TITLE';/);
  // PV 표지 — 라벨은 위, 제목·본문은 아래 여백에 붙는다(≥769 세로 묶음, 390은 흐름 그대로 · 디자이너 12/18 재대조)
  assert.match(css, /\.section-hero--pv \.section-hero-plate \{[^}]*display: inline-flex;[^}]*flex-direction: column;/);
  assert.match(css, /\.section-hero--pv \.section-hero-label \{[^}]*margin-bottom: auto;/);
  assert.match(css, /@media \(max-width: 768px\)[\s\S]*\.section-hero--pv \.section-hero-plate \{ display: inline-block;/);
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
