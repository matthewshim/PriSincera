// 다이어리 결정 기록 API(2단계 B-2, WL:XnnsfVhm5demZxzhlzXM) — ISO 관문 A (가)(나)(다)(마)(바)·(사) 필수 시험
// 남의 uid 거부 · 시행 전 저장 거부 · 길이 상한 · 위기 저장 · 서버 로그 원문 0 · 사본 0 · 지우기
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test, before, after, beforeEach } from 'node:test';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import express from 'express';
import { db, auth } from '../pipeline/src/lib/firestore.mjs';
import router from '../pacenote-api.mjs';
import { decisionsOpen, revisitDateOf, checkInput, isDue, TEXT_MAX, REASON_MAX, LIST_MAX, DEFAULT_START } from '../diary-decisions-api.mjs';
import { kstDay } from '../src/data/inputGuards.mjs';
import { CRISIS_MSG_BY_LANG } from '../src/data/waymarkCrisis.mjs';

// ── 대역 Firestore: 경로 → 문서. 모든 쓰기를 경로와 함께 기록한다 ──
let store; let writes; let seq;
const newId = () => `D${String(++seq).padStart(19, '0')}`;
const docRef = (path) => ({
  id: path.split('/').pop(),
  get: async () => ({ exists: store.has(path), id: path.split('/').pop(), data: () => store.get(path) }),
  set: async (v, o) => { writes.push(['set', path]); store.set(path, o?.merge ? { ...(store.get(path) || {}), ...v } : v); },
  update: async (v) => { writes.push(['update', path]); if (!store.has(path)) throw Object.assign(new Error('nf'), { code: 5 }); store.set(path, { ...store.get(path), ...v }); },
  delete: async () => { writes.push(['delete', path]); store.delete(path); },
  collection: (sub) => colRef(`${path}/${sub}`),
});
const colRef = (path) => {
  const q = { order: null, n: Infinity };
  const api = {
    doc: (id) => docRef(`${path}/${id}`),
    add: async (v) => { const id = newId(); writes.push(['add', `${path}/${id}`]); store.set(`${path}/${id}`, v); return { id }; },
    orderBy: (f, dir) => { q.order = [f, dir]; return api; },
    count: () => ({ get: async () => ({ data: () => ({ count: [...store.keys()].filter((p) => p.startsWith(path + '/') && !p.slice(path.length + 1).includes('/')).length }) }) }),
    limit: (n) => { q.n = n; return api; },
    get: async () => {
      let docs = [...store.entries()].filter(([p]) => p.startsWith(path + '/') && !p.slice(path.length + 1).includes('/'))
        .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }));
      if (q.order) docs.sort((a, b) => (q.order[1] === 'desc' ? -1 : 1) * (+a.data()[q.order[0]] - +b.data()[q.order[0]]));
      docs = docs.slice(0, q.n);
      return { docs, empty: !docs.length };
    },
  };
  return api;
};
db.collection = (name) => colRef(name);
auth.verifyIdToken = async (t) => ({ TOKEN_A: { uid: 'uA' }, TOKEN_B: { uid: 'uB' } }[t] || (() => { throw new Error('bad'); })());

let srv; let base; let logs;
const con = Object.fromEntries(['log', 'warn', 'error', 'info'].map((k) => [k, console[k]]));
const env = { on: process.env.DIARY_DECISIONS_ENABLED, start: process.env.DIARY_DECISIONS_START };
before(async () => {
  const app = express();
  app.use('/api/pacenote', express.json({ limit: '5kb' }), router);
  srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  base = `http://127.0.0.1:${srv.address().port}/api/pacenote`;
  for (const k of Object.keys(con)) console[k] = (...a) => { logs.push(a.map(String).join(' ')); };
});
after(() => {
  Object.assign(console, con); srv.close();
  for (const [k, v] of [['DIARY_DECISIONS_ENABLED', env.on], ['DIARY_DECISIONS_START', env.start]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});
const open = () => { process.env.DIARY_DECISIONS_ENABLED = 'true'; process.env.DIARY_DECISIONS_START = kstDay(); };
beforeEach(() => { store = new Map(); writes = []; seq = 0; logs = []; open(); });

const call = async (method, path, body, token = 'TOKEN_A') => {
  const r = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000),
  });
  return { status: r.status, body: await r.json().catch(() => null), raw: r };
};
const create = (body, token) => call('POST', '/decisions', { revisit: '1w', ...body }, token);
const SECRET = '이직 제안을 받아들이기로 한다';
const REASON = '연봉보다 배울 사람이 있어서';

test('적기 — 토큰 uid 의 하위 컬렉션 한 곳에만 쓰고, 본문의 uid 는 무시한다', async () => {
  const r = await create({ text: SECRET, reason: REASON, uid: 'uB' });
  assert.equal(r.status, 201);
  assert.equal(r.body.item.text, SECRET);
  assert.equal(r.body.item.revisitDate, kstDay(Date.now(), 7));
  assert.equal(r.body.item.status, 'waiting');
  assert.deepEqual(writes.map(([op, p]) => [op, p.replace(/\/[^/]+$/, '/*')]), [['add', 'pacenotes/uA/diary_decisions/*']]);
  const saved = [...store.values()][0];
  assert.deepEqual(Object.keys(saved).sort(), ['answer', 'createdAt', 'createdDate', 'crisis', 'mailedOn', 'reason', 'revisedFrom', 'revisitDate', 'snoozedUntil', 'status', 'text']);
  assert.equal(saved.crisis, false);
});

