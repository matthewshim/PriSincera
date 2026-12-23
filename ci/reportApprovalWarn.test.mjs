// 승인 메모가 있는데 승인 대기로 남은 묶음 경고 (WL:hThGPpUxRIAa1MctmLwv) — 가짜 DB, 제목·메모는 지어낸 것.
// 고정 자료는 12/18 정리 전 상태의 모양을 본떴다: 승인 대기 15개 = 이미 승인 11 · 뒤 판으로 대체 2 · 진짜 대기 1 · 표지 없는 옛 꼴 1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDb } from './fakeDb.mjs';
import { checkGroups, APPROVAL_MARK } from './reportImport.mjs';
import { runCli } from './report.mjs';
import { COL } from '../src/data/worklogModel.mjs';

const SECRET_NOTE = '지어낸 승인 문장 — 출력되면 안 된다';
const SECRET_TITLE = '지어낸 제목 — 출력되면 안 된다';
const wlId = (n) => `WL${String(n).padStart(18, '0')}`;
const gid = (n) => `G${String(n).padStart(19, '0')}`;
const rid = (g, v) => `R${String(g * 10 + v).padStart(19, '0')}`;

async function seed(db, rows) {
  const items = new Map();
  for (const r of rows) {
    const g = r.n;
    const vers = (r.vers || ['2026-12-10T01:00:00Z']).map((at, i) => ({ ver: i + 1, id: rid(g, i + 1), wl: (r.wls || [wlId(g)])[i] ?? wlId(g), note: '', createdAt: at }));
    await db.collection(COL.REPORT_GROUPS).doc(gid(g)).set({
      title: SECRET_TITLE, category: 'site', kind: 'plan', status: r.status || 'pending', due: '', approvedVer: r.status === 'approved' ? vers.length : 0,
      approvedAt: '', approvals: [], nextVer: vers.length + 1, versions: vers, createdAt: vers[0].createdAt, updatedAt: vers.at(-1).createdAt, history: [],
    });
    for (const v of vers) {
      await db.collection(COL.REPORTS).doc(v.id).set({ title: SECRET_TITLE, kind: 'plan', wl: v.wl, html: '<p>x</p>', bytes: 8, sha256: 'x', createdAt: v.createdAt, group: gid(g), ver: v.ver });
      const it = items.get(v.wl) || { history: [], deleted: false, reportDocs: [] };
      it.reportDocs.push({ id: v.id }); items.set(v.wl, it);
    }
    for (const [wl, notes] of Object.entries(r.notes || {})) {
      const it = items.get(wl) || { history: [], deleted: false, reportDocs: [] };
      for (const [at, note] of notes) it.history.push({ from: 'in_progress', to: 'in_progress', at, by: 't', note });
      if (r.deleted) it.deleted = true;
      items.set(wl, it);
    }
  }
  for (const [id, d] of items) await db.collection(COL.ITEMS).doc(id).set(d);
}

const NOTE_AT = '2026-12-18T03:00:00Z';
function fixture() {
  const rows = [];
  // ① 이미 승인 11 — 표지 두 꼴(맨 앞 / MM/DD 뒤), 앞 공백 허용
  for (let n = 1; n <= 11; n++) {
    const mark = n % 2 ? `오너 승인 원문: ${SECRET_NOTE}` : `${n === 2 ? ' ' : ''}12/18 오너 승인 원문: ${SECRET_NOTE}`;
    rows.push({ n, notes: { [wlId(n)]: [['2026-12-12T00:00:00Z', '착수'], [NOTE_AT, mark]] } });
  }
  // ② 대체 2 — 하나는 표지 없음, 하나는 승인 메모 뒤에 새 판이 올라옴(다시 승인 대기)
  rows.push({ n: 12, notes: { [wlId(12)]: [[NOTE_AT, '뒤 판으로 대체']] } });
  rows.push({ n: 13, vers: ['2026-12-10T01:00:00Z', '2026-12-19T01:00:00Z'], notes: { [wlId(13)]: [[NOTE_AT, `오너 승인 원문: ${SECRET_NOTE}`]] } });
  // ③ 진짜 대기 1
  rows.push({ n: 14 });
  // ④ 표지 없는 옛 꼴 — 잡지 않는다(한계)
  rows.push({ n: 15, notes: { [wlId(15)]: [[NOTE_AT, `오너 "${SECRET_NOTE}"으로 승인`]] } });
  // 건너뛸 것: approved·ref 묶음, 지운 작업, 문장 중간의 표지
  rows.push({ n: 16, status: 'approved', notes: { [wlId(16)]: [[NOTE_AT, `오너 승인 원문: ${SECRET_NOTE}`]] } });
  rows.push({ n: 17, status: 'ref', notes: { [wlId(17)]: [[NOTE_AT, `오너 승인 원문: ${SECRET_NOTE}`]] } });
  rows.push({ n: 18, deleted: true, notes: { [wlId(18)]: [[NOTE_AT, `오너 승인 원문: ${SECRET_NOTE}`]] } });
  rows.push({ n: 19, notes: { [wlId(19)]: [[NOTE_AT, `PD 전달 — 오너 승인 원문: ${SECRET_NOTE}`]] } });
  return rows;
}

