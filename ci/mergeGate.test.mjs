// merge gate (문 4) — 순수 판정 + 임시 git 저장소에서 실제 git 으로 범위·롤백·예외·자기 변경을 본다.
// 서버 경로의 네트워크는 전부 가짜 fetch 로 대신한다(실제 Firestore·메타데이터 호출 없음).
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  MEMO_RE, parseMemo, messageMemos, wlIds, decodeItem, judgeMerge, judgeMergeFormat, judgeDirect, docsEditPathOk,
  parseConfig, parseExceptions, runGate, report, itemFetcher, metadataToken, mainTargets, main, gitRunner, CODES, GateError,
  GATE_FILE_RE, docImpactSafe,
} from './merge-gate.mjs';

const WL = 'G0ge306r4hbIwddpbwYN';
const WL2 = 'hPWxN4MCXRM9r3m2HJQM';
const sha = (c) => c.repeat(40);

// ── 형식 ───────────────────────────────────────────────────
test('메모 형식: 접두 일치·뒤 꼬리 허용·복수 번호는 U+00B7 만', () => {
  assert.deepEqual(parseMemo('보안: 통과 SEC-1210-05 @08cdfb7'), { pass: '08cdfb7' });
  assert.deepEqual(parseMemo('보안: 통과 SEC-1210-06·07 @f555893'), { pass: 'f555893' });
  assert.deepEqual(parseMemo('보안: 통과 SEC-1210-06·07·08 @f555893 · 재대조 · 12/10'), { pass: 'f555893' });
  assert.deepEqual(parseMemo('보안: 해당 없음'), { na: true });
  assert.deepEqual(parseMemo('보안: 통과 SEC-1210-05 @' + 'a'.repeat(40)), { pass: 'a'.repeat(40) });
  for (const bad of ['보안: 통과 SEC-1210-06,07 @f555893', '보안: 통과 SEC-1210-06・07 @f555893', '보안: 통과 SEC-1210-06∙07 @f555893',
    '보안: 통과 SEC-1210-5 @f555893', '보안: 통과 SEC-1210-05 @F555893', '보안: 통과 SEC-1210-05 @f55589', '보안: 통과 SEC-1210-05 @f555893x',
    '보안: 통과 SEC-1210-05', ' 보안: 통과 SEC-1210-05 @f555893', 'x 보안: 통과 SEC-1210-05 @f555893', '보안:통과 SEC-1210-05 @f555893',
    '보안: 해당없음', '', null]) {
    assert.equal(parseMemo(bad), null, String(bad));
  }
  assert.ok(MEMO_RE.source.includes('\\u00B7'));
});

test('머지 본문 판정 표기·WL 추출', () => {
  const msg = 'merge: x (fix/y)\n\nWL:1xHg3twMDukBpVyUWATW · SEC-1210-05 · 보안: 통과 SEC-1210-05 @08cdfb7';
  assert.deepEqual(messageMemos(msg), [{ pass: '08cdfb7' }]);
  assert.deepEqual(messageMemos('WL:x · R-11·R-12 · SEC-1209-12 · 보안: 통과 SEC-1209-12 @612cc40'), [{ pass: '612cc40' }]);
  assert.deepEqual(messageMemos('본문에 보안: 통과 없음'), []);
  assert.deepEqual(wlIds(`a WL:${WL} b WL:${WL}`), [WL]);
  assert.deepEqual(wlIds(`WL:${WL.slice(0, 19)} WL:${WL}x WL:${WL}`), [WL]);
  assert.deepEqual(wlIds('없음'), []);
});

test('decodeItem: REST 형식 → kind·deleted·notes, 형식 이상은 판정 불가', () => {
  const doc = { fields: { kind: { stringValue: 'bug' }, deleted: { booleanValue: false }, history: { arrayValue: { values: [
    { mapValue: { fields: { note: { stringValue: '보안: 통과 SEC-1210-05 @08cdfb7' } } } }, { mapValue: { fields: { to: { stringValue: 'deployed' } } } },
  ] } } } };
  assert.deepEqual(decodeItem(doc), { kind: 'bug', deleted: false, notes: ['보안: 통과 SEC-1210-05 @08cdfb7'] });
  assert.equal(decodeItem({ fields: { deleted: { booleanValue: true } } }).deleted, true);
  assert.deepEqual(decodeItem({ fields: {} }).notes, []);
  for (const bad of [null, {}, { fields: null }, { fields: { history: { arrayValue: { values: 'x' } } } }]) assert.throws(() => decodeItem(bad), GateError);
});

