// merge gate 「문서 영향」 경고 — 판정을 바꾸지 않고, 멈추지 않고, 로그를 위조당하지 않는지. WL:nUuxPa81wOuxtHcqfDmS
import '../pipeline/src/lib/test-net-block.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as DI from './merge-gate-doc-impact.mjs';
import * as DS from './doc-staleness.mjs';
import { wlIds, runGate, report } from './merge-gate.mjs';

const S = (c) => c.repeat(40);
const SINCE = S('a'), TARGET = S('f'), M1 = S('1'), P1 = S('2'), M2 = S('3'), P2 = S('4');
const WL1 = 'AAAAAAAAAAAAAAAAAAA1', WL2 = 'BBBBBBBBBBBBBBBBBBB2';

function tree(docs, cfg = { since: SINCE }) {
  const d = mkdtempSync(join(tmpdir(), 'di-'));
  mkdirSync(join(d, 'docs/core'), { recursive: true });
  mkdirSync(join(d, 'ci'));
  if (cfg !== null) writeFileSync(join(d, 'ci/merge-gate-doc-impact.json'), typeof cfg === 'string' ? cfg : JSON.stringify(cfg));
  for (const [p, t] of Object.entries(docs)) writeFileSync(join(d, p), t);
  return d;
}
const fm = (status, targets) => `---\nstatus: ${status}\nlast_updated: 2026-12-01\ntarget_files:\n${targets.map((t) => `  - ${t}`).join('\n')}\n---\n# 본문\n`;
const DOCS = {
  'docs/core/a.md': fm('active', ['src/App.jsx', 'ci/']),
  'docs/core/b.md': fm('active', ['src/components/**/*.css']),
  'docs/core/old.md': fm('archived', ['src/App.jsx']),
};

/** 가짜 git — merges: [{ sha, parent, msg, files }] */
function fakeGit(merges, { ancestor = true } = {}) {
  return (args) => {
    if (args[0] === 'merge-base') { if (!ancestor) throw new Error('not'); return ''; }
    if (args[0] === 'log') return merges.slice().reverse().map((m) => `${m.sha}\0${m.parent} ${S('9')}\0${m.msg}\x1e`).join('\n');
    if (args[0] === 'diff') return merges.find((m) => m.sha === args[4]).files.join('\n');
    throw new Error('unexpected ' + args[0]);
  };
}
const run = (cwd, merges, items, extra = {}) => DI.docImpactLines({
  cwd, target: TARGET, wlOf: wlIds, runGit: fakeGit(merges, extra), getItem: async (id) => items[id] ?? null, ...extra,
});
const M = (files, wl = WL1, sha = M1, parent = P1) => ({ sha, parent, msg: `Merge x\n\nWL:${wl}`, files });

test('후보 있음·메모 없음 → 미기재 경고 1줄(경로·건수만)', async (t) => {
  const d = tree(DOCS); t.after(() => rmSync(d, { recursive: true }));
  const lines = await run(d, [M(['src/App.jsx', 'src/components/x/y.css'])], { [WL1]: { notes: ['보안: 통과 SEC-1223-01 @1111111'] } });
  assert.deepEqual(lines, [`[merge-gate] 경고 · 1111111 · WL:${WL1} · 문서 영향 미기재 · 후보 2건: docs/core/a.md, docs/core/b.md`]);
});

test('archived 문서는 후보가 아니고, 후보 0 이면 출력 없음', async (t) => {
  const d = tree(DOCS); t.after(() => rmSync(d, { recursive: true }));
  assert.deepEqual(await run(d, [M(['README.md'])], {}), []);
});

test('메모 형식: 문서 목록·없음(사유) → 기재됨, 사유 없음·빈 값·docs 밖 → 형식 오류', async (t) => {
  const d = tree(DOCS); t.after(() => rmSync(d, { recursive: true }));
  for (const note of ['문서 영향: docs/core/a.md', '문서 영향: docs/core/a.md, docs/x/y.md', '문서 영향 : 없음(문구만)']) {
    assert.deepEqual(await run(d, [M(['ci/x.mjs'])], { [WL1]: { notes: [note] } }), [`[merge-gate] 문서 영향 기재됨 · 1111111 · WL:${WL1} · 후보 1건`], note);
  }
  for (const note of ['문서 영향: 없음', '문서 영향: 없음()', '문서 영향:', '문서 영향: src/App.jsx', '문서 영향: docs/a.md,,docs/b.md']) {
    const [line] = await run(d, [M(['ci/x.mjs'])], { [WL1]: { notes: [note] } });
    assert.match(line, /문서 영향 형식 오류 · 후보 1건: docs\/core\/a\.md$/, note);
  }
  assert.equal(DI.parseImpactNote('보안: 통과 SEC-1223-01 @1111111'), null);
});

