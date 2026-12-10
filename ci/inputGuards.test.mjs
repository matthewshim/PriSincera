// 입력 검증 (SEC-1210-06·07) — 순수 함수 + 실제 라우터(study-api·pacenote-api)에 요청을 보내 거절 시 Firestore 호출 0회를 센다.
// Firestore·Auth 는 firestore.mjs 싱글턴의 메서드를 테스트 안에서 바꿔 끼운다 — 네트워크로 나가는 호출은 없다
// (Firestore 메서드는 전부 세고 나서 throw 하므로, 통과한 요청은 500 으로 끝난다. 통과 여부는 호출 수로 본다).
import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import {
  isCalendarDate, isStudyDate, kstDay, orbitInputError, orbitText, escapeHtml, ORBIT_TASKS_MAX, ORBIT_TEXT_MAX,
} from '../src/data/inputGuards.mjs';
import { EMAIL, renderHtml, pushBody } from '../src/data/waymarkNudgeMail.mjs';
import { LIMITS } from '../src/data/waymarkModel.mjs';
import { db, auth } from '../pipeline/src/lib/firestore.mjs';
import studyRouter from '../study-api.mjs';
import pacenoteRouter from '../pacenote-api.mjs';

// ── Firestore·Auth 대역 ─────────────────────────────────────
let fsCalls = 0;
for (const m of ['collection', 'doc', 'batch', 'runTransaction', 'collectionGroup', 'getAll']) {
  db[m] = () => { fsCalls++; throw new Error('firestore stub: ' + m); };
}
auth.verifyIdToken = async (t) => { if (t !== 'TEST_USER') throw new Error('bad token'); return { uid: 'test-uid' }; };

async function withApp(fn) {
  const app = express();
  app.use('/api/study', express.json({ limit: '5kb' }), studyRouter);
  app.use('/api/pacenote', express.json({ limit: '5kb' }), pacenoteRouter);
  // 127.0.0.1 에만 연다(EpuN) — 주소를 주면 바인드가 비동기라 'listening' 을 기다린다. 요청에는 10초 제한시간.
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening'); const port = srv.address().port;
  const call = async (method, path, body, token = 'TEST_USER') => {
    const before = fsCalls;
    const headers = { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) };
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
    const text = await r.text();
    return { status: r.status, text, fs: fsCalls - before };
  };
  try { await fn(call); } finally { srv.close(); }
}

// ── 날짜 ─────────────────────────────────────────────────
test('isCalendarDate: 형식과 실제 달력 날짜만', () => {
  for (const ok of ['2026-12-10', '2024-02-29', '2000-01-01', '2026-12-31']) assert.equal(isCalendarDate(ok), true, ok);
  for (const bad of ['2026-13-01', '2026-02-30', '2025-02-29', '2026-00-10', '2026-12-00', '2026-1-01', '26-12-10',
    '2026-12-10x', ' 2026-12-10', '2026-12-10/x', '2026/12/10', '', null, undefined, 20261210, ['2026-12-10']]) {
    assert.equal(isCalendarDate(bad), false, String(bad));
  }
});

test('isStudyDate: KST 오늘+1일까지, 그 뒤는 거절 — KST 자정 경계', () => {
  const now = Date.parse('2026-12-10T14:59:59Z');            // KST 12-10 23:59:59
  assert.equal(kstDay(now), '2026-12-10');
  assert.equal(isStudyDate('2026-12-10', now), true);
  assert.equal(isStudyDate('2026-12-11', now), true);
  assert.equal(isStudyDate('2026-12-12', now), false);
  assert.equal(isStudyDate('2020-01-01', now), true);         // 과거 기록은 허용
  const after = Date.parse('2026-12-10T15:00:00Z');           // KST 12-11 00:00
  assert.equal(isStudyDate('2026-12-12', after), true);
  assert.equal(isStudyDate('2026-02-30', now), false);
});