// ── 머지 판정 ─────────────────────────────────────────────
const mergeOf = (msg, second = '08cdfb7' + 'e'.repeat(33)) => ({ sha: sha('1'), tree: sha('2'), parents: [sha('3'), second], msg });
const item = (notes, kind = 'bug', deleted = false) => ({ kind, deleted, notes });
test('서버 머지 판정: 둘째 부모 앞자리·삭제·없음·해당 없음(content 만)·WL 개수', () => {
  const m = mergeOf(`merge\n\nWL:${WL}`);
  assert.equal(judgeMerge(m, item(['보안: 통과 SEC-1210-05 @08cdfb7'])).ok, true);
  assert.equal(judgeMerge(m, item(['in_progress', '보안: 통과 SEC-1210-05 @08cdfb7 · 재대조'])).ok, true);
  assert.equal(judgeMerge(m, item(['보안: 통과 SEC-1210-05 @' + '08cdfb7' + 'e'.repeat(33)])).ok, true);
  assert.equal(judgeMerge(m, item(['보안: 통과 SEC-1210-05 @aaaaaaa'])).code, CODES.SHA_MISMATCH);
  assert.equal(judgeMerge(m, item(['메모 없음'])).code, CODES.NO_MEMO);
  assert.equal(judgeMerge(m, item(['보안: 통과 SEC-1210-05 @08cdfb7'], 'bug', true)).code, CODES.WL_DELETED);
  assert.equal(judgeMerge(m, null).code, CODES.WL_NOT_FOUND);
  assert.equal(judgeMerge(m, item(['보안: 해당 없음'], 'content')).ok, true);
  assert.equal(judgeMerge(m, item(['보안: 해당 없음'], 'bug')).code, CODES.NA_NOT_CONTENT);
  assert.equal(judgeMerge(mergeOf('merge'), item([])).code, CODES.NO_WL);
  assert.equal(judgeMerge(mergeOf(`WL:${WL} WL:${WL2}`), item([])).code, CODES.MULTI_WL);
  // 머지 본문의 표기는 서버 판정에 쓰지 않는다(메모만)
  assert.equal(judgeMerge(mergeOf(`WL:${WL} · 보안: 통과 SEC-1210-05 @08cdfb7`), item([])).code, CODES.NO_MEMO);
});

test('로컬 형식 판정: 머지 본문만 본다', () => {
  assert.equal(judgeMergeFormat(mergeOf(`merge\n\nWL:${WL} · SEC-1210-05 · 보안: 통과 SEC-1210-05 @08cdfb7`)).ok, true);
  assert.equal(judgeMergeFormat(mergeOf(`merge\n\nWL:${WL} · 보안: 통과 SEC-1210-05 @aaaaaaa`)).code, CODES.SHA_MISMATCH);
  assert.equal(judgeMergeFormat(mergeOf(`merge\n\nWL:${WL}`)).code, CODES.NO_MEMO);
  assert.equal(judgeMergeFormat(mergeOf('merge 보안: 통과 SEC-1210-05 @08cdfb7')).code, CODES.NO_WL);
});

