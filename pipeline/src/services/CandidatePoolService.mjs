/**
 * CandidatePoolService — 하루치 **채점된 후보 풀 전체**를 남긴다 (daily_signal_candidates/{date})
 *
 * [왜 필요했나, 2026-12-05] composer 는 선정 결과로 daily_signals.articles 를 덮어쓴다.
 * 그래서 선정에서 잘린 기사(14점 미만, 카테고리 상한 초과, R 관문 탈락)는 어디에도 남지 않았고,
 * 큐레이션 v2 dry-run 은 "이미 노출된 기사"만 후보로 쓸 수밖에 없었다. 규칙을 바꿀 때마다
 * 같은 한계에 부딪히지 않도록 채점 직후의 풀 전체를 별도 컬렉션에 적는다.
 *
 * [원칙]
 * 1. daily_signals 문서·스키마는 건드리지 않는다 — 새 컬렉션에만 쓴다(추가 전용).
 * 2. **기록 실패가 잡을 죽이지 않는다.** 조립·저장 어디서 던져도 경고만 남기고 false 를 돌려준다.
 *    발송 경로를 막지 않는다(job-run 원칙 1과 같다).
 * 3. CURATION_V2 플래그와 무관하게 쓴다 — 플래그를 켜기 전 데이터가 있어야 비교가 된다.
 */

/** 후보 풀 문서 보존 기간(일) — expireAt 필드로 Firestore TTL 이 지운다 */
export const CANDIDATE_RETENTION_DAYS = 90;

/**
 * 저장할 문서를 조립합니다. 아티클 원본 필드는 그대로 두고 선정 결과 표시만 덧붙인다.
 */
export function buildCandidatePoolDoc({ date, scored, weighted, filtered, dmPickIds, curationV2, gate, fellBack }) {
  const weightedById = new Map((weighted || []).map(a => [a.id, a.weightedScore]));
  const selectedIds = new Set((filtered || []).map(a => a.id));
  const droppedIds = new Set((gate?.dropped || []).map(a => a.id));
  const articles = (scored || []).map(a => ({
    ...a,
    weightedScore: weightedById.has(a.id) ? weightedById.get(a.id) : null,  // 관문 탈락분은 가중치 미적용
    gatePassed: !droppedIds.has(a.id),
    selected: selectedIds.has(a.id),
    isDmPick: (dmPickIds || []).includes(a.id),
  }));
  const doc = {
    date,
    curationV2: !!curationV2,
    gateFellBack: !!fellBack,
    total: articles.length,
    selectedCount: selectedIds.size,
    gateDroppedCount: droppedIds.size,
    dm_picks: dmPickIds || [],
    articles,
    savedAt: new Date().toISOString(),
  };
  // Firestore 는 undefined 값을 거부한다 — JSON 왕복으로 걸러 낸다
  const clean = JSON.parse(JSON.stringify(doc));
  // 보존 90일(PD 결정 2026-12-05). Firestore TTL 정책은 Timestamp 필드만 인식하므로 JSON 왕복 뒤에 Date 로 붙인다
  // (Admin SDK 가 Date 를 Timestamp 로 저장). TTL 정책 활성화는 콘솔 작업 — task_backlog 6-6.
  clean.expireAt = new Date(Date.now() + CANDIDATE_RETENTION_DAYS * 86400e3);
  return clean;
}

/**
 * 후보 풀을 조립·저장합니다. 어떤 실패도 삼키고 boolean 으로만 알린다.
 * @param {Function} saveFn (date, doc) => Promise — 운영에서는 DailyRepository.saveDailySignalCandidates
 * @returns {Promise<boolean>} 저장 성공 여부
 */
export async function persistCandidatePool(saveFn, args) {
  try {
    const doc = buildCandidatePoolDoc(args);
    await saveFn(args.date, doc);
    console.log(`[Composer] 후보 풀 저장: daily_signal_candidates/${args.date} (${doc.total}개, 선정 ${doc.selectedCount})`);
    return true;
  } catch (err) {
    console.warn(`[Composer] ⚠ 후보 풀 저장 실패(발송에는 영향 없음): ${err?.message || err}`);
    return false;
  }
}
