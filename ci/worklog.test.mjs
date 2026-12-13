// 작업 일지 — 모델·저장소·API·CLI 검증 (가짜 Firestore, 실제 express 라우터)
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import express from 'express';
import {
  validateNew, validateNote, validatePatch, canTransition, monthRange, matchDeploy, scrub, TRANSITIONS, STATUSES,
  isOverdue, todayKST, assertNoFormatChars, memoText, reportDocs,
} from '../src/data/worklogModel.mjs';
import { createWorklogRouter } from '../worklog-api.mjs';
import { runCli, parseArgs } from './worklog.mjs';

// ── 가짜 Firestore (이 테스트가 쓰는 만큼만) ──
function fakeDb() {
  const cols = new Map(); let seq = 0;
  const col = (n) => { if (!cols.has(n)) cols.set(n, new Map()); return cols.get(n); };
  const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const applyUpdate = (cur, upd) => {
    const next = structuredClone(cur);
    for (const [k, v] of Object.entries(upd)) {
      const parts = k.split('.'); let o = next;
      for (const p of parts.slice(0, -1)) { o[p] = o[p] && typeof o[p] === 'object' ? o[p] : {}; o = o[p]; }
      o[parts.at(-1)] = structuredClone(v);
    }
    return next;
  };
  const docRef = (n, id) => ({
    id,
    get: async () => { const d = col(n).get(id); return { id, exists: !!d, data: () => structuredClone(d) }; },
    update: async (u) => { if (!col(n).has(id)) throw new Error('NOT_FOUND'); col(n).set(id, applyUpdate(col(n).get(id), u)); },
    set: async (d) => { col(n).set(id, structuredClone(d)); },
  });
  const query = (n, filters = [], o = {}) => ({
    where: (f, op, v) => query(n, [...filters, [f, op, v]], o),
    select: (...fields) => query(n, filters, { ...o, fields }),
    orderBy: (f, dir = 'asc') => query(n, filters, { ...o, order: [f, dir] }),
    limit: (k) => query(n, filters, { ...o, limit: k }),
    get: async () => {
      let rows = [...col(n).entries()]
        .filter(([, d]) => filters.every(([f, op, v]) => {
          const x = get(d, f);
          return op === '==' ? x === v : op === '>=' ? x >= v : op === '<=' ? x <= v : false;
        }));
      if (o.order) { const [f, dir] = o.order; rows.sort((a, b) => (get(a[1], f) < get(b[1], f) ? -1 : 1) * (dir === 'desc' ? -1 : 1)); }
      if (o.limit) rows = rows.slice(0, o.limit);
      const pick = (d) => (o.fields ? Object.fromEntries(o.fields.filter((f) => f in d).map((f) => [f, d[f]])) : d);
      if (o.fields) query.lastSelect = o.fields;
      return { docs: rows.map(([id, d]) => ({ id, data: () => structuredClone(pick(d)) })) };
    },
  });
  return {
    _cols: cols,
    collection: (n) => ({
      ...query(n),
      doc: (id) => docRef(n, id),
      add: async (d) => { const id = `WlItem${String(++seq).padStart(14, '0')}`; /* 운영과 같은 20자 영숫자 */ col(n).set(id, structuredClone(d)); return { id }; },
    }),
    runTransaction: async (fn) => {
      const writes = [];
      const r = await fn({ get: (ref) => ref.get(), update: (ref, u) => writes.push(['u', ref, u]), set: (ref, d) => writes.push(['s', ref, d]) });
      for (const [k, ref, u] of writes) await (k === 's' ? ref.set(u) : ref.update(u));
      return r;
    },
  };
}

const base = { date: '2026-12-08', title: '묶음 배포', kind: 'feature', product: 'site', grade: 'P2', owner: 'Full-stack Developer' };

// ── 모델 ──
test('등록 검증 — 필수값·enum·화면 URL 도메인', () => {
  const v = validateNew({ ...base, screens: [{ label: '홈', url: 'https://www.prisincera.com/' }], extra: 'x' });
  assert.equal(v.status, 'planned'); assert.equal(v.extra, undefined);
  assert.equal(validateNew({ ...base, kind: 'ops' }).kind, 'ops');   // 아침 점검 등 운영 항목(시안 v2 「운영」)
  assert.throws(() => validateNew({ ...base, kind: 'chore' }), /kind/);
  assert.throws(() => validateNew({ ...base, date: '2026-13-01' }), /date/);
  assert.throws(() => validateNew({ ...base, status: 'owner_confirmed' }), /status/);
  assert.throws(() => validateNew({ ...base, screens: [{ label: 'x', url: 'https://evil.example/' }] }), /허용/);
  assert.throws(() => validateNew({ ...base, screens: [{ label: 'x', url: 'javascript:alert(1)' }] }));
  assert.throws(() => validateNew({ ...base, title: 'x'.repeat(121) }), /title/);
});

test('전이표 — 오너 확인은 PATCH 로 불가, 건너뛰기 불가', () => {
  for (const s of STATUSES) for (const t of TRANSITIONS[s] || []) assert.ok(STATUSES.includes(t));
  assert.ok(!Object.values(TRANSITIONS).flat().includes('owner_confirmed'));
  assert.ok(canTransition('deployed', 'qc_passed'));
  assert.ok(!canTransition('planned', 'qc_passed'));
  assert.throws(() => validatePatch({ status: 'owner_confirmed' }, { status: 'qc_passed' }), (e) => e.status === 403);
  assert.throws(() => validatePatch({ status: 'qc_passed' }, { status: 'planned' }), (e) => e.status === 409);
  assert.throws(() => validatePatch({ deleted: false }, { status: 'planned' }));
  assert.throws(() => validatePatch({}, { status: 'planned' }), /바꿀/);
});

test('월 범위·배포 매칭·토큰 지우기', () => {
  assert.deepEqual(monthRange('2026-02'), { start: '2026-02-01', end: '2026-02-28' });
  assert.throws(() => monthRange('2026-2'));
  const items = [
    { id: 'a', status: 'planned', links: { mergeSha: 'ab4235d' } },
    { id: 'b', status: 'in_progress', links: { branch: 'feat/x' } },
    { id: 'c', status: 'qc_passed', links: { mergeSha: 'ab4235d' } },   // 이미 지난 단계 — 건드리지 않음
    { id: 'd', status: 'planned', deleted: true, links: { mergeSha: 'ab4235d' } },
  ];
  assert.deepEqual(matchDeploy(items, { sha: 'ab4235dffff', commits: [{ sha: '1111111', msg: 'merge: x (feat/x)' }] }), ['a', 'b']);
  assert.equal(scrub('token ghp_ABCDEFGHIJKLMNOP1234 leaked'), 'token [redacted] leaked');
});