test('직접 커밋 판정: 예외 목록·롤백(WL 하나)·문서 저장(security_* 제외)', () => {
  const c = { sha: sha('4'), tree: sha('5'), parents: [sha('6')], msg: '' };
  const ctx = (o = {}) => ({ exceptions: new Set(), priorTrees: new Set(), files: ['server.mjs'], ...o });
  assert.equal(judgeDirect(c, ctx()).code, CODES.DIRECT);
  assert.equal(judgeDirect(c, ctx({ exceptions: new Set([sha('4')]) })).via, 'exception');
  assert.equal(judgeDirect({ ...c, msg: `revert WL:${WL}` }, ctx({ priorTrees: new Set([sha('5')]) })).via, 'rollback');
  assert.equal(judgeDirect({ ...c, msg: 'revert' }, ctx({ priorTrees: new Set([sha('5')]) })).code, CODES.DIRECT);
  const d = { ...c, msg: 'docs(edit): core/x.md — 수정 [owner]' };
  assert.equal(judgeDirect(d, ctx({ files: ['docs/core/x.md'] })).via, 'docs_edit');
  assert.equal(judgeDirect(d, ctx({ files: ['docs/core/security_audit.md'] })).code, CODES.DIRECT);
  assert.equal(judgeDirect(d, ctx({ files: ['docs/core/x.md', 'docs/y.md'] })).code, CODES.DIRECT);
  assert.equal(judgeDirect(d, ctx({ files: ['server.mjs'] })).code, CODES.DIRECT);
  assert.equal(judgeDirect({ ...d, msg: 'docs: x' }, ctx({ files: ['docs/core/x.md'] })).code, CODES.DIRECT);
  for (const p of ['docs/a.md', 'docs/core/security.md', 'docs/waymark/security_x.md']) assert.equal(docsEditPathOk(p), true, p);
  for (const p of ['docs/core/security_spec.md', 'docs/core/security_audit.md', 'docs/a.txt', 'src/a.md', 'docs/../server.md', 'docs/./a.md']) assert.equal(docsEditPathOk(p), false, p);
});

test('설정·예외 목록: 형식이 어긋나면 판정 불가, 롤백 창은 20 고정', () => {
  const ok = { project: 'prisincera', cutover: sha('a'), rangeMax: 300, rollbackLookback: 20 };
  assert.deepEqual(parseConfig(JSON.stringify(ok)), ok);
  for (const bad of ['x', '{}', JSON.stringify({ ...ok, rollbackLookback: 200 }), JSON.stringify({ ...ok, cutover: 'abc' }), JSON.stringify({ ...ok, rangeMax: 0 })]) {
    assert.throws(() => parseConfig(bad), (e) => e.code === CODES.CONFIG);
  }
  assert.equal(parseExceptions('[]').size, 0);
  assert.equal(parseExceptions(JSON.stringify([{ sha: sha('b'), wl: WL, sec: 'SEC-1210-13' }])).has(sha('b')), true);
  for (const bad of ['{}', JSON.stringify([{ sha: 'b', wl: WL, sec: 'SEC-1210-13' }]), JSON.stringify([{ sha: sha('b'), wl: 'x', sec: 'SEC-1210-13' }])]) {
    assert.throws(() => parseExceptions(bad), (e) => e.code === CODES.CONFIG);
  }
  // 저장소의 실제 설정이 유효하다
  const root = new URL('..', import.meta.url);
  const cfg = parseConfig(fs.readFileSync(new URL('ci/merge-gate.config.json', root), 'utf8'));
  assert.equal(cfg.rollbackLookback, 20);
  parseExceptions(fs.readFileSync(new URL('ci/merge-gate-exceptions.json', root), 'utf8'));
});

// ── 임시 저장소에서 실제 git ────────────────────────────────
function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_NOSYSTEM: '1', HOME: dir };
  const g = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', env }).trim();
  g('init', '-q', '-b', 'main');
  const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
  const commit = (msg, files) => { for (const [f, s] of Object.entries(files)) write(f, s); g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', msg); return g('rev-parse', 'HEAD'); };
  const branchMerge = (name, files, msgFn) => {
    g('checkout', '-q', '-b', name);
    const tip = commit(`work ${name}`, files);
    g('checkout', '-q', 'main');
    g('merge', '--no-ff', '-q', '-m', msgFn(tip), name);
    return { tip, merge: g('rev-parse', 'HEAD') };
  };
  return { dir, g, write, commit, branchMerge, git: gitRunner(dir) };
}
const CFG = (cutover) => ({ project: 'prisincera', cutover, rangeMax: 300, rollbackLookback: 20 });
const memoItem = (tip) => item([`보안: 통과 SEC-1210-05 @${tip.slice(0, 7)}`]);

