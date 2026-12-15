// 보고서 묶음 — 저장·CLI·API·화면 모델·옮기기 (WL:rZZU8Ofq0NLrsMBfYUrV). 모두 가짜 DB, 제목과 본문은 지어낸 것.
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import { fakeDb } from './fakeDb.mjs';
import {
  putReport, approveReport, editGroup, listGroups, openReport, getReport, listReports, newReportId, sha256,
} from '../report-store.mjs';
import { createReportsRouter } from '../reports-api.mjs';
import { runCli } from './report.mjs';
import { previewImport, applyImport, checkGroups } from './reportImport.mjs';
import { createItem, patchItem, editReportDocs } from '../src/data/worklogStore.mjs';
import { REPORT_ID_RE } from '../src/data/worklogModel.mjs';
import { FIRST_NOTE, SEC_NOTE, TITLE_MAX, VERSIONS_MAX, GROUP_HISTORY_MAX, versionLabel } from '../src/data/reportGroups.mjs';
import * as M from '../src/components/admin/reportsModel.mjs';

const H = (body) => `<!doctype html><html><head><meta charset="utf-8"></head><body>${body}</body></html>`;
const base = { date: '2026-03-08', title: '지어낸 작업', kind: 'feature', product: 'site', grade: 'P2', owner: 'Full-stack Developer' };
const item = async (db) => (await createItem(db, base, 't')).id;
const NEW = { title: '봄맞이 초안', category: 'writing', kind: 'copy', status: 'pending', notSec: true };
const at = (s) => ({ now: new Date(s) });
const put = (db, wl, o = {}, t = '2026-03-10T00:00:00Z') => putReport(db, { html: H('<p>하나</p>'), wl, ...NEW, ...o }, 'cli:t', at(t));
const add = (db, wl, group, o = {}, t = '2026-03-11T00:00:00Z') => putReport(db, { html: H('<p>다음</p>'), wl, group, note: '줄였습니다', notSec: true, ...o }, 'cli:t', at(t));
const G = (db, id) => db._cols.get('admin_report_groups').get(id);
const R = (db, id) => db._cols.get('admin_reports').get(id);
const size = (db, n) => (db._cols.get(n) || new Map()).size;
const snap = (db) => JSON.stringify([...db._cols].map(([n, m]) => [n, [...m]]));

