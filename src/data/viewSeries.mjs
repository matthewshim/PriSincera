/* 콘텐츠 조회수 — 날짜별 값 읽기. 서버(admin-api readViewStats)와 화면(ViewsTrend)이 같이 쓴다.
 *
 * 저장 형식이 둘이다(server.mjs recordContentView 주석):
 *   · 지금: 중첩 맵 dailyViews: { 'YYYY-MM-DD': n }
 *   · 2026-11-29 이전: 평면 필드 'dailyViews.YYYY-MM-DD': n — set({merge}) 가 점을 필드명으로 본 결함
 * 같은 날짜에 둘 다 있을 수 있다(수정 배포 당일). 둘 다 실제 조회이므로 **더한다**.
 * 2026-12-08 실측(운영 덤프)으로는 평면 필드가 0건이라 실데이터 결과는 중첩 맵만 읽은 것과 같다. */

export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const SERIES_DAYS = 30;

/** KST 기준 'YYYY-MM-DD' */
export function kstDate(ms = Date.now()) {
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 오늘(KST)로 끝나는 n일 날짜 배열, 오래된 날짜가 앞 */
export function kstDates(n = SERIES_DAYS, now = Date.now()) {
  return Array.from({ length: n }, (_, i) => kstDate(now - (n - 1 - i) * 86400000));
}

/** 한 문서의 한 날짜 조회수 — 중첩 + 평면 합산, 없으면 0 */
export function viewsOn(data, date) {
  const nested = Number(data?.dailyViews?.[date]) || 0;
  const flat = Number(data?.[`dailyViews.${date}`]) || 0;
  return nested + flat;
}

/** 한 문서의 날짜별 배열 [{ date, v }] */
export function viewSeries(data, dates) {
  return dates.map((date) => ({ date, v: viewsOn(data, date) }));
}
