/**
 * Builder's Log 도면철 — 지면과 첫 HTML 조각이 함께 쓰는 그리기 함수 (WL:DzvPB7qZRBXabUD29WUT)
 *
 * 지면(BuildersLog.jsx·BuildersLogDetail.jsx)과 조각(ci/prerender-articles.mjs)이 같은 함수로
 * 같은 마크업을 그린다. JSX 없이 `h`(React.createElement)만 쓰는 이유는 조각 생성기가 번들 없이
 * Node 에서 바로 불러오기 때문이다.
 *
 * ctx = { h, t(key, vars), pick(localeValue), locale, link(href, props, ...children) }
 *  - link: 지면은 react-router <Link>, 조각은 <a>.
 * 화면 낱말은 '챕터'다 — '도면'은 화면에 쓰지 않는다(오너 결정 ④). 클래스 이름은 bl- 로 시작한다.
 */
import { blDrawingSvg, fieldOf, publicCommits } from '../data/blDrawing.mjs';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 표제란 날짜 — ko 2026. 12. 15. · en Dec 15, 2026 · ja 2026年12月15日 */
export function blDate(iso, locale) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  if (locale === 'en') return `${MON[m - 1]} ${d}, ${y}`;
  if (locale === 'ja') return `${y}年${m}月${d}日`;
  return `${y}. ${m}. ${d}.`;
}

/** 목록표의 짧은 날짜 — 26.12.15 */
export const blDateShort = (iso) => String(iso).slice(2, 10).replace(/-/g, '.');

export const blHref = (slug) => `/builders-log${slug ? `/${slug}` : ''}`;
export const byChapterAsc = (list) => [...list].sort((a, b) => Number(a.chapterNo) - Number(b.chapterNo));

const k = (key) => `buildersLog.${key}`;

/** 표제란 — 번호·분야·날짜·개정. 공개 개정이 0이면 '—'(싣지 않음으로 읽힌다, 디자이너 12/15) */
export function titleBlock(ctx, c) {
  const { h, t, locale } = ctx;
  const rev = publicCommits(c).length;
  const cell = (cls, label, value) => h('span', cls ? { className: cls } : null, h('i', null, label), h('b', null, value));
  return h('span', { className: 'bl-tb' },
    cell('bl-tb-no', t(k('sheet.no')), c.chapterNo),
    cell(null, t(k('sheet.field')), t(k(`sheet.fields.${fieldOf(c)}`))),
    cell(null, t(k('sheet.date')), blDate(c.date, locale)),
    cell('bl-tb-rv', t(k('sheet.rev')), rev > 0 ? String(rev) : '—'));
}

/** 개정 기록 표 — limit 줄까지, 나머지는 '외 n건'. 0건이면 한 줄 안내(caption 없음) */
export function revTable(ctx, c, { limit = Infinity, caption = null } = {}) {
  const { h, t, pick } = ctx;
  const rows = publicCommits(c);
  if (rows.length === 0) return h('p', { className: 'bl-rev-none' }, t(k('sheet.revNone')));
  const shown = rows.slice(0, limit);
  const rest = rows.length - shown.length;
  return h('table', { className: 'bl-rev' },
    caption ? h('caption', null, caption) : null,
    h('tbody', null,
      ...shown.map((r, i) => h('tr', { key: i }, h('td', { className: 'bl-rev-k' }, String(r.type || '').toUpperCase()), h('td', null, pick(r.msg)))),
      rest > 0 ? h('tr', { key: 'more', className: 'bl-rev-more' }, h('td', null), h('td', null, t(k('sheet.revMore'), { n: rest }))) : null));
}

/** 챕터 목록표 — 목록 맨 위. 메타 순서(최신 먼저), 넓은 화면은 두 단으로 흐른다 */
export function indexTable(ctx, list) {
  const { h, t, pick, link } = ctx;
  return h('section', { className: 'bl-index bl-paper', id: 'index', 'aria-labelledby': 'bl-index-h' },
    h('h2', { id: 'bl-index-h' }, t(k('sheet.index')), h('small', null, t(k('sheet.indexCount'), { n: list.length }))),
    h('ol', null, ...list.map((c) => h('li', { key: c.slug },
      link(blHref(c.slug), null,
        h('span', { className: 'bl-index-n' }, c.chapterNo),
        h('span', { className: 'bl-index-t' }, pick(c.title)),
        h('span', { className: 'bl-index-d' }, blDateShort(c.date)))))));
}

