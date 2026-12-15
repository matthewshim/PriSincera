/**
 * Builder's Log 도면철 — 챕터마다 다른 도면 그림과 개정 기록 거름 (WL:DzvPB7qZRBXabUD29WUT)
 *
 * 규칙(디자이너 시안 2026-12-15, 오너 승인 결정 ③):
 *  - 그림의 **종류**는 분야(meta.field)가 정한다 — ui·data·sec·flow·prod·gfx 6종.
 *  - 그림의 **요소 수**는 공개 개정 수가 정한다 — clamp(개정 수 + 2, 3, 7).
 *  - 그림의 **배치**는 챕터 번호가 정한다 — mulberry32(chapterNo × 7919 + 13). 같은 분야라도 장마다 다르다.
 *
 * 순수 함수 하나로 둔다: 지면(BlDrawing.jsx)과 첫 HTML 조각(ci/prerender-articles.mjs)이
 * 같은 `blDrawingSvg(h, chapter)` 를 불러 hydration 때 그림이 바뀌지 않는다.
 * 그림은 장식이라 aria-hidden 이고, 글자는 그림 밖(표제란)에 둔다.
 */

export const BL_FIELDS = ['ui', 'data', 'sec', 'flow', 'prod', 'gfx'];
/** field 가 없거나 모르는 값이면 흐름도로 그린다(PD 12/15). 빌드·시험이 경고 한 줄을 남긴다. */
export const BL_FIELD_FALLBACK = 'flow';

export function fieldOf(chapter) {
  return BL_FIELDS.includes(chapter?.field) ? chapter.field : BL_FIELD_FALLBACK;
}

/* ── 개정 기록 거름 ─────────────────────────────────────────────
 * 공개 메타의 커밋 문구에는 파일 이름·경로를 싣지 않는다(SEC-1215-31). 메타 자체를 고쳤고,
 * 이 거름은 지면의 방어선이다. 일본어는 파일 이름 바로 뒤에 가나가 붙는다(`server.mjsの`) —
 * `\b` 는 그 자리를 단어 경계로 보지 않으므로 "확장자 뒤에 영숫자·_ 가 오지 않음"으로 끊는다.
 * 경로는 앞이 영숫자·`/`·`.` 가 아닌 자리의 `/글자` 다 — `ko/en/ja` 같은 나열은 걸리지 않는다. */
const FILE_RE = /[A-Za-z0-9_-]+\.(?:mjs|cjs|js|jsx|ts|tsx|json|html?|css|md|xml|ya?ml|swift|rules|txt|sh|py|env)(?![A-Za-z0-9_])/i;
const PATH_RE = /(?:^|[^A-Za-z0-9_./-])\/[A-Za-z]/;
/** 누구나 아는 공개 주소라 파일 이름으로 보지 않는 것 */
const PUBLIC_FILES = /\b(?:sitemap\.xml|robots\.txt)(?![A-Za-z0-9_])/gi;

export function hasFileOrPath(text) {
  const s = String(text || '').replace(PUBLIC_FILES, '');
  return FILE_RE.test(s) || PATH_RE.test(s);
}

const msgTexts = (msg) => (msg && typeof msg === 'object' ? Object.values(msg) : [msg]);

/** 어느 언어 문구에든 파일 이름·경로가 있으면 그 줄은 싣지 않는다 */
export function safeCommit(commit) {
  return !!commit && !msgTexts(commit.msg).some(hasFileOrPath);
}

export function publicCommits(chapter) {
  return (chapter?.commits || []).filter(safeCommit);
}

/* ── 배치 난수 ─────────────────────────────────────────────── */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const seedOf = (chapterNo) => Number(chapterNo) * 7919 + 13;
export const elementCount = (revisions) => Math.max(3, Math.min(revisions + 2, 7));

const R = Math.round;

/**
 * 그림을 요소 목록으로 만든다(렌더러와 무관한 순수 데이터).
 * 각 요소는 [태그, 속성] 또는 ['g', 속성, 자식들] 이다. 좌표는 viewBox 0 0 240 100 기준 정수.
 */
