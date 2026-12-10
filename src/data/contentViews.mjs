/**
 * 콘텐츠 조회수 기록 (SEC-1210-05) — server.mjs 의 POST /api/<섹션>/:slug/view 가 쓴다.
 *
 * 발행 메타(src/data/buildersLogMeta.json · plannersViewMeta.json)에 있는 slug 만 기록한다.
 * 형식만 맞으면 아무 slug 나 *_stats 문서를 새로 만들던 것을 막는다 — 모르는 slug 는 Firestore 를 부르지 않고 404.
 * 새 글은 발행 때 메타에 slug 가 들어가므로(같은 배포) 따로 할 일이 없다.
 *
 * 섹션 → Firestore 컬렉션. **새 발행 섹션이 생기면 여기에 한 줄 추가한다**(admin-api readViewStats 와 짝).
 * 이 핸들러가 Builder's Log 전용으로 박혀 있던 탓에 Planner's View 30편이 3개월간 집계 밖에 있었다
 * (admin_redesign_plan G1, 2026-11-27 해소).
 */
export const VIEW_COLLECTIONS = {
  builderslog: 'builderslog_stats',
  plannersview: 'plannersview_stats',
};
export const SLUG_RE = /^[a-zA-Z0-9-_]+$/;
export const SLUG_MAX = 100;

/** 메타 배열 → slug Set (문자열 slug 만) */
export function slugSet(meta) {
  return new Set((Array.isArray(meta) ? meta : []).map((x) => x && x.slug).filter((s) => typeof s === 'string' && s));
}

/** 판정만 — { ok:true } | { status, error } */
export function checkView(section, slug, known) {
  if (typeof slug !== 'string' || !slug || slug.length > SLUG_MAX || !SLUG_RE.test(slug)) return { status: 400, error: 'Invalid slug format' };
  if (!VIEW_COLLECTIONS[section]) return { status: 400, error: 'Unknown section' };
  const set = known && known[section];
  if (!set || !set.has(slug)) return { status: 404, error: 'Unknown article' };
  return { ok: true };
}

/**
 * createViewRecorder({ loadFirestore, known }) → (section) => express 핸들러
 *   loadFirestore: () => import('./pipeline/src/lib/firestore.mjs') — { db, FieldValue }
 *   known: { builderslog: Set, plannersview: Set }
 */
export function createViewRecorder({ loadFirestore, known, now = () => Date.now() }) {
  return (section) => async (req, res) => {
    const c = checkView(section, req.params && req.params.slug, known);
    if (!c.ok) return res.status(c.status).json({ error: c.error });
    const slug = req.params.slug;
    try {
      /* FieldValue 도 **같은 모듈에서** 받는다 — firebase-admin 을 직접 집으면
         컨테이너의 다른 node_modules 복사본이 잡혀 sentinel 이 거부된다(2026-11-30). */
      const { db, FieldValue } = await loadFirestore();
      const kstDate = new Date(now() + 9 * 60 * 60 * 1000).toISOString().split('T')[0];
      /* **중첩 맵으로 쓴다.** set({merge:true}) 는 점을 필드명의 일부로 본다(점 경로는 update() 에서만 중첩).
         예전 구현의 `dailyViews.${kstDate}` 는 평면 필드를 만들어 일일 조회수가 0 이었다(2026-11-29 발견). */
      await db.collection(VIEW_COLLECTIONS[section]).doc(slug).set({
        totalViews: FieldValue.increment(1),
        dailyViews: { [kstDate]: FieldValue.increment(1) },
      }, { merge: true });
      return res.json({ success: true });
    } catch (err) {
      /* 기록 실패를 삼키지 않는다 — "집계 0"과 "집계 고장"을 구별하려고. */
      console.warn(`[view] ${section}/${slug} 기록 실패:`, err && err.message);
      return res.status(500).json({ error: 'View record failed' });
    }
  };
}
