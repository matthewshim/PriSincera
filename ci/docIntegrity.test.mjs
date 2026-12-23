// 문서 기계 신호 0 유지 — WL:RRmsVPSb7M4xNETDOiwy
import '../pipeline/src/lib/test-net-block.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDoc, checkRepo, linkBroken, relativeLinks, summary, targetsNoneReason } from './doc-integrity.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const fm = (extra, body = '') => `---\nstatus: active\nlast_updated: 2026-12-23\n${extra}\n---\n# 제목\n${body}`;
const has = (set) => (p) => set.includes(p);

// .git 없는 사본(ISO 관문 사본 등)에서는 git ls-files 를 못 쓰므로 건너뛴다 — ISO SEC-1223-24 권고
const NO_GIT = !existsSync(join(ROOT, '.git')) && '.git 없는 사본 — 저장소 전체 검사는 건너뜀';
test('저장소 전체: 없는 대상 경로 0 · 깨진 링크 0 · 빈 대상 0', { skip: NO_GIT }, () => {
  const issues = checkRepo(ROOT);
  assert.deepEqual(issues, [], summary(issues) + '\n' + issues.map((i) => `${i.kind} ${i.doc} ${i.detail}`).join('\n'));
});

test('빈 대상: 사유 있는 target_files_none 만 인정, 빈 칸·자리표시·함께 쓰기는 위반', () => {
  const ok = checkDoc('docs/a.md', fm('target_files_none: 작업 목록이라 코드 없음'), has([]));
  assert.deepEqual(ok, []);
  for (const v of ['target_files_none:', 'target_files_none:   ', 'target_files_none: -', 'target_files_none: ""', 'target_files_none: none', 'target_files: []']) {
    const r = checkDoc('docs/a.md', fm(v), has([]));
    assert.equal(r.length, 1, v);
    assert.equal(r[0].kind, 'empty', v);
  }
  const both = checkDoc('docs/a.md', fm('target_files:\n  - src/a.js\ntarget_files_none: 사유'), has(['src/a.js']));
  assert.deepEqual(both.map((i) => i.kind), ['empty']);
  assert.equal(targetsNoneReason(fm('target_files_none: "  사유 "')), '사유');
});

test('없는 대상 경로: 없는 파일만, 글롭은 건너뜀, archived 문서는 보지 않음', () => {
  const r = checkDoc('docs/a.md', fm('target_files:\n  - src/a.js\n  - src/gone.js\n  - src/**/*.css'), has(['src/a.js']));
  assert.deepEqual(r.map((i) => [i.kind, i.detail]), [['missing', 'src/gone.js']]);
  assert.deepEqual(checkDoc('docs/a.md', fm('target_files:\n  - src/gone.js').replace('status: active', 'status: archived'), has([])), []);
});

test('링크: 상대 경로만, 코드 안은 무시, file:/// 와 절대 경로는 깨진 것, 앵커·쿼리는 떼고 본다', () => {
  const body = [
    '[ok](../src/a.js#L3)', '[gone](../src/gone.js)', '[web](https://x.y)', '[mail](mailto:a@b.c)', '[anchor](#top)',
    '`[code](../nope.js)`', '```\n[block](../nope.js)\n```', '[win](file:///d:/x/a.js)', '[abs](/src/a.js)', '[t](../src/a.js "제목")',
    '[enc](../src/%ED%95%9C.md)',
  ].join('\n');
  assert.deepEqual(relativeLinks(fm('target_files_none: x', body)), ['../src/a.js#L3', '../src/gone.js', 'file:///d:/x/a.js', '/src/a.js', '../src/a.js', '../src/%ED%95%9C.md']);
  const r = checkDoc('docs/a.md', fm('target_files_none: x', body), has(['src/a.js', 'src/한.md']));
  assert.deepEqual(r.map((i) => i.detail), ['../src/gone.js', 'file:///d:/x/a.js', '/src/a.js']);
  assert.equal(linkBroken('docs/a.md', '../src/%E0%A4%A.md', () => true), true);   // 잘못된 인코딩
});

test('연결: prebuild 는 --warn(비차단), pre-commit·pre-push 는 차단', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.scripts.prebuild, /node ci\/doc-integrity\.mjs --warn(?:$| &&)/);
  const pc = readFileSync(new URL('../.githooks/pre-commit', import.meta.url), 'utf8');
  assert.match(pc, /secret-scan\.mjs" --staged \|\| exit \$\?[\s\S]*exec node .*\/ci\/doc-integrity\.mjs"\n/);
  const pp = readFileSync(new URL('../.githooks/pre-push', import.meta.url), 'utf8');
  assert.match(pp, /merge-gate\.mjs" --push \|\| exit \$\?[\s\S]*node "\$dir\/doc-integrity\.mjs" \|\| exit \$\?\nexit 0/);
});