export function blDrawing(chapter) {
  const kind = fieldOf(chapter);
  const r = mulberry32(seedOf(chapter.chapterNo));
  const randint = (a, b) => a + Math.floor(r() * (b - a + 1));
  const choice = (arr) => arr[Math.floor(r() * arr.length)];
  const n = elementCount(publicCommits(chapter).length);
  const out = [];
  const line = (x1, y1, x2, y2) => ['line', { x1: R(x1), y1: R(y1), x2: R(x2), y2: R(y2) }];
  const dim = (x1, x2, y) => ['g', { className: 'dim' }, [line(x1, y, x2, y), line(x1, y - 4, x1, y + 4), line(x2, y - 4, x2, y + 4)]];

  if (kind === 'ui') { // 화면 설계 — 와이어프레임 평면도
    const x0 = 36, y0 = 6, w = 168, hgt = 76;
    out.push(['rect', { x: x0, y: y0, width: w, height: hgt, rx: 2 }], line(x0, y0 + 11, x0 + w, y0 + 11));
    const side = choice(['l', 'r', 'none']);
    const sb = side !== 'none' ? 34 : 0;
    if (side === 'l') out.push(line(x0 + sb, y0 + 11, x0 + sb, y0 + hgt));
    if (side === 'r') out.push(line(x0 + w - sb, y0 + 11, x0 + w - sb, y0 + hgt));
    const gx = x0 + (side === 'l' ? sb : 0) + 5;
    const gw = w - sb - 10;
    const rows = n <= 4 ? 1 : 2;
    const per = Math.ceil(n / rows);
    const cw = (gw - (per - 1) * 5) / per;
    const ch = (hgt - 20 - (rows - 1) * 5) / rows - (rows === 1 ? 8 : 0);
    for (let i = 0; i < n; i++) {
      const rr = Math.floor(i / per), cc = i % per;
      out.push(['rect', { x: R(gx + cc * (cw + 5)), y: R(y0 + 16 + rr * (ch + 5)), width: R(cw), height: R(ch), rx: 1 }]);
    }
    out.push(dim(x0, x0 + w, y0 + hgt + 10));
  } else if (kind === 'data') { // 데이터·AI — 회로도
    const pts = Array.from({ length: n }, (_, i) => [R(24 + i * (192 / (n - 1)) + randint(-5, 5)), 14 + randint(0, 60)]);
    for (let i = 0; i < n - 1; i++) {
      const [a, b] = pts[i], [c, d] = pts[i + 1];
      const mx = R((a + c) / 2);
      out.push(['polyline', { points: `${a},${b} ${mx},${b} ${mx},${d} ${c},${d}` }]);
    }
    const j = randint(1, n - 2);
    out.push(['polyline', { points: `${pts[j][0]},${pts[j][1]} ${pts[j][0]},84` }]);
    pts.forEach(([a, b], i) => {
      out.push(['circle', { cx: a, cy: b, r: i === 0 || i === n - 1 ? 6 : 3.5 }]);
      if (i === j) out.push(['circle', { cx: a, cy: b, r: 9 }]);
    });
    out.push(['rect', { x: pts[j][0] - 14, y: 84, width: 28, height: 10, rx: 1 }]);
  } else if (kind === 'sec') { // 보안·서버 — 단면도
    let y = 8;
    const layers = Math.min(n, 5);
    const hz = randint(1, layers - 1);
    for (let i = 0; i < layers; i++) {
      const hh = choice([9, 12, 15]);
      out.push(['rect', { x: 36, y, width: 168, height: hh }]);
      if (i === hz) out.push(['g', { className: 'hatch' }, Array.from({ length: 20 }, (_, q) => line(36 + q * 8, y + hh, 36 + q * 8 + hh, y))]);
      y += hh + 3;
    }
    const sx = choice([70, 120, 170]);
    out.push(['path', { d: `M${sx} 2 L${sx + 24} 9 L${sx + 24} ${y - 12} Q${sx + 24} ${y - 3} ${sx} ${y + 3} Q${sx - 24} ${y - 3} ${sx - 24} ${y - 12} L${sx - 24} 9 Z` }]);
    out.push(dim(36, 204, Math.min(y + 8, 96)));
  } else if (kind === 'prod') { // 제품·성장 — 입면도
    const style = choice(['bars', 'steps']);
    const bw = 170 / n, base = 84;
    if (style === 'bars') {
      for (let i = 0; i < n; i++) {
        const hh = 10 + i * (60 / n) + randint(-4, 4);
        out.push(['rect', { x: R(36 + i * bw), y: R(base - hh), width: R(bw - 6), height: R(hh) }]);
      }
    } else {
      const steps = Array.from({ length: n }, (_, i) => `${R(36 + i * bw)},${R(base - 8 - i * (62 / n))} ${R(36 + (i + 1) * bw)},${R(base - 8 - i * (62 / n))}`).join(' ');
      out.push(['polyline', { points: `36,${base} ${steps} ${R(36 + n * bw)},${base}` }]);
      out.push(['g', { className: 'hatch' }, Array.from({ length: n }, (_, i) => {
        const s = Math.min(bw - 6, 8 + i * (62 / n));
        return line(36 + i * bw + 3, base, 36 + i * bw + 3 + s, base - s);
      })]);
    }
    out.push(line(26, base, 214, base));
    const ex = choice([180, 200, 212]);
    out.push(['path', { d: `M36 ${base - 14} Q${ex - 80} ${base - 26} ${ex} ${base - 76}`, strokeDasharray: '3 4' }]);
    out.push(['circle', { cx: ex, cy: base - 76, r: 3, className: 'dot' }]);
  } else if (kind === 'gfx') { // 그래픽 — 궤도 상세도
    const cx = 120, cy = 48;
    for (let i = 0; i < n - 1; i++) out.push(['ellipse', { cx, cy, rx: 18 + i * 20, ry: 7 + i * 8 }]);
    out.push(['circle', { cx, cy, r: 6 }]);
    for (let i = 0; i < n - 1; i++) {
      const a = r() * 6.28;
      out.push(['circle', { className: 'dot', cx: R(cx + (18 + i * 20) * Math.cos(a)), cy: R(cy + (7 + i * 8) * Math.sin(a)), r: 2.5 }]);
    }
  } else { // 흐름·발행 — 흐름도(지그재그)
    const xs = Array.from({ length: n }, (_, i) => 14 + i * (212 / n));
    const bw = Math.min(34, 212 / n - 10);
    const dz = randint(1, n - 2);
    const ys = xs.map((_, i) => 40 + (i === 0 ? 0 : choice([-16, 0, 16])));
    xs.forEach((x, i) => {
      const yy = ys[i];
      if (i === dz) out.push(['path', { d: `M${R(x + bw / 2)} ${yy - 14} L${R(x + bw)} ${yy} L${R(x + bw / 2)} ${yy + 14} L${R(x)} ${yy} Z` }]);
      else out.push(['rect', { x: R(x), y: yy - 11, width: R(bw), height: 22, rx: 2 }]);
      if (i < n - 1) {
        const x2 = xs[i + 1], y2 = ys[i + 1], mx = R((x + bw + x2) / 2);
        out.push(['polyline', { points: `${R(x + bw + 2)},${yy} ${mx},${yy} ${mx},${y2} ${R(x2 - 3)},${y2}` }]);
      }
    });
    const b = R(xs[dz] + bw / 2), e = R(xs[n - 1] + bw / 2);
    out.push(['polyline', { points: `${b},${ys[dz] + 14} ${b},88 ${e},88 ${e},${ys[n - 1] + 12}`, strokeDasharray: '3 3' }]);
  }

  // 상세 표시(도면의 점선 동그라미 + 지시선) — 위치도 장마다 다르다
  const [qx, qy] = choice([[26, 20], [214, 20], [214, 80], [26, 80]]);
  const left = qx < 120;
  out.push(['circle', { cx: qx, cy: qy, r: 8, strokeDasharray: '2 2' }], line(qx + (left ? 6 : -6), qy, qx + (left ? 18 : -18), qy));
  return { kind, count: n, elements: out };
}

/** 요소 목록 → SVG. `h` 는 React.createElement(지면·조각 공통) */
export function blDrawingSvg(h, chapter, className = 'dw') {
  const toNode = ([tag, attrs, kids], i) => h(tag, { key: i, ...attrs }, ...(kids ? kids.map(toNode) : []));
  return h('svg', { className, viewBox: '0 0 240 100', preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': 'true', focusable: 'false' },
    ...blDrawing(chapter).elements.map(toNode));
}