test('남의 uid 거부 — B 의 결정 id 를 A 토큰으로 읽기·답·나중에·지우기 → 404, B 문서 그대로', async () => {
  const b = await create({ text: 'B의 결정', reason: '' }, 'TOKEN_B');
  const id = b.body.item.id; const before = JSON.stringify([...store.entries()]); writes = [];
  for (const [m, p, body] of [['POST', `/decisions/${id}/answer`, { answer: 'keep' }], ['POST', `/decisions/${id}/snooze`, {}], ['DELETE', `/decisions/${id}`]]) {
    const r = await call(m, p, body, 'TOKEN_A');
    assert.equal(r.status, 404, `${m} ${p}`);
    assert.deepEqual(r.body, { error: 'Not found' }, '없는 id 와 같은 응답(존재 여부도 숨김)');
  }
  const list = await call('GET', '/decisions', undefined, 'TOKEN_A');
  assert.deepEqual(list.body.items, []);
  assert.deepEqual(writes, []);
  assert.equal(JSON.stringify([...store.entries()]), before);
  // 없는 id·꼴이 틀린 id 도 같은 404
  for (const id2 of ['nope', '..%2F..%2FuB', 'a'.repeat(41)]) assert.equal((await call('DELETE', `/decisions/${id2}`)).status, 404);
  // 토큰이 없거나 틀리면 401
  assert.equal((await call('GET', '/decisions', undefined, null)).status, 401);
  assert.equal((await call('GET', '/decisions', undefined, 'TOKEN_X')).status, 401);
});

test('시행 전 저장 거부 — 플래그 꺼짐·시작일 전·시작일 없음: 적기·답·나중에 403, 쪽지 404, Firestore 쓰기 0. 목록·지우기는 열림', async () => {
  const a = await create({ text: '미리 적은 것', reason: '' });
  const id = a.body.item.id;
  const closed = [
    () => { process.env.DIARY_DECISIONS_ENABLED = 'false'; process.env.DIARY_DECISIONS_START = kstDay(); },
    () => { process.env.DIARY_DECISIONS_ENABLED = 'true'; process.env.DIARY_DECISIONS_START = kstDay(Date.now(), 1); },
    () => { delete process.env.DIARY_DECISIONS_ENABLED; process.env.DIARY_DECISIONS_START = kstDay(); },
    () => { process.env.DIARY_DECISIONS_ENABLED = 'true'; process.env.DIARY_DECISIONS_START = '2026-13-01'; },
  ];
  for (const set of closed) {
    set(); writes = [];
    assert.equal(decisionsOpen(), false);
    assert.equal((await create({ text: SECRET, reason: '' })).status, 403);
    assert.equal((await call('POST', `/decisions/${id}/answer`, { answer: 'keep' })).status, 403);
    assert.equal((await call('POST', `/decisions/${id}/snooze`, {})).status, 403);
    const list = await call('GET', '/decisions');          // 닫혀도 자기 기록을 보고 지울 수 있다(ISO 12/16 ①)
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.items.map((x) => x.id), [id]);
    assert.equal((await call('GET', '/decisions/due')).status, 404);
    assert.equal((await call('GET', '/profile')).body.features.decisions, false);
    assert.deepEqual(writes, [], '닫혔을 때 Firestore 쓰기 0');
  }
  const del = await call('DELETE', `/decisions/${id}`);
  assert.equal(del.status, 200);
  assert.equal(store.size, 0);
  open();
  assert.equal((await call('GET', '/profile')).body.features.decisions, true);
});

test('길이 상한 — 정한 것 200/201, 이유 1000/1001(코드포인트), 제어문자, 칩 밖 값', async () => {
  const emoji = '😀';
  const ok = [
    { text: 'a'.repeat(TEXT_MAX) }, { text: emoji.repeat(TEXT_MAX) }, { text: '  앞뒤 공백  ' },
    { text: 'x', reason: 'r'.repeat(REASON_MAX) }, { text: 'x', reason: '줄\n바꿈' },
  ];
  for (const b of ok) assert.equal((await create(b)).status, 201, JSON.stringify(b).slice(0, 40));
  assert.equal([...store.values()].find((d) => d.text === '앞뒤 공백').text, '앞뒤 공백');
  writes = [];
  const bad = [
    { text: 'a'.repeat(TEXT_MAX + 1) }, { text: emoji.repeat(TEXT_MAX + 1) }, { text: '' }, { text: '   ' },
    { text: '줄\n바꿈' }, { text: '탭\t' }, { text: '\u0000' }, { text: '\u007F' },
    { text: 'x', reason: 'r'.repeat(REASON_MAX + 1) }, { text: 'x', reason: '탭\t' }, { text: 'x', reason: '\r' },
    { text: 123 }, { text: 'x', reason: ['a'] }, { text: 'x', revisit: '3d' }, { text: 'x', revisit: '2027-01-01' }, { text: 'x', revisit: null },
    { text: 'x', revisedFrom: 'nope' },
  ];
  for (const b of bad) {
    const r = await create(b);
    assert.equal(r.status, 400, JSON.stringify(b).slice(0, 40));
    assert.deepEqual(r.body, { error: 'invalid' });
  }
  assert.deepEqual(writes, []);
  // 본문 5kb 제한은 라우터 앞(server.mjs)이 그대로 막는다
  assert.match(readFileSync(new URL('../server.mjs', import.meta.url), 'utf8'), /app\.use\('\/api\/pacenote', apiLimiter, express\.json\(\{ limit: '5kb' \}\), pacenoteRouter\)/);
});

