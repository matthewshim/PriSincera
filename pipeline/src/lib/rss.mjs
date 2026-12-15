/**
 * RSS Feed Parser — 다중 소스 RSS 피드를 병렬로 가져와 파싱합니다.
 */
import './test-net-block.mjs';   // 시험 중 운영 연결 막기 — 맨 앞에 둔다(운영에서는 꺼져 있다)
import Parser from 'rss-parser';
import { tallyFeedResults } from './rss-tally.mjs';
import { fetchOgImage, guardedGet } from './og-fetch.mjs';

// 파싱만 쓴다(parseString) — 네트워크는 fetchFeedXml. xml2js(sax) 는 외부 엔티티를 해석하지 않는다.
const parser = new Parser({
  customFields: { item: [['dc:creator', 'creator'], ['content:encoded', 'contentEncoded']] },
});

/* og:image·피드 GET 은 검사된 전송 계층(og-fetch.mjs) 하나로 한다 — SEC-1210-08.
   fetchOgImage 는 backfill-og.mjs 가 이 모듈에서 import 하므로 이름을 유지해 다시 내보낸다. */
export { fetchOgImage };

/** 피드 본문 상한·제한시간 — 상한은 이 상수 하나로 바꾼다(현재 최대 피드 약 1.3MB, 2026-12-10 실측). */
export const FEED_MAX_BYTES = 4 * 1024 * 1024;
export const FEED_TIMEOUT_MS = 15000;

/** content-type 의 charset 으로 디코딩(없거나 모르는 값이면 utf-8) — rss-parser parseURL 과 같은 기준 */
function decodeFeed(buf, contentType) {
  const cs = /charset=["']?([\w-]+)/i.exec(contentType || '')?.[1];
  try { return new TextDecoder(cs || 'utf-8').decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}

/** 피드 XML 을 검사된 GET 으로 받아 파싱한다. 실패는 예외(호출부가 소스 실패로 센다). */
export async function fetchFeedXml(url, deps = {}) {
  let reason = 'error';
  const r = await guardedGet(url, {
    why: (w) => { reason = w; },
    accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
    maxBytes: FEED_MAX_BYTES, timeoutMs: FEED_TIMEOUT_MS, ...deps,
  });
  if (!r) throw new Error(`피드 GET 실패: ${reason}`);
  return parser.parseString(decodeFeed(r.body, r.headers['content-type']));
}

/**
 * 단일 RSS 피드를 가져와 정규화된 아티클 배열을 반환합니다.
 * OG 이미지를 병렬로 크롤링하여 ogImage 필드를 추가합니다.
 * @param {Object} source - sources.json의 소스 객체
 * @returns {Promise<Array>} 정규화된 아티클 배열 (ogImage 포함)
 */
export async function fetchFeed(source, maxPerSource = 5, maxAgeDays = 1, withOgImage = true) {
  const r = await fetchFeedResult(source, maxPerSource, maxAgeDays, withOgImage);
  return r.articles;
}

/**
 * fetchFeed 와 같지만 성공 여부를 함께 돌려준다 — fetchAllFeeds 의 실패 카운터용.
 * (fetchFeed 는 실패를 삼키고 [] 를 돌려주므로 allSettled 로는 실패를 셀 수 없었다: 2026-12-05 발견)
 * @returns {Promise<{ ok: boolean, articles: Array, error?: string }>}
 */
export async function fetchFeedResult(source, maxPerSource = 5, maxAgeDays = 1, withOgImage = true) {
  try {
    const feed = await fetchFeedXml(source.rss);
    const now = new Date();
    // 수집 윈도우 (기본 24시간). 테크 블로그처럼 발행 빈도가 낮은 소스는 넓혀서 사용.
    const cutoff = new Date(now.getTime() - maxAgeDays * 24 * 60 * 60 * 1000);

    const articles = (feed.items || [])
      .filter(item => {
        if (!item.link) return false;
        const pubDate = item.pubDate ? new Date(item.pubDate) : null;
        // 날짜 정보가 없으면 포함 (최신으로 간주)
        return !pubDate || pubDate >= cutoff;
      })
      .slice(0, maxPerSource) // 소스당 최대 N개만 수집 (최신순)
      .map(item => ({
        id: hashUrl(item.link),
        title: (item.title || '').trim(),
        url: item.link.trim(),
        summary: cleanSummary(item.contentSnippet || item.content || item.contentEncoded || ''),
        source: source.name,
        category: source.category,
        tier: source.tier,
        lang: source.lang,
        publishedAt: item.pubDate || now.toISOString(),
        collectedAt: now.toISOString(),
      }));

    // OG 이미지 병렬 크롤링 (소스당 최대 5개이므로 부하 적음).
    // tech-composer 등 OG가 불필요한 호출부는 withOgImage=false로 페이지 크롤을 생략(속도↑).
    if (withOgImage) {
      const ogResults = await Promise.allSettled(
        articles.map(a => fetchOgImage(a.url))
      );
      articles.forEach((a, i) => {
        a.ogImage = ogResults[i].status === 'fulfilled' ? ogResults[i].value : null;
      });
      const ogCount = articles.filter(a => a.ogImage).length;
      if (ogCount > 0) {
        console.log(`[RSS] ${source.name}: OG 이미지 ${ogCount}/${articles.length}개 수집`);
      }
    }

    return { ok: true, articles };
  } catch (err) {
    console.warn(`[RSS] ⚠ ${source.name} 수집 실패: ${err.message}`);
    return { ok: false, articles: [], error: err.message };
  }
}

/**
 * 모든 활성 소스에서 병렬로 RSS 피드를 수집합니다.
 * @param {Array} sources - sources.json의 소스 배열
 * @returns {Promise<Array>} 전체 수집된 아티클 배열
 */
export async function fetchAllFeeds(sources) {
  const activeSources = sources.filter(s => s.active);
  console.log(`[RSS] ${activeSources.length}개 소스에서 수집 시작...`);

  const results = await Promise.allSettled(
    activeSources.map(source => fetchFeedResult(source))
  );
  const { articles, successCount, failed } = tallyFeedResults(activeSources, results);

  const totalOg = articles.filter(a => a.ogImage).length;
  console.log(`[RSS] 수집 완료: 성공 ${successCount}, 실패 ${failed.length}, 아티클 ${articles.length}개, OG 이미지 ${totalOg}개`);
  if (failed.length) console.warn(`[RSS] 실패 소스: ${failed.join(', ')}`);
  return articles;
}



/**
 * 기존 후보 풀과 비교하여 중복을 제거합니다.
 */
export function deduplicateArticles(newArticles, existingArticles = []) {
  const existingIds = new Set(existingArticles.map(a => a.id));
  const deduped = newArticles.filter(a => !existingIds.has(a.id));
  console.log(`[RSS] 중복 제거: ${newArticles.length} → ${deduped.length}개 (${newArticles.length - deduped.length}개 제외)`);
  return deduped;
}

/** URL을 해시하여 고유 ID를 생성합니다. */
function hashUrl(url) {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    const char = url.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return 'art_' + Math.abs(hash).toString(36);
}

/** HTML 태그 제거 및 요약 정리 (최대 500자) */
function cleanSummary(text) {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}
