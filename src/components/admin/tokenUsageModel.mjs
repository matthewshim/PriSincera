/* 「담당별 토큰 사용량」 화면 재료 — 순수 함수만 (WL:FWaIFg7rVyj6XEHHGxyE). 단위 테스트: ci/tokenUsage.test.mjs
   값은 '환산 사용량' — Opus 5.5 의 새 입력 1토큰을 1로 둔 크기. 화면에는 백만 단위로 적는다. */

export const CHART_DAYS = 14;
export const SHARE_DAYS = 7;
export const STALE_MS = 36 * 3600e3;        // 하루 한 번 모으므로 36시간이 넘으면 멈춘 것으로 본다

/* 색은 담당을 따라간다 — 순위가 바뀌어도 같은 담당은 같은 색 */
export const GROUPS = [
  { k: 'pd', label: 'Product Director', roles: ['Product Director'] },
  { k: 'fd', label: 'Full-stack Developer', roles: ['Full-stack Developer'] },
  { k: 'ad', label: 'Application Developer 1·2', roles: ['Application Developer', 'Application Developer 2'] },
  { k: 'etc', label: '그 외', roles: null },
];
export const groupOf = (role) => (GROUPS.find((g) => g.roles && g.roles.includes(role)) || GROUPS[3]).k;

const shift = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const kst = (t) => new Date(new Date(t).getTime() + 9 * 3600e3).toISOString();
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

/** 조회 기간 — 오늘까지 14일(한국 시각) */
export function usageRange(now = new Date()) {
  const to = kst(now).slice(0, 10);
  return { from: shift(to, 1 - CHART_DAYS), to };
}

/** '마지막 집계 12/13 21:35' + 오래됐는지 */
export function lastLabel(at, now = new Date()) {
  if (!at || Number.isNaN(new Date(at).getTime())) return { text: '마지막 집계 없음', stale: false };
  const k = kst(at);
  return { text: `마지막 집계 ${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))} ${k.slice(11, 16)}`, stale: now - new Date(at) > STALE_MS };
}

/**
 * API 응답 → 화면 값. 집계한 날이 없으면 null.
 * 첫 집계 날짜부터 마지막 집계 날짜까지를 잇고, 사이에 빠진 날은 missing 으로 둔다(0 과 다르다).
 */
export function usageView(data, now = new Date()) {
  const got = new Map((data?.days || []).map((d) => [d.date, d.roles]));
  const dates = [...got.keys()].sort();
  if (!dates.length) return null;
  const today = kst(now).slice(0, 10), last = dates.at(-1);
  const days = [];
  for (let d = dates[0]; d <= last; d = shift(d, 1)) {
    const roles = got.get(d), by = Object.fromEntries(GROUPS.map((g) => [g.k, 0]));
    for (const [r, v] of Object.entries(roles || {})) by[groupOf(r)] += v;
    days.push({ date: d, by, total: sum(by), ...(roles ? {} : { missing: true }) });
  }
  const from = shift(last, 1 - SHARE_DAYS), acc = {};
  for (const [d, roles] of got) if (d >= from) for (const [r, v] of Object.entries(roles)) acc[r] = (acc[r] || 0) + v;
  const total = sum(acc);
  const share = Object.entries(acc).filter(([, v]) => v > 0).map(([role, v]) => ({ role, v, group: groupOf(role), pct: (v / total) * 100 }))
    .sort((a, b) => b.v - a.v || a.role.localeCompare(b.role));
  const others = new Set([...got.values()].flatMap((r) => Object.keys(r).filter((k) => r[k] > 0 && groupOf(k) === 'etc' && k !== '기타')));
  const hasOther = [...got.values()].some((r) => r['기타'] > 0);
  return {
    today, last, days, share,
    shareFrom: from < dates[0] ? dates[0] : from,
    etcLabel: `그 외 ${others.size}명${hasOther ? '과 기타' : ''}`,
  };
}

/** 설명 끝에 붙일 말 — 막대 자리에 '–' 로 나온 날이 있을 때만 */
export const missingNote = (days) => (days.some((d) => d.missing) ? ' –는 집계가 없는 날입니다.' : '');

export const pctLabel = (p) => (p > 0 && p < 0.05 ? '<0.1%' : `${p.toFixed(1)}%`);
/** 백만 단위 — 10 미만은 소수 한 자리 */
export const million = (v) => { const m = v / 1e6; return m >= 10 || m === 0 ? String(Math.round(m)) : m < 0.05 ? '<0.1' : m.toFixed(1); };

/** 눈금 — 1·2·5 계열로 3~5칸 */
export function niceScale(max) {
  const raw = Math.max(max, 1e-9) / 4, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((m) => m * p >= raw) * p;
  const n = Math.max(1, Math.ceil(max / step - 1e-9));
  return { step, top: step * n, ticks: Array.from({ length: n + 1 }, (_, i) => Number((i * step).toPrecision(6))) };
}

/** 누적 막대 좌표. W 는 상자의 실제 px 폭 */
export function usageGeometry(days, today, width) {
  const W = Math.max(260, width), H = W < 480 ? 196 : 220, L = 30, R = 4, T = 22, B = 24;
  const iw = W - L - R, ih = H - T - B;
  const scale = niceScale(Math.max(...days.map((d) => d.total)) / 1e6);
  const y = (v) => T + ih - (v / 1e6 / scale.top) * ih;
  const bw = iw / days.length, barw = Math.min(26, bw * 0.6);
  const peak = days.reduce((m, d, i) => (d.total > days[m].total ? i : m), 0), end = days.length - 1;
  const every = Math.max(1, Math.ceil(34 / bw));
  const bars = days.map((d, j) => {
    const cx = L + (j + 0.5) * bw, x = cx - barw / 2;
    const used = GROUPS.filter((g) => d.by[g.k] > 0);
    let acc = 0;
    const parts = used.map((g, i) => {
      const y0 = y(acc) - (i ? 2 : 0); acc += d.by[g.k];
      const y1 = Math.min(y(acc), y0 - 1), r = i === used.length - 1 ? Math.min(4, y0 - y1) : 0;
      return { k: g.k, d: r ? `M${x},${y0} V${y1 + r} q0,-${r} ${r},-${r} H${x + barw - r} q${r},0 ${r},${r} V${y0} Z` : `M${x},${y0} V${y1} H${x + barw} V${y0} Z` };
    });
    return { date: d.date, total: d.total, missing: Boolean(d.missing), x0: L + j * bw, cx, parts, top: y(acc) - 7, isToday: d.date === today, label: d.total && (j === peak || j === end) ? million(d.total) : '', showDate: (end - j) % every === 0 };
  });
  return { W, H, L, R, T, iw, ih, bw, bars, ticks: scale.ticks.map((v) => ({ v, y: y(v * 1e6) })) };
}
