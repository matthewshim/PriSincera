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
  });
  const query = (n, filters = []) => ({
    where: (f, op, v) => query(n, [...filters, [f, op, v]]),
    get: async () => ({
      docs: [...col(n).entries()]
        .filter(([, d]) => filters.every(([f, op, v]) => {
          const x = get(d, f);
          return op === '==' ? x === v : op === '>=' ? x >= v : op === '<=' ? x <= v : false;
        }))
        .map(([id, d]) => ({ id, data: () => structuredClone(d) })),
    }),
  });
  return {
    _cols: cols,
    collection: (n) => ({
      ...query(n),
      doc: (id) => docRef(n, id),
      add: async (d) => { const id = `id${++seq}`; col(n).set(id, structuredClone(d)); return { id }; },
    }),
    runTransaction: async (fn) => {
      const writes = [];
      const r = await fn({ get: (ref) => ref.get(), update: (ref, u) => writes.push([ref, u]) });
      for (const [ref, u] of writes) await ref.update(u);
      return r;
    },
  };
}

const base = { date: '2026-12-08', title: '묶음 배포', kind: 'feature', product: 'site', grade: 'P2', owner: 'www-14' };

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
    '--grade', 'P1', '--owner', 'www-14', '--slot', '11:00', '--branch', 'feat/worklog-api',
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
    '--grade', 'P2', '--owner', 'www-76', '--note', '출처: 12/8 운영 점검 https://www.prisincera.com/admin'],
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
  const plain = await runCli(['add', ...['--date', '2026-12-14', '--title', '메모 없음', '--kind', 'ops', '--product', 'admin', '--grade', 'P3', '--owner', 'www-76']], { db, out: () => {} });
  assert.equal('note' in plain.history[0], false);
  // 길이 초과면 아무것도 저장하지 않는다
  const before = db._cols.get('worklog_items').size;
  await assert.rejects(runCli(['add', '--date', '2026-12-14', '--title', 't', '--kind', 'ops', '--product', 'admin', '--grade', 'P3', '--owner', 'www-76', '--note', 'x'.repeat(201)], { db, out: () => {} }), /note 길이/);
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
import { normalizeReportDocUrl, REPORT_DOC_URL_RE, REPORT_DOCS_MAX } from '../src/data/worklogModel.mjs';
import fsRd from 'node:fs';
const AID = 'AbC_dEf-1234567890';
const GOOD = `https://claude.ai/artifact/${AID}`;

test('보고 문서 D5 — 거절 목록(14종+보강)은 모두 400', () => {
  const bad = [
    `http://claude.ai/artifact/${AID}`,                       // http:
    `https://claude.ai.evil.com/artifact/${AID}`,             // claude.ai.evil.com
    `https://evil.com/claude.ai/artifact/${AID}`,             // evil.com/claude.ai/artifact/x
    `https://claude.ai@evil.com/artifact/${AID}`,             // claude.ai@evil.com
    `https://claude.ai:444/artifact/${AID}`,                  // 포트
    `https://claude.ai/artifact/../${AID}`,                   // /artifact/../x
    `https://claude.ai/artifact/abc%2f${AID}`,                // %2f
    `https://claude.ai/artifact/${AID}?query=1`,              // ?query
    `https://claude.ai/artifact/${AID}#hash`,                 // #hash
    'javascript:alert(1)',                                    // javascript:
    'data:text/html,<b>x</b>',                                // data:
    `https://claude.ai/artifact/${AID} `, `https://claude.ai/artifact/${AID}\n`, `https://claude.ai/arti fact/${AID}`, // 공백·개행
    `https://xn--claude-9ya.ai/artifact/${AID}`, `https://xn--claude.ai/artifact/${AID}`,                             // xn-- 호스트
    `https://www.claude.ai/artifact/${AID}`,                  // www.claude.ai
    // 보강
    `https://claude.ai/artifact/${AID}?`, `https://claude.ai/artifact/${AID}#`, // 빈 쿼리·해시
    `https://u:p@claude.ai/artifact/${AID}`, `https://claude.ai:443/artifact/${AID}`,
    `https://claude.ai/artifact/./${AID}`, `https://claude.ai\\artifact\\${AID}`, `https://claude.ai./artifact/${AID}`,
    'https://claude.ai/artifact/short', `https://claude.ai/artifact/${'a'.repeat(65)}`, `https://claude.ai/artifacts/${AID}`,
    `https://claude.ai/artifact/${AID}/`, `https://claude.ai/artifact/${AID}\u0000`, '', null, 42,
  ];
  for (const u of bad) {
    assert.throws(() => normalizeReportDocUrl(u), (e) => e.status === 400, JSON.stringify(u));
    assert.throws(() => validateNew({ ...base, reportDocs: [{ label: '보고', url: u }] }), JSON.stringify(u));
  }
});

