/* 대시보드 「작업 현황」 — 요약 계산 · 읽는 칸과 상한 · 열람 권한 · 판 이름만 내보내기 · 차트 좌표 (가짜 Firestore) */
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import express from 'express';
import { summarize, summaryWindow, SUMMARY_FIELDS, TOP_MAX } from '../src/data/worklogSummary.mjs';
import { workSummary } from '../src/data/worklogStore.mjs';
import { createWorklogRouter } from '../worklog-api.mjs';
import { createOpmodelRouter } from '../opmodel-api.mjs';
import { versionLabel, getPageInfo } from '../opmodel-store.mjs';
import { chartGeometry, revisedLabel, dateLabel, percent, nextDay } from '../src/components/admin/workOverviewModel.mjs';

const TODAY = '2026-12-13', NOW = new Date('2026-12-13T12:00:00Z');
let seq = 0;
const it = (date, status, o = {}) => ({ id: `i${++seq}`, date, status, title: `일 ${seq}`, kind: 'feature', product: 'admin', grade: 'P2', owner: 'Full-stack Developer', deleted: false, ...o });

// ── 가짜 Firestore: 조회마다 select·limit 을 기록한다 ──
function fakeDb(items) {
  const log = [];
  const q = (filters = [], o = {}) => ({
    where: (f, op, v) => q([...filters, [f, op, v]], o),
    select: (...fields) => q(filters, { ...o, fields }),
    limit: (n) => q(filters, { ...o, n }),
    get: async () => {
      log.push({ filters, ...o });
      const rows = items.filter((d) => filters.every(([f, op, v]) => (op === '==' ? d[f] === v : op === '>=' ? d[f] >= v : d[f] <= v))).slice(0, o.n);
      const pick = ({ id, ...d }) => Object.fromEntries((o.fields || Object.keys(d)).map((f) => {
        const [a, b] = f.split('.'); return [a, b ? { [b]: d[a]?.[b] } : d[a]];
      }));
      return { docs: rows.map((d) => ({ id: d.id, data: () => pick(d) })) };
    },
  });
  return { log, collection: () => q() };
}