// ── API (실제 express 라우터 + 가짜 인증) ──
async function withApi(role, fn, db = fakeDb()) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.adminUser = { email: `${role}@test` }; req.adminRole = role; next(); });
  app.use('/worklog', createWorklogRouter({ getDb: async () => db }));
  // 테스트 서버는 127.0.0.1 에만 연다 — 모든 주소(::)로 열면 같은 포트를 127.0.0.1 에 먼저 잡은 다른 프로세스로
  // 요청이 가서 300초 멈춘다(EpuN 재현). 주소를 주면 바인드가 비동기라 'listening' 을 기다린다. 요청에는 10초 제한시간.
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port;
  const call = async (method, path, body) => {
    const r = await fetch(`http://127.0.0.1:${port}/worklog${path}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
    return { status: r.status, body: await r.json() };
  };
  try { return await fn(call, db); } finally { srv.close(); }
}

test('API — 등록 → 전이 → QC 통과 → 오너 pass, history 기록', async () => {
  await withApi('super_admin', async (call) => {
    const c = await call('POST', '/', { ...base, branch: 'feat/x' });
    assert.equal(c.status, 201); const id = c.body.id;
    assert.equal((await call('POST', `/${id}/owner-qa`, { state: 'pass' })).status, 409); // QC 전에는 불가
    assert.equal((await call('PATCH', `/${id}`, { status: 'qc_passed' })).status, 409);    // 건너뛰기 불가
    assert.equal((await call('PATCH', `/${id}`, { status: 'deployed', mergeSha: 'ab4235d', revision: 'prisincera-web-00985-cf7' })).status, 200);
    assert.equal((await call('PATCH', `/${id}`, { status: 'qc_passed' })).status, 200);
    const list = await call('GET', '/?month=2026-12');
    assert.equal(list.body.qaPending.length, 1);
    const ok = await call('POST', `/${id}/owner-qa`, { state: 'pass', note: '확인' });
    assert.equal(ok.status, 200); assert.equal(ok.body.status, 'owner_confirmed');
    const after = await call('GET', '/?month=2026-12');
    const it = after.body.items[0];
    assert.deepEqual(it.history.map((h) => h.to), ['planned', 'deployed', 'qc_passed', 'owner_confirmed']);
    assert.equal(it.links.revision, 'prisincera-web-00985-cf7');
    assert.equal(after.body.qaPending.length, 0);
  });
});

test('API — 오너 이슈는 상태를 두고 표시만, 일반 admin 은 오너 버튼 불가', async () => {
  const db = fakeDb();
  let id;
  await withApi('super_admin', async (call) => {
    id = (await call('POST', '/', { ...base, status: 'in_progress' })).body.id;
    await call('PATCH', `/${id}`, { status: 'deployed' });
    await call('PATCH', `/${id}`, { status: 'qc_passed' });
  }, db);
  await withApi('admin', async (call) => {
    const r = await call('POST', `/${id}/owner-qa`, { state: 'pass' });
    assert.equal(r.status, 403);
    assert.equal((await call('PATCH', `/${id}`, { status: 'owner_confirmed' })).status, 403);
  }, db);
  await withApi('super_admin', async (call) => {
    const r = await call('POST', `/${id}/owner-qa`, { state: 'issue', note: '모바일에서 깨짐' });
    assert.equal(r.body.status, 'qc_passed');
    const l = await call('GET', '/?month=2026-12');
    assert.equal(l.body.qaPending[0].ownerQa.state, 'issue');
    assert.equal((await call('POST', `/${id}/owner-qa`, { state: 'maybe' })).status, 400);
  }, db);
});

test('API — 잘못된 입력은 4xx, 소프트 삭제 뒤 조회에서 빠짐, 없는 id 404', async () => {
  await withApi('admin', async (call) => {
    assert.equal((await call('POST', '/', { ...base, grade: 'P9' })).status, 400);
    assert.equal((await call('GET', '/?month=12-2026')).status, 400);
    assert.equal((await call('PATCH', '/nope', { title: 'x' })).status, 404);
    const id = (await call('POST', '/', base)).body.id;
    assert.equal((await call('PATCH', `/${id}`, { deleted: true })).status, 200);
    assert.equal((await call('GET', '/?month=2026-12')).body.items.length, 0);
    assert.equal((await call('PATCH', `/${id}`, { title: 'x' })).status, 404);
  });
});

test('API — 저장소 오류는 500 으로 감추고 토큰 모양은 로그에 남기지 않는다', async () => {
  const boom = { collection: () => { throw new Error('backend down ghp_SECRETTOKEN123456789'); } };
  const logs = []; const orig = console.error; console.error = (...a) => logs.push(a.join(' '));
  try {
    await withApi('admin', async (call) => {
      const r = await call('GET', '/?month=2026-12');
      assert.equal(r.status, 500);
      assert.ok(!JSON.stringify(r.body).includes('ghp_'));
    }, boom);
  } finally { console.error = orig; }
  assert.ok(logs.length && logs.every((l) => !l.includes('ghp_SECRET')));
});

// ── CLI ──
test('CLI — add·status·list 가 같은 규칙으로 동작', async () => {
  const db = fakeDb(); const out = [];
  const it = await runCli(['add', '--date', '2026-12-08', '--title', '작업 일지 MVP', '--kind', 'feature', '--product', 'admin',
    '--grade', 'P1', '--owner', 'Full-stack Developer', '--slot', '11:00', '--branch', 'feat/worklog-api',
    '--screen', '작업 일지|https://www.prisincera.com/admin'], { db, out: (s) => out.push(s), by: 'cli:test' });
  assert.equal(it.screens[0].label, '작업 일지');
  await runCli(['status', it.id, 'deployed', '--sha', 'abc1234', '--revision', 'prisincera-web-00990-abc', '--deployed-at', '2026-12-08T11:02:00+09:00'], { db, out: (s) => out.push(s) });
  await assert.rejects(runCli(['status', it.id, 'owner_confirmed'], { db, out: () => {} }), /오너/);
  await runCli(['status', it.id, 'qc_passed'], { db, out: (s) => out.push(s) });
  const r = await runCli(['list', '--month', '2026-12', '--qa'], { db, out: (s) => out.push(s) });
  assert.equal(r.qaPending.length, 1);
  assert.ok(out.some((l) => l.includes('prisincera-web-00990-abc')));
  await assert.rejects(runCli(['nope'], { db, out: () => {} }), /명령/);
  assert.throws(() => parseArgs(['add', '--date']), /값이 없습니다/);
});

// ── 등록 메모(--note) — planned 등록 때 출처·근거를 history 첫 줄에 남긴다 ──
test('등록 메모 검증 — 선택값, 1~200자, 토큰 모양 지움', () => {
  assert.equal(validateNote(undefined), '');
  assert.equal(validateNote(''), '');
  assert.equal(validateNote('  출처 https://www.prisincera.com/admin  '), '출처 https://www.prisincera.com/admin');
  assert.equal(validateNote('x'.repeat(200)).length, 200);
  assert.throws(() => validateNote('x'.repeat(201)), /note 길이는 1~200자/);
  assert.throws(() => validateNote('   '), /note 길이는 1~200자/);
  assert.throws(() => validateNote(42), /note 는 문자열/);
  assert.equal(validateNote('토큰 ghp_ABCDEFGHIJKLMNOP 붙음'), '토큰 [redacted] 붙음');
});

test('CLI — add --note 는 planned 등록의 history 첫 줄에 남고, 없으면 note 키가 없다', async () => {
  const db = fakeDb(); const out = [];
  const it = await runCli(['add', '--date', '2026-12-14', '--title', '월요일 개선 후보', '--kind', 'ops', '--product', 'admin',
    '--grade', 'P2', '--owner', 'Service Operator', '--note', '출처: 12/8 운영 점검 https://www.prisincera.com/admin'],
  { db, out: (s) => out.push(s), by: 'cli:test' });
  assert.equal(it.status, 'planned');
  assert.equal(it.history.length, 1);
  assert.deepEqual({ ...it.history[0], at: '' }, { from: '', to: 'planned', at: '', by: 'cli:test', note: '출처: 12/8 운영 점검 https://www.prisincera.com/admin' });
  assert.equal('note' in it, false, '메모는 최상위 필드가 아니라 history 에만');
  const stored = db._cols.get('worklog_items').get(it.id);
  assert.equal(stored.history[0].note, it.history[0].note);
  // 이후 전이에서도 첫 줄이 유지된다
  await runCli(['status', it.id, 'in_progress', '--note', '착수'], { db, out: () => {} });
  const after = db._cols.get('worklog_items').get(it.id);
  assert.equal(after.history[0].note, it.history[0].note);
  assert.equal(after.history[1].note, '착수');
  // 메모 없이 등록 — 기존 모양 그대로
  const plain = await runCli(['add', ...['--date', '2026-12-14', '--title', '메모 없음', '--kind', 'ops', '--product', 'admin', '--grade', 'P3', '--owner', 'Service Operator']], { db, out: () => {} });
  assert.equal('note' in plain.history[0], false);
  // 길이 초과면 아무것도 저장하지 않는다
  const before = db._cols.get('worklog_items').size;
  await assert.rejects(runCli(['add', '--date', '2026-12-14', '--title', 't', '--kind', 'ops', '--product', 'admin', '--grade', 'P3', '--owner', 'Service Operator', '--note', 'x'.repeat(201)], { db, out: () => {} }), /note 길이/);
  assert.equal(db._cols.get('worklog_items').size, before);
});

test('API — POST note 는 history 첫 줄, 초과는 400', async () => {
  await withApi('admin', async (call) => {
    const c = await call('POST', '/', { ...base, note: '근거 https://www.prisincera.com/admin' });
    assert.equal(c.status, 201);
    assert.equal(c.body.history[0].note, '근거 https://www.prisincera.com/admin');
    assert.equal((await call('POST', '/', { ...base, note: 'x'.repeat(201) })).status, 400);
    assert.equal((await call('POST', '/', { ...base, note: 7 })).status, 400);
  });
});

// ── 보고 문서 칸 (WL:BtIs — ISO 관문 A 조건 D1~D6) ──
import { REPORT_DOCS_MAX } from '../src/data/worklogModel.mjs';
import fsRd from 'node:fs';
const AID = 'AbC_dEf-1234567890';
const GOOD = `https://claude.ai/artifact/${AID}`;

test('보고 문서 D5 — url 칸은 어떤 주소든 400(정본 claude.ai 주소 포함, 이관 뒤 정리)', () => {
  const urls = [GOOD, `HTTPS://Claude.AI/artifact/${AID}`, `http://claude.ai/artifact/${AID}`, `https://claude.ai.evil.com/artifact/${AID}`,
    'javascript:alert(1)', 'data:text/html,<b>x</b>', `https://www.claude.ai/artifact/${AID}`, `https://claude.ai/artifact/${AID}#h`, '', 42];
  for (const u of urls) {
    assert.throws(() => validateNew({ ...base, reportDocs: [{ label: '보고', url: u }] }), (e) => e.status === 400, JSON.stringify(u));
  }
});

// 내부 보고서 id(WL:iKmUh9WYZZ2IeKlZOvfH) — 형식만 맞는 가짜 id, 존재는 admin_reports 에 심어 둔다
const RID = (i) => `RptAbcdefghij${String(i).padStart(7, '0')}`;
const seedReports = (db, ...ids) => {
  const m = db._cols.get('admin_reports') || new Map();
  ids.forEach((id) => m.set(id, { title: 't', html: '<html></html>' }));
  db._cols.set('admin_reports', m);
  return db;
};

test('보고 문서 D1·R7 — url 칸은 이미 저장돼 있던 주소라도 거절(이관 뒤 정리), id 만 통과', () => {
  assert.throws(() => validateNew({ ...base, reportDocs: [{ label: '결과', url: GOOD }] }), /url 칸 없음/);
  const prev = [{ label: '결과 보고', url: GOOD }];
  assert.throws(() => validatePatch({ reportDocs: prev }, { status: 'deployed', reportDocs: prev }), /url 칸 없음/);
  assert.throws(() => reportDocs([{ label: 'x', url: GOOD }]), /url 칸 없음/);
  assert.deepEqual(validatePatch({ reportDocs: [{ label: '새 판', id: RID(1) }] }, { status: 'deployed', reportDocs: prev }).fields.reportDocs,
    [{ label: '새 판', id: RID(1) }]);
  assert.deepEqual(validateNew(base).reportDocs, []);
});

test('보고 문서 D1·R7 — id 형식(영숫자 20자), id·url 동시 금지, 라벨 1~40자, 개수 상한 10, 같은 문서 중복 거절', () => {
  const doc = (i, label = `문서${i}`) => ({ label, id: RID(i) });
  assert.equal(REPORT_DOCS_MAX, 10);
  assert.equal(validateNew({ ...base, reportDocs: Array.from({ length: 10 }, (_, i) => doc(i)) }).reportDocs.length, 10);
  assert.throws(() => validateNew({ ...base, reportDocs: Array.from({ length: 11 }, (_, i) => doc(i)) }), /최대 10개/);
  assert.throws(() => validateNew({ ...base, reportDocs: [doc(1, '')] }), /label/);
  assert.throws(() => validateNew({ ...base, reportDocs: [doc(1, 'x'.repeat(41))] }), /label/);
  assert.throws(() => validateNew({ ...base, reportDocs: [doc(1, 'a\u0007b')] }), /제어문자/);
  assert.throws(() => validateNew({ ...base, reportDocs: [doc(1), doc(1, '다른 라벨')] }), /두 번/);
  assert.throws(() => validateNew({ ...base, reportDocs: 'x' }), /배열/);
  for (const bad of ['', 'short', RID(1) + 'x', 'Rpt-bcdefghij0000001', 'Rpt_bcdefghij0000001', '../../admin_pages/x', GOOD, 12345678901234567890, null]) {
    if (bad === null) continue;
    assert.throws(() => reportDocs([{ label: 'a', id: bad }]), /reportDocs\.id/, String(bad));
  }
  assert.throws(() => reportDocs([{ label: 'a', id: RID(1), url: GOOD }]), /url 칸 없음/);
  assert.deepEqual(validatePatch({ reportDocs: [] }, { status: 'deployed' }), { fields: { reportDocs: [] }, to: null });
});

test('보고 문서 D3·R7 — API: id 로 설정·변경·삭제, 없는 보고서 404, claude.ai 400, history 이전값→새값, 상태 그대로', async () => {
  const db = seedReports(fakeDb(), RID(1), RID(2));
  await withApi('admin', async (call) => {
    assert.equal((await call('POST', '/', { ...base, reportDocs: [{ label: '시안', id: RID(9) }] })).status, 404);   // 없는 보고서
    const c = await call('POST', '/', { ...base, reportDocs: [{ label: '시안', id: RID(1) }] });
    assert.equal(c.status, 201); const id = c.body.id;
    assert.equal((await call('PATCH', `/${id}`, { status: 'deployed', mergeSha: 'ab4235d' })).status, 200);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [{ label: '시안', id: RID(1) }, { label: '결과', id: RID(2) }] })).status, 200);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [{ label: '시안', id: RID(1) }, { label: '없음', id: RID(8) }] })).status, 404);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [{ label: 'x', url: GOOD }] })).status, 400);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [] })).status, 200);
    const it = (await call('GET', '/?month=2026-12')).body.items[0];
    assert.equal(it.status, 'deployed');
    assert.deepEqual(it.reportDocs, []);
    const docsH = it.history.filter((h) => h.field === 'reportDocs');
    assert.deepEqual(docsH.map((h) => [h.prev.length, h.next.length]), [[0, 1], [1, 2], [2, 0]]);
    assert.ok(docsH.every((h) => h.from === h.to && h.by === 'admin@test' && h.at));
    assert.deepEqual(docsH[1].prev, [{ label: '시안', id: RID(1) }]);
    assert.deepEqual(it.history.filter((h) => !h.field).map((h) => h.to), ['planned', 'deployed']);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [] })).status, 200);       // 같은 값 — history 그대로
    assert.equal((await call('GET', '/?month=2026-12')).body.items[0].history.filter((h) => h.field).length, 3);
  }, db);
});

