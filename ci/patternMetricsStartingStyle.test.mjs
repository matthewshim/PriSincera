import '../pipeline/src/lib/test-net-block.mjs'; // 외부로 나가는 요청 차단 — 이 시험은 임시 파일만 읽는다
/**
 * 측정기 duplicate-selector — @starting-style 블록 제외(WL:pYYeOewMjDdCeg1dSr73, 히어로 도착 동작)
 * @starting-style 은 @media 처럼 같은 셀렉터의 '시작 상태'를 따로 적는 문법이라 중복이 아니다.
 * 빼더라도 진짜 중복(최상위에 같은 셀렉터 두 번)은 그대로 잡혀야 한다 — 실제 측정기(collect)를 임시 폴더에 돌려 잰다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect } from './pattern-metrics.mjs';

const dupOf = (css) => {
  const dir = mkdtempSync(join(tmpdir(), 'pm-ss-'));
  try {
    writeFileSync(join(dir, 'a.css'), css);
    return collect({ root: dir }).metrics['duplicate-selector'];
  } finally { rmSync(dir, { recursive: true, force: true }); }
};

test('@starting-style 안의 같은 셀렉터는 중복으로 세지 않는다(@media 와 같음)', () => {
  assert.equal(dupOf('.a { transition: transform 1s; }\n@starting-style {\n  .a { transform: scale(0.9); }\n}\n'), 0);
  assert.equal(dupOf('.a { color: red; }\n@media (max-width: 768px) {\n  .a { color: blue; }\n}\n'), 0);
});

test('진짜 중복은 그대로 잡는다 — @starting-style 앞뒤·여러 블록 사이에 있어도', () => {
  assert.equal(dupOf('.a { color: red; }\n.a { margin: 0; }\n'), 1);
  assert.equal(dupOf('.a { color: red; }\n@starting-style {\n  .a { opacity: 0; }\n}\n.a { margin: 0; }\n'), 1);   // 블록 뒤의 최상위 중복
  assert.equal(dupOf('@starting-style {\n  .b { opacity: 0; }\n}\n.a { color: red; }\n@media (x) { .a { color: blue; } }\n.a { margin: 0; }\n.b { opacity: 1; }\n'), 1);   // .a 만 중복
  assert.equal(dupOf('.a { color: red; }\n.a { margin: 0; }\n.c { color: red; }\n@starting-style { .c { opacity: 0; } }\n.c { margin: 0; }\n'), 2);
});

/* @container 도 @media 와 같은 조건부 덮어쓰기다(PV 연재 명판, WL:086GXoM1HNEcwKzMsXhT) */
test('@container 안의 같은 셀렉터는 중복으로 세지 않는다 — 최상위 진짜 중복은 그대로', () => {
  assert.equal(dupOf('.a { color: red; }\n@container (min-width: 540px) {\n  .a { color: blue; }\n}\n'), 0);
  assert.equal(dupOf('.a { color: red; }\n@container (min-width: 400px) { .a { margin: 0; } }\n@container (min-width: 540px) { .a { padding: 0; } }\n'), 0);
  assert.equal(dupOf('.a { color: red; }\n@container (min-width: 540px) { .a { color: blue; } }\n.a { margin: 0; }\n'), 1);
});
