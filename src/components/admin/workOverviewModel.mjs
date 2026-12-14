/* 「작업 현황」 화면 재료 — 순수 함수만 (WL:Vc6Oe6kKm8VnxBIy9tBn). 단위 테스트: ci/workOverview.test.mjs */

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
export const weekday = (iso) => WEEK[new Date(`${iso}T00:00:00Z`).getUTCDay()];
export const nextDay = (iso) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + 86400e3).toISOString().slice(0, 10);
const kst = (t) => new Date(new Date(t).getTime() + 9 * 3600e3).toISOString();

export function dateLabel(now = new Date()) {
  const d = kst(now).slice(0, 10);
  return `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일(${weekday(d)})`;
}

/** 운영 체계 개정 시각 — '오늘 개정 · 21:33' / '12/11 개정 · 21:33'(한국 시각) */
export function revisedLabel(at, now = new Date()) {
  if (!at || Number.isNaN(new Date(at).getTime())) return '개정 시각 없음';
  const k = kst(at);
  const day = k.slice(0, 10) === kst(now).slice(0, 10) ? '오늘' : md(k);
  return `${day} 개정 · ${k.slice(11, 16)}`;
}

/** 점유율 — 0 이 아닌데 반올림해 0% 가 되면 '1% 미만' */
export function percent(n, total) {
  if (!total) return '–';
  const p = Math.round((n / total) * 100);
  return p === 0 && n > 0 ? '<1%' : `${p}%`;
}
