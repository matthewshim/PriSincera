/**
 * Planner's View 책 표지 — 순수 규칙 (WL:vJXFqbzb7UxgoN04rXvg, 디자인 규칙 §1-3-1 '예외 — 표지 그림' v7.25)
 *
 * 표지 바탕은 화면 요소의 색이 아니라 그림이다. 연재마다 색 계열(oklch 색상각) 하나,
 * 편이 뒤로 갈수록 한 단계씩 어둡게(L). 표지 위 글자는 크림색(제목·날짜)과 금색(편 번호)만 쓰고
 * 대비 4.5:1 이상을 지킨다 — ci/pvCover.test.mjs 가 모든 연재·8편까지 잰다.
 * 상태(성공·주의·위험)를 알리는 데 쓰지 않는다. 링크·NEW·포커스·연재 제목은 이 예외 밖이다.
 *
 * 값의 출처: 디자이너 시안 생성기(color_v2.py)와 같은 식·같은 값. 바꾸면 시험이 대비를 다시 잰다.
 */

/** 연재 id → 색상각. 새 연재는 SPARE_HUES 에서 plannersViewSeries.json 순서대로 받는다. */
export const SERIES_HUE = { 'learning-again': 158, 'endless-launch': 18, 'cheap-execution': 262 };
export const SPARE_HUES = [55, 205, 320];
const CHROMA = 0.05;

/** 편 번호 → 밝기. 1편이 가장 밝고 한 편마다 0.022씩, 0.22 아래로는 내려가지 않는다. */
export const coverLightness = (part) => Math.max(0.22, 0.335 - 0.022 * (Math.max(1, part) - 1));

/** oklch → sRGB 0~255 (CSS Color 4 의 식) */
export function oklchToRgb(L, C, H) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const enc = (x) => (x > 0.0031308 ? 1.055 * x ** (1 / 2.4) - 0.055 : 12.92 * x);
  return lin.map((x) => Math.round(Math.max(0, Math.min(1, enc(x))) * 255));
}

const hex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;

/** 연재 목록(plannersViewSeries.json 순서) → { 연재 id: 색상각 } */
export function hueTable(seriesIds) {
  const out = {};
  let spare = 0;
  for (const id of seriesIds) {
    if (SERIES_HUE[id] !== undefined) out[id] = SERIES_HUE[id];
    else out[id] = SPARE_HUES[spare++ % SPARE_HUES.length];
  }
  return out;
}

/** 표지 바탕색(#RRGGBB). 연재가 없는 글은 첫 예비 계열을 쓴다. */
export const coverColor = (hue, part) => hex(oklchToRgb(coverLightness(part), CHROMA, hue ?? SPARE_HUES[0]));

/** 책 높이(px) — 읽는 시간이 길수록 조금 높다(5분 226px ~ 10분 256px) */
export const bookHeight = (readMinutes) => 220 + (Math.max(5, Math.min(10, Number(readMinutes) || 5)) - 4) * 6;
