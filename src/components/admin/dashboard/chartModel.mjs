/* 대시보드 차트의 좌표 — 순수 함수만 (WL:5IUR7TskuBK03nnFDefT). 시험: ci/dashboardCharts.test.mjs
 * 값이 null 이면 '없음'(표에는 –)이고 0 과 다르다. */
import { niceScale } from '../tokenUsageModel.mjs';

export const VERTICAL_BELOW = 380;   // 안쪽 폭이 이보다 좁으면 날짜를 세로로 놓는다

const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const weekday = (iso) => WEEK[new Date(`${iso}T00:00:00Z`).getUTCDay()];

/** 정수를 세는 차트의 눈금 — 칸이 1보다 잘게 나뉘지 않는다 */
export function countScale(max) {
  const s = niceScale(Math.max(max, 4));
  return s.step >= 1 ? s : { step: 1, top: 4, ticks: [0, 1, 2, 3, 4] };
}

/** 날짜 글 — 칸이 좁으면 첫 날과 달이 바뀌는 날만 '12/2', 나머지는 '3' */
export function dayLabels(dates, colw) {
  return dates.map((d, i) => (colw >= 34 || i === 0 || d.slice(0, 7) !== dates[i - 1].slice(0, 7) ? md(d) : String(Number(d.slice(8, 10)))));
}

const roundTop = (x, y0, y1, w) => {
  const r = Math.max(0, Math.min(4, y0 - y1, w / 2));
  return `M${x},${y0} V${y1 + r} q0,-${r} ${r},-${r} H${x + w - r} q${r},0 ${r},${r} V${y0} Z`;
};

/** 날마다의 합. 그날 값이 하나도 없으면 null */
export function dayTotals(series, n) {
  return Array.from({ length: n }, (_, i) => {
    const v = series.map((s) => s.values[i]).filter((x) => x !== null && x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  });
}

/**
 * 쌓은 세로 막대. 칸의 폭은 밑에 붙는 숫자표의 칸과 같다(왼쪽 lab 은 이름 자리).
 * 막대 사이는 2px 띄우고, 맨 위 조각만 모서리를 둥글린다.
 */
export function columnGeometry({ series, n, width, lab, height, scale }) {
  const T = 16, B = 2, ih = height - T - B, colw = (width - lab) / n, barw = Math.min(28, colw * 0.56);
  const y = (v) => T + ih - (v / scale.top) * ih;
  const cols = Array.from({ length: n }, (_, i) => {
    const x0 = lab + i * colw, x = x0 + (colw - barw) / 2;
    const used = series.filter((s) => s.values[i] > 0);
    let acc = 0;
    const parts = used.map((s, k) => {
      const y0 = y(acc) - (k ? 2 : 0);
      acc += s.values[i];
      const y1 = Math.min(y(acc), y0 - 1);
      return { k: s.k, d: k === used.length - 1 ? roundTop(x, y0, y1, barw) : `M${x},${y0} V${y1} H${x + barw} V${y0} Z` };
    });
    return { x0, cx: x0 + colw / 2, parts };
  });
  return { width, height, colw, top: T, base: y(0), cols, ticks: scale.ticks.map((v) => ({ v, y: y(v) })) };
}

/** 누운 막대 한 줄의 조각 [{k,x,w}] — 가장 긴 날이 칸을 채운다 */
export function rowParts(series, i, max, width) {
  const used = series.filter((s) => s.values[i] > 0);
  const room = Math.max(0, width - 2 * Math.max(0, series.length - 1));
  let x = 0;
  return used.map((s) => {
    const w = Math.max(2, (s.values[i] / Math.max(1e-9, max)) * room), at = x;
    x += w + 2;
    return { k: s.k, x: at, w };
  });
}

/** 30일 흐름 — 선과 면, 최고값과 마지막 값의 글 자리 */
export function trendGeometry(points, width, height) {
  const pts = (points || []).filter((p) => Number.isFinite(p.value));
  if (pts.length < 2 || !width) return null;
  const L = 4, R = 4, T = 22, B = 18, iw = width - L - R, ih = height - T - B;
  const max = Math.max(1, ...pts.map((p) => p.value)), last = pts.length - 1;
  const x = (i) => L + (i / last) * iw, y = (v) => T + ih - (v / max) * ih;
  const at = pts.map((p, i) => [x(i), y(p.value)]);
  const line = at.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('');
  const pi = pts.reduce((m, p, i) => (p.value >= pts[m].value ? i : m), 0);
  /* 마지막 값의 글은 그 글이 덮는 구간(오른쪽 48px)의 선보다 위에 적는다. 최고값 글과 겹치거나 위에 자리가 없으면 선 아래 */
  const near = at.filter(([a]) => a >= width - 48).map(([, b]) => b);
  const over = Math.min(...near) - 8, under = Math.max(...near) + 18;
  const hits = at[pi][0] > width - 130 && Math.abs(over - (at[pi][1] - 8)) < 14;
  const labelY = over >= 10 && !hits ? over : under;
  const side = (a) => (a < 48 ? 'start' : a > width - 48 ? 'end' : 'middle');
  return {
    base: T + ih, line, area: `${line}L${x(last).toFixed(1)} ${T + ih}L${x(0).toFixed(1)} ${T + ih}Z`,
    peak: { x: at[pi][0], y: at[pi][1], anchor: side(at[pi][0]), value: pts[pi].value },
    end: pi === last ? null : { x: at[last][0], y: at[last][1], value: pts[last].value, labelY },
    from: pts[0].date,
  };
}
