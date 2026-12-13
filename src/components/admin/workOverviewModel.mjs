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

const topRound = (x, y0, y1, w) => {
  const r = Math.min(4, y0 - y1, w / 2);
  return `M${x},${y0} V${y1 + r} q0,-${r} ${r},-${r} H${x + w - r} q${r},0 ${r},${r} V${y0} Z`;
};

/** 날짜별 막대의 좌표 — 완료(아래) 위에 남은 일을 2px 띄워 얹는다. W 는 상자의 실제 px 폭. */
export function chartGeometry(days, today, width) {
  const W = Math.max(260, width), narrow = W < 480;
  const H = narrow ? 212 : 244, L = 26, R = 4, T = 34, B = 36;
  const iw = W - L - R, ih = H - T - B;
  const max = Math.max(4, ...days.map((d) => d.done + d.left));
  const step = max <= 10 ? 2 : max <= 20 ? 5 : max <= 50 ? 10 : max <= 100 ? 20 : 50;
  const ymax = Math.ceil(max / step) * step;
  const y = (v) => T + ih - (v / ymax) * ih;
  const bw = iw / days.length, barw = Math.min(26, bw * 0.6);
  const at = days.findIndex((d) => d.date === today);
  const every = Math.max(1, Math.ceil(34 / bw));   // 좁으면 하루 걸러 적되 오늘은 늘 적는다
  const bars = days.map((d, j) => {
    const x0 = L + j * bw, cx = x0 + bw / 2, x = cx - barw / 2;
    const sum = d.done + d.left;
    const gap = d.done && d.left ? 2 : 0;
    return {
      ...d, x0, cx, isToday: j === at,
      donePath: d.done ? (d.left ? `M${x},${y(0)} V${y(d.done)} H${x + barw} V${y(0)} Z` : topRound(x, y(0), y(d.done), barw)) : '',
      leftPath: d.left ? topRound(x, y(d.done) - gap, Math.min(y(sum), y(d.done) - gap - 1), barw) : '',
      /* 막대가 좁으면 '12+1' 이 옆 숫자와 붙는다 — 오늘만 나눠 적고 나머지는 합계(나눈 값은 title 에) */
      label: d.before ? (bw < 36 ? '' : '기록 전') : d.done && d.left && (bw >= 28 || j === at) ? `${d.done}+${d.left}` : sum ? String(sum) : '',
      beforeLines: Boolean(d.before && bw < 36),   // 좁으면 '기록 / 전' 두 줄
      labelY: y(sum) - 7,
      showDate: (j - Math.max(0, at)) % every === 0,
    };
  });
  return { W, H, L, R, T, iw, ih, bw, y, bars, ticks: Array.from({ length: ymax / step + 1 }, (_, i) => i * step) };
}
