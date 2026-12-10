// Dockerfile 런타임 COPY 대조 — server.mjs 에서 상대 import 로 닿는 파일이 모두 런타임 이미지에 들어가는지 본다.
// 계기: 2026-12-11 새 루트 모듈(reports-api.mjs·report-store.mjs)이 COPY 목록에 없어 새 리비전이 기동 직후 죽었다
//       (ERR_MODULE_NOT_FOUND). 빌드는 통과하고 배포 단계에서야 드러나므로 prebuild 에서 막는다.
// 범위: 정적 문자열 상대 경로(from './x' · import('./x'))만. 주석은 지우고 본다. 패키지 import 는 npm ci 가 맡는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Dockerfile 마지막 단계(런타임)의 COPY 원본 경로들. --from 복사는 빌드 산출물이라 제외 */
export function runtimeCopies(dockerfile) {
  const at = dockerfile.search(/^FROM\s[^\n]*$(?![\s\S]*^FROM\s)/m);
  const rt = at < 0 ? dockerfile : dockerfile.slice(at);
  const out = [];
  for (const m of rt.matchAll(/^COPY\s+(?!--from)(.+)$/gm)) {
    const parts = m[1].trim().split(/\s+/);
    parts.pop(); // 대상
    for (const p of parts) out.push(p.replace(/^\.\//, '').replace(/\/$/, ''));
  }
  return out;
}

const globRe = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$');

export function inImage(rel, copies) {
  return copies.some((c) => (c.includes('*') ? globRe(c).test(rel) : rel === c || rel.startsWith(c + '/')));
}

export function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** entry 에서 상대 import 를 재귀로 따라가 { reached, missing } — missing 은 이미지에 없거나 레포에도 없는 경로 */
export function checkDockerCopies(repo, { entry = 'server.mjs', read = (p) => fs.readFileSync(p, 'utf8'), exists = fs.existsSync } = {}) {
  const copies = runtimeCopies(read(path.join(repo, 'Dockerfile')));
  const seen = new Set();
  const missing = [];
  const walk = (rel, from) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    if (!exists(path.join(repo, rel))) { missing.push({ file: rel, from, why: '레포에 없음' }); return; }
    if (!inImage(rel, copies)) missing.push({ file: rel, from, why: 'Dockerfile 런타임 COPY 에 없음' });
    const src = stripComments(read(path.join(repo, rel)));
    for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s*)['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      walk(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])), rel);
    }
  };
  walk(entry, '(entry)');
  return { copies, reached: seen.size, missing };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const repo = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const { reached, missing } = checkDockerCopies(repo);
  if (missing.length) {
    console.error(`[docker-copy] ERROR — 런타임 이미지에 없는 모듈 ${missing.length}건 (server.mjs 에서 ${reached}개 파일 추적)`);
    for (const x of missing) console.error(`  ✗ ${x.file} — ${x.why} (import: ${x.from})`);
    console.error('  ↳ Dockerfile 런타임 단계에 COPY 를 추가하십시오.');
    process.exit(1);
  }
  console.log(`[docker-copy] PASS — server.mjs 에서 닿는 ${reached}개 파일 모두 런타임 이미지에 있음`);
}
