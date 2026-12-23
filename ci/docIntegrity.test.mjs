// 문서 기계 신호 0 유지 — WL:RRmsVPSb7M4xNETDOiwy
import '../pipeline/src/lib/test-net-block.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDoc, checkRepo, linkBroken, listDocs, relativeLinks, summary, targetsNoneReason, walkDocs } from './doc-integrity.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const fm = (extra, body = '') => `---\nstatus: active\nlast_updated: 2026-12-23\n${extra}\n---\n# 제목\n${body}`;
const has = (set) => (p) => set.includes(p);

// .git 없는 사본(ISO 관문 사본·Cloud Build Docker)에서는 docs/ 를 직접 걸어 같은 검사를 한다
test('저장소 전체: 없는 대상 경로 0 · 깨진 링크 0 · 빈 대상 0', () => {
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

test('.git 없는 사본: 건너뛰지 않고 docs/ 를 걸어 검사, 심볼릭 링크는 따라가지 않음, --warn 은 exit 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'doc-integrity-'));
  try {
    mkdirSync(join(dir, 'docs/core'), { recursive: true });
    mkdirSync(join(dir, 'outside'));
    writeFileSync(join(dir, 'docs/core/a.md'), fm('target_files_none: 시험', '[깨짐](../../src/gone.js)'));
    writeFileSync(join(dir, 'docs/b.txt'), 'md 아님');
    writeFileSync(join(dir, 'outside/x.md'), fm('target_files_none: 시험', '[밖](../nope.js)'));
    symlinkSync(join(dir, 'outside/x.md'), join(dir, 'docs/link.md'));
    symlinkSync(join(dir, 'outside'), join(dir, 'docs/linkdir'));
    assert.deepEqual(walkDocs(dir), ['docs/core/a.md']);
    const info = {};
    const issues = checkRepo(dir, info);
    assert.equal(info.source, 'walk');
    assert.deepEqual(issues.map((i) => [i.kind, i.doc, i.detail]), [['link', 'docs/core/a.md', '../../src/gone.js']]);
    const script = fileURLToPath(new URL('./doc-integrity.mjs', import.meta.url));
    const out = execFileSync(process.execPath, [script, '--warn'], { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_CEILING_DIRECTORIES: tmpdir() } });
    assert.match(out, /^\[doc-integrity\] WARN — 없는 대상 경로 0건, 깨진 링크 1건, 빈 대상 0건 \(\.git 없음[^\n]*\(prebuild 는 비차단/m);
    assert.doesNotMatch(out, /SKIP/);
    assert.throws(() => execFileSync(process.execPath, [script], { cwd: dir, stdio: 'pipe', env: { ...process.env, GIT_CEILING_DIRECTORIES: tmpdir() } }), (e) => e.status === 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('문서 목록: 걸어 얻은 목록이 git 추적 목록과 같다(.git 있을 때)', () => {
  const info = {};
  const files = listDocs(ROOT, info);
  if (info.source === 'git') assert.deepEqual(walkDocs(ROOT), [...files].sort((a, b) => (a < b ? -1 : 1)));
  assert.ok(files.length > 0);
  assert.ok(files.every((f) => f.startsWith('docs/') && f.endsWith('.md')));
});
