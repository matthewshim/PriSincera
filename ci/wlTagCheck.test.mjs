// main 머지 커밋 WL 태그 경고 — 순수 함수 + 임시 git 저장소에서 실제 pre-push 훅까지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, mkdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WL_RE, mainPushes, missingWl, warnText } from './wl-tag-check.mjs';

const Z = '0'.repeat(40); const A = 'a'.repeat(40); const B = 'b'.repeat(40);

test('WL 정규식 — 20자 id 만, 앞뒤 경계', () => {
  assert.ok(WL_RE.test('merge: x (feat/x)\n\nWL:h2J4OTWkdqPR2pVUCRJh'));
  assert.ok(WL_RE.test('WL:h2J4OTWkdqPR2pVUCRJh · WL:UVx4ETfkBUIWrr3nCs3y'));
  assert.ok(!WL_RE.test('WL:<id>'));
  assert.ok(!WL_RE.test('WL:short'));
  assert.ok(!WL_RE.test('WL:h2J4OTWkdqPR2pVUCRJhX')); // 21자
  assert.ok(!WL_RE.test('XWL:h2J4OTWkdqPR2pVUCRJh'));
});

test('push 범위 — main 만, 삭제 push 제외, 새 원격은 base 없음', () => {
  const s = [`refs/heads/main ${A} refs/heads/main ${B}`, `refs/heads/feat ${A} refs/heads/feat ${Z}`,
    `(delete) ${Z} refs/heads/main ${B}`, `refs/heads/main ${A} refs/heads/main ${Z}`, ''].join('\n');
  assert.deepEqual(mainPushes(s), [{ local: A, remote: B }, { local: A, remote: '' }]);
  assert.deepEqual(mainPushes(''), []);
});

test('머지 커밋만 본다 — 일반 커밋은 WL 없어도 경고 없음', () => {
  const c = [
    { sha: A, parents: ['1', '2'], msg: 'merge: a (feat/a)\n\nWL:h2J4OTWkdqPR2pVUCRJh' },
    { sha: B, parents: ['1', '2'], msg: 'merge: b (feat/b)' },
    { sha: 'c'.repeat(40), parents: ['1'], msg: 'fix: 일반 커밋' },
  ];
  assert.deepEqual(missingWl(c).map((x) => x.sha), [B]);
  assert.match(warnText(missingWl(c)), /머지 커밋 1건.*push 는 막지 않습니다[\s\S]*bbbbbbb {2}merge: b/);
  assert.equal(warnText([]), '');
});

// 훅 3단계(merge-gate 형식 검사)가 붙은 뒤: wl-tag-check 는 여전히 경고만 하고, 차단은 merge-gate 가 한다.
test('실제 pre-push 훅 — wl-tag 경고는 stderr, 형식이 맞는 머지는 통과, WL 없는 머지는 merge-gate 가 차단', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const dir = mkdtempSync(join(tmpdir(), 'wltag-'));
  try {
    const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).trim();
    mkdirSync(join(dir, 'ci')); mkdirSync(join(dir, '.githooks')); mkdirSync(join(dir, 'src/data'), { recursive: true });
    for (const f of ['ci/wl-tag-check.mjs', 'ci/merge-gate.mjs', 'ci/secret-scan.mjs', 'src/data/secretPatterns.mjs', 'ci/doc-integrity.mjs', 'ci/doc-staleness.mjs', '.githooks/pre-push']) {
      copyFileSync(join(root, f), join(dir, f));
    }
    chmodSync(join(dir, '.githooks/pre-push'), 0o755);
    g('init', '-q', '-b', 'main');
    writeFileSync(join(dir, 'a.txt'), '1'); g('add', 'a.txt'); g('commit', '-q', '-m', 'init');
    const base = g('rev-parse', 'HEAD');
    // 게이트 설정은 첫 머지 브랜치에서 들어온다(기준 = init)
    writeFileSync(join(dir, 'ci/merge-gate.config.json'), JSON.stringify({ project: 'prisincera', cutover: base, rangeMax: 300, rollbackLookback: 20 }));
    writeFileSync(join(dir, 'ci/merge-gate-exceptions.json'), '[]');
    const merge = (br, msgOf) => {
      g('switch', '-q', '-c', br); writeFileSync(join(dir, `${br}.txt`), br); g('add', `${br}.txt`, 'ci/merge-gate.config.json', 'ci/merge-gate-exceptions.json'); g('commit', '-q', '-m', br);
      const tip = g('rev-parse', 'HEAD'); const msg = msgOf(tip);
      g('switch', '-q', 'main'); g('merge', '-q', '--no-ff', '-m', msg, br); return g('rev-parse', 'HEAD');
    };
    const run = (local, remote) => spawnSync(join(dir, '.githooks/pre-push'), ['origin', 'x'], {
      cwd: dir, encoding: 'utf8', input: `refs/heads/main ${local} refs/heads/main ${remote}\n`,
    });
    const tagged = merge('ok', (tip) => `merge: ok (ok)\n\nWL:h2J4OTWkdqPR2pVUCRJh · 보안: 통과 SEC-1210-13 @${tip.slice(0, 7)}`);
    const r1 = run(tagged, base);
    assert.equal(r1.status, 0, r1.stderr); assert.doesNotMatch(r1.stderr, /wl-tag-check/); assert.match(r1.stderr, /형식 통과\(서버 확인 전\)/);
    const bare = merge('bare', () => 'merge: bare (bare)');
    const r2 = run(bare, base);
    assert.equal(r2.status, 1, r2.stderr);
    assert.match(r2.stderr, /\[merge-gate\] 차단 · [0-9a-f]{7} · no_wl/);
    assert.match(r2.stderr, /\[wl-tag-check\] 경고: main 머지 커밋 1건/);
    assert.match(r2.stderr, /merge: bare \(bare\)/);
    // main 이 아닌 브랜치 push 는 보지 않는다
    const r3 = spawnSync(join(dir, '.githooks/pre-push'), ['origin', 'x'], { cwd: dir, encoding: 'utf8', input: `refs/heads/bare ${bare} refs/heads/bare ${base}\n` });
    assert.equal(r3.status, 0); assert.doesNotMatch(r3.stderr, /wl-tag-check/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
