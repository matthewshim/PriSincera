/**
 * 사이트맵 XML — 순수 함수(server.mjs 의 /sitemap.xml 이 부른다). 외부 호출 없음.
 *
 * 다이어리 날짜별 페이지(/thinkers-diary/daily/*)는 싣지 않는다(WL:K5KxHnCD1YJOVJORGXTN, 오너 "제안대로 진행").
 * 2026-12-22 사이트맵 275개 중 234개가 날짜별 페이지였고, 글이 그 속에 묻혔다. 날짜별 페이지는 noindex 로 바꿨다.
 *
 * lastmod 는 Google 이 실제로 참조하는 유일한 필드다(changefreq·priority 는 무시한다고 공개적으로 밝혔다).
 * 값은 `updated`(본문을 실제로 고친 날) 우선, 없으면 `date`(발행일)를 쓴다. 추측값은 넣지 않는다.
 */
import { DIARY_BASE } from '../../pipeline/src/lib/diaryPath.mjs';

export const SITE = 'https://www.prisincera.com';

const latest = (items) => items.reduce((a, n) => { const d = n.updated || n.date; return d > a ? d : a; }, '') || undefined;

/** 지면(목록·소개·약관) — 글 상세는 넣지 않는다 */
export function staticPages({ plannersView = [], buildersLog = [] } = {}) {
  return [
    { url: '/', changefreq: 'weekly', priority: 1.0 },
    // 다이어리 소개 랜딩 — 오늘의 미리보기로 매일 갱신. 앱(DIARY_TODAY)·날짜별 페이지는 noindex 라 싣지 않는다
    { url: DIARY_BASE, changefreq: 'daily', priority: 0.9 },
    { url: '/planners-view', changefreq: 'weekly', priority: 0.8, lastmod: latest(plannersView) },
    { url: '/builders-log', changefreq: 'weekly', priority: 0.8, lastmod: latest(buildersLog) },
    { url: '/sylphio', changefreq: 'weekly', priority: 0.9 },
    // /sylphio/guide 는 화면이 /guide/api-key?for=sylphio 로 넘기는 주소라 정본을 싣는다(WL:1v2tckGoD94vf9kQAzwt)
    { url: '/guide/api-key', changefreq: 'weekly', priority: 0.8 },
    { url: '/legal/sylphio', changefreq: 'monthly', priority: 0.5 },
    { url: '/privacy', changefreq: 'monthly', priority: 0.5 },
    // /connect 는 2026-12-23 뺐다 — 화면 라우트가 없어 홈으로 넘기던 주소였고, 이제 404 다(WL:N0ekVpXf23gkJTR3G2lc)
  ];
}

/** 글 상세 — Planner's View·Builder's Log. 루트(목록)와 슬러그(글)는 서로 다른 콘텐츠라 둘 다 자기참조 canonical */
export function postPages({ plannersView = [], buildersLog = [] } = {}) {
  const out = [];
  for (const n of plannersView) if (n.slug) out.push({ url: `/planners-view/${n.slug}`, changefreq: 'monthly', priority: 0.8, lastmod: n.updated || n.date });
  for (const c of buildersLog) if (c.slug) out.push({ url: `/builders-log/${c.slug}`, changefreq: 'monthly', priority: 0.8, lastmod: c.updated || c.date });
  return out;
}

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function urlsetXml(pages) {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  for (const p of pages) {
    xml += `  <url>\n    <loc>${xmlEsc(SITE + p.url)}</loc>\n${p.lastmod ? `    <lastmod>${xmlEsc(p.lastmod)}</lastmod>\n` : ''}    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority}</priority>\n  </url>\n`;
  }
  return xml + '</urlset>';
}

/** /sitemap.xml — 지면과 글. Search Console 에 이미 제출된 주소라 글도 그대로 둔다 */
export const mainSitemap = (data) => urlsetXml([...staticPages(data), ...postPages(data)]);

/** /sitemap-posts.xml — 글 상세만(WL:YkKRGrwUTnotxFnuStye). Search Console 에서 글의 색인 수를 따로 보려고 둔다.
 *  같은 주소가 두 사이트맵에 함께 있어도 된다(Google 은 합쳐서 읽는다) */
export const postsSitemap = (data) => urlsetXml(postPages(data));
