/**
 * ScoringService — AI 스코어링 이후의 품질 필터링, 정렬, 캡 적용 로직 전담
 *
 * 큐레이션 v2(ux_overhaul_plan §큐레이션 C2~C4)는 환경변수 CURATION_V2=true 일 때만 켜진다.
 * 꺼져 있으면 v1 구현(filterAndCapArticlesV1)을 **한 글자도 바꾸지 않고** 그대로 탄다 —
 * tests/test-curation-v2.mjs 가 고정 픽스처로 변경 전 출력과 바이트 동일함을 검증한다.
 */
import { getReaderFit } from '../lib/scoring.mjs';

/** CURATION_V2 플래그. 호출 시점에 읽는다(테스트·dry-run 이 env 를 바꿔 끼울 수 있게). */
export function isCurationV2(env = process.env) {
  return String(env.CURATION_V2 || '').trim().toLowerCase() === 'true';
}

/* [백로그] config/sources.json 의 settings.minPerCategory · maxPerCategory · minWeightedScore 는
   어디서도 읽히지 않는다 — 실제 값은 이 파일의 상수(v1: 2·8·14, v2: 아래)다. 설정 파일만 고치면
   아무 일도 일어나지 않으니 주의. 정리(설정을 읽게 하거나 키를 지우기)는 별도 과제로 남긴다(2026-12-05). */
/** 큐레이션 v2 규칙 상수 — 계획서 A6 승인값 */
export const CURATION_V2_RULES = Object.freeze({
  R_GATE_MAX_DROP: 2,       // R ≤ 2 는 점수와 무관하게 탈락
  MIN_PER_CATEGORY: 1,      // 카테고리 최소 보장 1 (R 관문 통과분에 한해, 점수 무관)
  MAX_PER_CATEGORY: 3,      // 카테고리 상한 3 (DM 포함해 센다)
  MAX_TOTAL: 10,            // 하루 총 상한 10 (DM 포함)
  MIN_TOTAL: 5,             // 공급이 적은 날의 하한 5
  MIN_WEIGHTED_SCORE: 14,   // 품질 컷은 v1 과 같다
});

/**
 * R(독자 적합) 관문. R ≤ 2 인 기사를 걸러 냅니다. R 이 없으면 3(통과)으로 간주합니다.
 * 플래그와 무관한 순수 함수 — 호출부(composer)가 플래그를 보고 부른다.
 * @returns {{ passed: Array, dropped: Array }}
 */
export function applyReaderFitGate(articles) {
  const passed = [];
  const dropped = [];
  for (const a of articles) {
    (getReaderFit(a) <= CURATION_V2_RULES.R_GATE_MAX_DROP ? dropped : passed).push(a);
  }
  return { passed, dropped };
}

/** 관문 통과 0건으로 v1 으로 되돌린 날 job_runs 에 남길 저하 사유 */
export const GATE_EMPTY_REASON = 'curation_v2_gate_empty';

/**
 * composer 의 선정 전처리. v2 면 R 관문을 **가중치·DM 선정보다 먼저** 건다(가중치는 통과분에만).
 * 관문 통과가 0개면 DM 이 0개가 되어 그날 메일이 통째로 안 나가므로, 그날만 v1 으로 되돌리고
 * onDegraded(GATE_EMPTY_REASON, 탈락 수)를 부른다 — composer 는 job-run 의 reportDegraded 를 넘겨
 * 잡 상태를 'degraded' 로 남긴다(어드민 Q1).
 *
 * @param {Array} scored 스코어링된 전체 아티클
 * @param {{ curationV2?: boolean, onDegraded?: Function }} opts
 * @returns {{ pool: Array, curationV2: boolean, gate: object|null, fellBack: boolean }}
 */
export function prepareCurationPool(scored, { curationV2 = false, onDegraded = () => {} } = {}) {
  if (!curationV2) return { pool: scored, curationV2: false, gate: null, fellBack: false };
  const gate = applyReaderFitGate(scored);
  if (gate.passed.length === 0 && scored.length > 0) {
    onDegraded(GATE_EMPTY_REASON, gate.dropped.length);
    return { pool: scored, curationV2: false, gate, fellBack: true };
  }
  return { pool: gate.passed, curationV2: true, gate, fellBack: false };
}

