#!/usr/bin/env node
/**
 * merge gate (운영 체계 문 4 기계화) — main 의 first-parent 선을 검사해, 보안 판정이 없는 머지와
 * 머지가 아닌 직접 커밋이 배포되지 않게 한다. main 머지는 --no-ff 를 전제로 한다.
 *
 * 두 개의 문
 *   --server (Cloud Build Step -1, 권위)  : 머지마다 작업 일지 항목의 history note 를 Firestore REST GET 으로 읽어 판정한다.
 *                                          토큰은 이 스텝 안에서 메타데이터 서버로 받는다. SDK·쓰기 호출 없음.
 *   --push   (로컬 pre-push, 보조)        : git 만으로 형식을 본다 — 머지 본문의 WL·「보안: 통과 … @sha」 형식·둘째 부모 대조.
 *                                          Firestore·gcloud·네트워크 호출 0. 통과 문구는 「형식 통과(서버 확인 전)」.
 *
 * 판정(기준 SHA..대상 SHA 의 first-parent 커밋 하나하나)
 *   머지(부모 2개) : 메시지에 WL:<20자> 가 정확히 하나. 서버는 worklog_items/<id> 가 있고 deleted 가 아니며 history note 중
 *                   하나가 「보안: 통과 SEC-MMDD-NN(·NN)* @<sha>」 로 시작하고(뒤 꼬리 허용) sha(7~40자)가 둘째 부모의 앞자리.
 *                   「보안: 해당 없음」 은 kind=content 만. 로컬은 같은 형식을 머지 본문에서 찾는다.
 *   머지 아님      : ① 예외 목록(ci/merge-gate-exceptions.json)에 전체 SHA
 *                   ② 롤백 — 트리가 직전 first-parent 커밋 20개 중 하나의 트리와 같고 메시지에 WL 하나
 *                   ③ 어드민 문서 저장(docs/save) — 「docs(edit): 」·부모 1개·바뀐 파일이 docs/**.md 1개(docs/core/security_*.md 제외)
 *                   그 밖은 차단.
 *   부모 3개 이상  : 차단.
 *   게이트 자기 변경 : 범위의 커밋이 게이트 파일(cloudbuild.yaml·ci/merge-gate*)을 바꾸면 통과해도 「게이트 변경 포함」 을 출력한다.
 *   문서 영향(경고만, 서버만) : 판정 뒤 ci/merge-gate-doc-impact.mjs 가 since 뒤 머지의 영향 후보 문서와 「문서 영향:」 기재 여부를
 *                   찍는다. 판정·종료 코드는 바꾸지 않고, 실패·시간 초과는 「건너뜀」 한 줄이다(WL:nUuxPa81wOuxtHcqfDmS, SEC-1223-18).
 *
 * fail-closed — 조회·토큰·응답 형식·git·설정 오류는 모두 「판정 불가」 로 차단한다.
 * 출력 최소화 — 통과/차단·WL·SHA(7자)·사유 코드만. 메모 본문·토큰은 출력하지 않는다.
 *
 * 한계(숨기지 않는다 — docs/core/security_spec.md §4)
 *   - 메모는 Firestore 쓰기 권한이 있는 누구나 쓸 수 있다. 위조될 수 있고, Service Operator 의 사후 대조가 이중 확인으로 남는다.
 *   - 서버 문은 빌드되는 커밋에 든 이 파일과 Step -1 을 실행한다. 이것을 약하게 고친 머지는 고친 판정으로 검사된다
 *     — 그래서 「게이트 변경 포함」 을 출력하고, 이 파일·설정·예외 목록·cloudbuild.yaml 의 변경은 관문 B 를 거친다.
 *   - node 내장 모듈과 git 만 쓴다(npm 설치 없음).
 *
 * 사용법
 *   node ci/merge-gate.mjs --server --repo <clone 경로> --sha <대상 SHA 40자>   (cloudbuild.yaml Step -1)
 *   (pre-push stdin) | node ci/merge-gate.mjs --push                            (.githooks/pre-push)
 * 테스트: ci/mergeGate.test.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const WL_RE = /(?:^|[^A-Za-z0-9])WL:([A-Za-z0-9]{20})(?![A-Za-z0-9])/g;
// 구분자는 가운데점(U+00B7) 하나로 고정
const MEMO_BODY = '보안: (?:통과 SEC-\\d{4}-\\d{2}(?:\\u00B7\\d{2})* @([0-9a-f]{7,40})|(해당 없음))(?=$|\\s)';
export const MEMO_RE = new RegExp('^' + MEMO_BODY, 'u');                       // 작업 일지 note — 앞에서 시작
export const MSG_MEMO_RE = new RegExp('(?:^|[\\s\\u00B7])' + MEMO_BODY, 'gmu'); // 머지 본문 — 줄 안 어디든
export const DOCS_EDIT_RE = /^docs\(edit\): /;
export const GATE_FILE_RE = /^(?:cloudbuild\.yaml|ci\/merge-gate[^/]*)$/;
const SHA40 = /^[0-9a-f]{40}$/;
const ZERO = /^0+$/;
const MAIN = 'refs/heads/main';

/** 사유 코드 — 출력은 이 코드만(상세 없음) */
export const CODES = {
  NO_WL: 'no_wl', MULTI_WL: 'multi_wl', WL_NOT_FOUND: 'wl_not_found', WL_DELETED: 'wl_deleted',
  NO_MEMO: 'no_memo', SHA_MISMATCH: 'sha_mismatch', NA_NOT_CONTENT: 'na_not_content',
  DIRECT: 'direct_commit', OCTOPUS: 'octopus_merge',
  LOOKUP: 'lookup_failed', CUTOVER: 'cutover_not_ancestor', RANGE: 'range_too_large', CONFIG: 'config_invalid', GIT: 'git_failed',
};

