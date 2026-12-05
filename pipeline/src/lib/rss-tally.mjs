// rss-parser 없이 테스트할 수 있게 rss.mjs 에서 분리한 순수 함수
/** allSettled 결과 집계 — fetchFeedResult 의 ok:false 도 실패로 센다 */
export function tallyFeedResults(sources, results) {
  const articles = [];
  const failed = [];
  let successCount = 0;
  results.forEach((result, i) => {
    const name = sources[i]?.name || `#${i}`;
    if (result.status === 'fulfilled' && result.value?.ok) {
      articles.push(...result.value.articles);
      successCount++;
    } else {
      failed.push(name);
    }
  });
  return { articles, successCount, failed };
}