async function get(mount, router, role, path) {
  const app = express();
  app.use((req, _res, next) => { if (role) req.adminRole = role; next(); });
  app.use(mount, router);
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  try {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}${mount}${path}`, { signal: AbortSignal.timeout(10_000) });
    return { status: r.status, cache: r.headers.get('cache-control'), text: await r.text() };
  } finally { srv.close(); }
}

test('요약 — 완료·남은 일·날짜 지남·확인 대기, 보류·롤백·삭제는 세지 않는다', () => {
  const near = [
    it(TODAY, 'deployed'), it(TODAY, 'qc_passed'), it(TODAY, 'owner_confirmed'), it(TODAY, 'in_progress'),
    it(TODAY, 'on_hold'), it(TODAY, 'rolled_back'), it(TODAY, 'deployed', { deleted: true }),
    it('2026-12-12', 'planned', { product: 'site' }), it('2026-12-14', 'planned'),
  ];
  const open = [...near.filter((x) => ['planned', 'in_progress'].includes(x.status)), it('2026-12-30', 'planned')];
  const qc = [near[1], it('2026-11-01', 'qc_passed'), it(TODAY, 'qc_passed', { ownerQa: { state: 'issue' } })];
  const s = summarize({ near, open, qc, today: TODAY });
  assert.deepEqual(s.counts, { qa: 2, inProgress: 1, doneToday: 3, allToday: 4, overdue: 1, overdueSince: '2026-12-12' });
  assert.equal(s.days.length, 14);
  assert.deepEqual([s.days[0].date, s.days[13].date], ['2026-12-07', '2026-12-20']);
  assert.deepEqual(s.days[0], { date: '2026-12-07', done: 0, left: 0, before: true });   // 기록 시작 전은 0건과 다르다
  assert.deepEqual(s.days[6], { date: TODAY, done: 3, left: 1 });
  assert.equal(s.later, 1);
  assert.equal(s.share.total, 5);   // 오늘까지 7일 — 내일 것은 뺀다
  assert.deepEqual(s.share.product, [{ k: 'admin', n: 4 }, { k: 'site', n: 1 }]);
});

test('주요 작업 — 날짜 지남(오래된 순) → 오늘 등급순 → 앞으로 등급순, 최대 5건, 화면에 쓰는 칸만', () => {
  const open = [
    it('2026-12-15', 'planned', { grade: 'P1', title: '앞 P1' }), it(TODAY, 'planned', { grade: 'P3', title: '오늘 P3' }),
    it(TODAY, 'planned', { grade: 'P1', title: '오늘 P1' }), it('2026-12-12', 'planned', { grade: 'P1', title: '어제' }),
    it('2026-12-10', 'in_progress', { grade: 'P3', title: '더 전' }), it('2026-12-15', 'planned', { grade: 'P3', title: '앞 P3' }),
  ].map((x) => ({ ...x, history: [{ note: '비밀' }], memo: '비밀' }));
  const s = summarize({ near: [], open, qc: [], today: TODAY });
  assert.deepEqual(s.top.map((x) => x.title), ['더 전', '어제', '오늘 P1', '오늘 P3', '앞 P1']);
  assert.equal(s.top.length, TOP_MAX);
  assert.deepEqual(Object.keys(s.top[0]).sort(), ['date', 'id', 'overdue', 'owner', 'status', 'title']);
  assert.doesNotMatch(JSON.stringify(s), /비밀/);
});

test('조회 — 모든 조회가 화면 칸만 고르고 상한을 건다, 상한에 닿으면 알린다', async () => {
  const db = fakeDb([it(TODAY, 'planned', { history: [{ note: '비밀' }], ownerQa: { state: 'pending', note: '비밀' } }), it(TODAY, 'planned')]);
  const s = await workSummary(db, NOW);
  assert.equal(s.truncated, false);
  assert.ok(db.log.length > 0 && db.log.every((x) => x.n === 1000 && x.fields.join() === SUMMARY_FIELDS.join()));
  assert.ok(SUMMARY_FIELDS.every((f) => !/history|note|memo|link|report/i.test(f)));
  assert.doesNotMatch(JSON.stringify(s), /비밀/);
  assert.equal((await workSummary(db, NOW, 2)).truncated, true);
  assert.deepEqual(summaryWindow(TODAY), { from: '2026-12-07', to: '2026-12-20' });
});

test('API /worklog/summary — 월 조회와 같은 라우터·no-store, 실패는 0건이 아니라 오류로', async () => {
  const ok = await get('/worklog', createWorklogRouter({ getDb: async () => fakeDb([it(TODAY, 'planned')]) }), 'admin', '/summary');
  assert.equal(ok.status, 200); assert.equal(ok.cache, 'no-store');
  const bad = await get('/worklog', createWorklogRouter({ getDb: async () => { throw new Error('down'); } }), 'admin', '/summary');
  assert.equal(bad.status, 500); assert.equal(bad.cache, 'no-store'); assert.doesNotMatch(bad.text, /counts/);
  /* 로그인·관리자 검사는 실제 어드민 라우터로 ci/adminAuthz.test.mjs 가 본다 */
});

test('API /opmodel/info — 열람 역할만, 판 이름과 시각만(본문·메모 글 없음)', async () => {
  const masks = [];
  const db = (exists = true) => ({
    collection: () => ({ doc: () => ({}) }),
    getAll: async (_ref, o) => { masks.push(o.fieldMask); return [{ exists, data: () => ({ note: 'v1.7.3 비밀 메모', updatedAt: '2026-12-13T12:33:26.596Z', html: '비밀 본문' }) }]; },
  });
  const r = (d) => createOpmodelRouter({ getDb: async () => d });
  for (const role of [undefined, 'viewer']) {
    const x = await get('/opmodel', r(db()), role, '/info');
    assert.equal(x.status, 403); assert.equal(x.cache, 'no-store');
  }
  assert.equal(masks.length, 0);   // 권한이 없으면 읽지도 않는다
  const ok = await get('/opmodel', r(db()), 'admin', '/info');
  assert.equal(ok.status, 200); assert.equal(ok.cache, 'no-store');
  assert.deepEqual(JSON.parse(ok.text), { label: 'v1.7.3', updatedAt: '2026-12-13T12:33:26.596Z' });
  assert.deepEqual(masks, [['note', 'updatedAt']]);
  await assert.rejects(getPageInfo(db(false)), (e) => e.status === 404);
});

test('판 이름 — 메모 맨 앞의 버전 모양만, 아니면 빈 값', () => {
  for (const [a, b] of [['v1.7.3 — 설명', 'v1.7.3'], ['v0.2', 'v0.2'], ['v1.7.3', 'v1.7.3'], ['고침 v1.7.3', ''], ['v1.7.3<b>', 'v1.7.3'], ['v1.7abc', ''], ['', ''], [undefined, '']]) assert.equal(versionLabel(a), b, String(a));
});

test('화면 글 — 한국 시각 날짜·개정 시각·점유율', () => {
  assert.equal(dateLabel(new Date('2026-12-13T15:30:00Z')), '12월 14일(월)');
  assert.equal(revisedLabel('2026-12-13T12:33:00Z', NOW), '오늘 개정 · 21:33');
  assert.equal(revisedLabel('2026-12-11T00:05:00Z', NOW), '12/11 개정 · 09:05');
  assert.equal(revisedLabel('', NOW), '개정 시각 없음');
  assert.deepEqual([percent(0, 10), percent(1, 1000), percent(1, 2), percent(0, 0)], ['0%', '<1%', '50%', '–']);
  assert.equal(nextDay('2026-12-31'), '2027-01-01');
});

test('차트 좌표 — 좁은 폭에서 숫자가 겹치지 않게 줄이고 오늘은 늘 적는다, 모두 0이어도 NaN 없음', () => {
  const { days } = summarize({ near: [it(TODAY, 'deployed'), it(TODAY, 'planned'), it('2026-12-12', 'deployed'), it('2026-12-12', 'planned')], open: [], qc: [], today: TODAY });
  const wide = chartGeometry(days, TODAY, 660), narrow = chartGeometry(days, TODAY, 320);
  assert.equal(wide.bars[5].label, '1+1'); assert.equal(wide.bars[0].label, '기록 전'); assert.equal(wide.bars[0].beforeLines, false);
  assert.equal(narrow.bars[5].label, '2'); assert.equal(narrow.bars[6].label, '1+1'); assert.equal(narrow.bars[0].beforeLines, true);
  assert.ok(narrow.bars[6].showDate && narrow.bars[6].isToday);
  for (const g of [wide, narrow, chartGeometry(days.map((d) => ({ ...d, done: 0, left: 0 })), TODAY, 320)]) assert.doesNotMatch(JSON.stringify(g), /NaN|null/);
});
