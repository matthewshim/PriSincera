// 다이어리 입력 칸 글자 16px 이상(WL:5f6LgBLBLdUxDArzHSDC) — iOS Safari 는 16px 보다 작은 입력 칸에 초점이 가면 화면을 확대한 채 둔다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(p, 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const DIR = 'src/components/relearn';
const css = noComments(read(`${DIR}/ReLearnDiary.css`));
const NARROW = '@media not all and (min-width: 1024px)';

/** 1024 미만 블록들 — [시작 위치, 본문] */
function narrowBlocks(s) {
  const out = [];
  for (let i = s.indexOf(NARROW); i >= 0; i = s.indexOf(NARROW, i + 1)) {
    const a = s.indexOf('{', i); let d = 1; let j = a + 1;
    while (d) { if (s[j] === '{') d++; else if (s[j] === '}') d--; j++; }
    out.push([i, s.slice(a + 1, j - 1)]);
  }
  return out;
}
// 입력 칸마다: JSX 에서 알아보는 글자 → 그 칸의 글자 크기를 정하는 선택자
const FIELDS = [
  ['ReflectionSection.jsx', 'className="rl-reflect-area"', '.dy-rec .rl-reflect-area'],
  ['OrbitSection.jsx', 'className="dy-addr-in"', '.dy-addr-in'],
  ['OrbitSection.jsx', 'className="dy-osearch-in"', '.dy-osearch-in'],
  ['DiaryDecisions.jsx', 'type="text"', '.dy-f input[type="text"]'],
  ['DiaryDecisions.jsx', '<textarea', '.dy-f textarea'],
  ['DiaryDecisions.jsx', 'className="dy-rv-date"', '.dy-rv-date'],
];

test('1024 미만에서 다이어리 입력 칸은 모두 --fs-base(16px)이고, 뒤에서 다시 줄이지 않는다', () => {
  assert.match(read('src/styles/index.css'), /--fs-base:\s*1(\.0+)?rem;/);
  const hit = narrowBlocks(css).flatMap(([at, body]) => [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => /font-size:\s*var\(--fs-base\)/.test(m[2])).map((m) => ({ at, sels: m[1].split(',').map((x) => x.trim()) })));
  for (const [, , sel] of FIELDS) {
    const r = hit.find((h) => h.sels.includes(sel));
    assert.ok(r, `${sel}: 1024 미만 16px 규칙 없음`);
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!m[1].split(',').map((x) => x.trim()).includes(sel) || !/font-size:/.test(m[2])) continue;
      assert.ok(m.index < r.at || /font-size:\s*var\(--fs-base\)/.test(m[2]), `${sel}: 16px 규칙 뒤에서 글자 크기를 다시 정함`);
    }
  }
});

test('다이어리 컴포넌트에 목록 밖 입력 칸이 없다(새 칸은 CSS 규칙과 이 목록에 함께 더한다)', () => {
  const found = fs.readdirSync(DIR).filter((f) => f.endsWith('.jsx')).flatMap((f) =>
    // '=>' 의 '>' 에서 끊기지 않게 '/>' 까지 읽는다
    [...read(`${DIR}/${f}`).matchAll(/<(?:input|textarea|select)\b[\s\S]*?\/>/g)].filter((m) => !/type="(checkbox|radio)"/.test(m[0])).map((m) => [f, m[0]]));
  for (const [f, tag] of found) assert.ok(FIELDS.some(([ff, mark]) => ff === f && tag.includes(mark)), `${f}: 목록에 없는 입력 칸 ${tag.slice(0, 80)}`);
  for (const [f, mark] of FIELDS) assert.ok(found.some(([ff, tag]) => ff === f && tag.includes(mark)), `${f}: ${mark} 를 찾지 못함`);
});

test('확대를 막지 않는다 — viewport 에 user-scalable·maximum-scale 없음(접근성)', () => {
  const vp = read('index.html').match(/<meta name="viewport"[^>]*>/)[0];
  assert.doesNotMatch(vp, /user-scalable|maximum-scale/);
});
