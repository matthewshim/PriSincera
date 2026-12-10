/**
 * SSR <head> 메타 조립 — server.mjs 의 SPA 폴백이 쓴다.
 * 보간값은 출처(정적 메타·글 메타·RSS 수집 데이터·요청 경로)와 관계없이 전부 escapeHtml(5문자)을 거친다.
 * 텍스트(<title>)와 속성값 모두 같은 함수. og:image·twitter:image 는 https URL 만, 아니면 기본 이미지.
 */
import { escapeHtml } from './inputGuards.mjs';
import { hreflangLinks, ogLocaleTags, DEFAULT_OG_IMAGE } from './seoMeta.mjs';
import { safeHttpsUrl } from '../../pipeline/src/lib/safe-url.mjs';

export function buildMetaTags({ title, description, keywords, image, canonicalUrl, cleanCanonical, noindex, locale, ogType, articleDate, mdAlt }) {
  const e = escapeHtml;
  const t = e(title);
  const d = e(description);
  const canon = e(canonicalUrl);
  const img = e(safeHttpsUrl(image) || DEFAULT_OG_IMAGE);
  return `
    <title>${t}</title>
    <meta name="description" content="${d}">
    <meta name="keywords" content="${e(keywords)}">
    <link rel="canonical" href="${canon}">
    ${noindex ? '<meta name="robots" content="noindex, follow">' : hreflangLinks(e(cleanCanonical))}
    ${ogLocaleTags(locale)}
    <meta property="og:title" content="${t}">
    <meta property="og:description" content="${d}">
    <meta property="og:image" content="${img}">
    <meta property="og:url" content="${canon}">
    <meta property="og:type" content="${e(ogType)}">
    <meta property="og:site_name" content="PriSincera">
    ${ogType === 'article' && articleDate ? `<meta property="article:published_time" content="${e(articleDate)}">` : ''}
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:url" content="${canon}">
    <meta name="twitter:title" content="${t}">
    <meta name="twitter:description" content="${d}">
    <meta name="twitter:image" content="${img}">
    ${mdAlt ? `<link rel="alternate" type="text/markdown" hreflang="${e(mdAlt.lang)}" href="${e(mdAlt.href)}">` : ''}
  `;
}

/** '</head>' 앞에 끼운다 — 함수형 replace 라 삽입 문자열의 $&·$`·$' 가 치환 패턴으로 해석되지 않는다. */
export function injectBeforeHead(html, extra) {
  return html.replace('</head>', () => `${extra}\n</head>`);
}