test('다시 볼 날 — 칩 셋만, 서버가 계산한다. 1달은 다음 달 같은 날, 없는 날은 그 달 마지막 날', () => {
  const at = (iso) => Date.parse(iso + 'T03:00:00Z');            // KST 정오
  assert.equal(revisitDateOf('1w', at('2026-12-16')), '2026-12-23');
  assert.equal(revisitDateOf('2w', at('2026-12-16')), '2026-12-30');
  assert.equal(revisitDateOf('1m', at('2026-12-16')), '2027-01-16');
  assert.equal(revisitDateOf('1m', at('2027-01-31')), '2027-02-28');
  assert.equal(revisitDateOf('1m', at('2028-01-31')), '2028-02-29');
  assert.equal(revisitDateOf('1m', at('2027-03-31')), '2027-04-30');
  assert.equal(revisitDateOf('1w', Date.parse('2026-12-16T15:30:00Z')), '2026-12-24', 'UTC 15:30 = KST 다음 날 00:30');
  for (const c of ['1d', '', undefined, '1W', 7]) assert.equal(revisitDateOf(c), null);
  assert.deepEqual(checkInput({ text: ' a ', reason: ' b ' }), { text: 'a', reason: 'b' });
});

test('위기 저장 — 정한 것·이유 어느 쪽이든 걸리면 crisis:true, 적기·목록·쪽지·답 응답에 원문 0', async () => {
  const SAID = ['요즘 사라지고 싶어요', 'I want to end my life', 'もう消えたいです'];
  for (const [i, said] of SAID.entries()) {
    const r = await create(i % 2 ? { text: '그만두기로 함', reason: said } : { text: said, reason: '이유' });
    assert.equal(r.status, 201);
    assert.equal(r.body.item.crisis, true);
    assert.ok(!('text' in r.body.item) && !('reason' in r.body.item));
    assert.ok(!JSON.stringify(r.body).includes(said));
  }
  // 다시 볼 날을 오늘로 당겨 쪽지에 나오게 한다
  for (const [p, d] of store) store.set(p, { ...d, revisitDate: kstDay() });
  const list = await call('GET', '/decisions'); const due = await call('GET', '/decisions/due');
  assert.equal(list.body.items.length, 3); assert.equal(due.body.items.length, 3);
  const id = due.body.items[0].id;
  const ans = await call('POST', `/decisions/${id}/answer`, { answer: 'unsure' });
  for (const body of [list.body, due.body, ans.body]) {
    const s = JSON.stringify(body);
    for (const said of SAID) assert.ok(!s.includes(said), '응답에 위기 원문 0');
  }
  assert.ok(list.body.items.every((x) => x.crisis === true));
  // 내보내기만은 본인 사본이라 위기 기록도 원문 그대로(PD 12/17), 캐시하지 않는다
  const ex = await call('GET', '/decisions/export');
  assert.equal(ex.status, 200);
  assert.equal(ex.body.items.length, 3);
  const exs = JSON.stringify(ex.body);
  for (const said of SAID) assert.ok(exs.includes(said), '내보내기에는 위기 원문');
  assert.ok(ex.body.items.every((x) => !('crisis' in x) && typeof x.text === 'string' && typeof x.reason === 'string'), '내보내기 응답에 위기 표시 0');
  assert.equal(ex.raw.headers.get('cache-control'), 'no-store');
  // 저장된 원문은 사용자의 것이라 문서에 남고(지우기 가능), 응답으로만 나가지 않는다
  assert.equal([...store.values()].filter((d) => d.crisis).length, 3);
  // 화면이 보일 안내 전문은 언어별 정본 하나(서버는 원문 대신 crisis 만 준다)
  assert.ok(Object.keys(CRISIS_MSG_BY_LANG).length >= 3);
});