export class GateError extends Error { constructor(code) { super(code); this.code = code; } }

/** 설정 — 한 곳(ci/merge-gate.config.json). 형식이 어긋나면 판정 불가 */
export function parseConfig(raw) {
  let c; try { c = JSON.parse(raw); } catch { throw new GateError(CODES.CONFIG); }
  const ok = c && typeof c.project === 'string' && /^[a-z][a-z0-9-]{4,29}$/.test(c.project)
    && typeof c.cutover === 'string' && SHA40.test(c.cutover)
    && Number.isInteger(c.rangeMax) && c.rangeMax > 0 && c.rangeMax <= 2000
    && c.rollbackLookback === 20;
  if (!ok) throw new GateError(CODES.CONFIG);
  return c;
}

/** 예외 목록 — [{ sha(40), wl(20), sec }] */
export function parseExceptions(raw) {
  let a; try { a = JSON.parse(raw); } catch { throw new GateError(CODES.CONFIG); }
  if (!Array.isArray(a) || !a.every((e) => e && SHA40.test(e.sha) && /^[A-Za-z0-9]{20}$/.test(e.wl) && typeof e.sec === 'string' && /^SEC-\d{4}-\d{2}$/.test(e.sec))) throw new GateError(CODES.CONFIG);
  return new Set(a.map((e) => e.sha));
}

/** 메시지 → 서로 다른 WL id 목록 */
export function wlIds(msg) {
  return [...new Set([...String(msg || '').matchAll(WL_RE)].map((m) => m[1]))];
}

const memoOf = (m) => (m[2] ? { na: true } : { pass: m[1] });
/** 작업 일지 note 하나 → { pass: sha } | { na: true } | null (앞에서 시작, 뒤 꼬리 허용) */
export function parseMemo(note) {
  const m = MEMO_RE.exec(String(note || ''));
  return m ? memoOf(m) : null;
}
/** 머지 본문 → 그 안의 판정 표기 전부 */
export function messageMemos(msg) {
  return [...String(msg || '').matchAll(MSG_MEMO_RE)].map(memoOf);
}

/** Firestore REST 문서 → { kind, deleted, notes[] } (형식이 어긋나면 판정 불가) */
export function decodeItem(doc) {
  const f = doc && doc.fields;
  if (!f || typeof f !== 'object') throw new GateError(CODES.LOOKUP);
  const kind = f.kind && typeof f.kind.stringValue === 'string' ? f.kind.stringValue : null;
  const deleted = !!(f.deleted && f.deleted.booleanValue === true);
  const vals = (f.history && f.history.arrayValue && f.history.arrayValue.values) || [];
  if (!Array.isArray(vals)) throw new GateError(CODES.LOOKUP);
  const notes = vals.map((v) => v && v.mapValue && v.mapValue.fields && v.mapValue.fields.note && v.mapValue.fields.note.stringValue).filter((x) => typeof x === 'string');
  return { kind, deleted, notes };
}

