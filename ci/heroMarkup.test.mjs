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
import { sectionHero } from '../src/components/common/heroMarkup.mjs';

/** h1 을 직접 그려도 되는 파일 — 서비스 지면(목록·랜딩)이 아닌 화면 */
export const H1_EXCEPTIONS = {
  'src/components/common/heroMarkup.mjs': '공통 히어로 자체',
  'src/components/hero/HeroContent.jsx': '홈 — 별도 히어로(브랜드 첫 화면)',
  'src/pages/PlannersViewDetail.jsx': '글 상세 — h1 은 글 제목',
  'src/pages/BuildersLogDetail.jsx': '글 상세 — h1 은 글 제목',
  'src/pages/ApiKeyGuide.jsx': '문서형 화면 머리',
  'src/pages/LegalCenter.jsx': '문서형 화면 머리(약관·개인정보)',
  'src/pages/DailyView.jsx': '앱 화면(ReLearn 오늘·지난 날짜)',
  'src/pages/waymark/WaymarkApp.jsx': '앱 화면(Waymark 입장·신청)',
  'src/components/common/ErrorBoundary.jsx': '오류 화면',
  'src/pages/AdminDashboard.jsx': '내부 어드민 — 공개 서비스 지면 아님',
};

/** 서비스 지면(목록·랜딩) — 공통 히어로를 써야 하는 곳 */
const SERVICE_PAGES = ['src/pages/PlannersView.jsx', 'src/pages/BuildersLog.jsx', 'src/pages/ReLearnLanding.jsx', 'src/pages/WaymarkLanding.jsx', 'src/pages/SylphioLanding.jsx'];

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

test('② 서비스 지면 다섯 곳이 공통 히어로를 쓰고, 옛 히어로 클래스가 남지 않았다', () => {
  for (const p of SERVICE_PAGES) {
    const s = SRC[p];
    assert.match(s, /import SectionHero from '\.\.\/components\/common\/SectionHero'/, p);
    assert.match(s, /<SectionHero\s/, p);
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
  assert.match(heroOf(rl), /<SectionHero title=\{DIARY_NAME\}[^>]*>\s*\{!user && \(\s*<button key="cta" className="rl-hero-cta haptic-trigger" onClick=\{onHeroLogin\}>/);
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
    for (const [route, look, title, copy] of [['/planners-view', 'pv', "Planner's View", loc[l].plannersView.heroParagraph], ['/builders-log', 'bl', "Builder's Log", loc[l].buildersLog.heroParagraph]]) {
      const body = readFileSync(join(DIST, 'prerender', manifest[route][l]), 'utf8');
      const want = renderToStaticMarkup(sectionHero(h, { look, title, copy }));   // 히어로 3단계 꼴(WL:pYYeOewMjDdCeg1dSr73) — 조각은 그림 층 still
      assert.ok(body.includes(want), `${route} ${l}`);
      assert.equal((body.match(/<h1[\s>]/g) || []).length, 1, `${route} ${l} h1 은 하나`);
    }
  }
});

/* 히어로 3단계(WL:pYYeOewMjDdCeg1dSr73) — 꼴별 그림 층·글자 층 분리, 재생 판정(ISO SEC-1217-14) */
test('⑤ 꼴 — 그림 층은 aria-hidden·data-arrive, 글자(h1·p)는 그림 층 밖의 실제 글자, 모르는 꼴은 공통 마크업', () => {
  for (const look of ['pv', 'bl', 'sy']) {
    const html = renderToStaticMarkup(sectionHero(h, { look, title: 'T', copy: 'C' }));
    assert.match(html, new RegExp(`^<header class="section-hero section-hero--${look}"><div class="section-hero-plate"><div class="section-hero-art" aria-hidden="true" data-arrive="still">`), look);
    assert.match(html, /<\/div><h1 class="section-hero-title">T<\/h1><p class="section-hero-copy">C<\/p><\/div><\/header>$/, look);   // 글자는 그림 층 다음, 판 안
    assert.equal((html.match(/<h1/g) || []).length, 1);
  }
  const bl = renderToStaticMarkup(sectionHero(h, { look: 'bl', title: 'T' }));
  assert.equal((bl.match(/class="section-hero-line is-/g) || []).length, 5);   // 선마다 따로
  for (let d = 0; d < 5; d++) assert.ok(bl.includes(`style="--d:${d}"`), `--d:${d}`);
  const sy = renderToStaticMarkup(sectionHero(h, { look: 'sy', title: 'T', arrive: 'play' }));
  assert.match(sy, /data-arrive="play"><div class="section-hero-wavebox"><svg class="section-hero-wave"[^>]*><path d="M0 /);
  assert.ok(sy.includes('<span class="section-hero-band"></span>'));
  assert.equal(renderToStaticMarkup(sectionHero(h, { look: 'zz', title: 'T' })), '<header class="section-hero"><h1 class="section-hero-title">T</h1></header>');
  assert.match(renderToStaticMarkup(sectionHero(h, { look: 'pv', title: 'T', arrive: 'x' })), /data-arrive="still"/);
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
});