test('보고 문서 D3·R7 — CLI report --add 는 id 만(문서 있어야), --remove 는 id·라벨, 상태 그대로', async () => {
  const db = seedReports(fakeDb(), RID(1), RID(2)); const out = [];
  const it = await runCli(['add', ...Object.entries(base).flatMap(([k, v]) => [`--${k}`, v])], { db, out: (s) => out.push(s), by: 'cli:test' });
  await runCli(['status', it.id, 'in_progress'], { db, out: () => {}, by: 'cli:test' });
  let r = await runCli(['report', it.id, '--add', `결과 보고|${RID(1)}`, '--add', `부록|${RID(2)}`], { db, out: (s) => out.push(s), by: 'cli:test' });
  assert.equal(r.reportDocs.length, 2); assert.equal(r.status, 'in_progress');
  r = await runCli(['report', it.id, '--remove', '부록'], { db, out: () => {}, by: 'cli:test' });
  assert.deepEqual(r.reportDocs, [{ label: '결과 보고', id: RID(1) }]);
  r = await runCli(['report', it.id, '--remove', RID(1)], { db, out: () => {}, by: 'cli:test' });
  assert.deepEqual(r.reportDocs, []);
  await assert.rejects(runCli(['report', it.id, '--add', `x|${GOOD}`], { db, out: () => {} }), /reportDocs\.id/);       // claude.ai 주소 거절
  await assert.rejects(runCli(['report', it.id, '--add', `x|${RID(7)}`], { db, out: () => {} }), /보고서가 없습니다/);
  await assert.rejects(runCli(['report', it.id, '--add', 'id만'], { db, out: () => {} }), /라벨\|보고서id/);
  await assert.rejects(runCli(['report', it.id, '--remove', '없는 라벨'], { db, out: () => {} }), /특정/);
  await assert.rejects(runCli(['report', it.id], { db, out: () => {} }), /--add 또는 --remove/);
  await assert.rejects(runCli(['report', 'nope', '--add', `a|${RID(1)}`], { db, out: () => {} }), /항목이 없습니다/);
  // 옛 URL 로는 지울 수 없다(id·라벨만)
  await assert.rejects(runCli(['report', it.id, '--remove', GOOD], { db, out: () => {} }), /특정/);
  const saved = (await runCli(['list', '--month', '2026-12'], { db, out: () => {} })).items[0];
  assert.equal(saved.status, 'in_progress');
  assert.ok(out.some((l) => l.includes(RID(1))));
});

test('보고 문서 D2 — 화면: 내부 보고서만 버튼(어드민 안 뷰어), 그 밖은 라벨 텍스트, 새 탭·미리보기·iframe·fetch 없음', () => {
  const src = fsRd.readFileSync(new URL('../src/components/admin/WorkLog.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /REPORT_DOC_URL_RE|isReportDoc/);
  const block = src.slice(src.indexOf('<dt>보고 문서</dt>'), src.indexOf('</dl>', src.indexOf('<dt>보고 문서</dt>')));
  assert.ok(block.length > 0);
  assert.match(block, /REPORT_ID_RE\.test\(String\(d\.id \|\| ''\)\)/);
  assert.match(block, /onClick=\{\(\) => onOpenReport\(d\.id\)\}/);
  assert.doesNotMatch(block, /href=|target="_blank"|d\.url/);
  assert.match(block, /: <span key=\{i\} className="wl-link-text">\{String\(\(d && d\.label\) \|\| ''\)\}<\/span>/);
  assert.doesNotMatch(src, /<iframe|<embed|<object/i);
  assert.doesNotMatch(src, /reportDocs[^\n]*fetch|fetch[^\n]*artifact/i);
});

// ── WL:vGe9 — 지난 날짜 미완료(V1)·날짜 변경 이력(V2)·서식 문자 거절 R-10(V3) ──
test("V1 지난 날짜 미완료 — 예정·진행만, 오늘(KST)보다 앞 날짜만, 삭제 제외", () => {
  const today = "2026-12-10";
  for (const st of ["planned", "in_progress"]) assert.equal(isOverdue({ date: "2026-12-09", status: st }, today), true, st);
  for (const st of ["deployed", "qc_passed", "owner_confirmed", "on_hold", "rolled_back"]) assert.equal(isOverdue({ date: "2026-12-09", status: st }, today), false, st);
  assert.equal(isOverdue({ date: today, status: "planned" }, today), false);
  assert.equal(isOverdue({ date: "2026-12-11", status: "planned" }, today), false);
  assert.equal(isOverdue({ date: "2026-11-30", status: "planned", deleted: true }, today), false);
  assert.equal(isOverdue(null, today), false);
  // KST 경계: UTC 12/09 15:00 = KST 12/10 00:00
  assert.equal(todayKST(new Date("2026-12-09T14:59:59Z")), "2026-12-09");
  assert.equal(todayKST(new Date("2026-12-09T15:00:00Z")), "2026-12-10");
});

test("V1 화면 — 모델의 todayKST·isOverdue 를 쓰고 React 텍스트로만 렌더(새 API·dangerouslySetInnerHTML 없음)", () => {
  const src = fsRd.readFileSync(new URL("../src/components/admin/WorkLog.jsx", import.meta.url), "utf8");
  assert.match(src, /import \{[^}]*\btodayKST\b[^}]*\bisOverdue\b[^}]*\} from '\.\.\/\.\.\/data\/worklogModel\.mjs'/);
  assert.doesNotMatch(src, /const todayKST\s*=/);
  assert.doesNotMatch(src, /dangerouslySetInnerHTML|innerHTML/);
  const urls = [...src.matchAll(/\/admin\/api\/[a-z-]+/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(urls)], ["/admin/api/worklog"]);
});

test("V2 날짜 변경 — API: history field:date prev→next, by 는 인증 사용자(본문 by 무시), 같은 값은 기록 안 함", async () => {
  await withApi("admin", async (call) => {
    const c = await call("POST", "/", { ...base, date: "2026-12-08" });
    const id = c.body.id;
    assert.equal((await call("PATCH", "/" + id, { date: "2026-12-09", by: "forged@evil" })).status, 200);
    assert.equal((await call("PATCH", "/" + id, { date: "2026-12-09" })).status, 200);          // 같은 값
    assert.equal((await call("PATCH", "/" + id, { date: "2026-12-32" })).status, 400);          // 기존 날짜 검증
    assert.equal((await call("PATCH", "/" + id, { date: "2026-12-11", status: "in_progress" })).status, 200);
    const it = (await call("GET", "/?month=2026-12")).body.items.find((x) => x.id === id);
    assert.equal(it.date, "2026-12-11");
    const dh = it.history.filter((h) => h.field === "date");
    assert.deepEqual(dh.map((h) => [h.prev, h.next]), [["2026-12-08", "2026-12-09"], ["2026-12-09", "2026-12-11"]]);
    assert.ok(dh.every((h) => h.by === "admin@test" && h.at && h.from === h.to));
    assert.equal(dh[1].from, "planned");   // 전이 전 상태로 기록되고, 전이는 따로 한 줄
    assert.deepEqual(it.history.filter((h) => !h.field).map((h) => h.to), ["planned", "in_progress"]);
    assert.ok(!JSON.stringify(it).includes("forged"));
  });
});

