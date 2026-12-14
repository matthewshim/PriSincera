/* 체험형 대시보드 HTML 읽기 (WL:rDCaIHUQ9tfccHHEkK8c) — 시험에서 크기별·상태별로 화면에 보이는 글자를 꺼낸다. */
const VOID = new Set(['meta', 'br', 'hr', 'input', 'col']);
const P = 'dash-demo-';

export function parse(html) {
  const root = { tag: '', cls: [], kids: [] }, stack = [root];
  for (const m of html.replace(/<style>[\s\S]*?<\/style>/g, '').matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*?)(\/?)>|([^<]+)/gi)) {
    const top = stack.at(-1);
    if (m[5]) { top.kids.push(m[5]); continue; }
    if (m[1]) { stack.pop(); continue; }
    const at = Object.fromEntries([...m[3].matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map((x) => [x[1], x[2] ?? '']));
    const n = { tag: m[2], at, cls: (at.class || '').split(/\s+/).filter(Boolean).map((c) => c.replace(P, '')), kids: [] };
    top.kids.push(n);
    if (!VOID.has(n.tag) && !m[4]) stack.push(n);
  }
  return root;
}
/* state 에서 안 보이는 갈래를 뺀 사본 */
export const inState = (n, state) => ({ ...n, kids: n.kids.filter((k) => typeof k === 'string' || !k.cls.includes('v') || k.cls.includes(`v-${state}`)).map((k) => (typeof k === 'string' ? k : inState(k, state))) });
/* '.a' 는 클래스, 'tr' 은 태그, '#x' 는 id(접두어 뺌) */
export function all(n, q) {
  const hit = (k) => (q[0] === '.' ? k.cls.includes(q.slice(1)) : q[0] === '#' ? k.at.id === P + q.slice(1) : k.tag === q), out = [];
  const walk = (x) => x.kids.forEach((k) => { if (typeof k !== 'string') { if (hit(k)) out.push(k); walk(k); } });
  walk(n);
  return out;
}
export const one = (n, q) => { const r = all(n, q); if (r.length !== 1) throw new Error(`${q} 이(가) ${r.length}개`); return r[0]; };
export const text = (n) => (typeof n === 'string' ? n : n.kids.map(text).join('')).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const cells = (tr) => tr.kids.filter((k) => k.tag === 'th' || k.tag === 'td').map(text);