test('보고 문서 D1 — 대문자 호스트·스킴은 정규화해 허용, 저장값은 정본 재조립', () => {
  assert.equal(normalizeReportDocUrl(GOOD), GOOD);
  assert.equal(normalizeReportDocUrl(`HTTPS://Claude.AI/artifact/${AID}`), GOOD);
  const v = validateNew({ ...base, reportDocs: [{ label: ' 결과 보고 ', url: `https://CLAUDE.ai/artifact/${AID}` }] });
  assert.deepEqual(v.reportDocs, [{ label: '결과 보고', url: GOOD }]);
  assert.ok(REPORT_DOC_URL_RE.test(GOOD));
  assert.deepEqual(validateNew(base).reportDocs, []);
});

test('보고 문서 D1 — 라벨 1~40자 평문, 개수 상한 = screens(10), 같은 주소 중복 거절', () => {
  const doc = (i, label = `문서${i}`) => ({ label, url: `https://claude.ai/artifact/${AID}${String(i).padStart(2, '0')}` });
  assert.equal(REPORT_DOCS_MAX, 10);
  assert.equal(validateNew({ ...base, reportDocs: Array.from({ length: 10 }, (_, i) => doc(i)) }).reportDocs.length, 10);
  assert.throws(() => validateNew({ ...base, reportDocs: Array.from({ length: 11 }, (_, i) => doc(i)) }), /최대 10개/);
  assert.throws(() => validateNew({ ...base, reportDocs: [doc(1, '')] }), /label/);
  assert.throws(() => validateNew({ ...base, reportDocs: [doc(1, 'x'.repeat(41))] }), /label/);
  assert.throws(() => validateNew({ ...base, reportDocs: [doc(1, 'a\u0007b')] }), /제어문자/);
  assert.throws(() => validateNew({ ...base, reportDocs: [doc(1), doc(1, '다른 라벨')] }), /두 번/);
  assert.throws(() => validateNew({ ...base, reportDocs: 'x' }), /배열/);
  // 화이트리스트: validatePatch 도 같은 검사
  assert.throws(() => validatePatch({ reportDocs: [{ label: 'x', url: `https://www.claude.ai/artifact/${AID}` }] }, { status: 'planned' }));
  assert.deepEqual(validatePatch({ reportDocs: [] }, { status: 'deployed' }), { fields: { reportDocs: [] }, to: null });
});

test('보고 문서 D3 — API: 전이 없이 설정·변경·삭제, 매번 history 에 이전값→새값, 상태 그대로', async () => {
  await withApi('admin', async (call) => {
    const c = await call('POST', '/', { ...base, reportDocs: [{ label: '시안', url: GOOD }] });
    assert.equal(c.status, 201); const id = c.body.id;
    assert.equal((await call('PATCH', `/${id}`, { status: 'deployed', mergeSha: 'ab4235d' })).status, 200);
    const url2 = `https://claude.ai/artifact/${AID}X`;
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [{ label: '시안', url: GOOD }, { label: '결과', url: url2 }] })).status, 200);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [] })).status, 200);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [{ label: 'x', url: `http://claude.ai/artifact/${AID}` }] })).status, 400);
    const it = (await call('GET', '/?month=2026-12')).body.items[0];
    assert.equal(it.status, 'deployed');
    assert.deepEqual(it.reportDocs, []);
    const docsH = it.history.filter((h) => h.field === 'reportDocs');
    assert.deepEqual(docsH.map((h) => [h.prev.length, h.next.length]), [[0, 1], [1, 2], [2, 0]]);
    assert.ok(docsH.every((h) => h.from === h.to && h.by === 'admin@test' && h.at));
    assert.deepEqual(docsH[1].prev, [{ label: '시안', url: GOOD }]);
    // 진행 단계 이력은 그대로(보고 문서 항목은 from=to)
    assert.deepEqual(it.history.filter((h) => !h.field).map((h) => h.to), ['planned', 'deployed']);
    // 같은 값으로 PATCH 하면 history 를 늘리지 않는다
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [] })).status, 200);
    assert.equal((await call('GET', '/?month=2026-12')).body.items[0].history.filter((h) => h.field).length, 3);
  });
});

