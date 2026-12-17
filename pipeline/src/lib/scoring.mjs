/**
 * SIGNAL 스코어링 — Tier 가중치 적용 + 다양성 보장 선정 로직
 * Daily Model v2: selectTopN + assembleDailyDM 추가
 */
import { DIARY_TODAY } from './diaryPath.mjs';

const TIER_WEIGHTS = { 1: 1.5, 2: 1.0, 3: 0.7 };

const CATEGORY_ICONS = {
  attitude: '🎯',
  priority: '⚡',
  ai: '🤖',
  global: '🌍',
  product: '📦',
};

const CATEGORY_NAMES = {
  attitude: 'Attitude',
  priority: 'Priority',
  ai: 'AI & Future',
  global: 'Global Lens',
  product: 'Product Craft',
};

// ─── R(독자 적합) — 큐레이션 v2 ─────────────────────

/** R이 없거나 1~5 정수가 아닐 때 간주하는 값. "모른다"를 관문 통과(경계)로 본다. */
export const DEFAULT_READER_FIT = 3;

/**
 * Gemini 가 돌려준 R 값을 정규화합니다. 1~5 정수만 인정하고 나머지는 3.
 * 문자열 "4" 같은 숫자 표기는 받아 준다 — 모델이 가끔 따옴표를 붙인다.
 */
export function normalizeReaderFit(value) {
  return isValidReaderFit(value) ? Number(value) : DEFAULT_READER_FIT;
}

/** R 원값이 1~5 정수(또는 그 숫자 문자열)인지 — 아니면 3으로 대체(rImputed)된다 */
export function isValidReaderFit(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return Number.isInteger(n) && n >= 1 && n <= 5;
}

const SIGNAL_KEYS = ['S', 'I', 'G', 'N', 'A', 'L'];

/**
 * 모델 total 을 R 합산 실수에 한해서만 교정합니다 (2단계 1차, PD 결정 2026-12-05).
 * - total === 6항목 합 + R  → 모델이 R 까지 더한 것 → 6항목 합으로 교정(corrected)
 * - 그 밖의 불일치           → 모델 total 을 그대로 쓴다(기존 동작 — 전면 재계산하면 플래그 off 인데 선정이 바뀐다), mismatch 로만 센다
 * 6항목 중 하나라도 숫자가 아니면 판단하지 않고 그대로 둔다.
 * @returns {{ total: any, corrected: boolean, mismatch: boolean }}
 */
export function reconcileTotal(scores, total) {
  const vals = SIGNAL_KEYS.map(k => Number(scores?.[k]));
  if (vals.some(v => !Number.isFinite(v)) || !Number.isFinite(Number(total))) return { total, corrected: false, mismatch: false };
  const sum6 = vals.reduce((a, b) => a + b, 0);
  const t = Number(total);
  if (t === sum6) return { total, corrected: false, mismatch: false };
  const R = Number(scores?.R);
  if (isValidReaderFit(scores?.R) && t === sum6 + R) return { total: sum6, corrected: true, mismatch: false };
  return { total, corrected: false, mismatch: true };
}

/**
 * 아티클의 R(독자 적합)을 읽습니다. R 도입 전 저장분과 스코어링 실패 폴백분에는
 * R이 없으므로 3으로 간주합니다(하위 호환).
 */
export function getReaderFit(article) {
  return normalizeReaderFit(article?.scores?.R);
}

/**
 * Tier 가중치를 적용하여 최종 점수를 계산합니다.
 */
export function applyTierWeights(articles) {
  return articles.map(a => ({
    ...a,
    weightedScore: (a.totalScore || 0) * (TIER_WEIGHTS[a.tier] || 1.0),
  }));
}

/**
 * 다양성 제약 조건을 적용하여 최종 아티클을 선정합니다.
 *
 * 규칙:
 * - 최소 minArticles개, 최대 maxArticles개
 * - 최소 minCategories개 카테고리 포함
 * - T1 소스 최소 tier1Min개 포함
 * - weightedScore 기준 내림차순 선정
 */
export function selectArticles(scoredArticles, settings) {
  const { minArticles = 3, maxArticles = 5, minCategories = 2, tier1Minimum = 1 } = settings;

  // 점수 내림차순 정렬
  const sorted = [...scoredArticles].sort((a, b) => b.weightedScore - a.weightedScore);

  const selected = [];
  const categories = new Set();
  let tier1Count = 0;

  // 1단계: T1 소스 최소 보장
  for (const article of sorted) {
    if (tier1Count >= tier1Minimum) break;
    if (article.tier === 1 && !selected.find(s => s.id === article.id)) {
      selected.push(article);
      categories.add(article.category);
      tier1Count++;
    }
  }

  // 2단계: 카테고리 다양성 보장
  if (categories.size < minCategories) {
    for (const article of sorted) {
      if (categories.size >= minCategories) break;
      if (!categories.has(article.category) && !selected.find(s => s.id === article.id)) {
        selected.push(article);
        categories.add(article.category);
      }
    }
  }

  // 3단계: 나머지 슬롯을 점수순으로 채움
  for (const article of sorted) {
    if (selected.length >= maxArticles) break;
    if (!selected.find(s => s.id === article.id)) {
      selected.push(article);
      categories.add(article.category);
    }
  }

  // 최소 아티클 수 미달 시 경고
  if (selected.length < minArticles) {
    console.warn(`[Scoring] ⚠ 선정 아티클 ${selected.length}개 < 최소 ${minArticles}개`);
  }

  // 최종 점수순 재정렬
  selected.sort((a, b) => b.weightedScore - a.weightedScore);

  console.log(`[Scoring] 최종 선정: ${selected.length}개 아티클, ${categories.size}개 카테고리, T1 ${tier1Count}개`);
  return selected;
}

