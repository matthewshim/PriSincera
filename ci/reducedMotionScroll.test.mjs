// 움직임 줄이기 설정에서 스크롤이 미끄러지지 않는다(WL:mV9sJltMt4uqzuQTVUX7)
// ① 전역 html smooth 에 줄임 설정 예외가 있다 ② 코드에서 'smooth' 를 고정으로 넘기는 곳이 없다(줄임 설정 분기 안에서만)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync('src/styles/index.css', 'utf8');

/** 줄임 설정 블록 안에 html scroll-behavior: auto 가 있는가 */
export function hasReduceScrollException(src) {
  const re = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/g;
  for (const m of src.matchAll(re)) if (/html\s*\{[^}]*scroll-behavior:\s*auto/.test(m[1])) return true;
  return false;
}

/** behavior: 'smooth' 를 분기 없이 고정으로 넘기는 줄 */
export function fixedSmooth(files) {
  const out = [];
  for (const [p, s] of Object.entries(files)) {
    s.split('\n').forEach((line, i) => {
      if (/behavior:\s*['"]smooth['"]/.test(line) && !/\?\s*['"](?:auto|instant)['"]\s*:\s*['"]smooth['"]/.test(line)) out.push(`${p}:${i + 1}`);
    });
  }
  return out;
}

function walk(dir, acc = {}) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.(jsx?|mjs)$/.test(n)) acc[p] = readFileSync(p, 'utf8');
  }
  return acc;
}

test('① 전역 부드러운 스크롤에 줄임 설정 예외가 있다', () => {
  assert.match(css, /html\s*\{[^}]*scroll-behavior:\s*smooth/);
  assert.ok(hasReduceScrollException(css));
});

test('② 코드에서 smooth 를 고정으로 넘기지 않는다', () => {
  assert.deepEqual(fixedSmooth(walk('src')), []);
});

test('③ 일부러 어긴 입력 — 예외 없는 css·고정 smooth 를 잡는다', () => {
  assert.equal(hasReduceScrollException('html { scroll-behavior: smooth; }\n@media (prefers-reduced-motion: reduce) {\n  * { animation: none; }\n}'), false);
  assert.deepEqual(fixedSmooth({ 'a.jsx': "el.scrollIntoView({ behavior: 'smooth' });" }), ['a.jsx:1']);
  assert.deepEqual(fixedSmooth({ 'b.jsx': "window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });" }), []);
});