test('위기 정본 — 서버는 waymarkCrisis.mjs 를 import 하고 검사식 복제본이 없다', () => {
  const src = readFileSync(new URL('../diary-decisions-api.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ isCrisis \} from '\.\/src\/data\/waymarkCrisis\.mjs'/);
  assert.ok(!/자살|suicide|自殺|消えたい|사라지고/.test(src));
  assert.match(src, /isCrisis\(input\.text, input\.reason\)/);
});

test('쪽지 — 다시 볼 날이 온 기다리는 것만, "나중에"는 내일 다시, 답하면 지난 것', async () => {
  const a = (await create({ text: '하나' })).body.item.id;
  const b = (await create({ text: '둘' })).body.item.id;
  assert.deepEqual((await call('GET', '/decisions/due')).body.items, [], '1주 뒤라 아직 없음');
  for (const [p, d] of store) store.set(p, { ...d, revisitDate: kstDay() });
  assert.equal((await call('GET', '/decisions/due')).body.items.length, 2);
  const sn = await call('POST', `/decisions/${a}/snooze`, {});
  assert.equal(sn.body.item.snoozedUntil, kstDay(Date.now(), 1));
  assert.deepEqual((await call('GET', '/decisions/due')).body.items.map((x) => x.id), [b]);
  const an = await call('POST', `/decisions/${b}/answer`, { answer: 'keep' });
  assert.deepEqual([an.body.item.status, an.body.item.answer], ['answered', 'keep']);
  assert.deepEqual((await call('GET', '/decisions/due')).body.items, []);
  assert.equal((await call('POST', `/decisions/${b}/snooze`, {})).status, 409, '답한 것은 미룰 수 없다');
  assert.equal((await call('POST', `/decisions/${a}/answer`, { answer: 'later' })).status, 400);
  // 고쳐 쓴다 → 새 결정이 이전 것을 가리킨다(자기 것만)
  const rv = await create({ text: '고쳐 쓴 결정', revisedFrom: b });
  assert.equal(rv.body.item.revisedFrom, b);
  const other = (await create({ text: 'B 것' }, 'TOKEN_B')).body.item.id;
  assert.equal((await create({ text: '남의 것을 가리킴', revisedFrom: other })).status, 400);
  // isDue 순수 함수
  const t = '2026-12-20';
  assert.equal(isDue({ status: 'waiting', revisitDate: '2026-12-20', snoozedUntil: null }, t), true);
  assert.equal(isDue({ status: 'waiting', revisitDate: '2026-12-21', snoozedUntil: null }, t), false);
  assert.equal(isDue({ status: 'waiting', revisitDate: '2026-12-19', snoozedUntil: '2026-12-21' }, t), false);
  assert.equal(isDue({ status: 'answered', revisitDate: '2026-12-19', snoozedUntil: null }, t), false);
});

test('서버 로그 원문 0 · 사본 0 — 모든 경로를 돌려도 로그에 정한 것·이유·id 가 없고, 쓰기는 diary_decisions 아래뿐', async () => {
  const c = await create({ text: SECRET, reason: REASON });
  const id = c.body.item.id;
  for (const [p, d] of store) store.set(p, { ...d, revisitDate: kstDay() });
  await call('GET', '/decisions'); await call('GET', '/decisions/due');
  await call('POST', `/decisions/${id}/snooze`, {});
  await call('POST', `/decisions/${id}/answer`, { answer: 'revise' });
  await create({ text: SECRET + '2', reason: REASON, revisedFrom: id });
  await create({ text: 'x'.repeat(TEXT_MAX + 1), reason: REASON });            // 400 경로
  await call('DELETE', `/decisions/${id}`);
  // 오류 경로 — Firestore 가 실패해도 메시지·원문을 남기지 않는다
  const realAdd = colRef('x').add; db.collection = (name) => { const c2 = colRef(name); return { ...c2, doc: (u) => { const d = c2.doc(u); return { ...d, collection: (s) => ({ ...colRef(`${name}/${u}/${s}`), add: async () => { throw new Error(`boom ${SECRET}`); } }) }; } }; };
  const e = await create({ text: SECRET, reason: REASON });
  db.collection = (name) => colRef(name); void realAdd;
  assert.equal(e.status, 500);
  assert.ok(!JSON.stringify(e.body).includes(SECRET));
  const all = logs.join('\n');
  assert.ok(logs.length > 0, '로그는 남는다(경로·결과 코드)');
  for (const s of [SECRET, REASON, id, 'boom']) assert.ok(!all.includes(s), `로그에 ${s.slice(0, 6)}… 0`);
  assert.ok(logs.every((l) => /^\[Decisions\] (list|due|create|answer|snooze|delete) \d{3}( \S+)?$/.test(l)), logs.join(' | '));
  // 사본 0: 결정 경로 밖 쓰기 0(profile·days·weeks·개인화·email_logs 등)
  assert.ok(writes.length > 0);
  assert.ok(writes.every(([, p]) => /^pacenotes\/uA\/diary_decisions\/[A-Za-z0-9]+$/.test(p)), JSON.stringify(writes));
  // 소스 수준: 결정 모듈은 다른 컬렉션·GA·AI·메일 모듈을 부르지 않는다
  const src = readFileSync(new URL('../diary-decisions-api.mjs', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');                // 주석은 빼고 코드만
  for (const bad of ['email_logs', 'profile', "'days'", 'weeks', 'gtag', 'groq', 'anthropic', 'sendMail', 'collectionGroup']) assert.ok(!src.includes(bad), bad);
});

test('지우기 — 문서가 바로 사라지고 쪽지에도 목록에도 없다. 두 번째 지우기는 404', async () => {
  const id = (await create({ text: SECRET })).body.item.id;
  for (const [p, d] of store) store.set(p, { ...d, revisitDate: kstDay() });
  assert.equal((await call('GET', '/decisions/due')).body.items.length, 1);
  assert.equal((await call('DELETE', `/decisions/${id}`)).status, 200);
  assert.equal(store.size, 0);
  assert.deepEqual((await call('GET', '/decisions/due')).body.items, []);
  assert.deepEqual((await call('GET', '/decisions')).body.items, []);
  assert.equal((await call('DELETE', `/decisions/${id}`)).status, 404);
});

test('한 사람 상한 — LIST_MAX 건이 차면 적기 409(쓰기 0), 목록은 늘 모든 기록을 보인다. 지우면 다시 적을 수 있다', async () => {
  for (let i = 0; i < LIST_MAX; i++) store.set(`pacenotes/uA/diary_decisions/F${String(i).padStart(19, '0')}`, { text: `t${i}`, reason: '', createdAt: new Date(1e12 + i), createdDate: '2026-12-16', revisitDate: '2026-12-23', status: 'waiting', crisis: false });
  store.set('pacenotes/uB/diary_decisions/Bother', { text: 'b', createdAt: new Date(), status: 'waiting', crisis: false });
  writes = [];
  const r = await create({ text: '하나 더' });
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: 'full' });
  assert.deepEqual(writes, []);
  const list = await call('GET', '/decisions');
  assert.equal(list.body.items.length, LIST_MAX, '목록이 전부를 보인다');
  assert.equal((await call('DELETE', `/decisions/${list.body.items.at(-1).id}`)).status, 200);
  assert.equal((await create({ text: '하나 더' })).status, 201);
  assert.equal((await create({ text: 'B는 따로 센다' }, 'TOKEN_B')).status, 201);
});

test('시작일 — 기본값은 처리방침 시행일 2026-12-17(KST), 환경 변수가 있으면 그 값, 틀린 꼴은 닫힘, 플래그 없으면 늘 닫힘', () => {
  assert.equal(DEFAULT_START, '2026-12-17');
  const kst = (iso, hh) => Date.parse(`${iso}T${hh}:00:00+09:00`);
  const on = { DIARY_DECISIONS_ENABLED: 'true' };
  assert.equal(decisionsOpen(kst('2026-12-16', '23'), on), false, '시행 전날 23시');
  assert.equal(decisionsOpen(kst('2026-12-17', '00'), on), true, '시행일 0시(KST)');
  assert.equal(decisionsOpen(kst('2026-12-17', '00'), { ...on, DIARY_DECISIONS_START: '' }), true);
  assert.equal(decisionsOpen(kst('2026-12-17', '12'), { ...on, DIARY_DECISIONS_START: '2026-12-20' }), false);
  assert.equal(decisionsOpen(kst('2026-12-20', '00'), { ...on, DIARY_DECISIONS_START: '2026-12-20' }), true);
  assert.equal(decisionsOpen(kst('2027-01-01', '00'), { ...on, DIARY_DECISIONS_START: '12/17' }), false);
  for (const v of [undefined, '', 'false', '0', 'yes']) assert.equal(decisionsOpen(kst('2027-01-01', '00'), { DIARY_DECISIONS_ENABLED: v }), false, String(v));
  for (const v of ['1', 'true', 'TRUE', ' on ']) assert.equal(decisionsOpen(kst('2027-01-01', '00'), { DIARY_DECISIONS_ENABLED: v }), true, v);
});

test('위기 쪽지 닫기 — 답을 만들지 않는다: 자기 위기 문서의 status 만 shown, answer 비움, 같은 플래그, 로그는 op·code 만(PD 12/16 기준 6)', async () => {
  const SAID = '요즘 사라지고 싶어요';
  const c = await create({ text: SAID, reason: '' }); const cid = c.body.item.id;
  const n = await create({ text: '보통 결정', reason: '' }); const nid = n.body.item.id;
  const b = await create({ text: SAID, reason: '' }, 'TOKEN_B'); const bid = b.body.item.id;
  for (const [p, d] of store) store.set(p, { ...d, revisitDate: kstDay() });   // 다시 볼 날을 오늘로
  const path = [...store.keys()].find((k) => k.endsWith('/' + cid));
  const before = { ...store.get(path) };
  // ① 남의 문서·없는 id → 404, 쓰기 0
  writes = []; logs = [];
  for (const id of [bid, 'nope']) {
    const r = await call('POST', `/decisions/${id}/dismiss`, {});
    assert.equal(r.status, 404); assert.deepEqual(r.body, { error: 'Not found' });
  }
  assert.deepEqual(writes, []);
  // ② 적기와 같은 플래그로 막힌다(꺼짐·시작일 전)
  for (const close of [() => { process.env.DIARY_DECISIONS_ENABLED = 'false'; }, () => { process.env.DIARY_DECISIONS_START = kstDay(Date.now(), 1); }]) {
    open(); close();
    assert.equal((await call('POST', `/decisions/${cid}/dismiss`, {})).status, 403);
  }
  assert.deepEqual(writes, []); open();
  // ⑤ 위기가 아닌 문서 → 400, 쓰기 0
  const rn = await call('POST', `/decisions/${nid}/dismiss`, {});
  assert.equal(rn.status, 400); assert.deepEqual(writes, []);
  // ③ 바뀌는 값은 status 하나, answer 는 null 그대로
  logs = [];
  const r = await call('POST', `/decisions/${cid}/dismiss`, {});
  assert.equal(r.status, 200);
  assert.deepEqual(writes, [['update', path]]);
  const after = store.get(path);
  const changed = Object.keys(after).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]));
  assert.deepEqual(changed, ['status']);
  assert.equal(after.status, 'shown'); assert.equal(after.answer, null);
  // ④ 응답에 원문 0, 로그는 op·code 만
  assert.ok(!JSON.stringify(r.body).includes(SAID));
  assert.ok(!('text' in r.body.item) && !('reason' in r.body.item));
  assert.deepEqual(logs, ['[Decisions] dismiss 200']);
  // 다시 띄우지 않는다 — 쪽지에서 빠지고, 두 번째 닫기는 409(쓰기 0)
  const due = await call('GET', '/decisions/due');
  assert.ok(!due.body.items.some((x) => x.id === cid));
  writes = [];
  assert.equal((await call('POST', `/decisions/${cid}/dismiss`, {})).status, 409);
  assert.deepEqual(writes, []);
  // 목록에는 남고(지우기 가능), 답은 비어 있다
  const it = (await call('GET', '/decisions')).body.items.find((x) => x.id === cid);
  assert.equal(it.status, 'shown'); assert.equal(it.answer, null);
  assert.equal((await call('DELETE', `/decisions/${cid}`)).status, 200);
});