// ── 오빗 입력 ─────────────────────────────────────────────
const DOMAINS = { ai_llm: {}, devops: {} };
test('orbitInputError: 개수·길이·타입·id·domain', () => {
  const ok = (ac, d) => assert.equal(orbitInputError(ac, d, DOMAINS), null, JSON.stringify(ac) + ' ' + d);
  const bad = (ac, d) => assert.notEqual(orbitInputError(ac, d, DOMAINS), null, JSON.stringify(ac) + ' ' + d);
  ok({ tasks: ['할 일 하나'] });
  ok({ tasks: [{ text: 'x' }], id: 'card_2026-12-10' }, 'ai_llm');
  ok({ tasks: Array(ORBIT_TASKS_MAX).fill('a'), id: 'a'.repeat(64) }, null);
  ok({ tasks: ['a'.repeat(ORBIT_TEXT_MAX) + '...'] });     // 끝 마침표는 정규화 뒤 길이로 센다
  bad(undefined); bad(null); bad('tasks'); bad({}); bad({ tasks: 'a' });
  bad({ tasks: [] }); bad({ tasks: Array(ORBIT_TASKS_MAX + 1).fill('a') });
  bad({ tasks: [''] }); bad({ tasks: ['   '] }); bad({ tasks: ['…'] }); bad({ tasks: ['a'.repeat(ORBIT_TEXT_MAX + 1)] });
  bad({ tasks: [null] }); bad({ tasks: [7] }); bad({ tasks: [['a']] }); bad({ tasks: [{ text: {} }] }); bad({ tasks: [{}] });
  bad({ tasks: ['a'], id: 'a/b' }); bad({ tasks: ['a'], id: 'a'.repeat(65) }); bad({ tasks: ['a'], id: 5 });
  bad({ tasks: ['a'] }, 'nope'); bad({ tasks: ['a'] }, 'constructor'); bad({ tasks: ['a'] }, '__proto__'); bad({ tasks: ['a'] }, 3);
  assert.equal(orbitText({ text: '  배포하기.  ' }), '배포하기');
});

// ── 실제 라우터: 거절은 400 + Firestore 0회, 정상은 검사를 지나 Firestore 에 닿는다 ──
test('GET /api/study/daily/:date — 잘못된 날짜 400·Firestore 0회, 정상 날짜는 조회까지 간다', async () => {
  await withApp(async (call) => {
    for (const d of ['2026-13-01', '2026-02-30', 'abc', '2026-1-01', '2026-12-10%2Fx', '..%2F..%2Fx', '2026-12-10x']) {
      const r = await call('GET', `/api/study/daily/${d}`, undefined, null);
      assert.equal(r.status, 400, d); assert.equal(r.fs, 0, d);
    }
    const r = await call('GET', '/api/study/daily/2026-12-10', undefined, null);
    assert.ok(r.fs > 0, 'accepted date reaches Firestore');
  });
});

test('POST /api/study/progress/:date — 잘못된 날짜·KST 오늘+2 는 400·Firestore 0회, 오늘은 기록까지 간다', async () => {
  await withApp(async (call) => {
    for (const d of ['2026-02-30', 'xx', '2026-12-10%2Fa', kstDay(Date.now(), 2), '9999-12-31']) {
      const r = await call('POST', `/api/study/progress/${d}`, { status: 'done' });
      assert.equal(r.status, 400, d); assert.equal(r.fs, 0, d);
    }
    assert.equal((await call('POST', `/api/study/progress/${kstDay()}`, { status: 'done' }, null)).status, 401);
    for (const d of [kstDay(), kstDay(Date.now(), 1)]) {
      const r = await call('POST', `/api/study/progress/${d}`, { status: 'done' });
      assert.ok(r.fs > 0, d);
    }
  });
});

