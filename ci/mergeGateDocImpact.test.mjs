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

// ── 상수·정규식 고정(QC 12/23 변이 시험: 값을 키우거나 정규식을 느슨하게 해도 통과하던 6가지) ──
test('고정 값: 1024·2초·500·16 KiB·5 — 문서(security_spec §3-10)와 같은 값', () => {
  assert.equal(DI.NOTE_MAX, 1024);
  assert.equal(DI.DEFAULT_BUDGET_MS, 2000);
  assert.equal(DI.DOC_MAX_FILES, 500);
  assert.equal(DI.DOC_HEAD_BYTES, 16 * 1024);
  assert.equal(DI.SHOW_MAX, 5);
  assert.equal(DI.SAFE_PATH.source, '^[A-Za-z0-9._/-]+$');
});

test('note 길이 경계: 1024자는 읽고, 1025자는 메모가 아니다', () => {
  const base = '문서 영향: docs/core/a.md';
  const at = (n) => base + ' '.repeat(n - base.length);
  assert.equal(at(1024).length, 1024);
  assert.deepEqual(DI.parseImpactNote(at(1024)), { ok: true });
  assert.equal(DI.parseImpactNote(at(1025)), null);
});

test('「문서 영향:」은 note 맨 앞에서만 — 날짜·다른 글 앞붙임은 메모가 아니다', () => {
  for (const n of ['12/23 문서 영향: docs/core/a.md', ' 문서 영향: docs/core/a.md', '보안: 통과 / 문서 영향: docs/core/a.md']) {
    assert.equal(DI.parseImpactNote(n), null, n);
  }
});

test('문서 경로 꼴: docs/ 아래 안전 문자 1~200자 + .md 만', () => {
  const ok = (p) => DI.parseImpactNote(`문서 영향: ${p}`)?.ok;
  assert.equal(ok('docs/' + 'a'.repeat(200) + '.md'), true);
  assert.equal(ok('docs/' + 'a'.repeat(201) + '.md'), false);
  for (const bad of ['docs/.md', 'docs/a b.md', 'docs/한글.md', 'docs/a.md.txt', 'src/docs/a.md', 'docs\\a.md', 'docs/a;b.md', 'docs/a(1).md']) {
    assert.equal(ok(bad), false, bad);
  }
});

test('없음(사유) 꼴: 사유 1~200자, 괄호 중첩·빈 사유·201자는 형식 오류', () => {
  const r = (why) => DI.parseImpactNote(`문서 영향: 없음(${why})`);
  assert.deepEqual(r('가'.repeat(200)), { ok: true });
  assert.deepEqual(r('가'.repeat(201)), { ok: false });
  for (const bad of ['', '   ', 'a(b)', 'a)b', '(']) assert.deepEqual(r(bad), { ok: false }, bad);
  assert.deepEqual(DI.parseImpactNote('문서 영향: 없음（전각）'), { ok: false });
});

test('출력 경로 200자·바뀐 파일 300자 상한', async (t) => {
  assert.equal(DI.shown('a'.repeat(200)), 'a'.repeat(200));
  assert.equal(DI.shown('a'.repeat(201)), '(이름 생략)');
  const d = tree(DOCS); t.after(() => rmSync(d, { recursive: true }));
  const f300 = 'ci/' + 'x'.repeat(297), f301 = 'ci/' + 'x'.repeat(298);
  assert.equal(f300.length, 300);
  assert.equal((await run(d, [M([f300])], {})).length, 1);
  assert.deepEqual(await run(d, [M([f301])], {}), []);
});

test('문서 머리 16 KiB 경계: 머리 안에서 끝나는 frontmatter 는 읽고, 넘치면 없는 것', async (t) => {
  const HEAD = 16 * 1024;
  const pad = (n) => fm('active', ['src/App.jsx']).replace('---\nstatus', '---\npad: ' + 'x'.repeat(n) + '\nstatus');
  const base = Buffer.byteLength(pad(0));
  const inside = pad(HEAD - base - 1), outside = pad(HEAD - base + 64);
  assert.ok(Buffer.byteLength(inside) < HEAD && Buffer.byteLength(outside) > HEAD);
  const d = tree({ 'docs/core/in.md': inside, 'docs/core/out.md': outside }); t.after(() => rmSync(d, { recursive: true }));
  assert.deepEqual(await run(d, [M(['src/App.jsx'])], {}), [`[merge-gate] 경고 · 1111111 · WL:${WL1} · 문서 영향 미기재 · 후보 1건: docs/core/in.md`]);
});

test('기본 시간 예산 2초: budgetMs 를 안 주면 2초 넘는 순간 건너뜀, 2초 안이면 끝까지', async (t) => {
  const d = tree(DOCS); t.after(() => rmSync(d, { recursive: true }));
  const SKIP = ['[merge-gate] 문서 영향 검사 건너뜀'];
  const clockBy = (step) => { let c = 0; return () => (c += step); };
  // now() 호출 수는 구현에 따라 다르므로, 한 번에 크게 뛰는 시계와 거의 안 가는 시계 둘로 본다
  assert.deepEqual(await run(d, [M(['src/App.jsx'])], {}, { now: clockBy(2001) }), SKIP);
  assert.equal((await run(d, [M(['src/App.jsx'])], {}, { now: clockBy(1) })).length, 1);
});