test("V2 날짜 변경 — CLI status --date 는 같은 저장소 함수로 기록", async () => {
  const db = fakeDb(); const out = [];
  const it = await runCli(["add", "--date", "2026-12-08", "--title", "이월", "--kind", "ops", "--product", "admin", "--grade", "P3", "--owner", "Full-stack Developer"], { db, out: (l) => out.push(l), by: "cli:t" });
  await runCli(["status", it.id, "-", "--date", "2026-12-10"], { db, out: (l) => out.push(l), by: "cli:t" });
  const doc = db._cols.get("worklog_items").get(it.id);
  assert.equal(doc.date, "2026-12-10"); assert.equal(doc.status, "planned");
  const dh = doc.history.filter((h) => h.field === "date");
  assert.deepEqual(dh.map((h) => [h.prev, h.next, h.by]), [["2026-12-08", "2026-12-10", "cli:t"]]);
  await assert.rejects(runCli(["status", it.id, "-", "--date", "12/10"], { db, out: () => {}, by: "cli:t" }), /date/);
});

test("V3 R-10 — U+202E·U+2066·U+200B 등 \\p{Cf} 는 라벨·제목·메모·담당 모두 거절, 한글·영문 허용", async () => {
  const bad = ["\u202E", "\u2066", "\u200B", "\u200D", "\uFEFF"];
  for (const c of bad) {
    assert.throws(() => assertNoFormatChars("a" + c + "b", "x"), /서식 문자/);
    assert.throws(() => validateNew({ ...base, title: "제목" + c }), /title/);
    assert.throws(() => validateNew({ ...base, owner: "Service" + c + " Operator" }), /owner/);
    assert.throws(() => validateNote("메모" + c), /note/);
    assert.throws(() => validateNew({ ...base, screens: [{ label: "화면" + c, url: "https://www.prisincera.com/admin" }] }), /screens\.label/);
    assert.throws(() => reportDocs([{ label: "문서" + c, id: "RptAbcdefghij0000001" }]), /reportDocs\.label/);
    assert.throws(() => validatePatch({ title: c + "x" }, { status: "planned" }), /title/);
    assert.throws(() => memoText("전이" + c, 200), /note/);
  }
  assert.equal(validateNew({ ...base, title: "운영 체계 Admin 화면 v2 — 목차(앵커)" }).title, "운영 체계 Admin 화면 v2 — 목차(앵커)");
  assert.equal(reportDocs([{ label: "보고서 Report 1", id: "RptAbcdefghij0000001" }])[0].label, "보고서 Report 1");
  assert.equal(memoText("", 200), ""); assert.equal(memoText("x".repeat(300), 200).length, 200);   // 기존 자르기 유지
  // API·오너 QA 메모도 같은 함수
  await withApi("super_admin", async (call) => {
    assert.equal((await call("POST", "/", { ...base, title: "a\u202Eb" })).status, 400);
    const id = (await call("POST", "/", base)).body.id;
    assert.equal((await call("PATCH", "/" + id, { status: "in_progress", note: "x\u2066y" })).status, 400);
    assert.equal((await call("PATCH", "/" + id, { status: "deployed", mergeSha: "ab4235d" })).status, 200);
    assert.equal((await call("PATCH", "/" + id, { status: "qc_passed" })).status, 200);
    assert.equal((await call("POST", "/" + id + "/owner-qa", { state: "issue", note: "z\u200Bz" })).status, 400);
    assert.equal((await call("POST", "/" + id + "/owner-qa", { state: "issue", note: "화면 깨짐" })).status, 200);
  });
});

test("s4NM 메모만 추가 — 모델: 필드·전이 없이 note 만 허용, 빈 패치·빈 note·공백 note 는 거부", () => {
  assert.deepEqual(validatePatch({ note: "보안: 통과 SEC-1210-14 @7e1c96b" }, { status: "in_progress" }), { fields: {}, to: null });
  assert.deepEqual(validatePatch({ status: "in_progress", note: "x" }, { status: "in_progress" }), { fields: {}, to: null });   // 같은 상태 = 메모만
  assert.throws(() => validatePatch({}, { status: "in_progress" }), /바꿀/);
  for (const n of ["", "   ", null, undefined]) assert.throws(() => validatePatch({ note: n }, { status: "in_progress" }), /바꿀/, String(n));
});

test("s4NM 메모만 추가 — API: history 1줄(from=to)·상태 유지, by 는 인증 사용자(본문 by 무시), Cf·빈 note 거부", async () => {
  await withApi("admin", async (call, db) => {
    const id = (await call("POST", "/", base)).body.id;
    assert.equal((await call("PATCH", "/" + id, { status: "in_progress" })).status, 200);
    const before = db._cols.get("worklog_items").get(id).history.length;
    const r = await call("PATCH", "/" + id, { note: "보안: 통과 SEC-1210-14 @7e1c96b", by: "forged@evil" });
    assert.equal(r.status, 200); assert.equal(r.body.status, "in_progress");
    const doc = db._cols.get("worklog_items").get(id);
    assert.equal(doc.status, "in_progress");
    assert.equal(doc.history.length, before + 1);
    const h = doc.history.at(-1);
    assert.deepEqual([h.from, h.to, h.by, h.note], ["in_progress", "in_progress", "admin@test", "보안: 통과 SEC-1210-14 @7e1c96b"]);
    assert.ok(h.at && !h.field);
    assert.ok(!JSON.stringify(doc).includes("forged"));
    assert.equal((await call("PATCH", "/" + id, { note: "x‮y" })).status, 400);
    assert.equal((await call("PATCH", "/" + id, { note: "" })).status, 400);
    assert.equal((await call("PATCH", "/" + id, { note: "  " })).status, 400);
    assert.equal((await call("PATCH", "/" + id, {})).status, 400);
    assert.equal(db._cols.get("worklog_items").get(id).history.length, before + 1);   // 거부된 요청은 기록 없음
    // 전이에 붙은 메모는 기존대로 전이 한 줄에만 — 메모 줄을 따로 더하지 않는다
    assert.equal((await call("PATCH", "/" + id, { status: "deployed", mergeSha: "ab4235d", note: "머지" })).status, 200);
    const after = db._cols.get("worklog_items").get(id).history;
    assert.equal(after.length, before + 2);
    assert.deepEqual([after.at(-1).from, after.at(-1).to, after.at(-1).note], ["in_progress", "deployed", "머지"]);
  });
});

test("s4NM 메모만 추가 — CLI status <id> - --note 는 상태 유지 1줄, --note 없음·빈 값은 거부", async () => {
  const db = fakeDb(); const out = [];
  const it = await runCli(["add", "--date", "2026-12-11", "--title", "게이트", "--kind", "ops", "--product", "admin", "--grade", "P1", "--owner", "Full-stack Developer"], { db, out: (l) => out.push(l), by: "cli:t" });
  const r = await runCli(["status", it.id, "-", "--note", "보안: 해당 없음"], { db, out: (l) => out.push(l), by: "cli:t" });
  assert.equal(r.status, "planned");
  const doc = db._cols.get("worklog_items").get(it.id);
  assert.equal(doc.status, "planned"); assert.equal(doc.history.length, 2);
  assert.deepEqual([doc.history[1].from, doc.history[1].to, doc.history[1].by, doc.history[1].note], ["planned", "planned", "cli:t", "보안: 해당 없음"]);
  await assert.rejects(runCli(["status", it.id, "-"], { db, out: () => {}, by: "cli:t" }), /바꿀/);
  await assert.rejects(runCli(["status", it.id, "-", "--note", ""], { db, out: () => {}, by: "cli:t" }), /바꿀/);
  await assert.rejects(runCli(["status", it.id, "-", "--note", "a​b"], { db, out: () => {}, by: "cli:t" }), /note/);
  assert.equal(db._cols.get("worklog_items").get(it.id).history.length, 2);
});

// ── WL:sB12oSiowiADQHEIOo7j — 어드민 '보고서' 메뉴: 보고 문서 종류(kind)·CLI 세 번째 값·목록 모으기·화면 (관문 A C1~C6) ──
import { REPORT_DOC_KINDS, reportDocKind } from '../src/data/worklogModel.mjs';
import { reportOf } from './worklog.mjs';
import { collectReports, filterReports, recentMonths, REPORT_KIND_LABEL, REPORT_MONTHS } from '../src/components/admin/reportsModel.mjs';

test('보고서 C3 — kind 허용 목록 6종(모델 한 곳), 목록 밖 400, 없으면 저장하지 않고 읽을 때 other', async () => {
  const ID = RID(1);
  assert.deepEqual(REPORT_DOC_KINDS, ['plan', 'res', 'mock', 'sec', 'ops', 'other']);
  for (const k of REPORT_DOC_KINDS) assert.deepEqual(reportDocs([{ label: 'a', id: ID, kind: k }]), [{ label: 'a', id: ID, kind: k }]);
  assert.deepEqual(reportDocs([{ label: 'a', id: ID }]), [{ label: 'a', id: ID }]);
  assert.deepEqual(reportDocs([{ label: 'a', id: ID, kind: null }]), [{ label: 'a', id: ID }]);
  for (const bad of ['', 'research', 'security', 'PLAN', ' plan', 'plan ', 'other\u0000', 0, true, ['plan'], { k: 1 }]) {
    assert.throws(() => reportDocs([{ label: 'a', id: ID, kind: bad }]), /reportDocs\.kind/, JSON.stringify(bad));
  }
  assert.throws(() => validatePatch({ reportDocs: [{ label: 'a', id: ID, kind: 'x' }] }, { status: 'planned' }), /reportDocs\.kind/);
  assert.equal(reportDocKind({ label: 'a', id: ID }), 'other');
  assert.equal(reportDocKind({ kind: 'sec' }), 'sec');
  assert.equal(reportDocKind({ kind: 'nope' }), 'other');
  assert.equal(reportDocKind(null), 'other');
  // url 칸은 kind 가 맞아도 거절(이관 뒤 정리)
  assert.throws(() => reportDocs([{ label: 'a', url: GOOD, kind: 'mock' }]), /url 칸 없음/);
  const db = seedReports(fakeDb(), ID);
  await withApi('admin', async (call) => {
    const c = await call('POST', '/', { ...base, reportDocs: [{ label: '시안', id: ID }] });
    const id = c.body.id;
    assert.equal((await call('POST', '/', { ...base, reportDocs: [{ label: 'x', id: ID, kind: 'evil' }] })).status, 400);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [{ label: '시안', id: ID, kind: 'zzz' }] })).status, 400);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [{ label: '시안', id: ID, kind: 'mock' }] })).status, 200);
    const it = (await call('GET', '/?month=2026-12')).body.items[0];
    assert.deepEqual(it.reportDocs, [{ label: '시안', id: ID, kind: 'mock' }]);
    const dh = it.history.filter((h) => h.field === 'reportDocs');
    assert.equal(dh.length, 2);
    assert.deepEqual([dh[1].prev, dh[1].next], [[{ label: '시안', id: ID }], [{ label: '시안', id: ID, kind: 'mock' }]]);
  }, db);
});