test('보고 문서 D3 — CLI report --add/--remove: 상태 그대로, history 기록, 잘못된 주소 거절', async () => {
  const db = fakeDb(); const out = [];
  const it = await runCli(['add', ...Object.entries(base).flatMap(([k, v]) => [`--${k}`, v])], { db, out: (s) => out.push(s), by: 'cli:test' });
  await runCli(['status', it.id, 'in_progress'], { db, out: () => {}, by: 'cli:test' });
  const url2 = `https://claude.ai/artifact/${AID}Y`;
  let r = await runCli(['report', it.id, '--add', `결과 보고|${GOOD}`, '--add', `부록|${url2}`], { db, out: (s) => out.push(s), by: 'cli:test' });
  assert.equal(r.reportDocs.length, 2); assert.equal(r.status, 'in_progress');
  r = await runCli(['report', it.id, '--remove', '부록'], { db, out: () => {}, by: 'cli:test' });
  assert.deepEqual(r.reportDocs, [{ label: '결과 보고', url: GOOD }]);
  r = await runCli(['report', it.id, '--remove', `HTTPS://CLAUDE.AI/artifact/${AID}`], { db, out: () => {}, by: 'cli:test' });
  assert.deepEqual(r.reportDocs, []);
  await assert.rejects(runCli(['report', it.id, '--add', `x|https://www.claude.ai/artifact/${AID}`], { db, out: () => {} }), /claude\.ai/);
  await assert.rejects(runCli(['report', it.id, '--add', 'URL만'], { db, out: () => {} }), /라벨\|URL/);
  await assert.rejects(runCli(['report', it.id, '--remove', '없는 라벨'], { db, out: () => {} }), /특정/);
  await assert.rejects(runCli(['report', it.id], { db, out: () => {} }), /--add 또는 --remove/);
  await assert.rejects(runCli(['report', 'nope', '--add', `a|${GOOD}`], { db, out: () => {} }), /항목이 없습니다/);
  const saved = (await runCli(['list', '--month', '2026-12'], { db, out: () => {} })).items[0];
  assert.equal(saved.status, 'in_progress');
  assert.deepEqual(saved.history.filter((h) => h.field === 'reportDocs').map((h) => [h.prev.length, h.next.length]), [[0, 2], [2, 1], [1, 0]]);
  assert.ok(out.some((l) => l.includes(GOOD)));
});

