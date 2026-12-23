// 머지 게이트 clone 스크립트 (WL:sV1JSoMIvnmcIYAlGW96, 설계 v2 §4·§5, 관문 A SEC-1223-14)
// 가짜 git·node 를 PATH 앞에 두고 무엇을 어떤 환경으로 부르는지 기록한다. 네트워크·실제 clone 없음. 토큰은 지어낸 짧은 값.
import '../pipeline/src/lib/test-net-block.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

const SCRIPT = new URL('./merge-gate-clone.sh', import.meta.url).pathname;
const TOKEN = 'tok-fake-1';   // 지어낸 값
const SHA = 'a'.repeat(40);
const header = (t) => `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${t}`).toString('base64')}`;

function rig({ gitAccepts = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mgc-'));
  const bin = path.join(dir, 'bin'); fs.mkdirSync(bin);
  // 가짜 git: 인자와 환경을 기록. gitAccepts 가 있으면 그 헤더가 아닐 때 인증 실패처럼 128
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/bash
printf '%s\\n' "$@" > "${dir}/git.args"; env > "${dir}/git.env"
${gitAccepts ? `[ "$GIT_CONFIG_VALUE_1" = ${JSON.stringify(gitAccepts)} ] || { echo "fatal: Authentication failed" >&2; exit 128; }` : ''}
exit 0
`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'node'), `#!/bin/bash
printf '%s\\n' "$@" > "${dir}/node.args"; env > "${dir}/node.env"; exit 0
`, { mode: 0o755 });
  const run = (env) => spawnSync('/bin/bash', [SCRIPT, SHA], {
    encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin`, HOME: dir, ...env },
  });
  const read = (f) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : null);
  const envOf = (f) => Object.fromEntries((read(f) || '').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  return { dir, run, read, envOf, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('토큰이 없거나 비면 헤더를 만들기 전에 차단 — git 을 부르지 않는다(관문 A 조건 1)', () => {
  for (const env of [{}, { MERGE_GATE_TOKEN: '' }]) {
    const r = rig();
    try {
      const p = r.run(env);
      assert.notEqual(p.status, 0);
      assert.equal(p.stderr.trim(), '[merge-gate] 차단 · 판정 불가 · token_missing');
      assert.equal(r.read('git.args'), null); assert.equal(r.read('node.args'), null);
    } finally { r.done(); }
  }
});

test('헤더는 환경 변수로만 — 인자·URL 에 토큰 없음, 원래 토큰 변수는 지움, 묻기 끔', () => {
  const r = rig();
  try {
    const p = r.run({ MERGE_GATE_TOKEN: TOKEN });
    assert.equal(p.status, 0, p.stderr);
    const args = r.read('git.args').trim().split('\n');
    assert.deepEqual(args, ['clone', '-q', '--filter=blob:none', '--no-checkout', 'https://github.com/matthewshim/PriSincera.git', '/tmp/gate']);
    const e = r.envOf('git.env');
    assert.equal(e.GIT_CONFIG_COUNT, '2');
    assert.equal(e.GIT_CONFIG_KEY_0, 'credential.helper'); assert.equal(e.GIT_CONFIG_VALUE_0, '');
    assert.equal(e.GIT_CONFIG_KEY_1, 'http.https://github.com/.extraheader'); assert.equal(e.GIT_CONFIG_VALUE_1, header(TOKEN));
    assert.equal(e.GIT_TERMINAL_PROMPT, '0');
    assert.ok(!('MERGE_GATE_TOKEN' in e));
    const b64 = Buffer.from(`x-access-token:${TOKEN}`).toString('base64');
    for (const s of [p.stdout, p.stderr, r.read('git.args'), r.read('node.args')]) { assert.ok(!s.includes(TOKEN)); assert.ok(!s.includes(b64)); }
  } finally { r.done(); }
});

test('node 단계까지 헤더 유지 — 늦은 블롭 fetch(git show)도 같은 인증(SEC-1223-12)', () => {
  const r = rig();
  try {
    assert.equal(r.run({ MERGE_GATE_TOKEN: TOKEN }).status, 0);
    assert.deepEqual(r.read('node.args').trim().split('\n'), ['ci/merge-gate.mjs', '--server', '--repo', '/tmp/gate', '--sha', SHA]);
    const e = r.envOf('node.env');
    assert.equal(e.GIT_CONFIG_COUNT, '2'); assert.equal(e.GIT_CONFIG_VALUE_1, header(TOKEN)); assert.equal(e.GIT_TERMINAL_PROMPT, '0');
    assert.ok(!('MERGE_GATE_TOKEN' in e));
  } finally { r.done(); }
});

test('틀린 토큰이 git 까지 가면 git_failed 로 차단, node 는 돌지 않는다(음성 시험의 축소판, 관문 A 조건 2)', () => {
  const r = rig({ gitAccepts: header(TOKEN) });
  try {
    const p = r.run({ MERGE_GATE_TOKEN: 'tok-wrong-1' });
    assert.notEqual(p.status, 0);
    assert.match(p.stderr, /\[merge-gate\] 차단 · 판정 불가 · git_failed\s*$/);
    assert.equal(r.envOf('git.env').GIT_CONFIG_VALUE_1, header('tok-wrong-1'));   // 틀린 값이 실제로 git 까지 갔다
    assert.equal(r.read('node.args'), null);
    assert.ok(!p.stderr.includes('tok-wrong-1'));
    // 같은 장치에서 맞는 토큰은 통과 — 인증 경로가 실제로 쓰인다
    assert.equal(r.run({ MERGE_GATE_TOKEN: TOKEN }).status, 0);
  } finally { r.done(); }
});

test('실제 git 이 이 환경 변수를 설정으로 읽는다 — 헤더·도우미 끔(git 2.31 이상)', () => {
  const r = rig();
  try {
    r.run({ MERGE_GATE_TOKEN: TOKEN });
    const e = r.envOf('git.env');
    const env = { PATH: '/usr/bin:/bin', HOME: r.dir, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: e.GIT_CONFIG_COUNT,
      GIT_CONFIG_KEY_0: e.GIT_CONFIG_KEY_0, GIT_CONFIG_VALUE_0: e.GIT_CONFIG_VALUE_0, GIT_CONFIG_KEY_1: e.GIT_CONFIG_KEY_1, GIT_CONFIG_VALUE_1: e.GIT_CONFIG_VALUE_1 };
    const get = (k) => execFileSync('git', ['config', '--get', k], { env, encoding: 'utf8' }).replace(/\n$/, '');
    assert.equal(get('http.https://github.com/.extraheader'), header(TOKEN));
    assert.equal(get('credential.helper'), '');
  } finally { r.done(); }
});

test('정적 — 값 출력·추적 금지, 토큰은 URL·인자에 없음, 실패는 사유 코드만', () => {
  const s = fs.readFileSync(SCRIPT, 'utf8');
  const c = s.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(c, /^set -euo pipefail\nset \+x$/m);
  assert.doesNotMatch(c, /set -x|set -o xtrace|\bprintenv\b|^\s*env\b|config --list|config -l\b/m);
  assert.doesNotMatch(c, /@github\.com|https:\/\/[^\s'"]*:[^\s'"]*@/);   // 토큰을 URL 에 넣지 않는다
  assert.doesNotMatch(c, /git -c |--config-env/);   // 명령 줄 인자로 넘기지 않는다
  for (const l of c.split('\n').filter((x) => /\becho\b/.test(x))) assert.match(l, /^\s*echo '\[merge-gate\] 차단 · 판정 불가 · (token_missing|git_failed)' >&2$/, l);
  assert.equal((c.match(/MERGE_GATE_TOKEN/g) || []).length, 3);   // 비었는지 보기·헤더 만들기·지우기, 그 밖에 쓰지 않는다
  assert.match(c, /unset MERGE_GATE_TOKEN/);
  assert.doesNotMatch(c, /unset GIT_CONFIG/);   // node 전에 헤더를 지우지 않는다
});

test('merge-gate.mjs 의 git 호출은 환경을 물려받는다 — env 를 덮어쓰면 늦은 fetch 인증이 깨진다', () => {
  const s = fs.readFileSync(new URL('./merge-gate.mjs', import.meta.url), 'utf8');
  const calls = [...s.matchAll(/execFileSync\('git',[^\n]*/g)].map((m) => m[0]);
  assert.ok(calls.length >= 1);
  for (const l of calls) assert.doesNotMatch(l, /\benv\s*:/, l);
});
