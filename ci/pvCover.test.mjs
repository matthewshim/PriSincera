// Planner's View 책 표지 색 — 대비와 규칙 (WL:vJXFqbzb7UxgoN04rXvg, 디자인 규칙 §1-3-1 '예외 — 표지 그림')
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SERIES_HUE, SPARE_HUES, hueTable, coverColor, coverLightness, oklchToRgb, bookHeight } from '../src/data/pvCover.mjs';

const series = JSON.parse(readFileSync(new URL('../src/data/plannersViewSeries.json', import.meta.url)));
const root = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/pages/PlannersView.css', import.meta.url), 'utf8');

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mixWhite = (c, t) => c.map((v) => Math.round(v * (1 - t) + 255 * t));
const cssVar = (name) => { const m = css.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})`)); assert.ok(m, `${name} 가 PlannersView.css 에 없다`); return rgb(m[1]); };

test('표지 글자 대비 — 모든 연재 계열과 예비 계열, 8편까지 4.5:1 이상', () => {
  const cream = cssVar('--pv-cream'); const cream2 = cssVar('--pv-cream-2'); const gold = rgb(root.match(/--color-gold:\s*(#[0-9A-Fa-f]{6})/)[1]);
  const hues = [...Object.values(SERIES_HUE), ...SPARE_HUES];
  let worst = 99;
  for (const h of hues) for (let p = 1; p <= 8; p++) {
    const bg = rgb(coverColor(h, p));
    const top = mixWhite(bg, 0.08); // 표지 위쪽 광택이 가장 밝은 지점
    for (const [fg, on] of [[cream, top], [cream2, top], [gold, top]]) worst = Math.min(worst, ratio(fg, on));
  }
  assert.ok(worst >= 4.5, `최저 대비 ${worst.toFixed(2)}`);
});

test('편이 뒤로 갈수록 어두워지고, 바닥에서 멈춘다', () => {
  for (let p = 1; p < 8; p++) assert.ok(coverLightness(p + 1) <= coverLightness(p));
  assert.equal(coverLightness(40), 0.22);
  assert.equal(coverLightness(0), coverLightness(1));
});

test('색 값은 디자이너 시안과 같다(숲 초록·버건디·남색 1편)', () => {
  assert.equal(coverColor(158, 1), '#1E3E2D');
  assert.equal(coverColor(18, 1), '#4D2C2D');
  assert.equal(coverColor(262, 1), '#283751');
  assert.deepEqual(oklchToRgb(0.335, 0.05, 262), [40, 55, 81]);
});

test('연재마다 색 계열이 겹치지 않는다 — 지금 연재와 예비 계열을 합쳐서', () => {
  const t = hueTable([...series.map((s) => s.id), 'new-a', 'new-b', 'new-c']);
  assert.equal(new Set(Object.values(t)).size, Object.keys(t).length);
  for (const s of series) assert.notEqual(t[s.id], undefined, `${s.id} 의 색 계열이 없다`);
});

test('책 높이는 읽는 시간 5~10분 사이에서만 바뀐다', () => {
  assert.equal(bookHeight(3), bookHeight(5));
  assert.equal(bookHeight(5), 226);
  assert.equal(bookHeight(10), 256);
  assert.equal(bookHeight(30), 256);
  assert.equal(bookHeight(undefined), 226);
});

// 표지 문양 — 실제 컴포넌트를 그려 도형 수를 센다 (기본 문양: 디자인 규칙 §1-3-1 v7.26, WL:ZhR4JZEay8Ag3Y3yVLI4)
// PvCover.jsx 와 그 데이터만 묶고(react 는 묶지 않는다), JSX 는 시험이 넘기는 createElement 로 만든다
async function loadGlyph() {
  const { build } = await import('esbuild');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const out = await build({
    entryPoints: [fileURLToPath(new URL('../src/components/plannersView/PvCover.jsx', import.meta.url))],
    bundle: true, platform: 'neutral', format: 'esm', write: false, logLevel: 'silent',
    jsx: 'transform', jsxFactory: 'globalThis.__pvH',
  });
  globalThis.__pvH = createElement;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  return (seriesId, part) => renderToStaticMarkup(createElement(mod.PvGlyph, { seriesId, part }));
}
const count = (svg, tag) => (svg.match(new RegExp(`<${tag}[ />]`, 'g')) || []).length;

test('기본 문양 — 문양을 정하지 않은 연재는 편 수를 센다(1·5·8편 → 세로 1·4·7줄 + 사선 0·1·1, 가운데 정렬)', async () => {
  const glyph = await loadGlyph();
  const lines = (svg) => [...svg.matchAll(/<line x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)"/g)];
  for (const [part, cols, tally] of [[1, 1, 0], [5, 4, 1], [8, 7, 1]]) {
    const ls = lines(glyph('series-not-defined', part));
    assert.equal(ls.filter((m) => m[1] === m[2]).length, cols, `${part}편 세로줄 수`);
    assert.equal(ls.filter((m) => m[1] !== m[2]).length, tally, `${part}편 사선 수`);
    assert.equal(count(glyph('series-not-defined', part), 'circle') + count(glyph('series-not-defined', part), 'path'), 0);
  }
  assert.doesNotMatch(glyph('__standalone', 1), /<(line|circle|path)[ />]/, '연재 없는 단독 글은 도형 0개');
  const xs = (svg) => [...svg.matchAll(/x[12]="([\d.]+)"/g)].map((m) => +m[1]);
  const one = xs(glyph('series-not-defined', 1));
  assert.deepEqual(one, [75, 75], '1편은 한가운데 세로 한 줄');
  const all = xs(glyph('series-not-defined', 8));
  assert.ok(Math.min(...all) >= 0 && Math.max(...all) <= 150, '그림 틀(0~150) 안');
});

test('기존 세 연재의 문양은 그대로', async () => {
  const glyph = await loadGlyph();
  for (const p of [1, 3, 5, 8]) {
    const n = Math.min(p, 8);
    const ce = glyph('cheap-execution', p); assert.equal(count(ce, 'circle'), n); assert.equal(count(ce, 'line'), 0);
    const el = glyph('endless-launch', p); assert.equal(count(el, 'path'), n); assert.equal(count(el, 'circle'), 1); assert.equal(count(el, 'line'), 0);
    const la = glyph('learning-again', p); assert.equal(count(la, 'circle'), Math.min(n, 5)); assert.equal(count(la, 'line'), 0);
  }
  assert.match(glyph('cheap-execution', 2), /<circle cx="75" cy="42" r="7"><\/circle><circle cx="75" cy="42" r="15"><\/circle>/);
});