async function api(db, role, path = '', method = 'GET') {
  const app = express();
  app.use((req, _res, next) => { req.adminRole = role; next(); });
  app.use('/reports', createReportsRouter({ getDb: async () => db }));
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  try {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/reports${path}`, { method, signal: AbortSignal.timeout(10_000) });
    const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch { /* JSON 이 아닐 수 있다 */ }
    return { status: r.status, cache: r.headers.get('cache-control'), text, body };
  } finally { srv.close(); }
}
async function withLogs(fn) {
  const keep = {}; const lines = [];
  for (const k of ['log', 'info', 'warn', 'error']) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map(String).join(' ')); }
  try { return { r: await fn(), logs: lines.join('\n') }; } finally { Object.assign(console, keep); }
}

// ── 올리기 ──
test('새 문서 — 보고서·묶음·작업 일지를 한 트랜잭션으로, id 는 무작위 20자', async () => {
  const ids = new Set(Array.from({ length: 200 }, () => newReportId()));
  assert.equal(ids.size, 200); for (const id of ids) assert.match(id, REPORT_ID_RE);
  const db = fakeDb(); const wl = await item(db);
  const r = await put(db, wl, { due: '2026-03-20' });
  assert.equal(r.ver, 1); assert.notEqual(r.id, r.group); assert.equal(r.sha256, sha256(H('<p>하나</p>')));
  assert.deepEqual(Object.keys(R(db, r.id)).sort(), ['bytes', 'createdAt', 'createdBy', 'group', 'html', 'kind', 'sha256', 'title', 'ver', 'wl']);
  const g = G(db, r.group);
  assert.deepEqual([g.title, g.category, g.kind, g.status, g.due, g.nextVer], ['봄맞이 초안', 'writing', 'copy', 'pending', '2026-03-20', 2]);
  assert.deepEqual(g.versions, [{ ver: 1, id: r.id, wl, note: FIRST_NOTE, createdAt: '2026-03-10T00:00:00.000Z' }]);
  assert.deepEqual(db._cols.get('worklog_items').get(wl).reportDocs, [{ label: '봄맞이 초안 (1판)', id: r.id, kind: 'copy' }]);
  assert.ok(versionLabel('가'.repeat(TITLE_MAX), VERSIONS_MAX).length <= 40, '가장 긴 제목도 작업 일지 라벨에 들어간다');
});

test('올리기 거절 — 빠지거나 틀린 값이면 아무것도 저장하지 않는다', async () => {
  const db = fakeDb(); const wl = await item(db); const ok = await put(db, wl); const before = snap(db);
  const bad = [
    [{ html: H('<script>x</script>') }, /R3-script/], [{ kind: 'secret' }, /--kind/], [{ category: 'etc' }, /--category/], [{ category: undefined }, /--category/],
    [{ status: 'approved' }, /--status/], [{ status: undefined }, /--status/], [{ wl: 'nope' }, /--wl/], [{ wl: 'A'.repeat(20) }, /항목이 없습니다/],
    [{ notSec: undefined }, /--not-sec/], [{ note: '줄임' }, /--note/], [{ title: undefined }, /--new/], [{ group: ok.group }, /--new/],
    [{ status: 'ref', due: '2026-03-20' }, /기한/], [{ due: '2026-02-30' }, /날짜/], [{ title: '가'.repeat(TITLE_MAX + 1) }, /길이/],
  ];
  for (const [o, re] of bad) await assert.rejects(put(db, wl, o), re, JSON.stringify(o));
  await assert.rejects(add(db, wl, ok.group, { note: undefined }), /--note/);
  await assert.rejects(add(db, wl, 'Z'.repeat(20)), (e) => e.status === 404);
  assert.equal(snap(db), before);
});

test('관문 B 2 — 제목과 바뀐 것: 비밀값·이메일·보이지 않는 글자·제어문자를 막고, 걸린 값은 오류에 싣지 않는다', async () => {
  const db = fakeDb(); const wl = await item(db); const ok = await put(db, wl);
  const ch = String.fromCodePoint; const secret = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');   // 20자 — 제목 칸에 들어간다
  const bad = [`가${ch(0x200b)}나`, `가${ch(0x202e)}나`, `가${ch(0x3164)}나`, `가${ch(0x2800)}나`, `가${ch(0xfe0f)}나`, `가${ch(0xe0101)}나`, '가\n나', '가\t나', '가\u0000나', 'a@example.com', '   ', ''];
  for (const v of bad) {
    await assert.rejects(put(db, wl, { title: v }), (e) => e.status === 400, JSON.stringify(v));
    await assert.rejects(add(db, wl, ok.group, { note: v }), (e) => e.status === 400, JSON.stringify(v));
    await assert.rejects(editGroup(db, ok.group, { title: v }, 't'), (e) => e.status === 400, JSON.stringify(v));
  }
  for (const f of [() => put(db, wl, { title: secret }), () => add(db, wl, ok.group, { note: secret }), () => editGroup(db, ok.group, { title: secret }, 't')]) {
    await assert.rejects(f(), (e) => /비밀값/.test(e.message) && !e.message.includes('AKIA'));
  }
});

test('새 판 — 번호가 이어지고, 승인했던 문서는 다시 승인 대기가 되며 전 기한은 지워진다', async () => {
  const db = fakeDb(); const wl = await item(db); const wl2 = await item(db);
  const a = await put(db, wl, { due: '2026-03-12' });
  await approveReport(db, a.group, { ver: 1, at: '2026-03-10' }, 't', at('2026-03-10T03:00:00Z'));
  const b = await add(db, wl2, a.group);                                  // 다른 작업에 올려도 같은 문서로 이어진다
  assert.equal(b.ver, 2); let g = G(db, a.group);
  assert.deepEqual([g.status, g.due, g.approvedVer, g.approvedAt], ['pending', '', 1, '2026-03-10']);
  await add(db, wl, a.group, { due: '2026-03-25' }); g = G(db, a.group);
  assert.deepEqual([g.versions.length, g.due, g.versions[2].note], [3, '2026-03-25', '줄였습니다']);
  const ref = await put(db, wl, { status: 'ref', title: '참고 문서' });
  await add(db, wl, ref.group); assert.equal(G(db, ref.group).status, 'ref');
  await assert.rejects(add(db, wl, a.group, { kind: 'plan' }), /종류는 copy/);
});

test('동시 — 새 판 둘을 함께 올려도 번호가 겹치지 않고, 뺀 판의 번호는 다시 쓰지 않는다', async () => {
  const db = fakeDb(); const wl = await item(db); const a = await put(db, wl);
  const rs = await Promise.all(['가', '나', '다'].map((x) => add(db, wl, a.group, { html: H(`<p>${x}</p>`) })));
  assert.deepEqual(rs.map((r) => r.ver).sort(), [2, 3, 4]);
  assert.equal(new Set(G(db, a.group).versions.map((v) => v.ver)).size, 4);
  assert.equal(db._cols.get('worklog_items').get(wl).reportDocs.length, 4);
  const last = G(db, a.group).versions.at(-1);
  await editReportDocs(db, wl, { remove: [last.id] }, 't');
  assert.equal((await add(db, wl, a.group)).ver, 5);
  assert.deepEqual((await listGroups(db)).groups[0].versions.map((v) => v.ver), [1, 2, 3, 5]);
  assert.deepEqual((await checkGroups(db)).problems, []);
});

test('보안 보고 — 본문과 제목의 확인값이 있어야 하고, 종류·분류·--not-sec 로 피할 수 없다', async () => {
  const db = fakeDb(); const wl = await item(db); const html = H('<p>요약</p>'); const title = '분기 점검';
  const sec = { html, title, kind: 'sec', status: 'ref', category: 'site', notSec: undefined, isoOk: sha256(html).toUpperCase(), isoOkTitle: sha256(title) };
  for (const o of [{ isoOk: undefined }, { isoOk: sha256('다름') }, { isoOkTitle: undefined }, { isoOkTitle: sha256(html) }, { notSec: true }]) await assert.rejects(put(db, wl, { ...sec, ...o }), undefined, JSON.stringify(o));
  assert.equal(size(db, 'admin_reports'), 0);
  const s = await put(db, wl, sec);
  await assert.rejects(editGroup(db, s.group, { kind: 'copy' }, 't'), /종류/);
  await assert.rejects(editGroup(db, s.group, { title: '새 제목' }, 't'), /ISO/);
  await editGroup(db, s.group, { category: 'admin' }, 't');
  const h2 = H('<p>요약 둘</p>');
  await assert.rejects(add(db, wl, s.group, { html: h2 }), /--not-sec/);
  await assert.rejects(add(db, wl, s.group, { html: h2, notSec: undefined, note: undefined }), /iso-ok/);
  await assert.rejects(add(db, wl, s.group, { html: h2, notSec: undefined, isoOk: sha256(h2) }), /--note/);
  const v2 = await add(db, wl, s.group, { html: h2, notSec: undefined, note: undefined, isoOk: sha256(h2) });
  assert.equal(G(db, v2.group).versions[1].note, SEC_NOTE);
  const n = await put(db, wl);                                            // 보통 문서에 보안 보고를 넣는 것도 거절
  await assert.rejects(add(db, wl, n.group, { html, kind: 'sec', isoOk: sha256(html), notSec: undefined }), /종류는 copy/);
});

// ── 승인 ──
test('승인 — 보이는 최신 판만, 그 사이 새 판이 오면 거절한다', async () => {
  const db = fakeDb(); const wl = await item(db); const a = await put(db, wl); const b = await add(db, wl, a.group);
  await assert.rejects(approveReport(db, a.group, { ver: 1 }, 't'), (e) => e.status === 409);
  await assert.rejects(approveReport(db, a.group, { ver: 2, at: '2999-01-01' }, 't'), /오늘보다/);
  db.beforeCommit = async (n) => { if (n === 1) { db.beforeCommit = null; await add(db, wl, a.group); } };   // 승인하는 사이 3판이 올라온다
  await assert.rejects(approveReport(db, a.group, { ver: 2 }, 't'), /최신 3판/);
  assert.equal(G(db, a.group).status, 'pending');
  await editReportDocs(db, wl, { remove: [G(db, a.group).versions[2].id] }, 't');
  await approveReport(db, a.group, { ver: 2 }, 't', at('2026-03-12T16:00:00Z'));
  assert.deepEqual([G(db, a.group).status, G(db, a.group).approvedVer, G(db, a.group).approvedAt], ['approved', 2, '2026-03-13']);   // KST 날짜
  await assert.rejects(approveReport(db, a.group, { ver: 2 }, 't'), /승인 대기 문서가 아닙니다/);
  assert.ok(b.id);
});

test('관문 B 4 — 승인 기록은 history 가 50건을 넘어도 남는다', async () => {
  const db = fakeDb(); const wl = await item(db); const a = await put(db, wl);
  await approveReport(db, a.group, { ver: 1, at: '2026-03-10' }, 'cli:pd', at('2026-03-10T03:00:00Z'));
  for (let i = 0; i < GROUP_HISTORY_MAX + 5; i++) await editGroup(db, a.group, { title: `제목 ${i}` }, 't');
  const g = G(db, a.group);
  assert.equal(g.history.length, GROUP_HISTORY_MAX); assert.ok(!g.history.some((h) => h.action === 'approve'));
  assert.deepEqual(g.approvals, [{ ver: 1, approvedAt: '2026-03-10', at: '2026-03-10T03:00:00.000Z', by: 'cli:pd' }]);
});

// ── 붙이기 ──
test('관문 B 1 — 보고서는 올린 작업에만 붙는다: 등록, 웹 수정, CLI 수정', async () => {
  const db = fakeDb(); const wl = await item(db); const other = await item(db); const a = await put(db, wl);
  const doc = { label: '몰래', id: a.id };
  await assert.rejects(createItem(db, { ...base, reportDocs: [doc] }, 't'), (e) => e.status === 400);
  await assert.rejects(patchItem(db, other, { reportDocs: [doc] }, 't'), (e) => e.status === 409);
  await assert.rejects(editReportDocs(db, other, { add: [doc] }, 't'), (e) => e.status === 409);
  await editReportDocs(db, wl, { remove: [a.id] }, 't');
  assert.equal((await listGroups(db)).groups.length, 0);
  await patchItem(db, wl, { reportDocs: [doc] }, 't');                    // 올린 작업에 다시 붙이면 같은 번호로 돌아온다
  assert.equal((await listGroups(db)).groups[0].versions[0].ver, 1);
  assert.ok(!db.reads.some(([n, , f]) => n === 'admin_reports' && f && f.includes('html')), '붙이면서 본문을 읽지 않는다');
});

// ── API ──
test('API — 둘 다 열람 역할만, no-store, 쓰는 길 없음', async () => {
  const db = fakeDb(); const wl = await item(db); const a = await put(db, wl);
  for (const role of ['super_admin', 'admin']) for (const p of ['', `/${a.id}`]) { const r = await api(db, role, p); assert.equal(r.status, 200); assert.equal(r.cache, 'no-store'); }
  for (const role of ['viewer', '', undefined]) for (const p of ['', `/${a.id}`]) {
    db.reads.length = 0; const r = await api(db, role, p);
    assert.equal(r.status, 403); assert.equal(r.cache, 'no-store'); assert.equal(db.reads.length, 0); assert.doesNotMatch(r.text, /봄맞이|하나/);
  }
  assert.equal((await api(db, 'admin', '/..%2Fadmin_pages')).status, 400);
  assert.equal((await api(db, 'admin', `/${'Z'.repeat(20)}`)).status, 404);
  for (const m of ['PUT', 'POST', 'PATCH', 'DELETE']) for (const p of ['', `/${a.id}`]) assert.equal((await api(db, 'super_admin', p, m)).status, 404);
  const rd = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(rd('../admin-api.mjs'), /router\.use\('\/reports', createReportsRouter\(/);
  assert.match(rd('../firestore.rules'), /match \/admin_reports\/\{id\} \{ allow read, write: if false; \}/);
});

test('API 목록 — 본문 칸을 읽지 않고, 본문·작업 id·해시·올린 사람·이력을 주지 않는다', async () => {
  const db = fakeDb(); const wl = await item(db); const a = await put(db, wl); await add(db, wl, a.group);
  db.reads.length = 0; const r = await api(db, 'admin');
  assert.deepEqual(Object.keys(r.body).sort(), ['groups', 'truncated']);
  assert.deepEqual(Object.keys(r.body.groups[0]).sort(), ['approvedAt', 'approvedVer', 'category', 'due', 'id', 'kind', 'status', 'title', 'versions']);
  assert.deepEqual(Object.keys(r.body.groups[0].versions[0]).sort(), ['createdAt', 'id', 'note', 'ver']);
  for (const x of [wl, 'cli:t', sha256(H('<p>하나</p>')), '<p>']) assert.ok(!r.text.includes(x), x);
  assert.ok(!db.reads.some(([n]) => n === 'admin_reports'));
  assert.ok(db.reads.filter(([n]) => n === 'worklog_items').every(([, , f]) => f.join() === 'reportDocs,deleted'));
});

test('관문 B 3 — 승인 대기 문서는 상한보다 많아도 모두 나온다', async () => {
  const db = fakeDb(); const wls = []; for (let i = 0; i < 2; i++) wls.push(await item(db));
  const old = []; for (let i = 0; i < 4; i++) old.push(await put(db, wls[0], { title: `옛 대기 ${i}` }, `2026-01-0${i + 1}T00:00:00Z`));
  for (let i = 0; i < 5; i++) await put(db, wls[1], { title: `새 참고 ${i}`, status: 'ref' }, `2026-03-0${i + 1}T00:00:00Z`);
  const r = await listGroups(db, { limit: 2 });
  assert.equal(r.truncated, true);
  assert.equal(r.groups.filter((g) => g.status === 'pending').length, 4);
  assert.equal(r.groups.filter((g) => g.status === 'ref').length, 2);
  assert.equal((await listGroups(db)).truncated, false);
  assert.equal(old.length, 4);
});

test('관문 B 6 — 뺀 판은 410: 본문도 제목도 응답과 서버 기록에 없고, 본문을 읽지도 않는다', async () => {
  const db = fakeDb(); const wl = await item(db); const a = await put(db, wl); const b = await add(db, wl, a.group);
  const gone = async (id, latestId) => {
    db.reads.length = 0; const { r, logs } = await withLogs(() => api(db, 'admin', `/${id}`));
    assert.equal(r.status, 410); assert.deepEqual(r.body, { code: 'removed', latestId }); assert.equal(r.cache, 'no-store');
    for (const x of ['봄맞이', '하나', '다음', '줄였습니다']) assert.ok(!(r.text + logs).includes(x), x);
    assert.ok(!db.reads.some(([, , f]) => f && f.includes('html')) && !db.reads.some(([n, , f]) => n === 'admin_reports' && !f));
  };
  await editReportDocs(db, wl, { remove: [a.id] }, 't'); await gone(a.id, b.id);
  assert.equal((await api(db, 'admin', `/${b.id}`)).body.group.versions.length, 1);
  await editReportDocs(db, wl, { remove: [b.id] }, 't'); await gone(b.id, '');
  const c = await put(db, wl); await patchItem(db, wl, { deleted: true }, 't'); await gone(c.id, '');   // 지운 작업의 판
  assert.equal((await listGroups(db)).groups.length, 0);
  assert.equal((await getReport(db, a.id)).html, H('<p>하나</p>'), '원문은 지우지 않는다(CLI)');
});

test('관문 B 6 — 묶음이나 작업을 읽지 못하면 500: 본문과 제목이 새지 않고 뺀 판으로 보이지도 않는다', async () => {
  const db = fakeDb(); const wl = await item(db); const a = await put(db, wl);
  for (const col of ['worklog_items', 'admin_report_groups']) {
    db.failOn = (n) => n === col;
    for (const p of [`/${a.id}`, '']) {
      db.reads.length = 0; const { r, logs } = await withLogs(() => api(db, 'admin', p));
      assert.equal(r.status, 500, col + p); assert.deepEqual(Object.keys(r.body), ['error']);
      assert.doesNotMatch(r.text + logs, /봄맞이|하나|UNAVAILABLE/);
      assert.ok(!db.reads.some(([n, , f]) => n === 'admin_reports' && (!f || f.includes('html'))));
    }
  }
  db.failOn = null; db._cols.get('admin_report_groups').delete(a.group);   // 묶음 문서가 사라진 경우도 열지 않는다
  assert.equal((await withLogs(() => api(db, 'admin', `/${a.id}`))).r.status, 500);
});

test('API 단건 — 같은 응답에 판·바뀐 것·묶음·본문, 묶음 없는 옛 보고서는 붙어 있을 때만 판 하나로', async () => {
  const db = fakeDb(); const wl = await item(db); const a = await put(db, wl); const b = await add(db, wl, a.group);
  const r = (await api(db, 'admin', `/${b.id}`)).body;
  assert.deepEqual([r.id, r.ver, r.note, r.html, r.group.versions.length], [b.id, 2, '줄였습니다', H('<p>다음</p>'), 2]);
  const id = 'OldReport00000000001';
  db._cols.get('admin_reports').set(id, { title: '옛 문서', kind: 'res', wl, html: H('옛'), createdAt: '2026-01-01T00:00:00Z' });
  assert.equal((await api(db, 'admin', `/${id}`)).status, 410);
  await editReportDocs(db, wl, { add: [{ label: '옛 문서', id }] }, 't');
  const o = await openReport(db, id);
  assert.deepEqual([o.ver, o.note, o.group.category, o.group.status, o.group.versions.length], [1, '', '', '', 1]);
});

// ── CLI ──
test('CLI — put·approve·group·groups·check·hash·list·get', async () => {
  const db = fakeDb(); const out = []; const wl = await item(db);
  const files = { 'a.html': H('<p>가</p>'), 'b.html': H('<p>나</p>'), 'bad.html': H('<p>x@y.io</p><script></script>') };
  const run = (...a) => runCli(a, { db, out: (s) => out.push(s), by: 'cli:op', readFile: (p) => files[p], writeFile: (p, s) => { files[p] = s; } });
  assert.equal((await run('check', 'a.html')).ok, true);
  assert.equal((await run('check', 'bad.html')).ok, false); assert.ok(!out.join('\n').includes('x@y.io'));
  assert.equal((await run('hash', 'a.html')).sha256, sha256(files['a.html'])); assert.equal((await run('hash-title', ' 제목 ')).sha256, sha256('제목'));
  const p = await run('put', 'a.html', '--wl', wl, '--new', '시안 하나', '--category', 'admin', '--kind', 'mock', '--not-sec', '--status', 'pending', '--due', '2026-03-20');
  assert.equal(R(db, p.id).createdBy, 'cli:op');
  await assert.rejects(run('put', 'a.html', '--wl', wl, '--kind', 'mock', '--label', '옛 방식'), /--new/);
  assert.equal((await run('put', 'b.html', '--wl', wl, '--group', p.group, '--note', '색을 바꿨습니다', '--not-sec')).ver, 2);
  await run('group', p.group, '--title', '시안 둘'); await run('approve', p.group, '--ver', '2', '--at', '2026-03-12');
  assert.deepEqual([G(db, p.group).status, G(db, p.group).title, G(db, p.group).due], ['approved', '시안 둘', '']);
  assert.equal((await run('groups')).groups.length, 1); assert.deepEqual((await run('check')).problems, []);
  assert.equal((await run('list')).length, 2); await run('get', p.id, '--out', 'o.html'); assert.equal(files['o.html'], files['a.html']);
  await assert.rejects(run('nope'), /명령/);
  assert.ok((await listReports(db)).every((x) => !('html' in x)));
});

// ── 옮기기 ──
const OLD = (i) => `OldReport${String(i).padStart(11, '0')}`;
async function oldStore() {
  const db = fakeDb(); const wl = await item(db); const wl2 = await item(db);
  const m = new Map(); db._cols.set('admin_reports', m);
  const mk = (i, kind, w) => { const html = H(`<p>본문 ${i}</p>`); m.set(OLD(i), { title: `t${i}`, kind, wl: w, html, bytes: Buffer.byteLength(html), sha256: sha256(html), createdAt: `2026-02-0${i}T00:00:00.000Z`, createdBy: 'x' }); };
  mk(1, 'plan', wl); mk(2, 'plan', wl); mk(3, 'sec', wl2); mk(4, 'mock', wl2);
  await editReportDocs(db, wl, { add: [1, 2].map((i) => ({ label: `t${i}`, id: OLD(i) })) }, 't');
  await editReportDocs(db, wl2, { add: [{ label: 't3', id: OLD(3) }] }, 't');   // 4 는 뺀 판
  const table = { groups: [
    { title: '큰 계획', category: 'admin', kind: 'plan', status: 'approved', approvedVer: 2, approvedAt: '', versions: [{ id: OLD(1) }, { id: OLD(2) }] },
    { title: '점검', category: 'site', kind: 'sec', status: 'ref', isoOkTitle: sha256('점검'), versions: [{ id: OLD(3) }] },
    { title: '시안', category: 'writing', kind: 'mock', status: 'ref', versions: [{ id: OLD(4) }] },
  ] };
  return { db, wl, wl2, table };
}

test('옮기기 — 미리 보기는 쓰지 않고, 같은 해시로만 실행되며, 본문은 그대로이고, 다시 돌리면 건너뛴다', async () => {
  const { db, table } = await oldStore(); const before = snap(db); const html = [1, 2, 3, 4].map((i) => R(db, OLD(i)).html);
  const p = await previewImport(db, table);
  assert.deepEqual(p.problems, []); assert.deepEqual(p.removed, [OLD(4)]); assert.equal(snap(db), before);
  await assert.rejects(applyImport(db, table, 'x'.repeat(64), 't'), /해시가 다릅니다/); assert.equal(snap(db), before);
  assert.deepEqual(await applyImport(db, table, p.hash, 't'), { made: 3, skipped: 0, reports: 4 });
  assert.deepEqual([1, 2, 3, 4].map((i) => R(db, OLD(i)).html), html);
  const g = G(db, R(db, OLD(2)).group);
  assert.deepEqual([g.nextVer, g.approvals.length, g.approvedAt, g.versions[0].note, g.versions[1].note, g.history[0].action], [3, 1, '', FIRST_NOTE, '', 'import']);
  assert.equal((await listGroups(db)).groups.length, 2, '뺀 판만 있는 문서는 화면에 없다');
  assert.deepEqual((await checkGroups(db)).problems, []);
  const after = snap(db); const p2 = await previewImport(db, table);
  assert.deepEqual(await applyImport(db, table, p2.hash, 't'), { made: 0, skipped: 3, reports: 4 }); assert.equal(snap(db), after);
});

test('옮기기 — 어긋난 것이 하나라도 있거나 그 사이 바뀌면 쓰지 않는다', async () => {
  const cases = [
    ['표에 없는 보고서', ({ table }) => { table.groups.pop(); }, /표에 없는/],
    ['본문이 달라짐', ({ db }) => { R(db, OLD(1)).html += ' '; }, /해시와 다릅니다/],
    ['다른 작업에 붙음', ({ db, wl }) => { db._cols.get('worklog_items').get(wl).reportDocs.push({ label: 'x', id: OLD(3) }); }, /올린 작업이 아닌 곳/],
    ['보안 보고를 보통으로', ({ table }) => { table.groups[1].kind = 'plan'; }, /보안 보고 여부/],
    ['보통을 보안 보고로', ({ table }) => { Object.assign(table.groups[2], { kind: 'sec', isoOkTitle: sha256('시안') }); }, /보안 보고 여부/],
    ['보안 제목 확인 없음', ({ table }) => { delete table.groups[1].isoOkTitle; }, /제목 확인값/],
    ['순서가 거꾸로', ({ table }) => { table.groups[0].versions.reverse(); }, /올린 순서/],
    ['두 번 나옴', ({ table }) => { table.groups[2].versions = [{ id: OLD(1) }, { id: OLD(4) }]; }, /두 번/],
    ['옛 판을 승인함으로', ({ table }) => { table.groups[0].approvedVer = 1; }, /최신 판이 아닙니다/],
    ['일부만 묶임', ({ db }) => { R(db, OLD(1)).group = 'Z'.repeat(20); R(db, OLD(1)).ver = 1; }, /일부만/],
  ];
  for (const [name, change, re] of cases) {
    const s = await oldStore(); change(s); const before = snap(s.db); const p = await previewImport(s.db, s.table);
    assert.match(p.problems.join('\n'), re, name);
    await assert.rejects(applyImport(s.db, s.table, p.hash, 't'), /옮기지 않았습니다/, name); assert.equal(snap(s.db), before, name);
  }
  const s = await oldStore(); const p = await previewImport(s.db, s.table);
  await editReportDocs(s.db, s.wl2, { remove: [OLD(3)] }, 't'); const before = snap(s.db);
  await assert.rejects(applyImport(s.db, s.table, p.hash, 't'), (e) => e.status === 409); assert.equal(snap(s.db), before);
});

// ── 화면 ──
const NOW = new Date('2026-03-13T00:00:00Z');
const g = (id, o = {}) => ({ id, title: id, category: 'site', kind: 'copy', status: 'ref', due: '', approvedVer: 0, approvedAt: '', versions: [{ ver: 1, id: `${id}1`, note: '', createdAt: '2026-03-10T00:40:00Z' }], ...o });

test('화면 모델 — 기한 순서, 더 보기, 빈 목록 글자, 분류 수', () => {
  const p = (id, due, o) => g(id, { status: 'pending', due, ...o });
  const gs = [p('없음', ''), p('늦음', '2026-03-20'), p('빠름', '2026-03-17', { category: 'sylphio' }), ...Array.from({ length: 8 }, (_, i) => g(`참고${i}`, { versions: [{ ver: 1, id: `r${i}`, createdAt: `2026-03-0${i + 1}T00:00:00Z` }] }))];
  let v = M.listView(gs);
  assert.deepEqual(v.pending.map((x) => x.id), ['빠름', '늦음', '없음']);
  assert.deepEqual([v.rest.length, v.more, v.rest[0].id], [6, 2, '참고7']);
  assert.equal(M.listView(gs, { all: true }).rest.length, 8); assert.equal(M.listView(gs, { status: 'ref' }).more, 0);
  assert.equal(M.listView(gs, { category: 'writing' }).pendingEmpty, '이 분류에는 승인할 것이 없습니다.');
  v = M.listView(gs, { q: ' 없는이름 ' }); assert.deepEqual([v.pendingEmpty, v.restEmpty], ['조건에 맞는 보고서가 없습니다.', '조건에 맞는 보고서가 없습니다.']);
  assert.equal(M.listView([g('a')]).pendingEmpty, '지금 승인할 것이 없습니다.');
  assert.deepEqual([M.countByCategory(gs)[''], M.countByCategory(gs).sylphio, M.countByCategory(gs).biz], [11, 1, 0]);
});

test('화면 모델 — 날짜는 KST, 상태 줄은 확정 문구대로, 모르는 값은 비운다', () => {
  const two = [{ ver: 1, id: 'a' }, { ver: 3, id: 'b' }];
  assert.deepEqual(M.statusParts(g('x', { status: 'approved', approvedVer: 3, approvedAt: '2026-03-12', versions: two }), NOW), ['3판', '3/12']);
  assert.deepEqual(M.statusParts(g('x', { status: 'approved', approvedVer: 1, approvedAt: '2026-03-12' }), NOW), ['3/12', '올린 때 3/10 09:40']);
  assert.deepEqual(M.statusParts(g('x', { status: 'approved', approvedVer: 3, versions: two }), NOW), ['3판']);
  assert.deepEqual(M.statusParts(g('x', { status: 'pending', versions: two }), NOW), ['기한 없음']);
  assert.deepEqual([M.dueText('2026-03-20', NOW), M.timeText('2026-03-12T15:30:00Z', NOW), M.dayText('2025-12-31T00:00:00Z', NOW), M.dayText('x', NOW)], ['3/20까지', '3/13 00:30', '2025/12/31', '']);
  assert.deepEqual([M.categoryLabel(''), M.kindLabel('sec'), M.kindLabel('copy'), M.kindLabel('?')], ['분류 없음', '보안 보고', '문안', '기타']);
});

test('판 바꾸기 — 늦게 온 앞 답은 버리고, 실패·뺀 판·어긋난 응답을 구별한다', async () => {
  const latest = M.createLatest(); const wait = {}; const doc = (id) => ({ id, group: g('x', { versions: [{ ver: 1, id: 'A' }, { ver: 2, id: 'B' }] }), html: id });
  const res = (status, j) => ({ ok: status < 400, status, json: async () => j });
  const slow = (url) => new Promise((ok) => { wait[url.at(-1)] = ok; });
  const ra = latest.start(); const a = M.loadReport(slow, 'A', ra); const b = M.loadReport(slow, 'B', latest.start());
  assert.equal(ra.signal.aborted, true);
  wait.B(res(200, doc('B'))); assert.equal((await b).doc.html, 'B');
  wait.A(res(200, doc('A'))); assert.equal(await a, null);
  const one = (r) => M.loadReport(async () => r, 'A', latest.start());
  assert.deepEqual(await one(res(410, { code: 'removed', latestId: 'B' })), { state: 'removed', latestId: 'B' });
  for (const r of [res(500, { error: 'x' }), res(200, doc('B')), res(200, {}), { ok: true, status: 200, json: async () => { throw new Error('깨짐'); } }]) assert.deepEqual(await one(r), { state: 'error' });
  const q = latest.start(); const late = M.loadReport(async () => { throw new Error('끊김'); }, 'A', q); latest.cancel(); assert.equal(await late, null);
});

test('화면 코드 — 메뉴 권한, 읽는 API 만, 검색어는 서버로 가지 않음, 실패와 0건을 함께 보이지 않음', () => {
  const rd = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  const view = rd('../src/components/admin/Reports.jsx'); const viewer = rd('../src/components/admin/ReportViewer.jsx'); const dash = rd('../src/pages/AdminDashboard.jsx');
  assert.match(dash, /\.\.\.\(canViewOpmodel\(role\) \? \[\{ id: 'reports', label: '보고서' \}\] : \[\]\)/);
  assert.match(dash, /activeTab === 'reports' && canViewOpmodel\(role\) &&/);
  assert.deepEqual([...view.matchAll(/'(\/admin\/api\/[^']*)'/g)].map((m) => m[1]), ['/admin/api/reports']);
  assert.match(view, /\{failed \? <LoadError [^\n]*\n\s+: !v \? /);
  for (const s of [view, viewer]) { assert.doesNotMatch(s, /innerHTML|<iframe|<embed|<object|target="_blank"|window\.open|href=|method:/); }
});