test('범위 판정(서버): 정상 머지 통과, 직접 커밋 차단, 조회는 WL 당 한 번', async () => {
  const r = makeRepo();
  const base = r.commit('base', { 'a.txt': '1' });
  const m1 = r.branchMerge('f1', { 'b.txt': '1' }, (tip) => `merge: f1\n\nWL:${WL} · 보안: 통과 SEC-1210-05 @${tip.slice(0, 7)}`);
  let calls = 0;
  const getItem = async (wl) => { calls++; assert.equal(wl, WL); return memoItem(m1.tip); };
  let res = await runGate({ git: r.git, cfg: CFG(base), exceptions: new Set(), target: m1.merge, mode: 'server', getItem });
  assert.equal(res.ok, true); assert.equal(res.results.length, 1);
  // 같은 WL 의 두 번째 머지 → 조회 캐시
  const m2 = r.branchMerge('f2', { 'c.txt': '1' }, () => `merge: f2\n\nWL:${WL}`);
  res = await runGate({ git: r.git, cfg: CFG(base), exceptions: new Set(), target: m2.merge, mode: 'server', getItem });
  assert.equal(calls, 2); // 두 번의 runGate 에서 각 1회
  assert.equal(res.ok, false); assert.equal(res.results[1].code, CODES.SHA_MISMATCH);
  // 직접 커밋
  const d = r.commit('hotfix', { 'a.txt': '2' });
  res = await runGate({ git: r.git, cfg: CFG(m1.merge), exceptions: new Set(), target: d, mode: 'server', getItem: async () => item([`보안: 통과 SEC-1210-05 @${m2.tip.slice(0, 7)}`]) });
  assert.equal(res.results.at(-1).code, CODES.DIRECT);
  // 예외 목록에 올리면 통과
  res = await runGate({ git: r.git, cfg: CFG(m2.merge), exceptions: new Set([d]), target: d, mode: 'server', getItem });
  assert.equal(res.ok, true); assert.equal(res.results[0].via, 'exception');
});

test('롤백 창: 직전 first-parent 20개 안의 트리만, WL 필수', async () => {
  const r = makeRepo();
  const base = r.commit('base', { 'a.txt': '0' });
  const old = r.commit('old', { 'a.txt': 'old' });
  const cfgBase = CFG(base);
  const ex = new Set();
  // old 바로 뒤 커밋들을 예외로 통과시키며 쌓는다
  const shas = [];
  for (let i = 1; i <= 21; i++) { const s = r.commit(`c${i}`, { 'a.txt': `v${i}` }); shas.push(s); ex.add(s); }
  ex.add(old);
  // old 의 트리로 되돌림: old 는 직전 22번째 조상 → 창 밖
  r.write('a.txt', 'old'); r.g('add', '-A'); r.g('commit', '-q', '-m', `revert to old WL:${WL}`);
  const rb = r.g('rev-parse', 'HEAD');
  let res = await runGate({ git: r.git, cfg: cfgBase, exceptions: ex, target: rb, mode: 'server', getItem: async () => null });
  assert.equal(res.results.at(-1).code, CODES.DIRECT);
  // 최근(c20) 트리로 되돌림 → 창 안
  r.write('a.txt', 'v20'); r.g('add', '-A'); r.g('commit', '-q', '-m', `revert to c20 WL:${WL}`);
  const rb2 = r.g('rev-parse', 'HEAD'); ex.add(rb);
  res = await runGate({ git: r.git, cfg: cfgBase, exceptions: ex, target: rb2, mode: 'server', getItem: async () => null });
  assert.equal(res.ok, true); assert.equal(res.results.at(-1).via, 'rollback');
  assert.match(report(res, 'server'), /롤백 예외 적용 · [0-9a-f]{7} · WL:/);
});

