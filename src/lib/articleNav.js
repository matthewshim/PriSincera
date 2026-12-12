/**
 * 글끼리 잇는 링크의 대상 고르기 — 지면(PlannersViewDetail·BuildersLogDetail)과
 * 첫 HTML 조각(ci/prerender-articles.mjs)이 같은 함수를 쓴다. 규칙이 갈리면 크롤러가 보는 링크와
 * 화면의 링크가 달라지므로 한 곳에만 둔다.
 */

/** 같은 시리즈의 글(연재 정순)과 이전·다음 편. 시리즈가 없는 글은 null. */
export function seriesNavOf(article, notes) {
  if (!article || !article.series) return null;
  const items = notes
    .filter((n) => n.series && n.series.id === article.series.id)
    .sort((a, b) => a.series.order - b.series.order);
  const idx = items.findIndex((n) => n.slug === article.slug);
  return {
    items,
    index: idx,
    prev: idx > 0 ? items[idx - 1] : null,
    next: idx >= 0 && idx < items.length - 1 ? items[idx + 1] : null,
  };
}

/** Builder's Log 사이드바의 '다른 챕터' — 메타 배열 순서(최신순)에서 현재 글을 뺀 앞 6편. */
export function otherChaptersOf(slug, logs) {
  return logs.filter((m) => m.slug !== slug).slice(0, 6);
}

/** Builder's Log 의 이전·다음 챕터 — 챕터 번호 순서(이전 = 더 오래된 챕터). */
export function chapterNavOf(slug, logs) {
  const items = [...logs].sort((a, b) => Number(a.chapterNo) - Number(b.chapterNo));
  const idx = items.findIndex((m) => m.slug === slug);
  return {
    prev: idx > 0 ? items[idx - 1] : null,
    next: idx >= 0 && idx < items.length - 1 ? items[idx + 1] : null,
  };
}