/** 판정 표기 목록 → 결과 (kind 는 서버만 안다; 로컬은 null 을 넘겨 「해당 없음」 형식만 인정) */
function judgeMemos(memos, second, wl, kind, local) {
  if (memos.some((m) => m.pass && second.startsWith(m.pass))) return { ok: true, wl };
  if (memos.some((m) => m.na)) return (local || kind === 'content') ? { ok: true, wl, na: true } : { ok: false, code: CODES.NA_NOT_CONTENT, wl };
  if (memos.some((m) => m.pass)) return { ok: false, code: CODES.SHA_MISMATCH, wl };
  return { ok: false, code: CODES.NO_MEMO, wl };
}

/** 머지 하나 — 서버 판정. item 은 decodeItem 결과 또는 null(없음) */
export function judgeMerge(commit, item) {
  const ids = wlIds(commit.msg);
  if (ids.length === 0) return { ok: false, code: CODES.NO_WL };
  if (ids.length > 1) return { ok: false, code: CODES.MULTI_WL, wl: ids[0] };
  const wl = ids[0];
  if (!item) return { ok: false, code: CODES.WL_NOT_FOUND, wl };
  if (item.deleted) return { ok: false, code: CODES.WL_DELETED, wl };
  return judgeMemos(item.notes.map(parseMemo).filter(Boolean), commit.parents[1], wl, item.kind, false);
}

/** 머지 하나 — 로컬 형식 판정(머지 본문만, 네트워크 없음) */
export function judgeMergeFormat(commit) {
  const ids = wlIds(commit.msg);
  if (ids.length === 0) return { ok: false, code: CODES.NO_WL };
  if (ids.length > 1) return { ok: false, code: CODES.MULTI_WL, wl: ids[0] };
  return judgeMemos(messageMemos(commit.msg), commit.parents[1], ids[0], null, true);
}

/** 어드민 문서 저장 예외 대상 경로 — docs/**.md, 단 docs/core/security_*.md 제외 */
export function docsEditPathOk(p) {
  return /^docs\/(?:[^/]+\/)*[^/]+\.md$/.test(p) && !p.split('/').some((s) => s === '..' || s === '.')
    && !/^docs\/core\/security_[^/]*\.md$/.test(p);
}

/** 머지가 아닌 커밋 판정 — ctx: { exceptions:Set, priorTrees:Set, files:string[] } */
export function judgeDirect(commit, ctx) {
  if (ctx.exceptions.has(commit.sha)) return { ok: true, via: 'exception' };
  const ids = wlIds(commit.msg);
  if (ids.length === 1 && ctx.priorTrees.has(commit.tree)) return { ok: true, via: 'rollback', wl: ids[0] };
  if (DOCS_EDIT_RE.test(commit.msg) && commit.parents.length === 1 && ctx.files.length === 1 && docsEditPathOk(ctx.files[0])) return { ok: true, via: 'docs_edit' };
  return { ok: false, code: CODES.DIRECT, wl: ids.length === 1 ? ids[0] : undefined };
}

// ── git(읽기만) ────────────────────────────────────────────
export function gitRunner(repo) {
  return (args) => {
    try { return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }); }
    catch { throw new GateError(CODES.GIT); }
  };
}

/** 기준..대상 first-parent 커밋(오래된 것부터) */
export function readCommits(git, cutover, target, rangeMax) {
  try { git(['merge-base', '--is-ancestor', cutover, target]); } catch { throw new GateError(CODES.CUTOVER); }
  const out = git(['log', '--first-parent', '--reverse', '--format=%H%x00%T%x00%P%x00%B%x1e', `${cutover}..${target}`]);
  const rows = out.split('\x1e').map((r) => r.replace(/^\n/, '')).filter(Boolean);
  if (rows.length > rangeMax) throw new GateError(CODES.RANGE);
  return rows.map((r) => {
    const [sha, tree, parents, msg] = r.split('\0');
    return { sha, tree, parents: parents.trim() ? parents.trim().split(' ') : [], msg: msg || '' };
  });
}

