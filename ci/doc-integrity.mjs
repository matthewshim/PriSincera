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
 * 사용:
 *   node ci/doc-integrity.mjs          # 위반이 있으면 목록 + exit 1
 *   node ci/doc-integrity.mjs --warn   # 위반이 있어도 exit 0 (prebuild)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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

export function checkRepo(root) {
  const files = execFileSync('git', ['-C', root, 'ls-files', '-z', '--', 'docs'], { encoding: 'utf8' }).split('\0').filter((f) => f.endsWith('.md'));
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
  let issues;
  try { issues = checkRepo(process.cwd()); } catch {
    console.log('[doc-integrity] SKIP — git 저장소가 아니다');
    return 0;
  }
  if (issues.length === 0) { console.log('[doc-integrity] PASS — 없는 대상 경로 0 · 깨진 링크 0 · 빈 대상 0'); return 0; }
  console.log(`[doc-integrity] ${warn ? 'WARN' : 'FAIL'} — ${summary(issues)}${warn ? ' (prebuild 는 비차단 — 다음 개발 커밋에서 고친다)' : ''}`);
  for (const i of issues) console.log(`  - ${LABEL[i.kind]} · ${i.doc} · ${i.detail}`);
  return warn ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) process.exit(main());
