/**
 * docs-html — docs/ 안의 HTML 문서(계획서·목업)를 어드민 「서비스 문서」에서 열람하게 하는 빌드 단계
 *
 * 마크다운은 ServiceDocs 가 번들(?raw)로 렌더하지만, HTML 계획서는 자체 인라인 스크립트로 화면을
 * 그린다. 사이트 CSP(script-src 'self')는 인라인 스크립트를 막고, iframe srcdoc·blob·data 문서는
 * 부모 CSP를 그대로 물려받아 같은 이유로 막힌다. 그래서 파일을 dist/docs-html/ 로 복사하고
 * server.mjs 의 전용 경로가 **샌드박스 CSP**(불투명 출처 — 사이트 쿠키·저장소 접근 불가)로 내려준다.
 *
 * - `listDocsHtml()` : vite.config 가 빌드 타임 목록(__DOCS_HTML__)으로 쓴다. 본문은 번들에 넣지 않는다.
 * - CLI(postbuild)   : dist/docs-html/<폴더>/<파일>.html 로 복사.
 */
import { readdirSync, readFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = join(ROOT, 'docs');
/* 서버 경로 정규식과 같은 규칙 — 폴더 1단계 + 소문자·숫자·_-. 파일명만 허용 */
export const DOCS_HTML_RE = /^[a-z0-9_-]+\/[a-z0-9_.-]+\.html$/;

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : []);
}

export function listDocsHtml() {
  if (!existsSync(DOCS)) return [];
  return walk(DOCS)
    .map((abs) => relative(DOCS, abs).split('\\').join('/'))
    .filter((rel) => DOCS_HTML_RE.test(rel))
    .sort()
    .map((rel) => {
      const m = readFileSync(join(DOCS, rel), 'utf8').match(/<title>([^<]*)<\/title>/i);
      return { rel, title: m ? m[1].trim() : rel };
    });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = join(ROOT, 'dist', 'docs-html');
  const list = listDocsHtml();
  for (const { rel } of list) {
    mkdirSync(dirname(join(out, rel)), { recursive: true });
    copyFileSync(join(DOCS, rel), join(out, rel));
  }
  console.log(`[docs-html] ${list.length}건 복사 → dist/docs-html/`);
}
