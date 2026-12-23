/**
 * 글 상세·목록 정적 조각 생성기 (B1, 2026-12-07)
 *
 * 문제: 글 지면의 첫 HTML 에 본문이 없었다(`#root` 비어 있음 → h1 0, p 0). JS 를 돌리지 않는
 * AI 크롤러·링크 미리보기 봇에는 빈 페이지였다.
 *
 * 방식: 홈 폴백(`ci/prerender-fallback.mjs`)과 같은 구조를 글 지면으로 넓힌다.
 *  - **빌드 후** 지면과 **같은 출처**(.md·메타 JSON·로케일 JSON)와 **같은 렌더러**
 *    (react-markdown + remark-gfm·cjk-friendly·highlight + rehype-highlight, 헤딩 id 규칙)로
 *    `dist/prerender/{pv|bl}/{slug}.{locale}.html`, `_index.{locale}.html` 조각을 쓴다.
 *  - `server.mjs` 가 **정확히 일치하는 경로**에만 `#root` 에 끼우고, React 가 마운트하며 교체한다.
 *  - UA 분기 없음 — 사람·봇 모두 같은 조각을 받는다(클로킹 아님). 텍스트는 지면과 같다.
 *
 * 가드(2026-11-04 홈 조각 전 경로 사고 재발 방지):
 *  ① 조각은 `dist/index.html` 에 절대 쓰지 않는다 — 끝에서 `#root` 가 비었는지 검사하고 아니면 빌드 실패.
 *  ② 조각 루트에 `data-prerender-route` 를 박아 서버가 주입 직전에 요청 경로와 대조한다.
 *  ③ 경로 키는 메타의 slug 로만 만든다 — 서버도 같은 manifest 로 정확 일치만 본다.
 */
