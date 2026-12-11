// placeholder 이메일 예시 도메인 검사 (WL:ekDKkv4Whvp31MnV3GUq)
// 입력칸 placeholder 에 실제 도메인 주소가 들어가면 화면·번들로 그대로 공개된다. 예시는 RFC 2606 예약 도메인만 쓴다.
// 대상: src 아래 jsx·js·mjs 의 'placeholder' 가 든 행(속성·t() 기본값·객체 키 *Placeholder 모두),
//       src 아래 json 의 키 이름에 placeholder 가 든 문자열 값.
// 결과·실패 메시지에는 파일·행(또는 키 경로)만 남긴다 — 주소 값은 출력하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const EMAIL_RE = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
export const EXAMPLE_DOMAIN_RE = /^(?:[A-Za-z0-9-]+\.)*example\.(?:com|org|net)$/i;
const isBadEmailIn = (s) => [...String(s).matchAll(EMAIL_RE)].some((m) => !EXAMPLE_DOMAIN_RE.test(m[1]));

/** 코드 텍스트에서 placeholder 가 든 행 중 예시 도메인이 아닌 주소가 있는 행 */
export function scanCode(text, file) {
  const out = [];
  String(text).split('\n').forEach((ln, i) => { if (/placeholder/i.test(ln) && isBadEmailIn(ln)) out.push({ file, where: `${i + 1}행` }); });
  return out;
}

/** JSON 객체에서 키 이름에 placeholder 가 든 문자열 값 중 예시 도메인이 아닌 주소가 있는 것 */
export function scanJson(obj, file) {
  const out = [];
  const walk = (v, keyPath, underPh) => {
    if (typeof v === 'string') { if (underPh && isBadEmailIn(v)) out.push({ file, where: keyPath.join('.') }); return; }
    if (v && typeof v === 'object') for (const [k, c] of Object.entries(v)) walk(c, [...keyPath, k], underPh || /placeholder/i.test(k));
  };
  walk(obj, [], false);
  return out;
}

export const formatFinding = (f) => `${f.file} ${f.where} — placeholder 이메일은 example.com·example.org·example.net 만 (값은 출력하지 않음)`;

export function scanTree(root) {
  const out = [];
  const visit = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { visit(p); continue; }
      const rel = path.relative(root, p);
      if (/\.(jsx|js|mjs)$/.test(e.name)) out.push(...scanCode(fs.readFileSync(p, 'utf8'), rel));
      else if (/\.json$/.test(e.name)) out.push(...scanJson(JSON.parse(fs.readFileSync(p, 'utf8')), rel));
    }
  };
  visit(path.join(root, 'src'));
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const bad = scanTree(root);
  for (const f of bad) console.error('[placeholder-email] ' + formatFinding(f));
  console.log(`[placeholder-email] ${bad.length ? 'FAIL' : 'PASS'} — 위반 ${bad.length}건`);
  process.exit(bad.length ? 1 : 0);
}