test('문서 저장 예외·부모 3개·게이트 변경 표시·기준 SHA·범위 상한', async () => {
  const r = makeRepo();
  const base = r.commit('base', { 'docs/core/a.md': '1', 'docs/core/security_spec.md': '1' });
  const ok = r.commit('docs(edit): core/a.md — 수정 [owner]', { 'docs/core/a.md': '2' });
  const bad = r.commit('docs(edit): core/security_spec.md — 수정 [owner]', { 'docs/core/security_spec.md': '2' });
  let res = await runGate({ git: r.git, cfg: CFG(base), exceptions: new Set(), target: bad, mode: 'server', getItem: async () => null });
  assert.equal(res.results[0].via, 'docs_edit'); assert.equal(res.results[1].code, CODES.DIRECT);
  // 게이트 파일을 바꾼 머지 — 통과해도 표시
  const m = r.branchMerge('gate', { 'ci/merge-gate.mjs': 'x', 'cloudbuild.yaml': 'y' }, (tip) => `merge\n\nWL:${WL}`);
  res = await runGate({ git: r.git, cfg: CFG(bad), exceptions: new Set(), target: m.merge, mode: 'server', getItem: async () => memoItem(m.tip) });
  assert.equal(res.ok, true); assert.equal(res.results[0].gate, true);
  assert.match(report(res, 'server'), /게이트 변경 포함 · [0-9a-f]{7} · WL:/);
  // 부모 3개
  r.g('checkout', '-q', '-b', 'o1'); const t1 = r.commit('o1', { 'o1': '1' });
  r.g('checkout', '-q', '-b', 'o2', m.merge); const t2 = r.commit('o2', { 'o2': '1' });
  r.g('checkout', '-q', 'main'); r.g('merge', '-q', '--no-ff', '-m', `octo WL:${WL}`, t1, t2);
  const octo = r.g('rev-parse', 'HEAD');
  res = await runGate({ git: r.git, cfg: CFG(m.merge), exceptions: new Set(), target: octo, mode: 'server', getItem: async () => memoItem(t1) });
  assert.equal(res.results[0].code, CODES.OCTOPUS);
  // 기준 SHA 가 조상이 아니면 판정 불가
  r.g('checkout', '-q', '--orphan', 'other'); const orphan = r.commit('orphan', { 'z': '1' });
  await assert.rejects(runGate({ git: r.git, cfg: CFG(base), exceptions: new Set(), target: orphan, mode: 'server', getItem: async () => null }), (e) => e.code === CODES.CUTOVER);
  // 범위 상한
  await assert.rejects(runGate({ git: r.git, cfg: { ...CFG(base), rangeMax: 1 }, exceptions: new Set(), target: m.merge, mode: 'server', getItem: async () => null }), (e) => e.code === CODES.RANGE);
});

// ── fail-closed · GET 만 ───────────────────────────────────
const resp = (status, body) => ({ status, json: async () => { if (body instanceof Error) throw body; return body; } });
test('조회 실패는 모두 판정 불가(차단): 네트워크·401·500·형식, 404 는 항목 없음', async () => {
  const methods = [];
  const mk = (r) => itemFetcher({ project: 'prisincera', getToken: async () => 'T', fetchImpl: async (url, o) => { methods.push(o.method); if (r instanceof Error) throw r; return r; } });
  await assert.rejects(mk(new Error('net'))(WL), (e) => e.code === CODES.LOOKUP);
  await assert.rejects(mk(resp(401, {}))(WL), (e) => e.code === CODES.LOOKUP);
  await assert.rejects(mk(resp(500, {}))(WL), (e) => e.code === CODES.LOOKUP);
  await assert.rejects(mk(resp(200, new Error('json')))(WL), (e) => e.code === CODES.LOOKUP);
  await assert.rejects(mk(resp(200, { nope: 1 }))(WL), (e) => e.code === CODES.LOOKUP);
  assert.equal(await mk(resp(404, {}))(WL), null);
  await assert.rejects(mk(resp(200, {}))('bad/../id'), (e) => e.code === CODES.LOOKUP);
  assert.ok(methods.every((m) => m === 'GET'));
  // 토큰 실패
  const tokBad = [resp(500, {}), resp(200, {}), resp(200, { access_token: '' })];
  for (const t of tokBad) await assert.rejects(metadataToken(async () => t)(), (e) => e.code === CODES.LOOKUP);
  await assert.rejects(metadataToken(async () => { throw new Error('x'); })(), (e) => e.code === CODES.LOOKUP);
  // runGate: getItem 이 GateError 가 아닌 오류를 던져도 판정 불가
  const r = makeRepo();
  const base = r.commit('base', { a: '1' });
  const m = r.branchMerge('f', { b: '1' }, () => `merge WL:${WL}`);
  await assert.rejects(runGate({ git: r.git, cfg: CFG(base), exceptions: new Set(), target: m.merge, mode: 'server', getItem: async () => { throw new TypeError('boom'); } }), (e) => e.code === CODES.LOOKUP);
});

