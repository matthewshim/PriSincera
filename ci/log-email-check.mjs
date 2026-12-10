/**
 * 정적 검사 — console.* 호출에 이메일 변수가 마스킹 없이 들어가면 위반(SEC-1210-18).
 * 대상: 서버 진입점(*.mjs 루트), src/data, pipeline/src(테스트 제외).
 * 판정: console.log|info|warn|error|debug( … ) 인자 안에서
 *   - 템플릿 보간 ${ … } 의 식이 이메일 계열 식별자(email·to·recipient·addr·tokenEmail 등)를 담고 maskEmail( 로 감싸지 않은 경우
 *   - 쉼표로 넘긴 인자가 그 식별자 자체인 경우
 * 실행: node ci/log-email-check.mjs  (위반이 있으면 목록을 찍고 exit 1)
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const EMAIL_IDENT = /(?:^|[^\w$])((?:[\w$]+\.)*(?:email|emails|tokenEmail|to|recipient|recipients|addr|address|mailTo)(?:\.[\w$]+)*)\b/i;

function* files(dir, filter) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'tests' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p, filter);
    else if (filter(p)) yield p;
  }
}

export function targets(root = '.') {
  const out = [];
  for (const n of readdirSync(root)) if (n.endsWith('.mjs') && statSync(join(root, n)).isFile()) out.push(join(root, n));
  for (const d of ['src/data', 'pipeline/src']) out.push(...files(join(root, d), (p) => /\.m?js$/.test(p)));
  return out.map((p) => p.replace(/^\.\//, ''));
}

/** 괄호 짝을 세어 console.x( … ) 인자 원문을 뽑는다(문자열·템플릿 안의 괄호는 대충 무시 — 로그 문장용으로 충분) */
function consoleCalls(src) {
  const out = [];
  const re = /console\.(?:log|info|warn|error|debug)\s*\(/g;
  for (let m; (m = re.exec(src));) {
    let d = 1, i = re.lastIndex, inStr = null;
    for (; i < src.length && d; i++) {
      const c = src[i];
      if (inStr) { if (c === '\\') i++; else if (c === inStr) inStr = null; else if (inStr === '`' && c === '$' && src[i + 1] === '{') { /* 보간은 아래에서 별도 처리 */ } continue; }
      if (c === '"' || c === "'") inStr = c;
      else if (c === '`') inStr = '`';
      else if (c === '(') d++;
      else if (c === ')') d--;
    }
    out.push({ index: m.index, args: src.slice(re.lastIndex, i - 1) });
  }
  return out;
}

function interpolations(args) {
  const out = []; const re = /\$\{/g;
  for (let m; (m = re.exec(args));) {
    let d = 1, i = re.lastIndex;
    for (; i < args.length && d; i++) { if (args[i] === '{') d++; else if (args[i] === '}') d--; }
    out.push(args.slice(re.lastIndex, i - 1));
  }
  return out;
}

const unmasked = (expr) => EMAIL_IDENT.test(expr) && !/^\s*maskEmail\(/.test(expr);

export function scanSource(src) {
  const hits = [];
  for (const { index, args } of consoleCalls(src)) {
    const line = src.slice(0, index).split('\n').length;
    const exprs = interpolations(args);
    // 템플릿·문자열을 지운 뒤 남는 최상위 인자
    const bare = args.replace(/`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""').split(',').map((s) => s.trim());
    for (const e of [...exprs, ...bare]) if (unmasked(e)) { hits.push({ line, expr: e.trim() }); }
  }
  return hits;
}

export function scan(root = '.') {
  const all = [];
  for (const f of targets(root)) for (const h of scanSource(readFileSync(join(root, f), 'utf8'))) all.push({ file: f, ...h });
  return all;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const hits = scan();
  for (const h of hits) console.log(`${h.file}:${h.line}  ${h.expr}`);
  console.log(`위반 ${hits.length}건`);
  process.exit(hits.length ? 1 : 0);
}
