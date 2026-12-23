#!/usr/bin/env node
/**
 * doc-integrity — 문서의 기계 신호 3가지를 0으로 유지한다 (WL:RRmsVPSb7M4xNETDOiwy)
 *
 * active 문서(docs/**.md, frontmatter status: active)만 본다.
 *   1. 없는 대상 경로 — target_files 의 경로가 저장소에 없다(글롭 `*` 은 건너뜀)
 *   2. 깨진 상대 링크 — 본문 `[..](상대경로)` 가 가리키는 파일이 없다. 코드 블록·인라인 코드 안은 보지 않는다.
 *      http·https·mailto·`#앵커`만은 보지 않고, `file:///` 같은 절대 경로는 깨진 것으로 본다(다른 컴퓨터에서 안 열린다).
 *   3. 빈 대상 — target_files 가 비어 있다. 대상 코드가 원래 없는 문서는 `target_files_none: <사유>` 한 줄로 뺀다(사유 빈 칸은 인정 안 함).
 *
 * 어디서 막나 — 문서 감사표 §8-3 「CI에서 막음」을 대신함:
 *   로컬 pre-commit·pre-push 와 npm test(ci/docIntegrity.test.mjs)는 막고, Cloud Build prebuild 는 `--warn` 으로 경고만 한다.
 *   이유: 오너가 어드민 문서 화면에서 저장한 docs(edit) 커밋은 곧바로 main 에 들어가므로, prebuild 에서 막으면 링크 하나로
 *   전체 배포가 멈춘다. 경고로 두고 다음 개발 커밋(훅·시험이 막는다)이 고친다. (PD 2026-12-23 확정)
 *
 * .git 이 없을 때(Cloud Build 의 Docker prebuild — .dockerignore 가 .git 을 뺀다):
 *   git ls-files 대신 docs/ 아래 .md 를 직접 걷는다(심볼릭 링크는 따라가지 않는다). 그래서 Cloud Build 에서도
 *   「건너뜀」이 아니라 같은 검사의 PASS·WARN 이 찍힌다. Docker 사본에 없는 파일(.dockerignore — 맨 위 *.md·scripts·sound 등)을
 *   가리키면 거기서만 WARN 이 날 수 있다(2026-12-23 기준 0건).
 *
 * 사용:
 *   node ci/doc-integrity.mjs          # 위반이 있으면 목록 + exit 1
 *   node ci/doc-integrity.mjs --warn   # 위반이 있어도 exit 0 (prebuild)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from './doc-staleness.mjs';

/** frontmatter 의 target_files_none 사유(빈 칸이면 null) */
export function targetsNoneReason(text) {
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!block) return null;
  const m = block[1].match(/^target_files_none:[ \t]*(.*)$/m);
  if (!m) return null;
  const why = m[1].replace(/^['"]|['"]$/g, '').trim();
  return why && !/^(?:-|~|null|none|\[\]|"")$/i.test(why) ? why : '';
}

/** 본문에서 보는 상대 링크 목록(코드 블록·인라인 코드 제외) */
export function relativeLinks(text) {
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---/, '').replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '').replace(/`[^`\n]*`/g, '');
  const out = [];
  for (const m of body.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    const raw = m[1];
    if (/^(?:https?:|mailto:|#)/i.test(raw)) continue;
    out.push(raw);
  }
  return out;
}

/** 링크 하나가 깨졌는가 — 절대 경로·file: 은 깨진 것 */
export function linkBroken(docPath, raw, exists) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('/')) return true;
  let path = raw.split('#')[0].split('?')[0];
  if (!path) return false;
  try { path = decodeURI(path); } catch { return true; }
  return !exists(normalize(join(dirname(docPath), path)));
}

/** 문서 하나 → 위반 목록 [{ kind, doc, detail }] */
export function checkDoc(doc, text, exists) {
  const meta = parseFrontmatter(text);
  if (meta?.status !== 'active') return [];
  const issues = [];
  const none = targetsNoneReason(text);
  if (meta.targets.length === 0) {
    if (none === null) issues.push({ kind: 'empty', doc, detail: 'target_files 가 비었고 target_files_none 사유도 없음' });
    else if (none === '') issues.push({ kind: 'empty', doc, detail: 'target_files_none 사유가 빈 칸' });
  } else if (none !== null) {
    issues.push({ kind: 'empty', doc, detail: 'target_files 와 target_files_none 을 함께 씀' });
  }
  for (const p of meta.targets) if (!p.includes('*') && !exists(p)) issues.push({ kind: 'missing', doc, detail: p });
  for (const raw of relativeLinks(text)) if (linkBroken(doc, raw, exists)) issues.push({ kind: 'link', doc, detail: raw });
  return issues;
}

const WALK_MAX = 5000;
/** .git 없는 사본용: docs/ 아래 .md 를 걷는다. 심볼릭 링크는 파일·폴더 모두 건너뛴다. */
export function walkDocs(root, dir = 'docs', out = []) {
  let st;
  try { st = lstatSync(join(root, dir)); } catch { return out; }
  if (!st.isDirectory()) return out;
  for (const e of readdirSync(join(root, dir), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (out.length >= WALK_MAX) throw new Error(`docs 파일이 ${WALK_MAX}개를 넘는다`);
    const rel = `${dir}/${e.name}`;
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) walkDocs(root, rel, out);
    else if (e.isFile() && e.name.endsWith('.md')) out.push(rel);
  }
  return out;
}

/** 검사할 문서 목록 — git 이 되면 추적 파일, 안 되면 docs/ 를 걷는다. info.source 에 어느 쪽인지 남긴다. */
export function listDocs(root, info = {}) {
  try {
    const files = execFileSync('git', ['-C', root, 'ls-files', '-z', '--', 'docs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter((f) => f.endsWith('.md'));
    info.source = 'git';
    return files;
  } catch {
    info.source = 'walk';
    return walkDocs(root);
  }
}

export function checkRepo(root, info = {}) {
  const files = listDocs(root, info);
  const exists = (p) => existsSync(join(root, p));
  return files.flatMap((f) => checkDoc(f, readFileSync(join(root, f), 'utf8'), exists));
}

const LABEL = { missing: '없는 대상 경로', link: '깨진 링크', empty: '빈 대상' };
export function summary(issues) {
  const n = (k) => issues.filter((i) => i.kind === k).length;
  return `없는 대상 경로 ${n('missing')}건, 깨진 링크 ${n('link')}건, 빈 대상 ${n('empty')}건`;
}

function main() {
  const warn = process.argv.includes('--warn');
  const info = {};
  let issues;
  try { issues = checkRepo(process.cwd(), info); } catch (e) {
    // 검사 자체가 못 돈 경우 — 조용히 넘어가지 않고 이유를 남긴다. --warn 이면 빌드는 계속.
    console.log(`[doc-integrity] ${warn ? 'WARN' : 'FAIL'} — 검사를 못 돌림: ${String(e?.message ?? e).slice(0, 200)}`);
    return warn ? 0 : 1;
  }
  const from = info.source === 'walk' ? ' (.git 없음 — docs/ 를 직접 걸어 검사)' : '';
  if (issues.length === 0) { console.log(`[doc-integrity] PASS — 없는 대상 경로 0 · 깨진 링크 0 · 빈 대상 0${from}`); return 0; }
  console.log(`[doc-integrity] ${warn ? 'WARN' : 'FAIL'} — ${summary(issues)}${from}${warn ? ' (prebuild 는 비차단 — 다음 개발 커밋에서 고친다)' : ''}`);
  for (const i of issues) console.log(`  - ${LABEL[i.kind]} · ${i.doc} · ${i.detail}`);
  return warn ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) process.exit(main());
