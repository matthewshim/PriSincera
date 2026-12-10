/**
 * 어드민 내부 보고서 HTML 검사 — 저장 전에 한 번, 이 함수 하나로 (WL:iKmUh9WYZZ2IeKlZOvfH, 관문 A R3·R4·R5·R8)
 * 운영 체계 문서 저장(opmodel-store.mjs)도 같은 함수를 쓴다.
 *
 * 하나라도 걸리면 거절한다(fail closed). 결과에는 규칙 코드와 줄 번호만 싣고, 걸린 값(주소·키)은 싣지 않는다.
 * 태그 구조는 원문에서, 속성 값은 엔티티를 푼 뒤(&#106;avascript 우회 차단), 이메일·시크릿·스킴은 원문과 푼 글 둘 다에서 본다.
 * 글 속 &lt;script&gt; 같은 코드 예시는 태그가 아니므로 거절하지 않는다(보안 요약에 코드가 들어갈 수 있다).
 * 모든 검사는 선형이다(1MB 문서도 수백 ms) — 앞으로 무제한 훑는 정규식을 넣지 않는다.
 *  R3 실행: <script, on*= 이벤트 속성, javascript:/vbscript:/data:text/html URL
 *  R4 외부 로드: src·srcset·poster·background 등 로드 속성은 data:image/ 만, <link>, CSS url(원격)·@import·image-set(),
 *     CSS 역슬래시 이스케이프(u\72l · @\69mport 우회), SVG set·animate 계열(href 를 나중에 바꿈),
 *     SVG image/use/feImage 의 href 는 # · data:image/ 만. CSS 규칙은 엔티티를 푼 속성 값에도 건다(u&#114;l 우회).
 *     본문 <a href> 는 허용(뷰어가 새 창으로만 연다).
 *     주석은 HTML 규격대로 끝낸다(<!--> · <!---> 은 그 자리에서 닫힌 빈 주석, --!> 도 끝) — 주석 안에 숨긴 태그 우회 차단.
 *  심층 방어: 뷰어(SandboxDoc)가 문서 맨 앞에 CSP meta(default-src 'none')를 넣어 검사를 빠져나간 로드도 막는다(SEC-1211-01).
 *  R5 태그: iframe frame frameset object embed applet portal base form, <meta http-equiv>
 *  R8 개인정보·시크릿: 이메일 1건이라도, 레포 시크릿 스캐너 패턴(secretPatterns.mjs — ignore 표식은 여기서 인정하지 않는다)
 * 크기: 1,000,000 bytes 미만(Firestore 문서 1MiB 안쪽).
 */
import { SECRET_PATTERNS } from './secretPatterns.mjs';

export const REPORT_MAX_BYTES = 1_000_000;

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', tab: '\t', newline: '\n', sol: '/', lpar: '(', rpar: ')', period: '.', commat: '@', nbsp: ' ' };
const safeChar = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };
/** HTML 엔티티(숫자·주요 이름)를 푼다 — 검사 전용. 세미콜론 없는 숫자 엔티티도 푼다(브라우저와 같게). */
export function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-f]{1,6});?/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d{1,7});?/g, (_, d) => safeChar(parseInt(d, 10)))
    .replace(/&([a-z]{2,10});/gi, (m, n) => (NAMED[n.toLowerCase()] ?? m));
}