/** 커밋 직전 first-parent 조상 n 개의 트리 */
export function priorTrees(git, sha, n) {
  const out = git(['log', '--first-parent', '-n', String(n), '--format=%T', `${sha}^`]);
  return new Set(out.split('\n').map((s) => s.trim()).filter(Boolean));
}

/** first-parent 기준으로 이 커밋이 바꾼 파일(머지는 첫째 부모와의 차이) */
export const changedFiles = (git, c) => (c.parents.length
  ? git(['diff', '--no-renames', '--name-only', c.parents[0], c.sha])
  : git(['diff-tree', '--no-commit-id', '--no-renames', '--name-only', '-r', '--root', c.sha])).split('\n').filter(Boolean);

/**
 * 전체 판정. mode: 'server'(getItem 필요) | 'local'(형식만).
 * getItem(wl) → decodeItem 결과 | null(없음), 실패는 throw.
 * 반환: { ok, results:[{ sha, ok, code?, wl?, via?, gate? }] } — 어느 하나라도 실패면 ok=false.
 */
export async function runGate({ git, cfg, exceptions, target, mode, getItem, cache = new Map() }) {
  if (mode !== 'server' && mode !== 'local') throw new GateError(CODES.CONFIG);
  const commits = readCommits(git, cfg.cutover, target, cfg.rangeMax);
  const results = [];
  for (const c of commits) {
    const files = changedFiles(git, c);
    const gate = files.some((f) => GATE_FILE_RE.test(f));
    let r;
    if (c.parents.length > 2) r = { ok: false, code: CODES.OCTOPUS };
    else if (c.parents.length === 2) {
      if (mode === 'local') r = judgeMergeFormat(c);
      else {
        const ids = wlIds(c.msg);
        let item = null;
        if (ids.length === 1) {
          if (!cache.has(ids[0])) {
            try { cache.set(ids[0], await getItem(ids[0])); } catch (e) { throw e instanceof GateError ? e : new GateError(CODES.LOOKUP); }
          }
          item = cache.get(ids[0]);
        }
        r = judgeMerge(c, item);
      }
    } else r = judgeDirect(c, { exceptions, priorTrees: priorTrees(git, c.sha, cfg.rollbackLookback), files });
    results.push({ sha: c.sha, ...r, ...(gate ? { gate: true } : {}) });
  }
  return { ok: results.every((r) => r.ok), results };
}

/** 출력 — 통과/차단·WL·SHA 7자·사유 코드만 */
export function report(res, mode) {
  const lines = [];
  for (const r of res.results) {
    const tag = `${r.sha.slice(0, 7)}${r.wl ? ` · WL:${r.wl}` : ''}`;
    if (!r.ok) lines.push(`[merge-gate] 차단 · ${tag} · ${r.code}`);
    else if (r.via) lines.push(`[merge-gate] ${r.via === 'rollback' ? '롤백 예외 적용' : `예외 적용(${r.via})`} · ${tag}`);
    if (r.gate) lines.push(`[merge-gate] 게이트 변경 포함 · ${tag}`);
  }
  const passWord = mode === 'local' ? '형식 통과(서버 확인 전)' : '통과';
  lines.push(`[merge-gate] ${res.ok ? passWord : '차단'} · 검사 ${res.results.length}건`);
  return lines.join('\n');
}