/**
 * AI가 스코어링한 아티클 목록을 품질 기준에 맞춰 필터링합니다.
 * CURATION_V2=true 면 v2 규칙, 아니면 v1 규칙(기존 동작 그대로).
 *
 * @param {Array} weightedArticles 가중치가 적용된 아티클 목록
 * @param {Array} dmPickIds DM 픽으로 선정된 아티클 ID 목록
 * @param {Object} [opts] { curationV2?: boolean } — 생략하면 환경변수를 따른다
 * @returns {Object} { filteredArticles, catSummary } (v2 는 report 가 추가된다)
 */
export function filterAndCapArticles(weightedArticles, dmPickIds, opts = {}) {
  const v2 = typeof opts.curationV2 === 'boolean' ? opts.curationV2 : isCurationV2();
  return v2
    ? filterAndCapArticlesV2(weightedArticles, dmPickIds)
    : filterAndCapArticlesV1(weightedArticles, dmPickIds);
}

/**
 * v1 (2026-12 이전 운영 규칙) — 수정 금지. 플래그 off 바이트 동일성의 기준이다.
 */
export function filterAndCapArticlesV1(weightedArticles, dmPickIds) {
  const MIN_PER_CATEGORY = 2;     // 카테고리당 최소 2개 보장 (있는 만큼)
  const MAX_PER_CATEGORY = 8;     // 카테고리당 최대 8개
  const MIN_WEIGHTED_SCORE = 14;  // 가중 점수 14점 미만 제외 (최소 보장분 제외)

  const sorted = [...weightedArticles].sort((a, b) => b.weightedScore - a.weightedScore);

  // Pass 1: 카테고리별 최소 보장 — 점수와 무관하게 상위 N개 확보
  const guaranteed = new Set();
  const catMinCounts = {};
  for (const a of sorted) {
    catMinCounts[a.category] = (catMinCounts[a.category] || 0) + 1;
    if (catMinCounts[a.category] <= MIN_PER_CATEGORY) {
      guaranteed.add(a.id);
    }
  }

  // Pass 2: 점수 임계값 통과 기사 + DM 픽 추가
  const qualifiedIds = new Set(guaranteed);
  for (const a of sorted) {
    if (a.weightedScore >= MIN_WEIGHTED_SCORE || dmPickIds.includes(a.id)) {
      qualifiedIds.add(a.id);
    }
  }

  // Pass 3: 카테고리별 최대 캡 적용
  const catCapCounts = {};
  const cappedArticles = sorted.filter(a => {
    if (!qualifiedIds.has(a.id)) return false;
    catCapCounts[a.category] = (catCapCounts[a.category] || 0) + 1;
    // 최소 보장분과 DM 픽은 캡에서 제외
    if (guaranteed.has(a.id) || dmPickIds.includes(a.id)) return true;
    return catCapCounts[a.category] <= MAX_PER_CATEGORY;
  });

  // 필터 결과 카테고리별 요약 생성
  const catFinal = {};
  cappedArticles.forEach(a => { catFinal[a.category] = (catFinal[a.category] || 0) + 1; });
  const catSummary = Object.entries(catFinal).map(([k, v]) => `${k}:${v}`).join(', ');

  return {
    filteredArticles: cappedArticles,
    catSummary
  };
}