/**
 * 선정된 아티클을 뉴스레터 Markdown으로 조립합니다.
 */
export function assembleNewsletter({ issueNumber, editorNote, articles, closingRemark }) {
  const lines = [];

  // 에디터 노트
  lines.push(`✍️ **에디터 노트**\n`);
  lines.push(editorNote);
  lines.push(`\n---\n`);

  // 아티클 섹션
  for (const article of articles) {
    const icon = CATEGORY_ICONS[article.category] || '📌';
    const catName = CATEGORY_NAMES[article.category] || article.category;
    lines.push(`${icon} **[${catName}] "${article.title}"**`);
    lines.push(`${article.source} · [원문 읽기](${article.url})`);
    lines.push(`\n→ ${article.editorComment}\n`);
  }

  // 마무리
  lines.push(`---\n`);
  lines.push(`💬 **이번 주의 한 마디**\n`);
  lines.push(closingRemark);
  lines.push(`\n---\n`);
  lines.push(`🔗 [prisincera.com에서 더 보기](https://www.prisincera.com${DIARY_TODAY})`);

  return lines.join('\n');
}

// ─── Daily Model v2 ──────────────────────────────────

/**
 * 점수 내림차순으로 상위 N개를 선정합니다. (Daily DM 픽용)
 * 다양성 제약: 최소 2개 카테고리 포함
 */
export function selectTopN(scoredArticles, n = 5) {
  const sorted = [...scoredArticles].sort((a, b) => b.weightedScore - a.weightedScore);
  const selected = [];
  const categories = new Set();

  // 1단계: 카테고리 다양성 보장 (최소 2개)
  for (const article of sorted) {
    if (categories.size >= 2) break;
    if (!categories.has(article.category)) {
      selected.push(article);
      categories.add(article.category);
    }
  }

  // 2단계: 나머지 점수순 채움
  for (const article of sorted) {
    if (selected.length >= n) break;
    if (!selected.find(s => s.id === article.id)) {
      selected.push(article);
    }
  }

  selected.sort((a, b) => b.weightedScore - a.weightedScore);
  console.log(`[Scoring] DM 픽 선정: ${selected.length}개, ${new Set(selected.map(a => a.category)).size}개 카테고리`);
  return selected;
}

/**
 * 데일리 DM Markdown을 조립합니다.
 * "더보기" 링크로 웹 유입을 유도합니다.
 */
export function assembleDailyDM({ date, articles, dailyPageUrl, totalCount }) {
  const lines = [];

  lines.push(`📡 **오늘의 시그널** — ${formatDateKR(date)}\n`);
  lines.push(`오늘 ${totalCount}개의 시그널 중 **${articles.length}개**를 선별했습니다.\n`);
  lines.push(`---\n`);

  for (let i = 0; i < articles.length; i++) {
    const a = articles[i];
    const icon = CATEGORY_ICONS[a.category] || '📌';
    const catName = CATEGORY_NAMES[a.category] || a.category;
    const tierBadge = a.tier === 1 ? ' 🌟' : '';

    lines.push(`**${i + 1}. ${icon} [${catName}] ${a.title}**${tierBadge}`);
    lines.push(`${a.source} · [원문 읽기](${a.url})`);
    if (a.editorComment) {
      lines.push(`\n> ${a.editorComment}\n`);
    }
  }

  lines.push(`---\n`);
  lines.push(`📂 **오늘의 시그널 전체 보기 (${totalCount}개)**`);
  lines.push(`[👉 ${dailyPageUrl}](${dailyPageUrl})\n`);
  lines.push(`---\n`);
  lines.push(`🔗 [ReLearn 구독 관리](https://www.prisincera.com${DIARY_TODAY})`);

  return lines.join('\n');
}

/** 날짜 한국어 포맷 */
function formatDateKR(dateStr) {
  const [y, m, d] = dateStr.split('-');
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const dt = new Date(Number(y), Number(m) - 1, Number(d));
  return `${Number(m)}월 ${Number(d)}일 (${days[dt.getDay()]})`;
}

export { CATEGORY_ICONS, CATEGORY_NAMES };