test('보고서 C4 — CLI --add 세 번째 값: 마지막 | 뒤가 종류, 없으면 종류 없음, 빈 값·목록 밖은 거절', async () => {
  assert.deepEqual(reportOf(`결과|${RID(1)}`), { label: '결과', id: RID(1) });
  assert.deepEqual(reportOf(`결과|${RID(1)}|sec`), { label: '결과', id: RID(1), kind: 'sec' });
  assert.deepEqual(reportOf('a|b|c|plan'), { label: 'a', id: 'b|c', kind: 'plan' });   // 마지막 | 기준(id 형식에서 거절됨)
  assert.throws(() => reportOf('id만'), /라벨\|보고서id/);
  const db = seedReports(fakeDb(), RID(1), RID(2), RID(3));
  const it = await runCli(['add', ...Object.entries(base).flatMap(([k, v]) => [`--${k}`, v])], { db, out: () => {}, by: 'cli:test' });
  const out = [];
  let r = await runCli(['report', it.id, '--add', `계획서|${RID(1)}|plan`, '--add', `부록|${RID(2)}`], { db, out: (s) => out.push(s), by: 'cli:test' });
  assert.deepEqual(r.reportDocs, [{ label: '계획서', id: RID(1), kind: 'plan' }, { label: '부록', id: RID(2) }]);
  assert.ok(out.some((l) => l.endsWith('\tplan')));
  await assert.rejects(runCli(['report', it.id, '--add', `x|${RID(3)}|`], { db, out: () => {} }), /reportDocs\.kind/);
  await assert.rejects(runCli(['report', it.id, '--add', `x|${RID(3)}|research`], { db, out: () => {} }), /reportDocs\.kind/);
  await assert.rejects(runCli(['report', it.id, '--add', `x|${GOOD}|plan`], { db, out: () => {} }), /reportDocs\.id/);
  const saved = db._cols.get('worklog_items').get(it.id);
  assert.equal(saved.reportDocs.length, 2);
  assert.equal(saved.history.filter((h) => h.field === 'reportDocs').length, 1);
  r = await runCli(['report', it.id, '--remove', '계획서'], { db, out: () => {}, by: 'cli:test' });
  assert.deepEqual(r.reportDocs, [{ label: '부록', id: RID(2) }]);
});

test('보고서 목록 — 보고서 한 건 = 한 줄, 날짜는 칸에 들어간 history 시각(KST), 최신순, 중복·삭제 제외, 필터', () => {
  const u = (s) => RID(Number(s));
  const h = (at, prev, next) => ({ field: 'reportDocs', from: 'deployed', to: 'deployed', at, prev, next });
  const A = {
    id: 'AAAAAAAAAAAA', date: '2026-12-01', title: 'BYOK 후보 조사', product: 'site',
    reportDocs: [{ label: '조사 v1', id: u('1'), kind: 'res' }, { label: '조사 v2', id: u('2'), kind: 'res' }],
    history: [h('2026-12-08T15:30:00Z', [], [{ id: u('1') }]), h('2026-12-09T01:00:00Z', [{ id: u('1') }], [{ id: u('1') }, { id: u('2') }])],
  };
  const B = { id: 'BBBBBBBBBBBB', date: '2026-12-10', title: '보안 건', product: 'admin', reportDocs: [{ label: '결과 보고', id: u('3') }], history: [] };
  const D = { id: 'DDDDDDDDDDDD', date: '2026-12-10', title: '지운 항목', product: 'site', deleted: true, reportDocs: [{ label: '숨김', id: u('4') }] };
  const rows = collectReports([A, B, D, A]);       // A 가 두 달 응답에 겹쳐 와도 한 번
  assert.deepEqual(rows.map((r) => [r.date, r.label, r.kind]), [
    ['2026-12-10', '결과 보고', 'other'],            // 종류 없음 → 기타, history 없음 → 항목 날짜
    ['2026-12-09', '조사 v2', 'res'],               // 같은 날·같은 항목은 나중 칸 먼저(시안 순서)
    ['2026-12-09', '조사 v1', 'res'],               // 12-08T15:30Z = KST 12-09 00:30
  ]);
  assert.equal(rows[1].itemId, 'AAAAAAAAAAAA');
  assert.equal(REPORT_KIND_LABEL.other, '기타');
  assert.deepEqual(filterReports(rows, { kind: 'res' }).length, 2);
  assert.deepEqual(filterReports(rows, { product: 'admin' }).map((r) => r.label), ['결과 보고']);
  assert.deepEqual(filterReports(rows, { q: ' byok ' }).map((r) => r.label), ['조사 v2', '조사 v1']);   // 작업 이름도 찾는다
  assert.deepEqual(filterReports(rows, { q: 'V2' }).map((r) => r.label), ['조사 v2']);
  assert.deepEqual(collectReports(null), []);
  // C5 조회 범위 — 최근 3개월(해 넘김 포함)
  assert.equal(REPORT_MONTHS, 3);
  assert.deepEqual(recentMonths('2026-12-10'), ['2026-12', '2026-11', '2026-10']);
  assert.deepEqual(recentMonths('2027-01-31'), ['2027-01', '2026-12', '2026-11']);
});