/* 원문 전체에 거는 규칙 — 모두 선형(앞으로 무제한 훑는 수량자 없음) */
const RAW_RULES = [
  ['R3-script', /<script\b/i],
  ['R3-on-attr', /[\s"'/]on[a-z]+\s*=/i],
  ['R4-link', /<link\b/i],
  ['R4-css-url', /url\(\s*(?!["']?\s*(?:data:image\/|#))[^)\s]/i],
  ['R4-css-import', /@import\b/i],
  ['R5-tag', /<(?:iframe|frame|frameset|object|embed|applet|portal|base|form)\b/i],
  ['R4-css-image-set', /image-set\s*\(/i],
  ['R4-svg-anim', /<(?:set|animate[a-z]*|discard)\b/i],
];
/* 속성 값(엔티티를 푼 뒤)에 거는 CSS 규칙 — style 속성·SVG 표현 속성(fill="url(...)") 모두 */
const ATTR_CSS_RULES = [
  ['R4-css-url', /url\(\s*(?!["']?\s*(?:data:image\/|#))[^)\s]/i],
  ['R4-css-import', /@import\b/i],
  ['R4-css-image-set', /image-set\s*\(/i],
];
const SVG_ANIM_TAGS = new Set(['set', 'animate', 'animatemotion', 'animatetransform', 'animatecolor', 'discard']);
/* 원문과 엔티티를 푼 글 둘 다에 거는 규칙(a&#64;b.com 은 화면에 이메일로 보인다).
   길이를 묶는다(로컬 1~64·라벨 1~63·라벨 10개) — 무제한 + 는 긴 영숫자 줄에서 O(n²) 이 되어 1MB 문서에서 멈춘다. */
const TEXT_RULES = [
  ['R8-email', /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,9}\.[A-Za-z]{2,24}/],
];
// URL 스킴은 공백·제어문자를 지운 뒤 본다(java\tscript: 우회)
const SCHEME_RE = /(?:javascript|vbscript|livescript):|data:text\/html/i;
const LOAD_ATTRS = new Set(['src', 'srcset', 'poster', 'background', 'lowsrc', 'dynsrc', 'data', 'action', 'formaction']);
const SVG_REF_TAGS = new Set(['image', 'use', 'feimage']);
const NAME_CH = /[A-Za-z0-9:-]/;
const isSpace = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';

/** 줄 번호 — 줄 시작 위치 표를 한 번 만들어 이분 탐색(선형 + log) */
function lineIndex(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return (idx) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= idx) lo = m; else hi = m - 1; } return lo + 1; };
}

/** 주석의 끝(닫는 표식 바로 뒤 위치) — HTML 규격: <!--> · <!---> 는 그 자리에서 끝, 아니면 --> 또는 --!> 중 먼저. 없으면 -1 */
export function commentEnd(html, i) {
  if (html[i + 4] === '>') return i + 5;
  if (html[i + 4] === '-' && html[i + 5] === '>') return i + 6;
  const a = html.indexOf('-->', i + 4);
  const b = html.indexOf('--!>', i + 4);
  if (a < 0 && b < 0) return -1;
  if (b < 0 || (a >= 0 && a < b)) return a + 3;
  return b + 4;
}

/** <style> 블록 안의 글(선형) — CSS 역슬래시 검사용. → [{text, at}] */
export function styleBlocks(html) {
  const out = [];
  const lower = html.toLowerCase();
  let i = lower.indexOf('<style');
  while (i >= 0) {
    const open = lower.indexOf('>', i);
    if (open < 0) break;
    const close = lower.indexOf('</style', open + 1);
    out.push({ text: html.slice(open + 1, close < 0 ? html.length : close), at: open + 1 });
    if (close < 0) break;
    i = lower.indexOf('<style', close + 7);
  }
  return out;
}

/**
 * 태그·속성을 한 번 훑는다(선형 — indexOf·문자 단위, 되짚기 없음). → [{tag, name, value, at}]
 * 주석은 규격대로 끝낸다(commentEnd). 닫히지 않은 따옴표는 문서 끝까지를 값으로 본다.
 */
export function scanAttributes(html) {
  const out = [];
  const n = html.length;
  let i = html.indexOf('<');
  while (i >= 0 && i < n) {
    if (html.startsWith('<!--', i)) { const e = commentEnd(html, i); if (e < 0) break; i = html.indexOf('<', e); continue; }
    let j = i + 1;
    if (html[j] === '/') j++;
    if (!/[A-Za-z]/.test(html[j] || '')) { i = html.indexOf('<', i + 1); continue; }
    let k = j;
    while (k < n && NAME_CH.test(html[k])) k++;
    const tag = html.slice(j, k).toLowerCase();
    const at = i;
    while (k < n && html[k] !== '>') {
      if (isSpace(html[k]) || html[k] === '/') { k++; continue; }
      const ns = k;
      while (k < n && !isSpace(html[k]) && html[k] !== '=' && html[k] !== '>' && html[k] !== '/') k++;
      const name = html.slice(ns, k).toLowerCase();
      while (k < n && isSpace(html[k])) k++;
      let value = null;
      if (html[k] === '=') {
        k++;
        while (k < n && isSpace(html[k])) k++;
        const q = html[k];
        if (q === '"' || q === "'") { const e = html.indexOf(q, k + 1); value = html.slice(k + 1, e < 0 ? n : e); k = e < 0 ? n : e + 1; }
        else { const vs = k; while (k < n && !isSpace(html[k]) && html[k] !== '>') k++; value = html.slice(vs, k); }
      }
      if (name) out.push({ tag, name, value, at });
      if (k === ns) k++;   // 진행 보장
    }
    i = k < n ? html.indexOf('<', k + 1) : -1;
  }
  return out;
}

/** → { ok, bytes, findings:[{rule, line}] }. 던지지 않는다. */
export function checkReportHtml(html) {
  if (typeof html !== 'string' || !html.trim()) return { ok: false, bytes: 0, findings: [{ rule: 'empty', line: 0 }] };
  const bytes = Buffer.byteLength(html, 'utf8');
  const findings = [];
  const seen = new Set();
  const add = (rule, line) => { const k = rule + ':' + line; if (!seen.has(k)) { seen.add(k); findings.push({ rule, line }); } };
  if (bytes >= REPORT_MAX_BYTES) add('size', 0);
  const each = (text, rules, lineOf) => {
    for (const [rule, re] of rules) for (const m of text.matchAll(new RegExp(re.source, re.flags + 'g'))) add(rule, lineOf(m.index));
  };
  const rawLine = lineIndex(html);
  each(html, RAW_RULES, rawLine);
  // <style> 안 CSS 역슬래시 이스케이프(u\72l · @\69mport) — CSS 는 엔티티는 풀지 않지만 역슬래시는 푼다
  for (const b of styleBlocks(html)) { const k = b.text.indexOf('\\'); if (k >= 0) add('R4-css-escape', rawLine(b.at + k)); }
  // 속성 — 값은 엔티티를 푼 뒤 본다(브라우저가 속성 값의 엔티티를 풀기 때문)
  for (const { tag, name, value, at } of scanAttributes(html)) {
    if (SVG_ANIM_TAGS.has(tag)) add('R4-svg-anim', rawLine(at));
    const dv = value == null ? '' : decodeEntities(value);
    for (const [rule, re] of ATTR_CSS_RULES) if (re.test(dv)) add(rule, rawLine(at));
    if (name === 'style' && dv.includes('\\')) add('R4-css-escape', rawLine(at));
    const v = value == null ? '' : decodeEntities(value).replace(/[\u0000- ]/g, '');
    if (tag === 'meta' && name === 'http-equiv') add('R5-meta-refresh', rawLine(at));
    if (value != null && SCHEME_RE.test(v)) add('R3-scheme', rawLine(at));
    if (LOAD_ATTRS.has(name) && value != null && !/^data:image\//i.test(v)) add(v.includes('//') ? 'R4-remote-src' : 'R4-src-not-data', rawLine(at));
    if (SVG_REF_TAGS.has(tag) && (name === 'href' || name === 'xlink:href') && !/^(?:#|data:image\/)/i.test(v)) add('R4-svg-href', rawLine(at));
  }
  const decoded = decodeEntities(html);
  for (const text of decoded === html ? [html] : [html, decoded]) {
    each(text, TEXT_RULES, text === html ? rawLine : lineIndex(text));
    text.split('\n').forEach((line, i) => {
      if (SCHEME_RE.test(line.replace(/[\u0000- ]/g, ''))) add('R3-scheme', i + 1);
      for (const { name, re } of SECRET_PATTERNS) if (re.test(line)) add('R8-secret:' + name, i + 1);
    });
  }
  findings.sort((a, b) => a.line - b.line || (a.rule < b.rule ? -1 : 1));
  return { ok: findings.length === 0, bytes, findings };
}

export class ReportHtmlError extends Error {
  constructor(message, findings = [], status = 400) { super(message); this.findings = findings; this.status = status; }
}

/** 저장 경로용 — 통과면 bytes, 아니면 ReportHtmlError(규칙·줄만). */
export function validateReportHtml(html) {
  const r = checkReportHtml(html);
  if (r.ok) return r.bytes;
  const head = r.findings.slice(0, 20).map((f) => f.rule + '@' + f.line).join(', ');
  const status = r.findings.some((f) => f.rule === 'size') ? 413 : 400;
  // i18n-ok: CLI·서버 저장 경로 전용 메시지(화면에 내지 않음, 작업 일지 모델과 같은 ko 단일 운영)
  throw new ReportHtmlError('보고서 HTML 검사 불통과 ' + r.findings.length + '건: ' + head + (r.findings.length > 20 ? ' …' : ''), r.findings, status); // i18n-ok
}