test('보고 문서 D2 — 화면: 같은 정규식으로 재검사, 새 탭 noopener noreferrer, 미리보기·iframe·fetch 없음', () => {
  const src = fsRd.readFileSync(new URL('../src/components/admin/WorkLog.jsx', import.meta.url), 'utf8');
  assert.match(src, /import \{[^}]*\bREPORT_DOC_URL_RE\b[^}]*\} from '\.\.\/\.\.\/data\/worklogModel\.mjs'/);
  const block = src.slice(src.indexOf('<dt>보고 문서</dt>'), src.indexOf('</dl>', src.indexOf('<dt>보고 문서</dt>')));
  assert.ok(block.length > 0);
  assert.match(block, /isReportDoc\(d && d\.url\)/);
  assert.match(block, /target="_blank" rel="noopener noreferrer"/);
  assert.match(block, /: <span key=\{i\} className="wl-link-text">/);   // 불일치는 텍스트
  assert.doesNotMatch(src, /<iframe|<embed|<object/i);
  assert.doesNotMatch(src, /reportDocs[^\n]*fetch|fetch[^\n]*artifact/i);
  // 화면 재검사 정규식은 저장 정본과 정확히 같은 모양만 통과
  for (const u of [GOOD, `https://claude.ai/artifact/${AID}?x`, `javascript:${GOOD}`, `https://www.claude.ai/artifact/${AID}`, ` ${GOOD}`]) {
    assert.equal(REPORT_DOC_URL_RE.test(u), u === GOOD, u);
  }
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
  const it = await runCli(["add", "--date", "2026-12-08", "--title", "이월", "--kind", "ops", "--product", "admin", "--grade", "P3", "--owner", "www-14"], { db, out: (l) => out.push(l), by: "cli:t" });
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
    assert.throws(() => validateNew({ ...base, owner: "www" + c + "14" }), /owner/);
    assert.throws(() => validateNote("메모" + c), /note/);
    assert.throws(() => validateNew({ ...base, screens: [{ label: "화면" + c, url: "https://www.prisincera.com/admin" }] }), /screens\.label/);
    assert.throws(() => reportDocs([{ label: "문서" + c, url: "https://claude.ai/artifact/abcdefghij" }]), /reportDocs\.label/);
    assert.throws(() => validatePatch({ title: c + "x" }, { status: "planned" }), /title/);
    assert.throws(() => memoText("전이" + c, 200), /note/);
  }
  assert.equal(validateNew({ ...base, title: "운영 체계 Admin 화면 v2 — 목차(앵커)" }).title, "운영 체계 Admin 화면 v2 — 목차(앵커)");
  assert.equal(reportDocs([{ label: "보고서 Report 1", url: "https://claude.ai/artifact/abcdefghij" }])[0].label, "보고서 Report 1");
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
  const it = await runCli(["add", "--date", "2026-12-11", "--title", "게이트", "--kind", "ops", "--product", "admin", "--grade", "P1", "--owner", "www-14"], { db, out: (l) => out.push(l), by: "cli:t" });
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
  assert.deepEqual(REPORT_DOC_KINDS, ['plan', 'res', 'mock', 'sec', 'ops', 'other']);
  for (const k of REPORT_DOC_KINDS) assert.deepEqual(reportDocs([{ label: 'a', url: GOOD, kind: k }]), [{ label: 'a', url: GOOD, kind: k }]);
  // 키가 없거나 null 이면 기존 모양 그대로({label,url}) — 기존 항목·기존 테스트와 같은 저장값
  assert.deepEqual(reportDocs([{ label: 'a', url: GOOD }]), [{ label: 'a', url: GOOD }]);
  assert.deepEqual(reportDocs([{ label: 'a', url: GOOD, kind: null }]), [{ label: 'a', url: GOOD }]);
  for (const bad of ['', 'research', 'security', 'PLAN', ' plan', 'plan ', 'other\u0000', 0, true, ['plan'], { k: 1 }]) {
    assert.throws(() => reportDocs([{ label: 'a', url: GOOD, kind: bad }]), /reportDocs\.kind/, JSON.stringify(bad));
  }
  assert.throws(() => validatePatch({ reportDocs: [{ label: 'a', url: GOOD, kind: 'x' }] }, { status: 'planned' }), /reportDocs\.kind/);
  assert.equal(reportDocKind({ label: 'a', url: GOOD }), 'other');
  assert.equal(reportDocKind({ kind: 'sec' }), 'sec');
  assert.equal(reportDocKind({ kind: 'nope' }), 'other');
  assert.equal(reportDocKind(null), 'other');
  // API: 목록 밖 400, 허용값은 저장되고 history 에 이전값→새값(kind 포함)이 남는다
  await withApi('admin', async (call) => {
    const c = await call('POST', '/', { ...base, reportDocs: [{ label: '시안', url: GOOD }] });
    const id = c.body.id;
    assert.equal((await call('POST', '/', { ...base, reportDocs: [{ label: 'x', url: GOOD, kind: 'evil' }] })).status, 400);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [{ label: '시안', url: GOOD, kind: 'zzz' }] })).status, 400);
    assert.equal((await call('PATCH', `/${id}`, { reportDocs: [{ label: '시안', url: GOOD, kind: 'mock' }] })).status, 200);
    const it = (await call('GET', '/?month=2026-12')).body.items[0];
    assert.deepEqual(it.reportDocs, [{ label: '시안', url: GOOD, kind: 'mock' }]);
    const dh = it.history.filter((h) => h.field === 'reportDocs');
    assert.equal(dh.length, 2);
    assert.deepEqual([dh[1].prev, dh[1].next], [[{ label: '시안', url: GOOD }], [{ label: '시안', url: GOOD, kind: 'mock' }]]);
  });
});