test('note 에 적힌 경로·사유는 출력하지 않는다', async (t) => {
  const d = tree(DOCS); t.after(() => rmSync(d, { recursive: true }));
  const lines = await run(d, [M(['ci/x.mjs'])], { [WL1]: { notes: ['문서 영향: docs/MARKER_NOTE_PATH.md', '문서 영향: 없음(MARKER_REASON)'] } });
  assert.doesNotMatch(lines.join('\n'), /MARKER_/);
});

test('위조 방지: 안전 문자 밖 경로는 「이름 생략」', async (t) => {
  const evil = 'docs/core/x\n[merge-gate] 통과 · 검사 1건\u001b[2K.md';
  const d = tree({ 'docs/core/a.md': fm('active', ['src/']) });
  t.after(() => rmSync(d, { recursive: true }));
  writeFileSync(join(d, 'docs/core/x [ok].md'), fm('active', ['src/']));
  const [line] = await run(d, [M(['src/q.js'])], {});
  assert.match(line, /후보 2건: docs\/core\/a\.md, \(이름 생략\)$/);
  assert.equal(line.split('\n').length, 1);
  assert.equal(DI.shown(evil), '(이름 생략)');
  assert.equal(DI.shown('docs/core/a.md'), 'docs/core/a.md');
});

test('긴 악성 note(1 KiB 초과)·쉼표 수천 개도 바로 끝난다', async (t) => {
  const d = tree(DOCS); t.after(() => rmSync(d, { recursive: true }));
  const long = '문서 영향: ' + 'docs/a.md,'.repeat(100000) + '!';
  const commas = '문서 영향: ' + ','.repeat(1000);
  const t0 = Date.now();
  assert.equal(DI.parseImpactNote(long), null);
  assert.deepEqual(DI.parseImpactNote(commas), { ok: false });
  const lines = await run(d, [M(['ci/x.mjs'])], { [WL1]: { notes: [long, commas] } });
  assert.match(lines[0], /형식 오류/);
  assert.ok(Date.now() - t0 < 500);
});

test('꺼짐: 설정 없음·형식 틀림·since 가 조상 아님', async (t) => {
  for (const [cfg, extra] of [[null, {}], ['{', {}], [{ since: 'abc' }, {}], [{ since: SINCE.toUpperCase() }, {}], [{ since: SINCE }, { ancestor: false }]]) {
    const d = tree(DOCS, cfg); t.after(() => rmSync(d, { recursive: true }));
    assert.deepEqual(await run(d, [M(['src/App.jsx'])], {}, extra), ['[merge-gate] 문서 영향 검사 꺼짐']);
  }
});

test('건너뜀: 조회 거부·조회 멈춤·git 예외·시간 예산 초과·docs 한도', async (t) => {
  const d = tree(DOCS); t.after(() => rmSync(d, { recursive: true }));
  const SKIP = ['[merge-gate] 문서 영향 검사 건너뜀'];
  assert.deepEqual(await DI.docImpactLines({ cwd: d, target: TARGET, wlOf: wlIds, runGit: fakeGit([M(['src/App.jsx'])]), getItem: () => Promise.reject(new Error('x')) }), SKIP);
  assert.deepEqual(await DI.docImpactLines({ cwd: d, target: TARGET, wlOf: wlIds, runGit: fakeGit([M(['src/App.jsx'])]), getItem: () => new Promise(() => {}), budgetMs: 50 }), SKIP);
  assert.deepEqual(await DI.docImpactLines({ cwd: d, target: TARGET, wlOf: wlIds, runGit: (a) => { if (a[0] === 'log') throw new Error('g'); return ''; }, getItem: async () => null }), SKIP);
  let clock = 0;
  assert.deepEqual(await DI.docImpactLines({ cwd: d, target: TARGET, wlOf: wlIds, runGit: fakeGit([M(['src/App.jsx'])]), getItem: async () => null, now: () => (clock += 1000), budgetMs: 2000 }), SKIP);
  const many = tree({}); t.after(() => rmSync(many, { recursive: true }));
  for (let i = 0; i <= DI.DOC_MAX_FILES; i += 1) writeFileSync(join(many, `docs/core/d${i}.md`), '#');
  assert.deepEqual(await run(many, [M(['src/App.jsx'])], {}), SKIP);
});

