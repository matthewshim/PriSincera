/**
 * 어드민 읽는 화면 목차 — 화면과 떨어진 계산만 모은다(ReadToc.jsx 가 쓴다, ci/readToc.test.mjs 가 잰다).
 * 사양: 디자이너 보고서 「어드민 읽는 화면 옆 목차 시안」 6장(WL:FJ3oejE9jOGjYmNpkgsc, 오너 승인 12/15).
 */

/** 옆 목차가 서는 최소 창 폭. 본문 틀(창 − 메뉴 240 − 여백 64)에서 1,096 칸을 뺀 한쪽 여백이 232(= 간격 32 + 최소 폭 200) 이상인 폭. */
export const SIDE_MIN = 1864;
export const SIDE_QUERY = `(min-width: ${SIDE_MIN}px)`;
export const GAP = 32;
export const W_MIN = 200;
export const W_MAX = 240;
export const STICK = 24;   // 머리줄 아래 붙는 간격
export const BAR_H = 40;   // 좁은 화면 목차 막대 높이
export const MIN_H2 = 3;   // 큰 제목이 이보다 적으면 목차를 두지 않는다

/** 한쪽 여백 → 옆 목차 폭(여백 − 간격, 200~240). */
export function railWidth(gutter) {
  return Math.max(W_MIN, Math.min(W_MAX, Math.floor(gutter - GAP)));
}

/**
 * 제목 목록 → 목차 항목. 작은 제목(lv 3)은 앞선 큰 제목의 번호를 parent 로 갖는다.
 * 첫 큰 제목보다 앞선 작은 제목은 parent -1(늘 접힌다). 큰 제목이 MIN_H2 보다 적으면 빈 배열.
 */
export function tocItems(heads) {
  const list = Array.isArray(heads) ? heads.filter((h) => h && (h.lv === 2 || h.lv === 3) && typeof h.text === 'string' && h.text) : [];
  if (list.filter((h) => h.lv === 2).length < MIN_H2) return [];
  let parent = -1;
  return list.map((h, i) => {
    if (h.lv === 2) { parent = i; return { lv: 2, text: h.text, parent: -1 }; }
    return { lv: 3, text: h.text, parent };
  });
}

/** 현재 위치를 가늠하는 선(창 기준 y): 창 위쪽 25%, 단 머리줄 아래 최소 96(붙는 간격 24 + 72). 막대가 있으면 막대 높이만큼 더 내린다. */
export function spyLine(headerH, viewH, bar) {
  const base = headerH + STICK + (bar ? BAR_H : 0);
  return Math.max(base + 72, headerH + Math.round((viewH - headerH) * 0.25));
}

/**
 * 현재 항목 번호. tops = 각 제목의 창 기준 y(문서 순서).
 * 선을 지난 마지막 제목, 끝까지 내렸으면 화면에 보이는 마지막 제목(창 아래 40 안쪽).
 */
export function currentIndex(tops, line, atEnd, viewH) {
  let cur = 0;
  tops.forEach((t, i) => { if (t <= line) cur = i; });
  if (atEnd) tops.forEach((t, i) => { if (t < viewH - 40 && i > cur) cur = i; });
  return cur;
}

/** 지금 보여 줄 항목인가 — 큰 제목은 늘, 작은 제목은 그 큰 제목이 지금 읽는 절일 때만. */
export function visibleItem(items, i, cur) {
  const it = items[i];
  if (!it) return false;
  if (it.lv === 2) return true;
  const c = items[cur];
  const top = c ? (c.lv === 2 ? cur : c.parent) : -1;
  return it.parent !== -1 && it.parent === top;
}

/**
 * 목차로 옮긴 뒤 고정을 풀지 판단한다. 문서 본문이 iframe 이면 그 안의 휠·터치·키는 부모 창으로 오지 않는다
 * (iframe 에는 아무것도 달지 않는다). 그래서 신호 대신 스크롤 자체로 판단한다:
 * 목표 위치에 닿거나 이동이 끝나면(scrollend) 그 자리를 기억하고, 그 뒤 2px 넘게 움직이면 사용자가 굴린 것이다.
 * trip = { target, rest } — rest 가 null 이면 아직 이동 중. 반환: { trip, unlock }.
 */
export function lockStep(trip, y, ended) {
  if (!trip) return { trip: null, unlock: false };
  if (trip.rest == null) {
    if (ended || Math.abs(y - trip.target) <= 1) return { trip: { target: trip.target, rest: y }, unlock: false };
    return { trip, unlock: false };
  }
  return Math.abs(y - trip.rest) > 2 ? { trip: null, unlock: true } : { trip, unlock: false };
}

/** 제목 글자 정리 — 공백을 한 칸으로. 상태 꼬리표 제거는 DOM 쪽(ReadToc.jsx)에서 한다. */
export function cleanText(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}