test('main --server: 토큰 1회·GET 만·출력에 메모 본문과 토큰이 없다', async () => {
  const r = makeRepo();
  const base = r.commit('base', { a: '1' });
  // 설정·예외 목록은 머지 안에서 들어온다 — 범위는 그 머지 하나, 게이트 변경 표시 대상
  const m = r.branchMerge('f', { b: '1', 'ci/merge-gate.config.json': JSON.stringify(CFG(base)), 'ci/merge-gate-exceptions.json': '[]' }, () => `merge WL:${WL}`);
  const calls = [];
  const fetchImpl = async (url, o) => {
    calls.push([url.startsWith('http://metadata') ? 'meta' : 'fs', o.method]);
    if (url.startsWith('http://metadata')) return resp(200, { access_token: 'SECRET_TOKEN' });
    return resp(200, { fields: { kind: { stringValue: 'bug' }, history: { arrayValue: { values: [{ mapValue: { fields: { note: { stringValue: `보안: 통과 SEC-1210-05 @${m.tip.slice(0, 7)} · 메모본문비밀` } } } }] } } } });
  };
  const out = [];
  const code = await main(['--server', '--repo', r.dir, '--sha', m.merge], { fetchImpl, out: (s) => out.push(s), err: (s) => out.push(s) });
  assert.equal(code, 0, out.join('\n'));
  assert.deepEqual(calls, [['meta', 'GET'], ['fs', 'GET']]);
  const text = out.join('\n');
  assert.match(text, /통과 · 검사 1건/); assert.match(text, /게이트 변경 포함/);
  assert.ok(!text.includes('SECRET_TOKEN') && !text.includes('메모본문비밀') && !text.includes('보안: 통과'));
  await assert.rejects(main(['--server', '--repo', r.dir, '--sha', 'abc'], { fetchImpl }), (e) => e.code === CODES.CONFIG);
});

test('main --push: main 으로 가는 push 만, git 만(네트워크 0), 통과 문구는 형식 통과', async () => {
  const r = makeRepo();
  const base = r.commit('base', { a: '1' });
  r.write('ci/merge-gate.config.json', JSON.stringify(CFG(base))); r.write('ci/merge-gate-exceptions.json', '[]');
  const m0 = r.branchMerge('cfg', { 'ci/merge-gate.config.json': JSON.stringify(CFG(base)), 'ci/merge-gate-exceptions.json': '[]' }, (tip) => `merge: cfg\n\nWL:${WL} · 보안: 통과 SEC-1210-13 @${tip.slice(0, 7)}`);
  let net = 0;
  const fetchImpl = async () => { net++; throw new Error('no network'); };
  const line = (local, ref = 'refs/heads/main') => `${ref} ${local} ${ref} ${'0'.repeat(40)}`;
  const out = [];
  let code = await main(['--push'], { stdin: line(m0.merge), cwd: r.dir, fetchImpl, out: (s) => out.push(s), err: (s) => out.push(s) });
  assert.equal(code, 0, out.join('\n')); assert.match(out.join('\n'), /형식 통과\(서버 확인 전\)/); assert.ok(!/\] 통과/.test(out.join('\n')));
  const d = r.commit('hotfix', { a: '2' });
  out.length = 0;
  code = await main(['--push'], { stdin: line(d), cwd: r.dir, fetchImpl, out: (s) => out.push(s), err: (s) => out.push(s) });
  assert.equal(code, 1); assert.match(out.join('\n'), /direct_commit/);
  assert.equal(await main(['--push'], { stdin: line(d, 'refs/heads/feat/x'), cwd: r.dir, fetchImpl }), 0);
  assert.equal(await main(['--push'], { stdin: `refs/heads/main ${'0'.repeat(40)} refs/heads/main ${d}`, cwd: r.dir, fetchImpl }), 0);
  assert.equal(net, 0);
  assert.deepEqual(mainTargets(`${line(d)}\n${line(d, 'refs/heads/x')}`), [d]);
});