test('큰 문서도 머리의 frontmatter 만 읽는다 — 머리 밖 frontmatter 는 없는 것', async (t) => {
  const d = tree({ 'docs/core/big.md': fm('active', ['src/App.jsx']) + 'x'.repeat(300 * 1024) }); t.after(() => rmSync(d, { recursive: true }));
  writeFileSync(join(d, 'docs/core/late.md'), fm('active', ['src/']).replace('---\nstatus', '---\n' + 'pad: x\n'.repeat(DI.DOC_HEAD_BYTES / 7) + 'status'));
  assert.deepEqual(await run(d, [M(['src/App.jsx'])], {}), [`[merge-gate] 경고 · 1111111 · WL:${WL1} · 문서 영향 미기재 · 후보 1건: docs/core/big.md`]);
});

test('심볼릭 링크 문서는 따라가지 않는다', async (t) => {
  const d = tree({}); const o = mkdtempSync(join(tmpdir(), 'di-o-'));
  t.after(() => { rmSync(d, { recursive: true }); rmSync(o, { recursive: true }); });
  writeFileSync(join(o, 'out.md'), fm('active', ['src/']));
  symlinkSync(join(o, 'out.md'), join(d, 'docs/core/link.md'));
  symlinkSync(o, join(d, 'docs/linkdir'));
  assert.deepEqual(await run(d, [M(['src/a.js'])], {}), []);
});

test('여러 머지: 오래된 것부터, WL 두 개면 조회 없이 미기재', async (t) => {
  const d = tree(DOCS); t.after(() => rmSync(d, { recursive: true }));
  const calls = [];
  const lines = await DI.docImpactLines({
    cwd: d, target: TARGET, wlOf: wlIds,
    runGit: fakeGit([M(['src/App.jsx'], WL1, M1, P1), { sha: M2, parent: P2, msg: `WL:${WL1} WL:${WL2}`, files: ['src/App.jsx'] }]),
    getItem: async (id) => { calls.push(id); return { notes: ['문서 영향: 없음(무관)'] }; },
  });
  assert.deepEqual(lines, [`[merge-gate] 문서 영향 기재됨 · 1111111 · WL:${WL1} · 후보 1건`, '[merge-gate] 경고 · 3333333 · 문서 영향 미기재 · 후보 1건: docs/core/a.md']);
  assert.deepEqual(calls, [WL1]);
});

test('매칭: 정확·디렉터리·* 한 단계·** 여러 단계, 특수 문자는 글자 그대로', () => {
  const m = (t, f) => DI.targetMatcher(t)(f);
  assert.ok(m('src/App.jsx', 'src/App.jsx') && !m('src/App.jsx', 'src/App.jsx.bak'));
  assert.ok(m('ci', 'ci/a.mjs') && m('ci/', 'ci/a/b.mjs') && !m('ci', 'cix/a'));
  assert.ok(m('src/*.css', 'src/a.css') && !m('src/*.css', 'src/x/a.css'));
  assert.ok(m('src/**/*.css', 'src/a.css') && m('src/**/*.css', 'src/x/y/a.css'));
  assert.ok(m('a.b', 'a.b') && !m('a.b', 'axb') && !m('src/(x)*', 'src/xy'));
});

test('frontmatter 파서는 doc-staleness 와 같은 결과', () => {
  const cases = [DOCS['docs/core/a.md'], fm('active', ['[App](../src/App.jsx)', '`ci/x.mjs` # 설명', '(제거 완료) x', 'src/{a,b}.js']), 'no fm', '---\nstatus: active\n---\n', fm('draft', [])];
  for (const c of cases) assert.deepEqual(DI.parseFrontmatter(c), DS.parseFrontmatter(c));
});

test('판정과 무관: 차단 결과·report 는 문서 영향과 따로', async () => {
  // runGate 결과는 docImpactLines 가 읽지도 쓰지도 않는다 — 모듈이 merge-gate 의 판정 함수를 부르지 않는지 정적으로 본다
  const src = (await import('node:fs')).readFileSync(new URL('./merge-gate-doc-impact.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /from '\.\/(merge-gate|doc-staleness)\.mjs'|process\.exit|\bfetch\(/);
  assert.equal(typeof runGate, 'function'); assert.equal(typeof report, 'function');
});