import { createElement as h, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkCjkFriendly from 'remark-cjk-friendly';
import rehypeHighlight from 'rehype-highlight';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import remarkHighlight from '../src/lib/remarkHighlight.js';
import { slugify, nodeText } from '../src/lib/toc.js';
import { stripLeadingTitle } from '../src/lib/mdTitle.js';
import { seriesNavOf, chapterNavOf } from '../src/lib/articleNav.js';
import { BL_FIELDS, BL_FIELD_FALLBACK } from '../src/data/blDrawing.mjs';
import { indexTable, featuredSheet, sheetCard, revBox, chapterNav, chapterBoard } from '../src/lib/blSheetView.mjs';
import { hueTable, coverColor, bookHeight } from '../src/data/pvCover.mjs';
import { plateOf } from '../src/data/pvPlate.mjs'; // 연재 명판 — 화면과 같은 함수
import { sectionHero, heroStage } from '../src/components/common/heroMarkup.mjs'; // 서비스 지면 공통 히어로 — 지면과 같은 함수(§9-1)

const DIST = 'dist';
const OUT = join(DIST, 'prerender');
const LOCALES = ['ko', 'en', 'ja'];

if (!existsSync(DIST)) {
  console.log('[prerender-articles] dist 없음 — 건너뜀');
  process.exit(0);
}

// ① 게이트 — 이 스크립트가 무엇을 하든 SPA 셸의 #root 는 비어 있어야 한다
function assertShellEmpty() {
  const shell = readFileSync(join(DIST, 'index.html'), 'utf-8');
  if (!shell.includes('<div id="root"></div>')) {
    console.error('[prerender-articles] ❌ dist/index.html 의 #root 가 비어 있지 않다 — 모든 경로에 조각이 실린다(2026-11-04 사고 유형). 빌드 중단.');
    process.exit(1);
  }
}
assertShellEmpty();

const loc = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf-8'))]));
const t = (l, key, vars = {}) => {
  const get = (o) => key.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const v = get(loc[l]) ?? get(loc.ko) ?? '';
  return String(v).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
};
const pick = (v, l) => (v && typeof v === 'object' ? v[l] || v.ko || '' : v || '');

const pv = JSON.parse(readFileSync('src/data/plannersViewMeta.json', 'utf-8'));
const pvSeries = JSON.parse(readFileSync('src/data/plannersViewSeries.json', 'utf-8'));
const pvHues = hueTable(pvSeries.map((x) => x.id)); // 책장 표지 색 — 화면(PvCover.jsx PV_HUES)과 같은 표
const shortDate = (iso) => { const [, m, d] = String(iso).slice(0, 10).split('-').map(Number); return m && d ? `${m}/${d}` : ''; };
const bl = JSON.parse(readFileSync('src/data/buildersLogMeta.json', 'utf-8'));

// 지면과 같은 렌더 설정 — 헤딩 id 규칙(toc.slugify)과 Planner's View 의 외부 링크 처리까지 맞춘다
const headingIds = {
  h2: ({ children }) => h('h2', { id: slugify(nodeText(children)) }, children),
  h3: ({ children }) => h('h3', { id: slugify(nodeText(children)) }, children),
};
const pvComponents = {
  ...headingIds,
  a: ({ href, children, node, ...rest }) => {
    const external = typeof href === 'string' && /^https?:\/\//i.test(href);
    return external
      ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', ...rest }, children)
      : h('a', { href, ...rest }, children);
  },
};
const renderMd = (md, components) => renderToStaticMarkup(
  h(Markdown, { remarkPlugins: [remarkGfm, remarkCjkFriendly, remarkHighlight], rehypePlugins: [rehypeHighlight], components }, md),
)
  // React 19 가 이미지 preload <link> 를 앞에 붙인다 — 조각(#root 안)에는 둘 자리가 아니다
  .replace(/<link rel="preload"[^>]*\/?>/g, '');

// 지면과 같은 폴백: 로케일 파일이 없으면 한국어 원문
function readMd(dir, slug, l) {
  const f = (s) => join('public', 'content', dir, `${slug}${s}.md`);
  if (l !== 'ko' && existsSync(f(`_${l}`))) return { md: readFileSync(f(`_${l}`), 'utf-8'), lang: l };
  return { md: readFileSync(f(''), 'utf-8'), lang: 'ko' };
}

const html = (el) => renderToStaticMarkup(el);
const routeOf = (section, slug) => `/${section === 'pv' ? 'planners-view' : 'builders-log'}${slug ? `/${slug}` : ''}`;
const wrap = (route, lang, inner) => `<div data-prerender-route="${route}" lang="${lang}">${inner}</div>`;

mkdirSync(join(OUT, 'pv'), { recursive: true });
mkdirSync(join(OUT, 'bl'), { recursive: true });
const manifest = {};
let n = 0;
const write = (section, key, l, route, lang, inner) => {
  writeFileSync(join(OUT, section, `${key}.${l}.html`), wrap(route, lang, inner));
  (manifest[route] ||= {})[l] = `${section}/${key}.${l}.html`;
  n++;
};

/* 글끼리 잇는 링크 — 지면에 있는 이전·다음 편, 시리즈 목록, 다른 챕터를 조각에도 싣는다.
   없을 때는 글 첫 HTML 에서 다른 글로 가는 링크가 0개라 크롤러가 글에서 글로 옮겨 갈 수 없었다(2026-12-12).
   지면에 없는 링크는 만들지 않는다. */
const card = (a, dir, label, l) => (a
  ? h('a', { href: routeOf('pv', a.slug), className: `pv-seriesnav-card pv-seriesnav-${dir}` },
    h('span', { className: 'pv-seriesnav-text' },
      h('span', { className: 'pv-seriesnav-dir' }, t(l, `plannersView.${dir}Part`)),
      h('span', { className: 'pv-seriesnav-title' }, pick(a.title, l))))
  : h('span', { className: 'pv-seriesnav-card pv-seriesnav-empty' },
    h('span', { className: 'pv-seriesnav-dir' }, t(l, `plannersView.${label}`))));
/* 책장의 그 연재 칸 — 화면의 경로·'전체 글 살펴보기'와 같은 주소(책장 2판) */
const shelfOf = (a) => (a && a.series ? `${routeOf('pv')}#series-${a.series.id}` : routeOf('pv'));
const pvSeriesNav = (nav, l, a) => h('section', { className: 'pv-seriesnav', 'aria-label': t(l, 'plannersView.seriesNavAria') },
  h('div', { className: 'pv-seriesnav-grid' },
    card(nav && nav.prev, 'prev', 'seriesStart', l),
    card(nav && nav.next, 'next', 'seriesEnd', l)),
  h('a', { href: shelfOf(a), className: 'pv-backtolist' }, t(l, 'plannersView.backToList')));
const pvSeriesList = (a, nav, l) => (nav && nav.items.length > 1
  ? h('aside', { className: 'pv-aside' }, h('nav', { className: 'pv-other', 'aria-label': t(l, 'plannersView.seriesTocAria') },
    h('div', { className: 'pv-aside-label' }, pick((pvSeries.find((s) => s.id === a.series.id) || {}).title, l) || t(l, 'plannersView.otherNotes')),
    h('ul', null, ...nav.items.map((n) => {
      const label = [
        h('span', { key: 'no', className: 'pv-other-no' }, t(l, 'plannersView.part', { n: n.series.order })),
        h('span', { key: 'title', className: 'pv-other-title' }, pick(n.title, l)),
      ];
      return n.slug === a.slug
        ? h('li', { className: 'pv-other-current' }, h('span', { 'aria-current': 'true' }, label))
        : h('li', null, h('a', { href: routeOf('pv', n.slug) }, label));
    }))))
  : null);
/* Builder's Log 도면철 — 지면과 같은 그리기 함수(src/lib/blSheetView.mjs)에 조각용 ctx 를 넘긴다 */
const blCtx = (l) => ({
  h,
  t: (key, vars) => t(l, key, vars),
  pick: (v) => pick(v, l),
  locale: l,
  link: (href, props, ...children) => h('a', { href, ...props }, ...children),
});
/* 새 챕터의 분야(field)는 발행 때 넣는다(PD 12/15) — 없으면 흐름도로 그리고 경고 한 줄만 남긴다(빌드는 막지 않는다) */
const noField = bl.filter((c) => !BL_FIELDS.includes(c.field)).map((c) => c.chapterNo);
if (noField.length) console.warn(`[prerender-articles] ⚠ Builder's Log 분야(field) 없음 — ch.${noField.join(', ch.')} 은 기본(${BL_FIELD_FALLBACK})으로 그림`);

for (const l of LOCALES) {
  // ── Planner's View 상세 — 지면: pv-wrapper > pv-container > 크럼 · 히어로(h1·서브) · 2단(본문·연재 내비 | 시리즈 목록)
  for (const a of pv) {
    const { md, lang } = readMd('planners-view', a.slug, l);
    const title = pick(a.title, l);
    const nav = seriesNavOf(a, pv);
    const inner = html(h('div', { className: 'pv-wrapper' }, h('div', { className: 'pv-container' },
      // 글 상세 히어로 — 지면 ArticleHero 와 같은 마크업(무대는 같은 heroStage, 첫 화면은 끝 상태 still · WL:RUCJUC5VpJjjdFsh9Z7h)
      h('div', { className: 'article-hero article-hero--pv' }, heroStage(h, 'pv', 'still', { blur: true }), h('div', { className: 'article-hero-text' },
        h('nav', { className: 'pv-crumb' },
          h('a', { href: '/planners-view', className: 'pv-crumb-link' }, "Planner's View"),
          a.series ? h(Fragment, null, h('span', { className: 'pv-crumb-sep', 'aria-hidden': 'true' }, '›'),
            h('a', { href: shelfOf(a), className: 'pv-crumb-series' }, h('span', { className: 'pv-crumb-name' }, pick((pvSeries.find((s) => s.id === a.series.id) || {}).title, l)))) : null),
        h('header', { className: 'pv-hero' }, h('div', { className: 'pv-hero-inner' },
          h('h1', { className: 'pv-title' }, title),
          h('p', { className: 'pv-subtitle' }, pick(a.subtitle, l)))))),
      h('div', { className: 'pv-layout' },
        h('div', { className: 'pv-main' },
          h('article', { className: 'markdown-body', lang: lang !== l ? lang : undefined, dangerouslySetInnerHTML: { __html: renderMd(md, pvComponents) } }),
          pvSeriesNav(nav, l, a)),
        pvSeriesList(a, nav, l)),
    )));
    write('pv', a.slug, l, routeOf('pv', a.slug), l, inner);
  }

  // ── Builder's Log 상세 — 지면: builders-log-detail-wrapper > detail-container > 크럼 · 히어로 · 본문
  for (const a of bl) {
    const { md, lang } = readMd('logs', a.slug, l);
    const inner = html(h('div', { className: 'builders-log-detail-wrapper' }, h('div', { className: 'detail-container' },
      h('div', { className: 'article-hero article-hero--bl' }, heroStage(h, 'bl', 'still', { blur: true }), h('div', { className: 'article-hero-text' },
        h('nav', { className: 'detail-crumb' },
          h('a', { href: '/builders-log', className: 'detail-crumb-link' }, "Builder's Log"),
          h('span', { className: 'detail-crumb-sep', 'aria-hidden': 'true' }, '›'),
          h('span', { className: 'detail-crumb-cur', 'aria-current': 'page' }, `Chapter ${a.chapterNo}`)),
        h('header', { className: 'detail-hero' }, h('div', { className: 'detail-hero-inner' },
          h('h1', { className: 'detail-title' }, pick(a.title, l)),
          h('p', { className: 'detail-subtitle' }, pick(a.subtitle, l)))))),
      h('div', { className: 'detail-layout' }, h('div', { className: 'detail-main' },
        h('article', { className: 'markdown-body', lang: lang !== l ? lang : undefined, dangerouslySetInnerHTML: { __html: renderMd(stripLeadingTitle(md), headingIds) } }), // 첫 h1 생략 — 지면과 같은 함수(QC-1207-04)
        revBox(blCtx(l), a),
        chapterNav(blCtx(l), chapterNavOf(a.slug, bl).prev, chapterNavOf(a.slug, bl).next),
        h('div', { className: 'detail-footer' }, h('a', { href: `${routeOf('bl')}#index`, className: 'back-btn-large' }, t(l, 'buildersLog.detail.explore')))),
        h('aside', { className: 'detail-aside' }, chapterBoard(blCtx(l), bl, a.slug))),
    )));
    write('bl', a.slug, l, routeOf('bl', a.slug), l, inner);
  }

  // 연재 명판 — 화면의 ShelfPlate 와 같은 구조(src/data/pvPlate.mjs 같은 함수)
  const plateEl = (p) => (!p.period && !p.go) ? null : h('div', { className: 'pvl-plate', 'data-kind': p.kind === 'standalone' ? 'standalone' : undefined },
    h('span', { className: 'pvl-plate-end', 'aria-hidden': 'true' }),
    h('div', { className: 'pvl-plate-card' },
      p.statusText ? h('span', { className: 'pvl-plate-st', 'data-st': p.status }, p.statusText) : null,
      p.period ? h('span', { className: 'pvl-plate-per' }, p.period) : null,
      p.cadenceText ? h('span', { className: 'pvl-plate-cad' }, p.cadenceText) : null,
      p.go ? h('a', { className: 'pvl-plate-go', href: p.go.href, 'aria-label': p.go.label }, p.go.text) : null));

  // ── Planner's View 목록 — 지면과 같은 묶음 규칙(시리즈별, 최신 글 기준 내림차순, 묶음 안은 연재 정순, 단독 글은 끝)
  const newest = (items) => items.reduce((m, x) => (x.date > m ? x.date : m), '');
  const groups = pvSeries
    .map((def) => ({ def, items: pv.filter((x) => x.series && x.series.id === def.id).sort((a, b) => a.series.order - b.series.order) }))
    .filter((g) => g.items.length)
    .sort((a, b) => newest(b.items).localeCompare(newest(a.items)));
  const standalone = pv.filter((x) => !x.series);
  if (standalone.length) groups.push({ def: null, items: standalone });
  write('pv', '_index', l, routeOf('pv'), l, html(h('div', { className: 'pvl-wrapper' }, h('div', { className: 'pvl-container' },
    sectionHero(h, { look: 'pv', title: "Planner's View", sr: t(l, 'plannersView.heroLabel'), copy: t(l, 'plannersView.heroParagraph') }),
    // 책장 2판과 같은 구조(연재 칸·책·표지 색) — 문양 그림은 화면이 마운트하며 채운다
    ...groups.map((g) => h('section', { className: 'pvl-series', id: g.def ? `series-${g.def.id}` : undefined },
      h('div', { className: 'pvl-series-head' },
        h('h2', { className: 'pvl-series-title' }, g.def ? pick(g.def.title, l) : t(l, 'plannersView.standalone')),
        g.def ? h('p', { className: 'pvl-series-desc' }, pick(g.def.description, l)) : null),
      h('div', { className: 'pvl-case' }, h('div', { className: 'pvl-row' }, h('ol', { className: 'pvl-books' }, ...g.items.map((x) => {
        const part = x.series ? x.series.order : 1;
        return h('li', { className: 'pvl-book', style: { '--pv-cover': coverColor(pvHues[g.def ? g.def.id : ''], part), '--pv-book-h': `${bookHeight(x.readMinutes)}px` } },
          h('a', { href: `/planners-view/${x.slug}`, 'aria-describedby': `pvl-sub-${x.slug}` },
            h('span', { className: 'pvl-book-top' }, x.series ? h('b', null, String(part).padStart(2, '0')) : null),
            h('span', { className: 'pvl-book-title' }, pick(x.title, l)),
            h('span', { className: 'pvl-book-meta' }, t(l, 'plannersView.shelfMeta', { min: x.readMinutes || 1, date: shortDate(x.date) }))),
          h('p', { className: 'pvl-book-sub', id: `pvl-sub-${x.slug}` }, pick(x.subtitle, l)));
      })), plateEl(plateOf(g, (k, v) => t(l, k, v), l)))))),
  ))));

  // ── Builder's Log 목록 — 도면철: 챕터 목록표 · 최신 챕터 · 챕터 카드(지면과 같은 함수, 같은 배열 순서)
  write('bl', '_index', l, routeOf('bl'), l, html(h('div', { className: 'log-container' },
    sectionHero(h, { look: 'bl', title: "Builder's Log", copy: t(l, 'buildersLog.heroParagraph') }),
    h('section', { className: 'chapters-section' },
      indexTable(blCtx(l), bl),
      featuredSheet(blCtx(l), bl[0]),
      h('ol', { className: 'bl-sheets' }, ...bl.slice(1).map((c) => h('li', { key: c.id }, sheetCard(blCtx(l), c))))),
  )));
}

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest));
assertShellEmpty();
console.log(`[prerender-articles] 조각 ${n}건(상세 ${(pv.length + bl.length) * 3} + 목록 6) → dist/prerender/`);