// ── 정적 확인(C12·읽기만·의존성 0) ─────────────────────────────
const src = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const code = (s) => s.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
test('cloudbuild: 첫 스텝이 게이트, npm 없음, 어떤 스텝에도 waitFor 없음', () => {
  const y = src('cloudbuild.yaml');
  const steps = y.split(/\n  - name: /).slice(1);
  // clone·게이트 실행은 ci/merge-gate-clone.sh 가 한다(WL:sV1JSoMIvnmcIYAlGW96) — 대상 SHA 만 인자로
  assert.match(steps[0], /\n    args: \['ci\/merge-gate-clone\.sh', '\$COMMIT_SHA'\]\n/);
  assert.match(src('ci/merge-gate-clone.sh'), /\nexec node ci\/merge-gate\.mjs --server --repo \/tmp\/gate --sha "\$SHA"\n/);
  assert.doesNotMatch(steps[0], /\bnpm\b|\bnpx\b/);
  assert.doesNotMatch(code(y.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n')), /waitFor/);
  assert.ok(steps.length >= 10);
});

test('merge-gate.mjs: node 내장만 정적 import, SDK·쓰기 메서드·gcloud 호출 없음', () => {
  const s = src('ci/merge-gate.mjs');
  const imports = [...s.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(imports.length > 0 && imports.every((m) => m.startsWith('node:')), imports.join(','));
  // 문서 영향 모듈(WL:nUuxPa81wOuxtHcqfDmS)은 docImpactSafe 의 try 안에서만 동적으로 읽는다 — 없거나 깨져도 판정 불변
  const dyn = [...s.matchAll(/import\('([^']+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(dyn, ['./merge-gate-doc-impact.mjs']);
  const safe = s.slice(s.indexOf('export async function docImpactSafe'));
  assert.ok(safe.indexOf('try {') < safe.indexOf("import('./merge-gate-doc-impact.mjs')"));
  const d = src('ci/merge-gate-doc-impact.mjs');
  const dImports = [...d.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(dImports.length > 0 && dImports.every((m) => m.startsWith('node:')), dImports.join(','));
  assert.ok(GATE_FILE_RE.test('ci/merge-gate-doc-impact.mjs') && GATE_FILE_RE.test('ci/merge-gate-doc-impact.json'));
  for (const c of [code(s), code(d)]) {
    for (const bad of [/firebase-admin|@google-cloud|googleapis\b(?!\.com)/, /method:\s*'(POST|PATCH|PUT|DELETE)'/, /\bgcloud\b/, /:commit\b|:batchWrite|:runQuery/]) assert.doesNotMatch(c, bad, String(bad));
  }
  assert.equal((code(s).match(/method: 'GET'/g) || []).length, 2);
  assert.doesNotMatch(code(d), /\bfetch\(|method:/);
});

test('pre-push: 게이트가 secret-scan 뒤에 차단으로 걸려 있다', () => {
  const h = src('.githooks/pre-push');
  assert.match(h, /secret-scan\.mjs" --push \|\| exit \$\?[\s\S]*merge-gate\.mjs" --push \|\| exit \$\?/);
});

// ── 문서 영향 경고(WL:nUuxPa81wOuxtHcqfDmS) — 판정·종료 코드와 무관 ──
test('docImpactSafe: 구현이 던지거나·거부하거나·형식이 틀려도 「건너뜀」 한 줄, 캐시를 같이 쓴다', async () => {
  const outs = [];
  const out = (l) => outs.push(l);
  const base = { repo: '/x', cwd: '/x', target: 'f'.repeat(40), out };
  await docImpactSafe({ ...base, cache: new Map(), getItem: async () => null, impl: () => { throw new Error('a'); } });
  await docImpactSafe({ ...base, cache: new Map(), getItem: async () => null, impl: () => Promise.reject(new Error('b')) });
  await docImpactSafe({ ...base, cache: new Map(), getItem: async () => null, impl: async () => 'x' });
  assert.deepEqual(outs, Array(3).fill('[merge-gate] 문서 영향 검사 건너뜀'));
  const cache = new Map([['W', { notes: ['n'] }]]);
  let fetched = 0;
  await docImpactSafe({ ...base, cache, getItem: async () => { fetched += 1; return null; }, impl: async (o) => [String((await o.getItem('W')).notes[0]), String(await o.getItem('V'))] });
  assert.deepEqual(outs.slice(3), ['n', 'null']);
  assert.equal(fetched, 1);
  await docImpactSafe({ ...base, cache: new Map(), getItem: async () => null, out: () => { throw new Error('o'); }, impl: async () => ['a'] });
});

test('main --server: 판정 뒤에 문서 영향을 부르고, 종료 코드는 판정만 따른다', () => {
  const s = code(src('ci/merge-gate.mjs'));
  const body = s.slice(s.indexOf("if (argv.includes('--server'))"), s.indexOf("if (argv.includes('--push'))"));
  assert.match(body, /out\(report\(res, 'server'\)\);\s*await docImpactSafe\(\{[^}]*\}\);\s*return res\.ok \? 0 : 1;/);
  const push = s.slice(s.indexOf("if (argv.includes('--push'))"));
  assert.doesNotMatch(push.slice(0, push.indexOf('throw new GateError(CODES.CONFIG)')), /docImpact/);
});

test('docImpactSafe: 문서 영향 모듈이 없는 사본에서도 「건너뜀」 한 줄, 판정 모듈은 그대로 읽힌다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-nodi-'));
  try {
    fs.mkdirSync(path.join(dir, 'ci'));
    fs.copyFileSync(new URL('./merge-gate.mjs', import.meta.url), path.join(dir, 'ci/merge-gate.mjs'));
    const m = await import(path.join(dir, 'ci/merge-gate.mjs'));
    const outs = [];
    await m.docImpactSafe({ repo: dir, cwd: dir, target: 'f'.repeat(40), cache: new Map(), getItem: async () => null, out: (l) => outs.push(l) });
    assert.deepEqual(outs, ['[merge-gate] 문서 영향 검사 건너뜀']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('cloudbuild: 게이트 토큰은 Step -1 에만, 비밀 하나·이름 고정, 명령 줄·셸 문자열에 오지 않는다 (WL:sV1JSoMIvnmcIYAlGW96)', () => {
  const y = src('cloudbuild.yaml');
  const body = y.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  const steps = body.slice(0, body.indexOf('\noptions:')).split(/\n  - name: /).slice(1);
  assert.match(steps[0], /\n    secretEnv: \['MERGE_GATE_TOKEN'\]\n/);
  steps.slice(1).forEach((st, i) => assert.doesNotMatch(st, /secretEnv|MERGE_GATE_TOKEN/, `step ${i + 1}`));
  assert.equal((body.match(/secretEnv/g) || []).length, 1);
  assert.equal((body.match(/MERGE_GATE_TOKEN/g) || []).length, 2);              // secretEnv 와 availableSecrets 의 env
  const avail = body.slice(body.indexOf('\navailableSecrets:'));
  assert.deepEqual([...avail.matchAll(/versionName: '([^']+)'/g)].map((m) => m[1]), ['projects/$PROJECT_ID/secrets/merge-gate-github-read/versions/latest']);
  assert.match(avail, /\n      env: 'MERGE_GATE_TOKEN'\n?$/);
  assert.doesNotMatch(steps[0], /'-c'|\$\$|\becho\b|printenv|\benv\b|set -x|github\.com/);   // 셸 문자열·출력·주소는 스크립트 안에만
});