test('보고서 C4 — CLI --add 세 번째 값: 마지막 | 뒤가 종류, 없으면 지금과 같음, 빈 값·목록 밖은 거절', async () => {
  assert.deepEqual(reportOf(`결과|${GOOD}`), { label: '결과', url: GOOD });
  assert.deepEqual(reportOf(`결과|${GOOD}|sec`), { label: '결과', url: GOOD, kind: 'sec' });
  assert.deepEqual(reportOf(`a|b|c|plan`), { label: 'a', url: 'b|c', kind: 'plan' });   // 마지막 | 기준
  assert.throws(() => reportOf('URL만'), /라벨\|URL/);
  const db = fakeDb();
  const it = await runCli(['add', ...Object.entries(base).flatMap(([k, v]) => [`--${k}`, v])], { db, out: () => {}, by: 'cli:test' });
  const url2 = `https://claude.ai/artifact/${AID}Z`;
  const out = [];
  let r = await runCli(['report', it.id, '--add', `계획서|${GOOD}|plan`, '--add', `부록|${url2}`], { db, out: (s) => out.push(s), by: 'cli:test' });
  assert.deepEqual(r.reportDocs, [{ label: '계획서', url: GOOD, kind: 'plan' }, { label: '부록', url: url2 }]);
  assert.ok(out.some((l) => l.endsWith('\tplan')));
  await assert.rejects(runCli(['report', it.id, '--add', `x|https://claude.ai/artifact/${AID}Q|`], { db, out: () => {} }), /reportDocs\.kind/);
  await assert.rejects(runCli(['report', it.id, '--add', `x|https://claude.ai/artifact/${AID}Q|research`], { db, out: () => {} }), /reportDocs\.kind/);
  await assert.rejects(runCli(['report', it.id, '--add', `x|https://www.claude.ai/artifact/${AID}Q|plan`], { db, out: () => {} }), /claude\.ai/);
  // 실패한 호출은 아무것도 바꾸지 않는다(종전 2건 그대로), history 는 add 1줄만
  const saved = db._cols.get('worklog_items').get(it.id);
  assert.equal(saved.reportDocs.length, 2);
  assert.equal(saved.history.filter((h) => h.field === 'reportDocs').length, 1);
  r = await runCli(['report', it.id, '--remove', '계획서'], { db, out: () => {}, by: 'cli:test' });
  assert.deepEqual(r.reportDocs, [{ label: '부록', url: url2 }]);
});

test('보고서 목록 — 보고서 한 건 = 한 줄, 날짜는 칸에 들어간 history 시각(KST), 최신순, 중복·삭제 제외, 필터', () => {
  const u = (s) => `https://claude.ai/artifact/${AID}${s}`;
  const h = (at, prev, next) => ({ field: 'reportDocs', from: 'deployed', to: 'deployed', at, prev, next });
  const A = {
    id: 'AAAAAAAAAAAA', date: '2026-12-01', title: 'BYOK 후보 조사', product: 'site',
    reportDocs: [{ label: '조사 v1', url: u('1'), kind: 'res' }, { label: '조사 v2', url: u('2'), kind: 'res' }],
    history: [h('2026-12-08T15:30:00Z', [], [{ url: u('1') }]), h('2026-12-09T01:00:00Z', [{ url: u('1') }], [{ url: u('1') }, { url: u('2') }])],
  };
  const B = { id: 'BBBBBBBBBBBB', date: '2026-12-10', title: '보안 건', product: 'admin', reportDocs: [{ label: '결과 보고', url: u('3') }], history: [] };
  const D = { id: 'DDDDDDDDDDDD', date: '2026-12-10', title: '지운 항목', product: 'site', deleted: true, reportDocs: [{ label: '숨김', url: u('4') }] };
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
  // C2 정규식 재검사 → 맞을 때만 새 창 noopener noreferrer, 아니면 텍스트
  assert.match(view, /import \{[^}]*\bREPORT_DOC_URL_RE\b[^}]*\} from '\.\.\/\.\.\/data\/worklogModel\.mjs'/);
  assert.match(view, /return isReportDoc\(r\.url\)\n\s+\? <a className="rp-row" href=\{r\.url\} target="_blank" rel="noopener noreferrer">/);
  assert.equal((view.match(/href=/g) || []).length, 1);
  assert.equal((view.match(/target="_blank"/g) || []).length, 1);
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
