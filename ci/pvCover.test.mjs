// Planner's View 책 표지 색 — 대비와 규칙 (WL:vJXFqbzb7UxgoN04rXvg, 디자인 규칙 §1-3-1 '예외 — 표지 그림')
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
