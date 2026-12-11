// 오류 문구 응답 노출 정적 검사 (WL:ztxx7howx4upx1LdbRx9 — R-7, SEC-1211-07 관문 A E3)
// 잡는 형태: <오류변수>.message · String(<오류변수>) · `${<오류변수>}` · <오류변수>.toString() · <…errors>.join(
//   오류변수 = e · ex · err · error · …Err · …Error · …err · …error (parseError·recoveryError 같은 변형 포함)
// 두 겹:
//   A) 응답 호출 인자 — res.json( · res.send( · res.status(…).json( · res.status(…).send( 의 괄호 안 전체(여러 줄 포함)
//   B) 라우터 파일(*-api.mjs·server.mjs)에서는 로그 호출(console.*) 밖의 모든 사용 — 배열에 모았다가 응답하는 우회(debugErrors 등)까지
// 허용: 같은 행에 `instanceof <이름>Error` 분기가 있는 경우(직접 만든 오류 클래스의 문구), 그리고 B 에서 redactSecrets( 로 감싼 저장·로그 문구.
// 주석과 console.*(…) 호출 안은 보지 않는다(로그에는 남겨야 한다).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ERRV = String.raw`(?:e|ex|err|error|[A-Za-z_$][\w$]*(?:Err|Error|err|error))`;
export const LEAK_PATTERNS = [
  ['message', new RegExp(String.raw`(?<![\w$.])${ERRV}\s*\??\.\s*message\b`)],
  ['String()', new RegExp(String.raw`\bString\(\s*${ERRV}\s*\)`)],
  ['template', new RegExp(String.raw`\$\{\s*${ERRV}\s*\}`)],
  ['toString()', new RegExp(String.raw`(?<![\w$.])${ERRV}\s*\??\.\s*toString\(\s*\)`)],
  ['errors.join', new RegExp(String.raw`\b[\w$]*[Ee]rrors?\s*\.\s*join\(`)],
];
const ALLOW_LINE = /\binstanceof\s+[A-Z][\w$]*Error\b/;

/** 주석을 공백으로 지운다(줄바꿈 보존). 문자열·템플릿 안은 그대로 둔다 — 템플릿 안 ${err.message} 도 봐야 한다. */
export function stripComments(src) {
  let out = ''; let i = 0; const n = src.length; let q = null;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (q) { out += c; if (c === '\\') { out += d ?? ''; i += 2; continue; } if (c === q) q = null; i++; continue; }
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') { out += ' '; i++; } continue; }
    if (c === '/' && d === '*') { out += '  '; i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { out += src[i] === '\n' ? '\n' : ' '; i++; } out += '  '; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') q = c;
    out += c; i++;
  }
  return out;
}

/** start 위치의 '(' 와 짝인 ')' 까지의 끝 인덱스(문자열 안 괄호는 무시) */
function closeParen(src, start) {
  let depth = 0; let q = null;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; else if (q === '`' && c === '$' && src[i + 1] === '{') { /* 템플릿 식 — 괄호 세기는 그대로 */ } continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (depth === 0) return i; }
  }
  return src.length - 1;
}

/** console.*(…) 호출 안을 공백으로(줄바꿈 보존) */
export function stripConsole(src) {
  let out = src; const re = /\bconsole\s*\.\s*(?:log|warn|error|info|debug)\s*\(/g; let m;
  while ((m = re.exec(out))) {
    const open = m.index + m[0].length - 1; const end = closeParen(out, open);
    out = out.slice(0, m.index) + out.slice(m.index, end + 1).replace(/[^\n]/g, ' ') + out.slice(end + 1);
    re.lastIndex = m.index + 1;
  }
  return out;
}

const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;
const kindsIn = (text) => LEAK_PATTERNS.filter(([, p]) => p.test(text)).map(([k]) => k);

/** 한 파일 검사 → [{ line, kind, layer }] (값·원문은 싣지 않는다) */
export function scanSource(src, { router = true } = {}) {
  const code = stripConsole(stripComments(src));
  const lines = code.split('\n'); const found = [];
  const respRe = /\bres\s*(?:\.\s*status\s*\([^()]*\)\s*)?\.\s*(?:json|send)\s*\(/g; let m;
  while ((m = respRe.exec(code))) {
    const open = m.index + m[0].length - 1; const end = closeParen(code, open);
    const startLine = lineOf(code, m.index);
    if (ALLOW_LINE.test(lines[startLine - 1])) continue;
    const span = code.slice(open, end + 1);
    span.split('\n').forEach((t, k) => { for (const kind of kindsIn(t)) found.push({ line: startLine + k, kind, layer: 'A' }); });
  }
  if (router) lines.forEach((t, i) => {
    if (ALLOW_LINE.test(t) || /\bredactSecrets\(/.test(t)) return;
    for (const kind of kindsIn(t)) if (!found.some((f) => f.line === i + 1 && f.kind === kind)) found.push({ line: i + 1, kind, layer: 'B' });
  });
  return found.sort((a, b) => a.line - b.line);
}

export const ROUTER_FILES = (root) => fs.readdirSync(root).filter((f) => /-api\.mjs$/.test(f) || f === 'server.mjs');
export const RESPONSE_ONLY_FILES = ['admin-authz.mjs'];   // 응답 호출(A)만 — 오류 분류 함수(authPermissionHint)는 문구를 고정 안내문으로 바꿀 뿐 응답하지 않는다

export function scanRepo(root) {
  const out = [];
  for (const f of ROUTER_FILES(root)) for (const x of scanSource(fs.readFileSync(path.join(root, f), 'utf8'), { router: true })) out.push({ file: f, ...x });
  for (const f of RESPONSE_ONLY_FILES) if (fs.existsSync(path.join(root, f))) for (const x of scanSource(fs.readFileSync(path.join(root, f), 'utf8'), { router: false })) out.push({ file: f, ...x });
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const bad = scanRepo(root);
  for (const b of bad) console.error(`[error-leak] ${b.file}:${b.line} ${b.kind} (${b.layer === 'A' ? '응답 인자' : '로그 밖 사용'})`);
  console.log(`[error-leak] ${bad.length ? 'FAIL' : 'PASS'} — 위반 ${bad.length}건 (${ROUTER_FILES(root).length + RESPONSE_ONLY_FILES.length}개 파일)`);
  process.exit(bad.length ? 1 : 0);
}