test('POST /api/pacenote/add-orbit — 상한 밖은 400·Firestore 0회, 정상 입력은 저장까지 간다', async () => {
  await withApp(async (call) => {
    const rejects = [
      {}, { action_challenge: { tasks: [] } }, { action_challenge: { tasks: Array(11).fill('a') } },
      { action_challenge: { tasks: ['a'.repeat(101)] } }, { action_challenge: { tasks: [{ text: 5 }] } },
      { action_challenge: { tasks: ['a'], id: '../x' } }, { action_challenge: { tasks: ['a'] }, domain: 'nope' },
      { action_challenge: { tasks: ['a'] }, domain: 'toString' },
    ];
    for (const b of rejects) {
      const r = await call('POST', '/api/pacenote/add-orbit', b);
      assert.equal(r.status, 400, JSON.stringify(b)); assert.equal(r.fs, 0, JSON.stringify(b));
    }
    const r = await call('POST', '/api/pacenote/add-orbit', { action_challenge: { id: 'c1', tasks: ['배포 파이프라인 점검하기', { text: '롤백 연습하기.' }] }, domain: 'ai_llm' });
    assert.notEqual(r.status, 400, r.text); assert.ok(r.fs > 0);
  });
});

test('POST /api/pacenote/add·diary — 문자열이 아닌 title·statement 는 400·Firestore 0회', async () => {
  await withApp(async (call) => {
    for (const title of [123, { a: 1 }, ['x'], true]) {
      const r = await call('POST', '/api/pacenote/add', { title });
      assert.equal(r.status, 400, JSON.stringify(title)); assert.equal(r.fs, 0);
    }
    for (const statement of [5, { a: 1 }, ['x'], false]) {
      const r = await call('POST', '/api/pacenote/diary', { statement });
      assert.equal(r.status, 400, JSON.stringify(statement)); assert.equal(r.fs, 0);
    }
    assert.ok((await call('POST', '/api/pacenote/add', { title: '할 일' })).fs > 0);
    assert.ok((await call('POST', '/api/pacenote/diary', { statement: '오늘 회고' })).fs > 0);
  });
});

// ── 넛지 메일 (SEC-1210-07) ─────────────────────────────────
test('renderHtml: 제목을 escape·함수형 치환, 푸시 본문은 원문 그대로', () => {
  const title = '<b>x</b>"$&';
  for (const locale of ['ko', 'en', 'ja']) for (const type of ['checkin', 'midterm', 'retro']) {
    const html = renderHtml(locale, type, title, 'https://example.com/d/1');
    assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;&quot;$&amp;'), `${locale}/${type} escaped`);
    assert.ok(!html.includes('<b>x'), `${locale}/${type} no raw tag`);
    assert.ok(!html.includes('{title}'), `${locale}/${type} $& not expanded`);
    assert.equal(pushBody(locale, type, title), EMAIL[locale][type].line.split('{title}').join(title));
  }
  assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
  for (const p of ["$'", '$`', '$$', '$1']) assert.ok(pushBody('en', 'checkin', p).startsWith(`"${p}"`), p);
});

test('renderHtml·pushBody: 렌더 시점에도 LIMITS.title 로 자른다, 없는 로케일은 ko', () => {
  const long = '가'.repeat(LIMITS.title + 50);
  const html = renderHtml('ko', 'checkin', long, 'h');
  assert.ok(html.includes('가'.repeat(LIMITS.title) + '"'));
  assert.ok(!html.includes('가'.repeat(LIMITS.title + 1)));
  assert.equal(pushBody('ko', 'retro', long), EMAIL.ko.retro.line.replace('{title}', '가'.repeat(LIMITS.title)));
  assert.equal(pushBody('xx', 'checkin', 't'), pushBody('ko', 'checkin', 't'));
  assert.equal(pushBody('ko', 'checkin', undefined), EMAIL.ko.checkin.line.replace('{title}', ''));
});

test('waymark-nudge.mjs 는 문구·렌더를 모듈에서 가져오고 직접 치환하지 않는다(정적)', () => {
  const src = fs.readFileSync(new URL('../waymark-nudge.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{[^}]*renderHtml[^}]*pushBody[^}]*\} from '\.\/src\/data\/waymarkNudgeMail\.mjs'/);
  assert.doesNotMatch(src, /function renderHtml|const EMAIL\s*=/);
  assert.doesNotMatch(src, /\.replace\(\s*'\{title\}'/);
});