test('표지 — 맨 앞 또는 MM/DD 뒤의 「오너 승인 원문:」만', () => {
  for (const s of ['오너 승인 원문: 좋아', '12/18 오너 승인 원문: 좋아', ' 1/2 오너 승인 원문 : 좋아']) assert.match(s, APPROVAL_MARK, s);
  for (const s of ['오너 승인', '오너 "좋아"으로 승인', 'PD 전달 — 오너 승인 원문: 좋아', '오너 승인 원문 좋아', '2026-12-18 오너 승인 원문: 좋아']) assert.doesNotMatch(s, APPROVAL_MARK, s);
});

test('12/18 정리 전 모양의 고정 자료 — 이미 승인 11건만 잡는다', async () => {
  const db = fakeDb(); await seed(db, fixture());
  const r = await checkGroups(db);
  assert.equal(r.warnings.length, 11);
  assert.deepEqual(r.warnings.map((l) => l.match(/^묶음 (\S+)/)[1]), Array.from({ length: 11 }, (_, i) => gid(i + 1)).sort());
  for (const l of r.warnings) assert.match(l, /^묶음 G\d{19} · WL:WL\d{18} · 승인 메모 2026-12-18 — /);
  assert.deepEqual(r.problems, []);   // 기존 대조는 그대로
});

test('대체·진짜 대기·옛 꼴·approved·ref·지운 작업·문장 중간 표지는 건너뛴다', async () => {
  const db = fakeDb(); await seed(db, fixture());
  const got = new Set((await checkGroups(db)).warnings.map((l) => l.match(/^묶음 (\S+)/)[1]));
  for (const n of [12, 13, 14, 15, 16, 17, 18, 19]) assert.ok(!got.has(gid(n)), `묶음 ${n}`);
});

test('승인 메모 날짜는 KST, 여러 작업이 붙은 묶음은 한 줄(가장 늦은 메모)', async () => {
  const db = fakeDb();
  await seed(db, [{ n: 1, vers: ['2026-12-10T01:00:00Z', '2026-12-11T01:00:00Z'], wls: [wlId(1), wlId(2)],
    notes: { [wlId(1)]: [['2026-12-18T03:00:00Z', '오너 승인 원문: 가']], [wlId(2)]: [['2026-12-18T16:30:00Z', '12/19 오너 승인 원문: 나']] } }]);
  const w = (await checkGroups(db)).warnings;
  assert.equal(w.length, 1);
  assert.match(w[0], new RegExp(`^묶음 ${gid(1)} · WL:${wlId(2)} · 승인 메모 2026-12-19 — `));   // 16:30Z = 12/19 01:30 KST
});

test('읽기만 — 쓰기 0, 작업 일지는 history·deleted 칸만, 출력에 메모 본문·제목 없음', async () => {
  const db = fakeDb(); await seed(db, fixture());
  const before = JSON.stringify([...db._cols].map(([n, m]) => [n, [...m]]));
  db.reads.length = 0;
  const lines = [];
  const r = await runCli(['check'], { db, out: (s) => lines.push(s) });
  assert.equal(JSON.stringify([...db._cols].map(([n, m]) => [n, [...m]])), before);
  for (const [n, , f] of db.reads.filter(([n]) => n === COL.ITEMS)) assert.ok(f && f.every((k) => ['history', 'deleted', 'reportDocs'].includes(k)), `${n} ${f}`);
  assert.match(lines[0], /승인 대기 경고 11건$/);
  assert.equal(lines.filter((l) => l.startsWith('  경고: 묶음 ')).length, 11);
  assert.equal(r.warnings.length, 11);
  const all = lines.join('\n');
  assert.ok(!all.includes(SECRET_NOTE) && !all.includes(SECRET_TITLE));
});

test('승인 메모가 없으면 경고 0 — 기존 출력 첫 줄 모양 유지', async () => {
  const db = fakeDb(); await seed(db, [{ n: 1 }, { n: 2, status: 'ref' }]);
  const lines = [];
  await runCli(['check'], { db, out: (s) => lines.push(s) });
  assert.equal(lines[0], '맞음 · 보고서 2건 · 묶음 2개 · 어긋난 곳 0건 · 승인 대기 경고 0건');
  assert.equal(lines.length, 1);
});