// ── B-2 최소 화면(적기·쪽지·모음·지우기) — 소스 대조 ──
const readSrc = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('화면 문구: relearn.dec 키가 세 언어에 같은 모양으로 있고, 화면이 쓰는 키는 모두 있다', () => {
  const L = Object.fromEntries(['ko', 'en', 'ja'].map((l) => [l, JSON.parse(readSrc(`src/locales/${l}.json`)).relearn.dec]));
  const keys = Object.keys(L.ko).sort();
  for (const l of ['en', 'ja']) assert.deepEqual(Object.keys(L[l]).sort(), keys, l);
  for (const l of ['ko', 'en', 'ja']) for (const k of keys) {
    assert.ok(typeof L[l][k] === 'string' && L[l][k].trim(), `${l}.${k} 비어 있음`);
    // 자리표시({n} 등)가 언어마다 같다
    assert.deepEqual((L[l][k].match(/\{\w+\}/g) || []).sort(), (L.ko[k].match(/\{\w+\}/g) || []).sort(), `${l}.${k}`);
  }
  const used = new Set();
  for (const f of ['src/components/relearn/DiaryDecisions.jsx']) {
    const s = readSrc(f);
    for (const m of s.matchAll(/relearn\.dec\.(\w+)(?!\$)/g)) used.add(m[1]);
  }
  for (const c of ['r1w', 'r2w', 'r1m', 'gDue', 'gWaiting', 'gPast', 'aKeep', 'aRevise', 'aUnsure']) used.add(c);
  for (const k of used) assert.ok(k in L.ko, `없는 키 relearn.dec.${k}`);
  // 결정 칸 머리 한 줄 — CM v2 1안(PD 확정 12/16) 그대로
  assert.equal(L.ko.waymarkLine, 'Waymark의 방식을 가져왔어요 · 정한 것은 다시 볼 날에 다시 물어요');
  assert.equal(L.en.waymarkLine, "We brought over Waymark's approach · We'll ask you again on your revisit date");
  assert.equal(L.ja.waymarkLine, 'Waymarkのやり方を取り入れました · 決めたことは、見直す日にもう一度たずねます');
  // 데이터가 넘어온 것으로 읽히는 낱말은 쓰지 않는다(ISO 권고 12/16, Waymark 체험판 기록은 파기)
  for (const l of ['ko', 'en', 'ja']) assert.doesNotMatch(L[l].waymarkLine, /이어 온|옮겨|continued from|migrat|引き継/);
  // 화면은 " · " 에서만 접히게 두 덩어리로 나눠 그린다 — 세 언어 모두 가운뎃점이 정확히 하나
  for (const l of ['ko', 'en', 'ja']) assert.equal(L[l].waymarkLine.split(' · ').length, 2, l);
  const jsx = readSrc('src/components/relearn/DiaryDecisions.jsx');
  assert.match(jsx, /t\('relearn\.dec\.waymarkLine'\)\.split\(' · '\)\.map\(/);
  assert.match(jsx, /<span className="dy-wl-part">\{i < all\.length - 1 \? `\$\{part\} ·` : part\}<\/span>/);   // 가운뎃점은 앞 덩어리 끝
  assert.match(readSrc('src/components/relearn/ReLearnDiary.css'), /\.dy-wl-part \{ display: inline-block; \}/);
});

test('화면 열림: 적기·쪽지는 열렸을 때만, 결정 모음·지우기는 기록이 있으면 늘(처리방침 7항·ISO ①)', () => {
  const jsx = noComments(readSrc('src/components/relearn/DiaryDecisions.jsx'));
  const loop = noComments(readSrc('src/components/relearn/TodayLoop.jsx'));
  const dv = noComments(readSrc('src/pages/DailyView.jsx'));
  assert.match(dv, /decisionsOn=\{!!profile\?\.features\?\.decisions\}/);
  assert.match(loop, /\{decisionsOn && <DecisionSlip /);
  assert.match(loop, /<DecisionFloor dec=\{dec\} open=\{decisionsOn\} isToday=\{isToday\}/);
  // 바닥 줄은 "적을 수 없고 기록도 없을 때"만 숨는다
  assert.match(jsx, /const canWrite = open && isToday;/);
  assert.match(jsx, /if \(!canWrite && n === 0\) return null;/);
  // 적기 칸·적기 단추는 canWrite 아래, 결정 모음 단추는 n > 0 아래(open 과 무관)
  assert.match(jsx, /\{draft && canWrite && \(/);
  // 적기 칸이 열려 있으면 적기 단추는 숨는다(디자이너 12/16 ①)
  assert.match(jsx, /\{canWrite && !draft && \(\s*<button[^>]*ref=\{writeRef\}/);
  assert.match(jsx, /\{n > 0 && \(\s*<button[^>]*ref=\{ledgerRef\}/);
  assert.match(jsx, /\{ledger && n > 0 && \(/);
  // 목록 조회는 로그인만 보고 플래그를 보지 않는다
  assert.match(jsx, /if \(!user \|\| !token\) return;\s*try \{\s*const r = await call\('GET'\)/);
  // 지난 날짜에도 모음(쓰기 없이) — TodayLoop 지난 날 분기에서 decFloor 를 붙인다
  assert.match(loop, /if \(user\) body = <>\{body\}\{decFloor\}<\/>;/);
  // 비로그인에는 결정 영역 없음
  assert.match(loop, /const decFloor = user \? \(/);
});

test('화면 위기: 원문 자리에 정본 안내(role=note), 위기 항목도 지우기는 있다', () => {
  const jsx = noComments(readSrc('src/components/relearn/DiaryDecisions.jsx'));
  assert.match(jsx, /import \{ crisisMsg \} from '\.\.\/\.\.\/data\/waymarkCrisis\.mjs';/);
  assert.equal((jsx.match(/className="dy-crisis" role="note"/g) || []).length, 2);   // 쪽지·모음
  // 위기 분기 안에서는 it.text·it.reason 을 그리지 않는다
  const slipCrisis = jsx.slice(jsx.indexOf('if (it.crisis) {'), jsx.indexOf('return (\n    <section className="dy-slip"'));
  assert.ok(slipCrisis.length > 0);
  assert.doesNotMatch(slipCrisis, /it\.text|it\.reason/);
  assert.match(jsx, /\{it\.crisis \? \(\s*<div className="dy-crisis" role="note"><CrisisText \/><\/div>\s*\) : \(/);
  assert.match(jsx, /aria-label=\{it\.crisis \? t\('relearn\.dec\.delCrisisAria'\)/);
  // 위기 쪽지 닫기는 답(unsure 포함)이 아니라 /dismiss
  assert.match(slipCrisis, /act\('\/dismiss', \{\}, ''\)/);
  assert.doesNotMatch(slipCrisis, /\/answer/);
});

test('화면 지우기: 그 자리 확인(alertdialog), 취소에 초점, GA 이벤트 없음', () => {
  const jsx = noComments(readSrc('src/components/relearn/DiaryDecisions.jsx'));
  assert.match(jsx, /role="alertdialog" aria-labelledby=\{qid\}/);
  assert.match(jsx, /if \(ask\) cancelRef\.current\?\.focus\(\)/);
  assert.match(jsx, /dec\.call\('DELETE', `\/\$\{it\.id\}`\)/);
  assert.doesNotMatch(jsx, /trackRelearn|gtag|dataLayer|sendBeacon|localStorage|sessionStorage/);
  // 칩 셋(1주·2주·1달) + 날짜 고르기(B-3) — 날짜 입력은 서버와 같은 범위(pickRange)를 min·max 로 건다
  assert.match(jsx, /const CHIPS = \[\.\.\.REVISIT, REVISIT_PICK\]/);
  assert.match(jsx, /type="date"[^>]*min=\{range\.min\} max=\{range\.max\}/);
});

test('화면 접근성: 칩은 radiogroup(이름=다시 볼 날)·radio·aria-checked·roving tabindex·화살표, 적기 칸은 group(이름=정한 것 적기)', () => {
  const jsx = noComments(readSrc('src/components/relearn/DiaryDecisions.jsx'));
  assert.match(jsx, /<span id=\{`\$\{id\}-rvl`\}>\{t\('relearn\.dec\.fRevisit'\)\}<\/span>/);
  assert.match(jsx, /role="radiogroup" aria-labelledby=\{`\$\{id\}-rvl`\}[^>]*onKeyDown=\{onChipKey\}/);
  assert.match(jsx, /role="radio" aria-checked=\{revisit === c\} tabIndex=\{revisit === c \? 0 : -1\}/);
  for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', "'Home'", "'End'"]) assert.ok(jsx.includes(k), k);
  assert.doesNotMatch(jsx, /type="radio"/);
  assert.match(jsx, /<form className="dy-compose"[^>]*role="group" aria-label=\{t\('relearn\.dec\.write'\)\}/);
  const css = readSrc('src/components/relearn/ReLearnDiary.css');
  assert.match(css, /:lang\(ja\) :is\(\.dy-compose-h, \.dy-slip p, \.dy-led-it p[^)]*\) \{ word-break: normal; line-break: strict; word-break: auto-phrase; \}/);
});

test('화면 CSS: 단추는 --radius-sm, 결정 영역 색은 토큰만', () => {
  const css = readSrc('src/components/relearn/ReLearnDiary.css');
  const part = css.slice(css.indexOf('/* ── 결정 기록(2단계 B-2'));
  assert.ok(part.length > 500);
  for (const sel of ['.dy-sbtn', '.dy-chip', '.dy-compose .rl-add']) {
    const i = part.indexOf(`${sel} {`) >= 0 ? part.indexOf(`${sel} {`) : part.indexOf(`${sel}, `);
    assert.ok(i >= 0, sel);
    assert.match(part.slice(i, part.indexOf('}', i)), /border-radius: var\(--radius-sm\)/, sel);
  }
  assert.doesNotMatch(part.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9A-Fa-f]{3,8}\b/);
  assert.match(part, /\.dy-slip \{[^}]*background: var\(--dy-slip\)/);
});

// ── B-3: "메일로 다시 묻지 않기"(handoff_v4b 16장, 계획서 v1.4 4-4) ──
test('메일 설정 — 자기 pacenotes 문서의 settings.noMailRevisit 하나만 쓰고, 프로필에 그대로 보인다', async () => {
  assert.equal((await call('GET', '/profile')).body.settings.noMailRevisit, false, '기본은 메일로도 묻는다');
  writes = [];
  const r = await call('PATCH', '/decisions/me/mail-revisit', { noMailRevisit: true, uid: 'uB' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { noMailRevisit: true });
  assert.deepEqual(writes, [['set', 'pacenotes/uA']]);
  assert.deepEqual(store.get('pacenotes/uA').settings, { noMailRevisit: true });
  assert.equal(store.has('pacenotes/uB'), false);
  assert.equal((await call('GET', '/profile')).body.settings.noMailRevisit, true);
  assert.equal((await call('PATCH', '/decisions/me/mail-revisit', { noMailRevisit: false })).status, 200);
  assert.equal((await call('GET', '/profile')).body.settings.noMailRevisit, false);
});

test('메일 설정 — 불리언이 아니면 400, 닫혀 있으면 403, 토큰 없으면 401, 쓰기 0', async () => {
  writes = [];
  for (const body of [{}, { noMailRevisit: 'true' }, { noMailRevisit: 1 }, { noMailRevisit: null }]) {
    assert.equal((await call('PATCH', '/decisions/me/mail-revisit', body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await call('PATCH', '/decisions/me/mail-revisit', { noMailRevisit: true }, null)).status, 401);
  process.env.DIARY_DECISIONS_ENABLED = 'false';
  assert.equal((await call('PATCH', '/decisions/me/mail-revisit', { noMailRevisit: true })).status, 403);
  assert.deepEqual(writes, []);
});

// ── B-3: 날짜 고르기(계획서 7-2 "다시 볼 날 오늘·과거·365일·366일") ──
test('날짜 고르기 — 내일~오늘+365일만 받고, 오늘·과거·366일·틀린 날짜·빈 값은 400(쓰기 0)', async () => {
  for (const [d, ok] of [[kstDay(Date.now(), 1), true], [kstDay(Date.now(), 365), true], [kstDay(), false], [kstDay(Date.now(), -1), false],
    [kstDay(Date.now(), 366), false], ['2026-02-30', false], ['', false], [undefined, false], ['2026/12/31', false]]) {
    writes = [];
    const r = await call('POST', '/decisions', { text: '고른 날', reason: '', revisit: 'pick', revisitDate: d });
    assert.equal(r.status, ok ? 201 : 400, String(d));
    if (ok) assert.equal(r.body.item.revisitDate, d);
    else assert.deepEqual(writes, []);
  }
  // 칩이면 revisitDate 는 무시하고 서버가 계산한다
  const c = await call('POST', '/decisions', { text: '칩', reason: '', revisit: '1w', revisitDate: kstDay(Date.now(), 2) });
  assert.equal(c.body.item.revisitDate, kstDay(Date.now(), 7));
});

test('내보내기 — 토큰 uid 것만, no-store, 위기 표시 없음, 쓰기 0, 로그는 경로·코드뿐(ISO 관문 B 12/17)', async () => {
  await create({ text: SECRET, reason: REASON });
  await create({ text: '요즘 사라지고 싶어요', reason: '' });
  await create({ text: 'B의 결정', reason: '' }, 'TOKEN_B');
  writes = []; logs = [];
  const ex = await call('GET', '/decisions/export');
  assert.equal(ex.status, 200);
  assert.equal(ex.raw.headers.get('cache-control'), 'no-store');
  assert.deepEqual(ex.body.items.map((x) => x.text).sort(), [SECRET, '요즘 사라지고 싶어요'].sort(), '본인 것만, 위기 원문 포함');
  assert.ok(!JSON.stringify(ex.body).includes('B의 결정'));
  // 위기 기록과 일반 기록의 키가 같다(표시·구분 없음)
  const keys = ex.body.items.map((x) => Object.keys(x).sort().join(','));
  assert.equal(new Set(keys).size, 1, keys.join(' | '));
  assert.ok(!keys[0].split(',').includes('crisis'));
  assert.equal(writes.length, 0, '내보내기는 아무것도 쓰지 않는다');
  assert.deepEqual(logs, ['[Decisions] export 200']);
  // 플래그가 꺼져도 자기 사본은 받는다, 토큰 없으면 401
  process.env.DIARY_DECISIONS_ENABLED = '';
  assert.equal((await call('GET', '/decisions/export')).status, 200);
  assert.equal((await call('GET', '/decisions/export', undefined, null)).status, 401);
});