/** 최신 챕터 — 그림·개정 기록(2줄) | 라벨·제목·설명·태그, 아래 표제란 */
export function featuredSheet(ctx, c) {
  const { h, t, pick, link } = ctx;
  return link(blHref(c.slug), { className: 'bl-feat bl-paper' },
    h('div', { className: 'bl-feat-draw' }, blDrawingSvg(h, c), revTable(ctx, c, { limit: 2, caption: t(k('sheet.revHistory')) })),
    h('div', { className: 'bl-feat-text' },
      h('p', { className: 'bl-feat-lab' }, t(k('sheet.latest'))),
      h('h3', null, pick(c.title)),
      h('p', { className: 'bl-feat-desc' }, pick(c.description)),
      h('span', { className: 'bl-tags' }, ...(c.tags || []).map((x) => h('span', { key: x }, x)))),
    titleBlock(ctx, c));
}

/** 챕터 카드 — 그림·제목·태그 3개·표제란 */
export function sheetCard(ctx, c) {
  const { h, pick, link } = ctx;
  return link(blHref(c.slug), { className: 'bl-sheet bl-paper' },
    blDrawingSvg(h, c),
    h('h3', null, pick(c.title)),
    h('span', { className: 'bl-tags' }, ...(c.tags || []).slice(0, 3).map((x) => h('span', { key: x }, x))),
    titleBlock(ctx, c));
}

/** 글 화면 — 본문 끝 개정 기록 칸(표제란 포함). 0건이어도 칸은 남긴다 */
export function revBox(ctx, c) {
  const { h, t } = ctx;
  const has = publicCommits(c).length > 0;
  return h('section', { className: 'bl-revbox bl-paper', 'aria-labelledby': 'bl-rev-h' },
    h('h2', { id: 'bl-rev-h' }, t(k('sheet.revHistory'))),
    revTable(ctx, c, { caption: has ? t(k('sheet.revCaption')) : null }),
    titleBlock(ctx, c));
}

const mini = (ctx, c) => ctx.h('span', { className: 'bl-mini bl-paper', 'aria-hidden': 'true' }, blDrawingSvg(ctx.h, c), ctx.h('b', null, c.chapterNo));

/** 이전·다음 챕터 — 작은 그림 카드. 끝에서는 안내 문구 */
export function chapterNav(ctx, prev, next) {
  const { h, t, pick, link } = ctx;
  return h('nav', { className: 'bl-cn', 'aria-label': t(k('detail.chapterNav')) },
    prev
      ? link(blHref(prev.slug), { className: 'bl-cn-prev' }, mini(ctx, prev),
        h('span', { className: 'bl-cn-txt' }, h('span', { className: 'bl-cn-dir' }, `← ${t(k('detail.prev'))}`), h('span', { className: 'bl-cn-tl' }, pick(prev.title))))
      : h('span', { className: 'bl-cn-empty' }, t(k('detail.first'))),
    next
      ? link(blHref(next.slug), { className: 'bl-cn-next' }, mini(ctx, next),
        h('span', { className: 'bl-cn-txt' }, h('span', { className: 'bl-cn-dir' }, `${t(k('detail.next'))} →`), h('span', { className: 'bl-cn-tl' }, pick(next.title))))
      : h('span', { className: 'bl-cn-empty bl-cn-empty-end' }, t(k('detail.last'))));
}

/** 번호판 — 모든 챕터로 가는 번호. 지금 챕터는 금색 칸(aria-current) */
export function chapterBoard(ctx, list, slug) {
  const { h, t, pick, link } = ctx;
  return h('nav', { className: 'bl-board-wrap', 'aria-labelledby': 'bl-board-h' },
    h('p', { className: 'detail-aside-label', id: 'bl-board-h' }, t(k('detail.board'))),
    h('ol', { className: 'bl-board' }, ...byChapterAsc(list).map((c) => h('li', { key: c.slug },
      c.slug === slug
        ? h('span', { 'aria-current': 'page', title: pick(c.title) }, c.chapterNo)
        : link(blHref(c.slug), { title: pick(c.title), 'aria-label': `${c.chapterNo} ${pick(c.title)}` }, c.chapterNo)))),
    h('p', { className: 'bl-board-cap' }, t(k('detail.boardCaption'))));
}