/**
 * v2 (큐레이션 v2, CURATION_V2=true) — 계획서 A6 규칙.
 *
 * 선정 순서(모든 단계는 R 관문 통과분 안에서만, 가중 점수 내림차순):
 *   0. R 관문: R ≤ 2 는 점수·DM 여부와 무관하게 탈락. R 없으면 3(통과)으로 간주.
 *   1. DM 픽: 항상 포함(개수 5는 composer 가 정한다). 카테고리 상한·총 상한에 **포함해 센다**.
 *      DM 만으로 한 카테고리가 3을 넘으면 DM 은 그대로 두고 그 카테고리에 더 넣지 않는다.
 *   2. 카테고리 최소 보장 1: 아직 0개인 카테고리의 최고점 1건을 점수와 무관하게 넣는다.
 *   3. 품질 컷: 가중 점수 ≥ 14 인 기사를 카테고리 상한 3·총 상한 10 안에서 채운다.
 *   4. 하한 5: 그래도 5개 미만이면 R 관문 통과 기사(=R≥3, 경계는 R=3)로 점수순 보충한다.
 *      먼저 카테고리 상한 3을 지키며 14점 미만을 받고, 그래도 모자라면 상한도 푼다.
 *      R ≤ 2 는 하한을 위해서도 되살리지 않는다.
 * 최종 순서는 v1 과 같이 가중 점수 내림차순(동점은 입력 순서 유지).
 */
export function filterAndCapArticlesV2(weightedArticles, dmPickIds) {
  const R = CURATION_V2_RULES;
  const sorted = [...weightedArticles].sort((a, b) => b.weightedScore - a.weightedScore);
  const { passed, dropped } = applyReaderFitGate(sorted);
  const isDm = (id) => dmPickIds.includes(id);

  const reasons = new Map();   // id → 'dm' | 'guarantee' | 'score' | 'floor' | 'floor-relaxed'
  const catCount = {};
  const take = (a, reason) => {
    reasons.set(a.id, reason);
    catCount[a.category] = (catCount[a.category] || 0) + 1;
  };
  const open = (a) => !reasons.has(a.id);
  const catRoom = (a, max) => (catCount[a.category] || 0) < max;

  // Pass 1: DM 픽 — 관문 통과분만, 항상 포함
  for (const a of passed) if (isDm(a.id) && open(a)) take(a, 'dm');

  // Pass 2: 카테고리 최소 보장 1 — 점수 무관
  for (const a of passed) {
    if (reasons.size >= R.MAX_TOTAL) break;
    if (open(a) && catRoom(a, R.MIN_PER_CATEGORY)) take(a, 'guarantee');
  }

  // Pass 3: 품질 컷 + 카테고리 상한 + 총 상한
  for (const a of passed) {
    if (reasons.size >= R.MAX_TOTAL) break;
    if (open(a) && a.weightedScore >= R.MIN_WEIGHTED_SCORE && catRoom(a, R.MAX_PER_CATEGORY)) take(a, 'score');
  }

  // Pass 4: 하한 5 — 점수 컷만 풀고 카테고리 상한은 지킨다
  for (const a of passed) {
    if (reasons.size >= R.MIN_TOTAL) break;
    if (open(a) && catRoom(a, R.MAX_PER_CATEGORY)) take(a, 'floor');
  }
  // Pass 5: 하한 5 — 그래도 모자라면 카테고리 상한까지 푼다
  for (const a of passed) {
    if (reasons.size >= R.MIN_TOTAL) break;
    if (open(a)) take(a, 'floor-relaxed');
  }

  const filtered = sorted.filter(a => reasons.has(a.id));

  const catFinal = {};
  filtered.forEach(a => { catFinal[a.category] = (catFinal[a.category] || 0) + 1; });
  const catSummary = Object.entries(catFinal).map(([k, v]) => `${k}:${v}`).join(', ');

  const byReason = {};
  for (const r of reasons.values()) byReason[r] = (byReason[r] || 0) + 1;

  return {
    filteredArticles: filtered,
    catSummary,
    report: {
      gateDropped: dropped.map(a => a.id),
      dmGateDropped: dropped.filter(a => isDm(a.id)).map(a => a.id),
      byReason,
      reasons: Object.fromEntries(reasons),
    },
  };
}

/**
 * 필터링된 아티클 배열에 DM 픽 코멘트를 매핑하여 최종 형태를 만듭니다.
 */
export function mapEditorComments(filteredArticles, dmWithComments, dmPickIds) {
  const commentMap = new Map(dmWithComments.map(a => [a.id, a.editorComment]));
  return filteredArticles.map(a => ({
    ...a,
    isDmPick: dmPickIds.includes(a.id),
    editorComment: commentMap.get(a.id) || null,
  }));
}