// ── 서버 전용: Firestore REST GET · 메타데이터 토큰 ─────────────
export function itemFetcher({ project, getToken, fetchImpl = fetch }) {
  return async (wl) => {
    if (!/^[A-Za-z0-9]{20}$/.test(wl)) throw new GateError(CODES.LOOKUP);
    const token = await getToken();
    const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/worklog_items/${wl}`;
    let r;
    try { r = await fetchImpl(url, { method: 'GET', headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) }); }
    catch { throw new GateError(CODES.LOOKUP); }
    if (r.status === 404) return null;
    if (r.status !== 200) throw new GateError(CODES.LOOKUP);
    let doc; try { doc = await r.json(); } catch { throw new GateError(CODES.LOOKUP); }
    return decodeItem(doc);
  };
}

/** Cloud Build — 메타데이터 서버의 빌드 SA 토큰(이 스텝 안에서만, 한 번 받아 재사용) */
export const metadataToken = (fetchImpl = fetch) => {
  let cached = null;
  return async () => {
    if (cached) return cached;
    let r;
    try { r = await fetchImpl('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', { method: 'GET', headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(10_000) }); }
    catch { throw new GateError(CODES.LOOKUP); }
    if (r.status !== 200) throw new GateError(CODES.LOOKUP);
    const j = await r.json().catch(() => null);
    if (!j || typeof j.access_token !== 'string' || !j.access_token) throw new GateError(CODES.LOOKUP);
    cached = j.access_token;
    return cached;
  };
};

/** pre-push stdin → main 으로 가는 로컬 SHA 목록(삭제 push 제외) */
export function mainTargets(stdin) {
  return String(stdin || '').split('\n').map((l) => l.trim().split(/\s+/)).filter((p) => p.length >= 4)
    .filter(([, local, ref]) => ref === MAIN && !ZERO.test(local)).map(([, local]) => local);
}

function loadConfig(git, rev) {
  const cfg = parseConfig(git(['show', `${rev}:ci/merge-gate.config.json`]));
  const exceptions = parseExceptions(git(['show', `${rev}:ci/merge-gate-exceptions.json`]));
  return { cfg, exceptions };
}

/**
 * 문서 영향 경고 — 무엇이 실패해도 한 줄만 찍고 돌아온다(판정·종료 코드와 무관).
 * 모듈은 이 try 안에서 동적으로 읽는다: 모듈이 없거나 깨져도 판정은 이미 찍혔고 종료 코드는 그대로다.
 */
export async function docImpactSafe({ repo, cwd, target, cache, getItem, out, impl }) {
  let lines;
  try {
    if (!impl) impl = (await import('./merge-gate-doc-impact.mjs')).docImpactLines;
    const cached = async (id) => { if (!cache.has(id)) cache.set(id, await getItem(id)); return cache.get(id); };
    lines = await impl({ repo, cwd, target, getItem: cached, wlOf: wlIds });
    if (!Array.isArray(lines)) throw new Error('lines');
  } catch { lines = ['[merge-gate] 문서 영향 검사 건너뜀']; }
  for (const l of lines) { try { out(String(l)); } catch { /* 출력 실패도 판정과 무관 */ } }
}

export async function main(argv, { stdin = '', cwd = process.cwd(), fetchImpl = fetch, out = console.log, err = console.error } = {}) {
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  if (argv.includes('--server')) {
    const repo = arg('--repo'), target = arg('--sha');
    if (!repo || !target || !SHA40.test(target)) throw new GateError(CODES.CONFIG);
    const git = gitRunner(repo);
    const { cfg, exceptions } = loadConfig(git, target);
    const getItem = itemFetcher({ project: cfg.project, getToken: metadataToken(fetchImpl), fetchImpl });
    const cache = new Map();
    const res = await runGate({ git, cfg, exceptions, target, mode: 'server', getItem, cache });
    out(report(res, 'server'));
    await docImpactSafe({ repo, cwd, target, cache, getItem, out });
    return res.ok ? 0 : 1;
  }
  if (argv.includes('--push')) {
    const targets = mainTargets(stdin);
    if (!targets.length) return 0;                       // main 이 아닌 push 는 검사하지 않는다
    const git = gitRunner(cwd);
    let code = 0;
    for (const target of targets) {
      const { cfg, exceptions } = loadConfig(git, target);
      const res = await runGate({ git, cfg, exceptions, target, mode: 'local' });
      err(report(res, 'local'));
      if (!res.ok) code = 1;
    }
    return code;
  }
  throw new GateError(CODES.CONFIG);
}

const isMain = (() => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) {
  const argv = process.argv.slice(2);
  let stdin = '';
  if (argv.includes('--push')) { try { stdin = readFileSync(0, 'utf8'); } catch { /* 없음 */ } }
  main(argv, { stdin }).then((c) => process.exit(c)).catch((e) => {
    console.error(`[merge-gate] 차단 · 판정 불가 · ${e instanceof GateError ? e.code : 'internal'}`);
    process.exit(1);
  });
}
