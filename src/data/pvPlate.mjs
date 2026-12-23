/**
 * Planner's View 연재 명판 — 순수 규칙 (WL:086GXoM1HNEcwKzMsXhT, 시안 README_v3.2 구현 메모)
 *
 * 책장 칸마다 마지막 책 뒤에 명판 하나를 세운다. 연재면 상태·기간·주기·1편 링크, 단독 묶음이면 기간만.
 * 화면(PlannersView.jsx)과 프리렌더(ci/prerender-articles.mjs)가 같은 함수를 쓴다 — 두 곳의 글자가 어긋나지 않게.
 *
 * 데이터: plannersViewSeries.json 연재마다
 *   - status: 'ongoing' | 'complete' — 편수로 추정하지 않는다. 마지막 편 발행 커밋에서 'complete'로 바꾼다.
 *   - cadence: { unit: 'week', every: 1|2, weekday: 1~7(ISO, 1=월) } — 없으면 주기 줄을 내지 않는다(기본값으로 채우지 않음).
 *   정본 주기(publishing_guide §3-0)와 cadence 값은 같은 커밋에서 고친다.
 */

/** 글 date 들의 첫 달–마지막 달. 같은 해 "2026.08 – 10", 해가 다르면 "2026.12 – 2027.01",
 *  연재 중이면 끝을 비운다 "2026.12 –". 첫 달과 끝 달이 같으면 한 달만 "2026.11". */
export function platePeriod(dates, ongoing = false) {
  const ym = dates.map((d) => String(d).slice(0, 7)).filter((s) => /^\d{4}-\d{2}$/.test(s)).sort();
  if (ym.length === 0) return '';
  const [y0, m0] = ym[0].split('-');
  const start = `${y0}.${m0}`;
  if (ongoing) return `${start} –`;
  const [y1, m1] = ym[ym.length - 1].split('-');
  if (y0 === y1 && m0 === m1) return start;
  return y0 === y1 ? `${start} – ${m1}` : `${start} – ${y1}.${m1}`;
}

/** ISO 요일(1=월 … 7=일) → 그 언어의 요일 이름. 2024-01-01(UTC)이 월요일이다. */
export function weekdayName(locale, isoWeekday, style = 'long') {
  const n = Number(isoWeekday);
  if (!Number.isInteger(n) || n < 1 || n > 7) return '';
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, n)));
}

/** 주기 틀이 있는 every 값 — 그 밖은 주기 줄을 내지 않는다(CM 문구 안 §3) */
export const CADENCE_KEYS = { 1: 'plannersView.plateCadence1', 2: 'plannersView.plateCadence2' };

/**
 * 한 묶음의 명판 내용. t(key, vars) 는 그 언어의 번역 함수, locale 은 'ko'|'en'|'ja'.
 * def 가 null 이면 단독 묶음(기간만, 링크 없음). items 는 연재 정순으로 정렬된 글.
 * 반환: { kind, status, statusText, period, cadenceText, go: { href, text, label } | null }
 */
export function plateOf({ def, items }, t, locale) {
  const period = platePeriod(items.map((x) => x.date), def?.status === 'ongoing');
  if (!def) return { kind: 'standalone', status: null, statusText: '', period, cadenceText: '', go: null };
  const status = def.status === 'complete' ? 'complete' : def.status === 'ongoing' ? 'ongoing' : null;
  const c = def.cadence;
  let cadenceText = '';
  if (status === 'ongoing' && c && c.unit === 'week' && CADENCE_KEYS[c.every]) {
    // 요일 이름 길이는 언어팩이 정한다(CM 문구 v2: ko·ja long, en short — "Every Wednesday"는 좁은 명판에서 두 줄)
    const style = t('plannersView.plateWeekdayStyle') === 'short' ? 'short' : 'long';
    const weekday = weekdayName(locale, c.weekday, style);
    if (weekday) cadenceText = t(CADENCE_KEYS[c.every], { weekday });
  }
  const first = items[0];
  const title = typeof def.title === 'object' ? (def.title[locale] || def.title.ko || '') : String(def.title || '');
  return {
    kind: 'series',
    status,
    statusText: status ? t(status === 'ongoing' ? 'plannersView.plateOngoing' : 'plannersView.plateComplete') : '',
    period,
    cadenceText,
    go: first ? { href: `/planners-view/${first.slug}`, text: t('plannersView.plateGo'), label: t('plannersView.plateGoLabel', { title }) } : null,
  };
}