test('보고서 화면 C1·C2·C5·C6 — 메뉴 권한, 재검사 링크, 텍스트 노드만, 기존 월 API 만, 아티팩트 요청·iframe 없음', () => {
  const rd = (p) => fsRd.readFileSync(new URL(p, import.meta.url), 'utf8');
  const view = rd('../src/components/admin/Reports.jsx');
  const model = rd('../src/components/admin/reportsModel.mjs');
  const dash = rd('../src/pages/AdminDashboard.jsx');
  // C1 메뉴·본문 모두 canViewOpmodel(서버는 작업 일지 GET 과 같은 requireAdmin)
  assert.match(dash, /\.\.\.\(canViewOpmodel\(role\) \? \[\{ id: 'reports', label: '보고서' \}\] : \[\]\)/);
  assert.match(dash, /activeTab === 'reports' && canViewOpmodel\(role\) &&/);
  assert.ok(dash.indexOf("id: 'docs'") < dash.indexOf("id: 'reports'"));
  // C2 — 내부 보고서만 버튼(어드민 안 뷰어), 그 밖은 텍스트. 새 창·외부 링크 없음(claude.ai 칸은 2026-12-11 이관 뒤 삭제)
  assert.doesNotMatch(view, /REPORT_DOC_URL_RE|isReportDoc|claude\.ai\/artifact/);
  assert.match(view, /return <div className="rp-row is-text">\{body\}<\/div>;/);
  assert.equal((view.match(/href=/g) || []).length, 0);
  assert.equal((view.match(/target="_blank"/g) || []).length, 0);
  // C5 기존 월 조회 API 만, 검색어는 서버로 가지 않는다
  const urls = [...view.matchAll(/`(\/admin\/api\/[^`]*)`/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(urls)], ['/admin/api/worklog?month=${ym}']);
  assert.doesNotMatch(view, /month=\$\{[^}]*\bq\b|encodeURIComponent\(q\)|[?&]q=/);
  // C2·C6 — 두 새 파일과 작업 일지 화면 모두: innerHTML·iframe 없음, 아티팩트 주소로 fetch 없음
  for (const [name, src] of [['Reports.jsx', view], ['reportsModel.mjs', model], ['WorkLog.jsx', rd('../src/components/admin/WorkLog.jsx')]]) {
    assert.doesNotMatch(src, /dangerouslySetInnerHTML|innerHTML/, name);
    assert.doesNotMatch(src, /<iframe|<embed|<object/i, name);
    assert.doesNotMatch(src, /reportDocs[^\n]*fetch|fetch[^\n]*(artifact|\.url\b|r\.url)/i, name);
  }
  assert.doesNotMatch(model, /fetch\(/);
  // 작업 일지 줄 「보고서 N」 — 텍스트만
  assert.match(rd('../src/components/admin/WorkLog.jsx'), /<em className="wl-docs">보고서 \{x\.reportDocs\.length\}<\/em>/);
});

// ── WL:iKmUh9WYZZ2IeKlZOvfH — 보고서 내재화: 검사(R3~R5·R8)·저장소(R1·R7·R9)·API(R1·R2)·CLI·화면(R6·R7) ──
import { checkReportHtml, validateReportHtml, decodeEntities, REPORT_MAX_BYTES } from '../src/data/reportHtml.mjs';
import { putReport, getReport, listReports, newReportId, sha256 } from '../report-store.mjs';
import { createReportsRouter } from '../reports-api.mjs';
import { runCli as runReportCli } from './report.mjs';
import { REPORT_ID_RE } from '../src/data/worklogModel.mjs';

const H = (body, head = '') => `<!doctype html><html><head><meta charset="utf-8">${head}<style>body{color:#111}</style></head><body>${body}</body></html>`;
const rulesOf = (html) => [...new Set(checkReportHtml(html).findings.map((f) => f.rule.split(':')[0]))];

test('보고서 R3~R5·R8 — 정적 문서는 통과, 실행·외부 로드·위험 태그·이메일·시크릿·크기는 거절(규칙·줄만)', () => {
  // 따옴표 있는 data:·# 도 통과(선택 따옴표 역추적으로 잘못 걸리지 않게)
  assert.deepEqual(checkReportHtml(H('<div style="background:url(\'data:image/png;base64,AA\')"></div><svg><use href="#a"/><image href=\'data:image/png;base64,AA\'/></svg>')).findings, []);
  const ok = H('<h1>계획서</h1><p>본문 <a href="https://example.com/a">출처</a> <a href="#s2">목차</a></p><img src="data:image/png;base64,iVBORw0KGgo=" alt=""><svg><use href="#i"/></svg><div style="background:url(data:image/png;base64,AAAA)"></div>');
  assert.deepEqual(checkReportHtml(ok).findings, []);
  assert.equal(validateReportHtml(ok), Buffer.byteLength(ok));
  const cases = [
    ['<script>alert(1)</script>', 'R3-script'], ['<SCRIPT src=x></SCRIPT>', 'R3-script'], ['<script\n>x</script>', 'R3-script'],
    ['<img src="data:image/png;base64,A" onerror="x()">', 'R3-on-attr'], ['<div/onclick=x()>', 'R3-on-attr'], ['<svg onload=x>', 'R3-on-attr'],
    ['<a href="javascript:alert(1)">x</a>', 'R3-scheme'], ['<a href="java\tscript:x">x</a>', 'R3-scheme'],
    ['<a href="&#106;avascript:x">x</a>', 'R3-scheme'], ['<a href="&#x6A;avascript&colon;x">x</a>', 'R3-scheme'], ['<a href="data:text/html,x">x</a>', 'R3-scheme'],
    ['<img src="https://evil.example/p.png">', 'R4-remote-src'], ['<img src="//evil.example/p.png">', 'R4-remote-src'], ['<img srcset="https://e.x/a.png 2x">', 'R4-remote-src'],
    ['<img src="p.png">', 'R4-src-not-data'], ['<link rel="stylesheet" href="https://fonts.example/x.css">', 'R4-link'],
    ['<div style="background:url(https://e.x/a.png)">', 'R4-css-url'], ['<div style="background:url(\'//e.x/a\')">', 'R4-css-url'],
    ['<style>@import "https://e.x/a.css";</style>', 'R4-css-import'], ['<svg><image href="https://e.x/a.png"/></svg>', 'R4-svg-href'],
    ['<iframe src="x"></iframe>', 'R5-tag'], ['<object data="x"></object>', 'R5-tag'], ['<embed src="x">', 'R5-tag'], ['<frame>', 'R5-tag'],
    ['<base href="https://e.x/">', 'R5-tag'], ['<form action="/x"></form>', 'R5-tag'], ['<meta http-equiv="refresh" content="0;url=x">', 'R5-meta-refresh'],
    ['<p>문의 someone@example.com</p>', 'R8-email'], ['<p>a&#64;example.com</p>', 'R8-email'], ['<p>mailto 주소 owner@prisincera.co.kr</p>', 'R8-email'],
    ['<p>AIza' + 'A'.repeat(35) + '</p>', 'R8-secret'], ['<p>ghp_' + 'a'.repeat(36) + ' secret-scan:ignore</p>', 'R8-secret'],   // ignore 표식 불인정
  ];
  for (const [frag, rule] of cases) assert.ok(rulesOf(H(frag)).includes(rule), `${rule} ← ${frag}`);
  // 결과에는 규칙·줄만 — 걸린 값(주소·키)은 메시지에 없다
  try { validateReportHtml(H('\n<p>x@example.com</p>')); assert.fail('통과하면 안 됨'); } catch (e) {
    assert.equal(e.status, 400); assert.match(e.message, /R8-email@2/); assert.ok(!e.message.includes('example.com'));
  }
  assert.equal(checkReportHtml('').ok, false); assert.equal(checkReportHtml(null).ok, false);
  const big = H('x'.repeat(REPORT_MAX_BYTES));
  assert.throws(() => validateReportHtml(big), (e) => e.status === 413);
  assert.equal(decodeEntities('&#x3C;&lt;&#60&amp;'), '<<<&');
});

test('보고서 R3 — 운영 체계 저장도 같은 검사 함수(이메일·외부 로드 거절)', async () => {
  const { validateHtml } = await import('../opmodel-store.mjs');
  const src = fsRd.readFileSync(new URL('../opmodel-store.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ checkReportHtml \} from '\.\/src\/data\/reportHtml\.mjs'/);
  assert.throws(() => validateHtml(H('<p>a@b.co</p>')), /R8-email/);
  assert.throws(() => validateHtml(H('<img src="https://e.x/a.png">')), /R4-remote-src/);
  assert.ok(validateHtml(H('<p>운영 체계</p>')) > 0);
});

test('보고서 R1·R7·R9 — 저장소: 무작위 20자 id, 저장+작업 일지 연결 한 트랜잭션, sec 는 iso-ok 해시, 실패 시 아무것도 안 남음', async () => {
  const ids = new Set(Array.from({ length: 200 }, () => newReportId()));
  assert.equal(ids.size, 200); for (const id of ids) assert.match(id, REPORT_ID_RE);
  const db = fakeDb();
  const it = await runCli(['add', ...Object.entries(base).flatMap(([k, v]) => [`--${k}`, v])], { db, out: () => {}, by: 'cli:t' });
  const html = H('<h1>상세 계획서</h1>');
  const r = await putReport(db, { html, wl: it.id, kind: 'plan', label: '상세 계획서' }, 'cli:t', { now: new Date('2026-12-11T00:30:00Z') });
  assert.match(r.id, REPORT_ID_RE); assert.equal(r.sha256, sha256(html));
  const stored = db._cols.get('admin_reports').get(r.id);
  assert.deepEqual(Object.keys(stored).sort(), ['bytes', 'createdAt', 'createdBy', 'html', 'kind', 'sha256', 'title', 'wl']);
  assert.equal(stored.createdBy, 'cli:t'); assert.equal(stored.wl, it.id);
  const item = db._cols.get('worklog_items').get(it.id);
  assert.deepEqual(item.reportDocs, [{ label: '상세 계획서', id: r.id, kind: 'plan' }]);
  assert.equal(item.history.filter((h) => h.field === 'reportDocs').length, 1);
  const count = () => (db._cols.get('admin_reports') || new Map()).size;
  const before = count();
  await assert.rejects(putReport(db, { html: H('<script>x</script>'), wl: it.id, kind: 'plan', label: 'x' }, 'cli:t'), /R3-script/);
  await assert.rejects(putReport(db, { html, wl: it.id, kind: 'secret', label: 'x' }, 'cli:t'), /kind/);
  await assert.rejects(putReport(db, { html, wl: 'nope', kind: 'plan', label: 'x' }, 'cli:t'), /--wl/);
  await assert.rejects(putReport(db, { html, wl: 'A'.repeat(20), kind: 'plan', label: 'x' }, 'cli:t'), /항목이 없습니다/);
  await assert.rejects(putReport(db, { html, wl: it.id, kind: 'plan', label: '' }, 'cli:t'), /label/);
  await assert.rejects(putReport(db, { html: H('<p>요약</p>'), wl: it.id, kind: 'sec', label: '보안 요약' }, 'cli:t'), /iso-ok/);
  await assert.rejects(putReport(db, { html: H('<p>요약</p>'), wl: it.id, kind: 'sec', label: '보안 요약', isoOk: sha256('다른 본문') }, 'cli:t'), /iso-ok/);
  assert.equal(count(), before);                                    // 실패한 호출은 저장하지 않는다
  const sec = H('<p>요약판</p>');
  const s2 = await putReport(db, { html: sec, wl: it.id, kind: 'sec', label: '보안 요약', isoOk: sha256(sec).toUpperCase() }, 'cli:t', { now: new Date('2026-12-11T01:00:00Z') });
  assert.equal(db._cols.get('worklog_items').get(it.id).reportDocs.length, 2);
  // 단건·목록
  assert.equal((await getReport(db, r.id)).html, html);
  await assert.rejects(getReport(db, '../admin_pages/x'), (e) => e.status === 400);
  await assert.rejects(getReport(db, 'Z'.repeat(20)), (e) => e.status === 404);
  const list = await listReports(db);
  assert.deepEqual(list.map((x) => x.id), [s2.id, r.id]);           // 최신순
  assert.ok(list.every((x) => !('html' in x)));
});

test('보고서 R1·R2 — API: 단건 GET 만, 열람 역할 아니면 403, id 형식 400, 없으면 404, no-store, 쓰기 경로 없음', async () => {
  const db = fakeDb();
  const it = await runCli(['add', ...Object.entries(base).flatMap(([k, v]) => [`--${k}`, v])], { db, out: () => {}, by: 'cli:t' });
  const { id } = await putReport(db, { html: H('<p>본문</p>'), wl: it.id, kind: 'res', label: '조사' }, 'cli:t');
  const call = async (role, method, path) => {
    const app = express();
    app.use((req, _res, next) => { if (role) { req.adminUser = { email: `${role}@t` }; req.adminRole = role; } next(); });
    app.use('/reports', createReportsRouter({ getDb: async () => db }));
    const srv = app.listen(0); await once(srv, 'listening');
    try {
      const r = await fetch(`http://127.0.0.1:${srv.address().port}/reports${path}`, { method, signal: AbortSignal.timeout(10_000) });
      const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch { /* 본문이 JSON 이 아닐 수 있다 */ }
      return { status: r.status, cache: r.headers.get('cache-control'), body };
    } finally { srv.close(); }
  };
  for (const role of ['super_admin', 'admin']) {
    const r = await call(role, 'GET', `/${id}`);
    assert.equal(r.status, 200); assert.equal(r.cache, 'no-store'); assert.match(r.body.html, /본문/); assert.equal(r.body.kind, 'res');
  }
  for (const role of ['viewer', '', undefined]) assert.equal((await call(role, 'GET', `/${id}`)).status, 403);
  assert.equal((await call('admin', 'GET', '/..%2Fadmin_pages')).status, 400);
  assert.equal((await call('admin', 'GET', '/' + 'Z'.repeat(20))).status, 404);
  assert.equal((await call('admin', 'GET', '/')).status, 404);                      // 목록 API 없음
  for (const m of ['PUT', 'POST', 'PATCH', 'DELETE']) assert.equal((await call('super_admin', m, `/${id}`)).status, 404, m);
  const src = fsRd.readFileSync(new URL('../reports-api.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src.replace(/^\s*(\*|\/\*\*|\/\/).*$/gm, ''), /\br\.(put|post|patch|delete)\(/);
  const admin = fsRd.readFileSync(new URL('../admin-api.mjs', import.meta.url), 'utf8');
  assert.match(admin, /router\.use\('\/reports', createReportsRouter\(/);
  const rules = fsRd.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/admin_reports\/\{id\} \{ allow read, write: if false; \}/);
});

test('보고서 CLI — check·hash·put·list·get (put 은 저장소 함수 경유, by 기록)', async () => {
  const db = fakeDb(); const out = [];
  const it = await runCli(['add', ...Object.entries(base).flatMap(([k, v]) => [`--${k}`, v])], { db, out: () => {}, by: 'cli:t' });
  const files = { 'a.html': H('<p>시안</p>'), 'bad.html': H('<p>x@y.io</p><script></script>') };
  const io = { db, out: (s) => out.push(s), by: 'cli:op', readFile: (p) => files[p], writeFile: (p, s) => { files[p] = s; } };
  assert.equal((await runReportCli(['check', 'a.html'], io)).ok, true);
  const bad = await runReportCli(['check', 'bad.html'], io);
  assert.equal(bad.ok, false); assert.ok(out.some((l) => /R8-email\t줄 1/.test(l))); assert.ok(!out.join('\n').includes('x@y.io'));
  assert.equal((await runReportCli(['hash', 'a.html'], io)).sha256, sha256(files['a.html']));
  const p = await runReportCli(['put', 'a.html', '--wl', it.id, '--kind', 'mock', '--label', '시안 v1'], io);
  assert.equal(db._cols.get('admin_reports').get(p.id).createdBy, 'cli:op');
  await assert.rejects(runReportCli(['put', 'bad.html', '--wl', it.id, '--kind', 'mock', '--label', 'x'], io), /불통과/);
  await assert.rejects(runReportCli(['put', 'a.html', '--wl', it.id, '--kind', 'sec', '--label', 'x'], io), /iso-ok/);
  assert.equal((await runReportCli(['list'], io)).length, 1);
  await runReportCli(['get', p.id, '--out', 'o.html'], io);
  assert.equal(files['o.html'], files['a.html']);
  await assert.rejects(runReportCli(['nope'], io), /명령/);
});

test('보고서 R6·R7 화면 — 공용 SandboxDoc, 뷰어는 id 재검사 뒤 단건 API 만, 내부 보고서는 새 창 없이 어드민 안에서', () => {
  const rd = (p) => fsRd.readFileSync(new URL(p, import.meta.url), 'utf8');
  const code = (s) => s.replace(/^\s*(\*|\/\*\*|\/\/).*$/gm, '');
  const sd = code(rd('../src/components/admin/SandboxDoc.jsx'));
  assert.deepEqual([...sd.matchAll(/sandbox="([^"]*)"/g)].map((m) => m[1]), ['allow-same-origin']);
  assert.doesNotMatch(sd, /allow-scripts|allow-forms|allow-popups|allow-top-navigation/);
  const viewer = rd('../src/components/admin/ReportViewer.jsx');
  assert.match(viewer, /import SandboxDoc from '\.\/SandboxDoc'/);
  assert.match(viewer, /const ok = typeof id === 'string' && REPORT_ID_RE\.test\(id\);/);
  assert.match(viewer, /if \(!ok\) return undefined;/);
  assert.deepEqual([...viewer.matchAll(/`(\/admin\/api\/[^`]*)`/g)].map((m) => m[1]), ['/admin/api/reports/${id}']);
  assert.doesNotMatch(code(viewer), /<iframe|innerHTML|target="_blank"|window\.open/);
  // 공용 뷰어만 iframe 을 그린다(복사 금지)
  for (const f of ['OpModel.jsx', 'ReportViewer.jsx', 'Reports.jsx', 'WorkLog.jsx']) assert.doesNotMatch(code(rd(`../src/components/admin/${f}`)), /<iframe|sandbox=/, f);
  const reports = rd('../src/components/admin/Reports.jsx');
  assert.match(reports, /if \(REPORT_ID_RE\.test\(r\.reportId\)\) return <button type="button" className="rp-row is-in" onClick=\{\(\) => onOpen\(r\.reportId\)\}>/);
  assert.match(reports, /if \(openId\) return <ReportViewer id=\{openId\}/);
  const wl = rd('../src/components/admin/WorkLog.jsx');
  assert.match(wl, /REPORT_ID_RE\.test\(String\(d\.id \|\| ''\)\)\n\s+\? <button key=\{d\.id\} type="button" className="wl-link wl-link-btn" onClick=\{\(\) => onOpenReport\(d\.id\)\}>/);
  assert.match(wl, /if \(viewId\) return <ReportViewer id=\{viewId\}/);
  // 작업 일지 화면이 부르는 API 는 월 조회(+ 뷰어 단건은 ReportViewer 파일 안)
  const urls = [...wl.matchAll(/\/admin\/api\/[a-z-]+/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(urls)], ['/admin/api/worklog']);
});

test('보고서 목록 — 내부 id 칸: reportId·날짜(history 열쇠=id), id 없는 칸은 reportId·url 없이 한 줄(화면은 텍스트)', () => {
  const ID = RID(5);
  const x = {
    id: 'CCCCCCCCCCCC', date: '2026-12-01', title: '작업', product: 'admin',
    reportDocs: [{ label: '옛 시안', url: GOOD }, { label: '새 시안', id: ID, kind: 'mock' }],
    history: [{ field: 'reportDocs', at: '2026-12-11T00:10:00Z', prev: [{ url: GOOD }], next: [{ url: GOOD }, { id: ID }] }],
  };
  const rows = collectReports([x]);
  const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
  assert.equal(byLabel['새 시안'].reportId, ID); assert.equal(byLabel['새 시안'].date, '2026-12-11');
  assert.equal(byLabel['옛 시안'].reportId, ''); assert.equal(byLabel['옛 시안'].date, '2026-12-01');
  assert.ok(rows.every((r) => !('url' in r)), '줄에 url 칸 없음');
});

test('보고서 검사 — 선형 시간(1MB 악성 반복 입력도 각 2초 안), 글 속 코드 예시(&lt;script&gt;)는 거절하지 않음', () => {
  for (const p of ['x', 'src=', '<image ', '<meta ', 'srcset= ', '<a b="', 'url(', '@a', 'a.', '<use href=']) {
    const t = Date.now();
    checkReportHtml(H(p.repeat(Math.floor(990000 / p.length))));
    assert.ok(Date.now() - t < 2000, `${p} ${Date.now() - t}ms`);
  }
  assert.deepEqual(checkReportHtml(H('<pre><code>&lt;script&gt;alert(1)&lt;/script&gt; &lt;img src="https://x"&gt;</code></pre>')).findings, []);
});

// ── SEC-1211-01 (관문 B 수정 필요 @34fc029) — F2 검사 보강 회귀 9종 · F1 CSP meta 주입 ──
import { withCsp, SANDBOX_CSP, SANDBOX_CSP_META, SANDBOX_NOSCROLL_STYLE, SANDBOX_HEAD } from '../src/data/sandboxCsp.mjs';
import { commentEnd } from '../src/data/reportHtml.mjs';

test('SEC-1211-01 F2 — ISO 재현 9종을 모두 거절(축약 주석·image-set·CSS 역슬래시·SVG set/animate·속성 값 엔티티)', () => {
  const HOST = 'https://evil.example';
  const nine = [
    [`<!--> <img src=${HOST}/a.png> -->`, 'R4-remote-src'],
    [`<!---> <img src=${HOST}/a.png> -->`, 'R4-remote-src'],
    [`<style>body{background-image:image-set("${HOST}/a.png" 1x)}</style>`, 'R4-css-image-set'],
    [`<div style="background-image:-webkit-image-set('${HOST}/a.png' 1x)">x</div>`, 'R4-css-image-set'],
    [`<style>body{background:u\\72l(${HOST}/a.png)}</style>`, 'R4-css-escape'],
    [`<style>@\\69mport "${HOST}/a.css";</style>`, 'R4-css-escape'],
    [`<div style="background:u&#114;l(${HOST}/a.png)">x</div>`, 'R4-css-url'],
    [`<svg><image width="10" height="10"><set attributeName="href" to="${HOST}/a.png"/></image></svg>`, 'R4-svg-anim'],
    [`<svg><image width="10" height="10"><animate attributeName="href" values="${HOST}/a.png" dur="1s"/></image></svg>`, 'R4-svg-anim'],
  ];
  for (const [frag, rule] of nine) {
    const r = checkReportHtml(H(frag));
    assert.equal(r.ok, false, frag);
    assert.ok(r.findings.some((f) => f.rule === rule), `${rule} ← ${frag} (${r.findings.map((f) => f.rule)})`);
  }
  // 주석 끝 — 규격: <!--> · <!---> 는 그 자리에서, --!> 도 끝
  assert.equal(commentEnd('<!-->x', 0), 5);
  assert.equal(commentEnd('<!--->x', 0), 6);
  assert.equal(commentEnd('<!-- a --!> b -->', 0), 11);
  assert.equal(commentEnd('<!-- a --> b --!>', 0), 10);
  assert.equal(commentEnd('<!-- 끝없음', 0), -1);
  // 진짜 주석 안의 태그 예시는 여전히 무시(규격대로 닫힌 뒤만 본다)
  assert.deepEqual(checkReportHtml(H('<!-- <p>메모</p> -->')).findings, []);
  // SVG 표현 속성·대문자·animateTransform 도
  assert.ok(rulesOf(H('<svg><rect fill="u&#82;L(https://e.x/#a)"/></svg>')).includes('R4-css-url'));
  assert.ok(rulesOf(H('<svg><animateTransform attributeName="x"/></svg>')).includes('R4-svg-anim'));
  assert.ok(rulesOf(H('<p style="color:\\72 ed">x</p>')).includes('R4-css-escape'));
});

test('SEC-1211-01 F1 — CSP meta 는 doctype 바로 뒤(없으면 맨 앞), head 없음·BOM·주석·대문자도, 내용보다 앞', () => {
  assert.equal(SANDBOX_CSP, "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:");
  assert.equal(SANDBOX_CSP_META, `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">`);
  const M = SANDBOX_HEAD;   // CSP meta + 스크롤 차단 style(WL:nty3y4vmrhpNmDxyPGLO) — 넣는 위치는 그대로
  assert.equal(withCsp('<!doctype html><html><head><title>t</title></head><body>x</body></html>'), `<!doctype html>${M}<html><head><title>t</title></head><body>x</body></html>`);
  assert.equal(withCsp('<!DOCTYPE html>\n<p>head 없음</p>'), `<!DOCTYPE html>${M}\n<p>head 없음</p>`);
  assert.equal(withCsp('<p>doctype 없음</p>'), `${M}<p>doctype 없음</p>`);
  assert.equal(withCsp('﻿  <!-- 머리말 --><!DocType html><body>x'), `  <!-- 머리말 --><!DocType html>${M}<body>x`);
  // F1b — 맨 앞 BOM 은 지운다: 결과는 U+FEFF 없이 doctype + CSP meta 로 시작
  for (const h of ['﻿<!doctype html><html><head></head><body><img src=x></body></html>', '﻿<!DOCTYPE html>\n<p>x</p>']) {
    const out = withCsp(h);
    assert.ok(!out.includes('\uFEFF'), 'BOM 남음');
    assert.match(out, /^<!doctype [^>]*><meta http-equiv="Content-Security-Policy"/i);
  }
  assert.ok(withCsp('﻿<p>doctype 없음</p>').startsWith(M + '<p>'));
  assert.equal(withCsp('<!--><!doctype html><img src="data:image/png;base64,A">'), `<!--><!doctype html>${M}<img src="data:image/png;base64,A">`);
  assert.equal(withCsp(''), M);
  // meta 는 문서의 어떤 태그보다 앞(주입 위치 고정)
  for (const h of ['<!doctype html><html><head><link rel=x></head>', '<html><head><style>x</style></head>', '<body><img src=x>']) {
    const out = withCsp(h);
    const metaAt = out.indexOf(M);
    const firstTag = out.slice(metaAt + M.length).search(/<(?!!)/);
    assert.ok(metaAt >= 0 && firstTag >= 0, h);
    assert.ok(!/<(?!!doctype|!--)[a-z]/i.test(out.slice(0, metaAt)), `meta 앞에 태그 없음: ${h}`);
  }
  // 공용 뷰어가 모든 넣기 경로(처음 srcDoc·이탈 복원)에 같은 CSP 문서를 쓴다
  const sd = fsRd.readFileSync(new URL('../src/components/admin/SandboxDoc.jsx', import.meta.url), 'utf8');
  assert.match(sd, /import \{ withCsp \} from '\.\.\/\.\.\/data\/sandboxCsp\.mjs';/);
  assert.match(sd, /const doc = useMemo\(\(\) => \(html == null \? null : withCsp\(html\)\), \[html\]\);/);
  assert.match(sd, /srcDoc=\{doc\}/);
  assert.match(sd, /el\.setAttribute\('srcdoc', doc\)/);
  assert.doesNotMatch(sd.replace(/^\s*(\*|\/\*\*|\/\/).*$/gm, ''), /srcDoc=\{html\}|'srcdoc', html\)/);
});

// ── WL:nty3y4vmrhpNmDxyPGLO — 문서 뷰어 안쪽 스크롤 차단(C): CSP meta 바로 뒤 html,body overflow:hidden ──
test('nty3 C — withCsp 는 CSP meta 바로 뒤에 overflow:hidden style 을 넣는다(doctype·BOM·doctype 없음·주석 앞머리)', () => {
  assert.equal(SANDBOX_NOSCROLL_STYLE, '<style>html,body{overflow:hidden!important}</style>');
  assert.equal(SANDBOX_HEAD, SANDBOX_CSP_META + SANDBOX_NOSCROLL_STYLE);
  const cases = [
    '<!doctype html><html><head><title>t</title></head><body style="overflow:auto">x</body></html>',
    '\uFEFF<!doctype html><html><head></head><body>x</body></html>',   // BOM + doctype
    '\uFEFF<p>BOM, doctype 없음</p>',                                  // BOM + doctype 없음
    '<p>doctype 없음</p>',
    '  <!-- 머리말 --><!DOCTYPE html>\n<body>x',
    '',
  ];
  for (const h of cases) {
    const out = withCsp(h);
    assert.ok(!out.includes('\uFEFF'), `BOM 남음: ${JSON.stringify(h)}`);
    const at = out.indexOf(SANDBOX_CSP_META);
    assert.ok(at >= 0, `CSP meta 없음: ${JSON.stringify(h)}`);
    // style 은 meta 바로 뒤(사이에 아무것도 없음), 한 번만
    assert.equal(out.slice(at + SANDBOX_CSP_META.length, at + SANDBOX_HEAD.length), SANDBOX_NOSCROLL_STYLE, JSON.stringify(h));
    assert.equal(out.split('overflow:hidden!important').length - 1, 1, JSON.stringify(h));
    // 문서 내용보다 앞(앞쪽엔 공백·주석·doctype 뿐)
    assert.ok(!/<(?!!doctype|!--)[a-z]/i.test(out.slice(0, at)), `style 앞에 태그: ${JSON.stringify(h)}`);
  }
  // doctype 없는 BOM 문서는 맨 앞이 바로 머리 조각
  assert.ok(withCsp('\uFEFF<p>x</p>').startsWith(SANDBOX_HEAD + '<p>'));
  // CSP 가 이 인라인 style 을 막지 않는다(style-src 'unsafe-inline')
  assert.match(SANDBOX_CSP, /style-src 'unsafe-inline'/);
});

// ── WL:OV8vvcGqU8aag5Gvn9bp — 담당은 정해진 역할 이름만 ──
import { OWNERS } from '../src/data/worklogModel.mjs';

test('담당 — 역할 이름 10개만 등록·수정되고, 목록 밖 값은 허용 값을 보여 주며 거절한다', () => {
  assert.deepEqual(OWNERS, ['Product Director', 'Full-stack Developer', 'Application Developer', 'Application Developer 2', 'BX & UX Designer',
    'Service Operator', 'Quality Control Manager', 'Information Security Officer', 'Content Marketer', 'Business Manager']);
  for (const o of OWNERS) {
    assert.equal(validateNew({ ...base, owner: o }).owner, o);
    assert.deepEqual(validatePatch({ owner: o }, { status: 'planned' }).fields, { owner: o });
  }
  for (const o of ['www-14', 'QC Manager', 'BX UX Designer', 'service operator', ' Service Operator', 'Service Operator ', 'BX &amp; UX Designer', '', null, undefined, 1, ['Service Operator']]) {
    for (const f of [() => validateNew({ ...base, owner: o }), () => validatePatch({ owner: o }, { status: 'planned' })]) {
      assert.throws(f, (e) => e.status === 400 && OWNERS.every((n) => e.message.includes(n)), String(o));
    }
  }
});

test('담당 — 옛 값이 남은 항목도 다른 필드·상태·메모는 고쳐지고, 담당을 옛 값으로 되돌릴 수는 없다(API)', async () => {
  await withApi('admin', async (call, db) => {
    const id = (await call('POST', '/', base)).body.id;
    const items = db._cols.get('worklog_items');
    items.set(id, { ...items.get(id), owner: 'www-14' });
    assert.equal((await call('PATCH', `/${id}`, { title: '새 제목', date: '2026-12-15' })).status, 200);
    assert.equal((await call('PATCH', `/${id}`, { status: 'in_progress', note: '착수' })).status, 200);
    assert.equal((await call('PATCH', `/${id}`, { note: '메모만' })).status, 200);
    assert.equal(items.get(id).owner, 'www-14');
    const before = items.get(id);
    const bad = await call('PATCH', `/${id}`, { owner: 'www-14', title: '거절될 제목' });
    assert.equal(bad.status, 400); assert.match(bad.body.error, /BX & UX Designer/);
    assert.deepEqual(items.get(id), before);   // 거절되면 아무것도 바뀌지 않는다
    assert.equal((await call('POST', '/', { ...base, owner: 'www-76' })).status, 400);
  });
});

test('담당 — CLI status --owner 는 이력에 이전 값과 새 값을 남기고, 같은 값·거절된 값은 남기지 않는다', async () => {
  const db = fakeDb(); const o = { db, out: () => {}, by: 'cli:Service Operator' };
  const { id } = await runCli(['add', '--date', '2026-12-15', '--title', '담당', '--kind', 'ops', '--product', 'admin', '--grade', 'P3', '--owner', 'Full-stack Developer'], o);
  const items = db._cols.get('worklog_items');
  items.set(id, { ...items.get(id), owner: 'www-14' });
  await runCli(['status', id, '-', '--owner', 'BX & UX Designer'], o);
  assert.equal(items.get(id).owner, 'BX & UX Designer'); assert.equal(items.get(id).status, 'planned');
  const { at, ...h } = items.get(id).history.at(-1);
  assert.ok(at);
  assert.deepEqual(h, { from: 'planned', to: 'planned', by: 'cli:Service Operator', field: 'owner', prev: 'www-14', next: 'BX & UX Designer', note: '담당 www-14 → BX & UX Designer' });
  const n = items.get(id).history.length;
  await runCli(['status', id, '-', '--owner', 'BX & UX Designer'], o);
  for (const bad of ['www-14', '']) await assert.rejects(runCli(['status', id, '-', '--owner', bad], o), /Full-stack Developer/);
  assert.equal(items.get(id).history.length, n);
  // 전이와 함께 바꾸면 담당 줄(전이 전 상태) 다음에 전이 줄
  await runCli(['status', id, 'in_progress', '--owner', 'Service Operator', '--note', '착수'], o);
  assert.deepEqual(items.get(id).history.slice(-2).map((x) => [x.field || '', x.from, x.to, x.note]),
    [['owner', 'planned', 'planned', '담당 BX & UX Designer → Service Operator'], ['', 'planned', 'in_progress', '착수']]);
});
