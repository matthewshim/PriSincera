/* 다이어리 B-3 — 공개 열림 상태와 데일리 메일 다시 묻기 줄(계획서 v1.4 4-2·4-4·4-4-1·7-2, WL:XnnsfVhm5demZxzhlzXM)
   네트워크를 쓰지 않는다. fetch·Firestore·Auth·SMTP 를 모두 가짜로 바꾼다. */
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { db } from '../pipeline/src/lib/firestore.mjs';
import { fetchDecisionsOpen, collectRevisitLines, isMailable, markMailed, REVISIT_MAX_LINES } from '../pipeline/src/lib/diary-revisit.mjs';
import { renderDailyEmailParts, clipCodePoints, REVISIT_COPY, REVISIT_TEXT_MAX } from '../pipeline/src/lib/email-template.mjs';
import { prepareDailyEmail, buildDailyEmailParams } from '../pipeline/src/lib/daily-email.mjs';
import { dispatchDailyEmail } from '../pipeline/src/services/MailService.mjs';
import { diaryStatus, decisionsOpen, DECISIONS_SUB } from '../diary-decisions-api.mjs';

const TODAY = '2026-12-24';
const quiet = { log: () => {}, error: () => {} };
const json = (body, status = 200) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// ─── 1. 열림 판정(E안) ───────────────────────────

test('열림 판정 — {"decisions":true} 일 때만 열림, 나머지는 모두 닫힘', async () => {
  assert.deepEqual(await fetchDecisionsOpen({ fetchImpl: json({ decisions: true }) }), { open: true, reason: 'open' });
  const closed = [
    ['false', json({ decisions: false })],
    ['문자열 "true"', json({ decisions: 'true' })],
    ['숫자 1', json({ decisions: 1 })],
    ['키 없음', json({})],
    ['배열', json([true])],
    ['500', json({ decisions: true }, 500)],
    ['404', json({ decisions: true }, 404)],
    ['JSON 아님', async () => new Response('<html>', { status: 200 })],
    ['연결 실패', async () => { throw new TypeError('fetch failed'); }],
  ];
  for (const [name, fetchImpl] of closed) {
    const r = await fetchDecisionsOpen({ fetchImpl });
    assert.equal(r.open, false, name);
  }
});

test('열림 판정 — 제한 시간을 넘기면 닫힘(timeout)', async () => {
  const hang = (url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  assert.deepEqual(await fetchDecisionsOpen({ fetchImpl: hang, timeoutMs: 20 }), { open: false, reason: 'timeout' });
});

test('열림 판정 — 운영 주소와 10초 제한', () => {
  const src = readFileSync(new URL('../pipeline/src/lib/diary-revisit.mjs', import.meta.url), 'utf8');
  assert.match(src, /STATUS_URL = 'https:\/\/www\.prisincera\.com\/api\/diary\/status'/);
  assert.match(src, /STATUS_TIMEOUT_MS = 10_000/);
});

// ─── 2. 공개 status 경로 ───────────────────────────

test('status 경로 — 본문 키는 decisions 하나, no-store, decisionsOpen()과 같은 값', () => {
  const keep = { on: process.env.DIARY_DECISIONS_ENABLED, start: process.env.DIARY_DECISIONS_START };
  const cases = [
    { DIARY_DECISIONS_ENABLED: 'true', DIARY_DECISIONS_START: '2026-12-01' },
    { DIARY_DECISIONS_ENABLED: 'true', DIARY_DECISIONS_START: '2099-01-01' },
    { DIARY_DECISIONS_ENABLED: 'false', DIARY_DECISIONS_START: '2026-12-01' },
    { DIARY_DECISIONS_ENABLED: '', DIARY_DECISIONS_START: '' },
  ];
  try {
    const seen = [];
    for (const c of cases) {
      Object.assign(process.env, c);
      const headers = {}; let body;
      diaryStatus({}, { set: (k, v) => { headers[k] = v; }, json: (b) => { body = b; } });
      assert.equal(headers['Cache-Control'], 'no-store');
      assert.deepEqual(Object.keys(body), ['decisions']);
      assert.equal(body.decisions, decisionsOpen());
      seen.push(body.decisions);
    }
    assert.deepEqual(seen, [true, false, false, false]);
  } finally {
    for (const [k, v] of [['DIARY_DECISIONS_ENABLED', keep.on], ['DIARY_DECISIONS_START', keep.start]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('status 경로 — 로그인 없이 /api 아래 공개, 라우트에 apiLimiter 를 또 걸지 않는다', () => {
  const src = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(src, /app\.get\('\/api\/diary\/status', diaryStatus\);/);
});

// ─── 3. 대상 수집 ───────────────────────────────

/** 가짜 Firestore·Auth — pacenotes/{uid} 프로필과 diary_decisions 만 */
function fakeStore({ users, profiles = {}, decisions }) {
  const updates = [];
  const db = {
    collection: (name) => {
      assert.equal(name, 'pacenotes');
      return {
        doc: (uid) => ({
          get: async () => ({ exists: !!profiles[uid], data: () => profiles[uid] }),
          collection: (sub) => {
            assert.equal(sub, DECISIONS_SUB, '경로는 pacenotes/{uid}/diary_decisions 하나');
            return {
              where: (field, op, val) => ({
                get: async () => ({
                  docs: (decisions[uid] || []).filter((d) => d[field] === val).map((d) => ({
                    id: d.id, data: () => d,
                    ref: { update: async (patch) => { updates.push({ uid, id: d.id, ...patch }); } },
                  })),
                }),
              }),
            };
          },
        }),
      };
    },
  };
  const auth = {
    getUsers: async (ids) => ({ users: users.filter((u) => ids.some((i) => i.email === u.email)) }),
  };
  return { db, auth, updates };
}
const dec = (id, extra = {}) => ({ id, text: `정한 것 ${id}`, reason: '이유', createdDate: '2026-12-17', revisitDate: TODAY, status: 'waiting', crisis: false, snoozedUntil: null, mailedOn: null, ...extra });

test('수집 — 인증된 구독 이메일 계정의 오늘 결정만, 위기·답함·미루기·이미 넣음·다른 날 제외', async () => {
  const s = fakeStore({
    users: [
      { uid: 'A', email: 'a@x.com', emailVerified: true },
      { uid: 'B', email: 'b@x.com', emailVerified: false },          // 미인증 — 제외
      { uid: 'C', email: 'c@x.com', emailVerified: true },
    ],
    profiles: { C: { settings: { noMailRevisit: true } } },          // 메일 끔 — 제외
    decisions: {
      A: [dec('a1'), dec('a2', { crisis: true }), dec('a3', { status: 'answered' }), dec('a4', { snoozedUntil: '2026-12-25' }),
        dec('a5', { mailedOn: TODAY }), dec('a6', { revisitDate: '2026-12-23' })],
      B: [dec('b1')],
      C: [dec('c1')],
    },
  });
  const r = await collectRevisitLines(['A@x.com ', 'b@x.com', 'c@x.com', 'nobody@x.com'], TODAY, { ...s, log: quiet });
  assert.deepEqual([...r.lines.keys()], ['a@x.com']);
  assert.deepEqual(r.lines.get('a@x.com').items.map((x) => x.id), ['a1']);
  assert.equal(r.count, 1);
});

test('수집 — 한 사람 줄 상한, 넘는 수는 more 로만', async () => {
  const many = Array.from({ length: REVISIT_MAX_LINES + 2 }, (_, i) => dec(`m${i}`));
  const s = fakeStore({ users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }], decisions: { A: many } });
  const r = await collectRevisitLines(['a@x.com'], TODAY, { ...s, log: quiet });
  assert.equal(r.lines.get('a@x.com').items.length, REVISIT_MAX_LINES);
  assert.equal(r.lines.get('a@x.com').more, 2);
});

test('수집 — 실패하면 던지지 않고 빈 결과, 로그에 원문·이메일 0', async () => {
  const logs = [];
  const log = { log: (m) => logs.push(m), error: (m) => logs.push(m) };
  const auth = { getUsers: async () => { throw Object.assign(new Error('a@x.com 정한 것 a1'), { code: 'unavailable' }); } };
  const r = await collectRevisitLines(['a@x.com'], TODAY, { db: {}, auth, log });
  assert.equal(r.lines.size, 0);
  assert.ok(logs.every((m) => !/a@x\.com|정한 것|a1/.test(m)), logs.join('\n'));
});

test('isMailable — 빈 문장은 넣지 않는다', () => {
  assert.equal(isMailable(dec('x', { text: '  ' }), TODAY), false);
  assert.equal(isMailable(dec('x'), TODAY), true);
});

// ─── 4. 조립 ─────────────────────────────────

const base = { date: TODAY, articles: [], totalCount: 0, unsubscribeUrl: 'https://www.prisincera.com/api/unsubscribe?u=1' };
const SNAP_INPUT = JSON.parse(readFileSync(new URL('./fixtures/dailyEmailV2_input.json', import.meta.url), 'utf8'));
const SNAP_HTML = readFileSync(new URL('./fixtures/dailyEmailV2_noRevisit.html', import.meta.url), 'utf8');

test('스냅숏 — 줄이 없으면 머지 전(e3756db) 템플릿 HTML 과 바이트 단위로 같다(앱 주소만 /thinkers-diary 로 바꿈, WL:hBOB7D93kV4rYUY1Unv1)', () => {
  assert.equal(renderDailyEmailParts(SNAP_INPUT).html, SNAP_HTML);
  assert.equal(renderDailyEmailParts({ ...SNAP_INPUT, revisit: null }).html, SNAP_HTML);
  assert.equal(renderDailyEmailParts({ ...SNAP_INPUT, revisit: { items: [], more: 0 } }).html, SNAP_HTML);
});

test('자리 — 워드마크 </p> 바로 뒤, 소개글 앞', () => {
  const h = renderDailyEmailParts({ ...SNAP_INPUT, revisit: { items: [{ id: 'x1', text: '결정', createdDate: '2026-12-17' }], more: 0 } }).html;
  const wm = h.indexOf('Diary</span></p>');
  const box = h.indexOf(REVISIT_COPY.head);
  const intro = h.indexOf('오늘의 배움');
  assert.ok(wm > 0 && wm < box && box < intro, `${wm} ${box} ${intro}`);
});

test('문구 — CM 확정본: 머리·머리 아래·결정 줄(“” · M월 D일)·단추·끄는 법', () => {
  const h = renderDailyEmailParts({ ...base, revisit: { items: [{ id: 'x1', text: '주 1회 회고를 금요일로', createdDate: '2026-12-16' }], more: 0 } }).html;
  for (const t of ['다시 볼 날이 온 결정', '지금은 어떤가요?', '“주 1회 회고를 금요일로” <span style="white-space:nowrap;font-size:13px;color:#94A3B8;">— 12월 16일에 정한 것</span>', '다이어리에서 답하기 →', '메일로 묻지 않게 하려면 다이어리 계정 메뉴에서 &quot;메일로 다시 묻지 않기&quot;를 체크해 주세요.']) {
    assert.ok(h.includes(t), t);
  }
  assert.equal((h.match(/지금은 어떤가요\?/g) || []).length, 1, '질문은 한 번만');
});

test('넘침 — 단추 문구에 합친다(“나머지 n개와 함께”), 총수 표현·제외 흔적 0', () => {
  const items = [1, 2, 3].map((i) => ({ id: `x${i}`, text: `결정 ${i}`, createdDate: '2026-12-16' }));
  const h = renderDailyEmailParts({ ...base, revisit: { items, more: 2 } }).html;
  assert.ok(h.includes('나머지 2개와 함께 다이어리에서 답하기 →'));
  assert.ok(!h.includes('다이어리에서 답하기 →</a>') || h.includes('함께 다이어리에서 답하기 →</a>'));
  assert.ok(!/모두|전체|제외|외 \d+개/.test(h.slice(h.indexOf(REVISIT_COPY.head), h.indexOf('오늘의 배움') > 0 ? h.indexOf('오늘의 배움') : undefined)));
});

test('링크 — 단추 하나, /thinkers-diary/today 와 utm 뿐(결정 id·토큰·uid·이메일 0), 제목·미리보기 고정', () => {
  const plain = renderDailyEmailParts(base);
  const p = renderDailyEmailParts({ ...base, revisit: { items: [{ id: 'abcDEF123', text: '주 1회 회고를 금요일로 옮긴다', createdDate: '2026-12-17' }], more: 0 } });
  assert.equal(p.subject, plain.subject);
  assert.equal(p.preheader, plain.preheader);
  assert.ok(!p.html.includes('abcDEF123'));
  const links = [...p.html.matchAll(/href="([^"]*utm_campaign=revisit[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  assert.equal(links.length, 1);
  const u = new URL(links[0]);
  assert.equal(u.origin + u.pathname, 'https://www.prisincera.com/thinkers-diary/today');
  assert.deepEqual([...u.searchParams.keys()].sort(), ['utm_campaign', 'utm_medium', 'utm_source']);
});

test('단추 — 표 칸 단추, 여백은 td 에(12+20+12=44)', () => {
  const h = renderDailyEmailParts({ ...base, revisit: { items: [{ id: 'x', text: 't', createdDate: TODAY }], more: 0 } }).html;
  assert.match(h, /<td style="[^"]*padding:12px 18px;"><a href="[^"]*utm_campaign=revisit[^"]*" target="_blank" style="[^"]*line-height:20px;/);
});

test('말줄임 — 40자(코드포인트, 처리방침 4항), "…" 한 글자, 서로게이트 쌍을 가르지 않는다, 이스케이프', () => {
  assert.equal(REVISIT_TEXT_MAX, 40);
  const emoji = '😀'.repeat(45);
  const c = clipCodePoints(emoji);
  assert.equal(Array.from(c).length, 41);
  assert.ok(c.endsWith('…'));
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(c), '짝 잃은 상위 서로게이트 없음');
  assert.equal(clipCodePoints('가'.repeat(40)), '가'.repeat(40));
  const p = renderDailyEmailParts({ ...base, revisit: { items: [{ id: 'x1', text: '<b>굵게</b>', createdDate: TODAY }], more: 0 } });
  assert.ok(!p.html.includes('<b>굵게</b>'));
  assert.ok(p.html.includes('&lt;b&gt;'));
  assert.match(p.html, /word-break:keep-all;overflow-wrap:anywhere;/);
});

test('이유(reason)는 싣지 않는다', async () => {
  const s = fakeStore({ users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }], decisions: { A: [dec('a1', { reason: '숨은 이유 문장' })] } });
  const r = await collectRevisitLines(['a@x.com'], TODAY, { ...s, log: quiet });
  assert.deepEqual(Object.keys(r.lines.get('a@x.com').items[0]).sort(), ['createdDate', 'id', 'text']);
  const h = renderDailyEmailParts({ ...base, revisit: r.lines.get('a@x.com') }).html;
  assert.ok(!h.includes('숨은 이유 문장'));
});

// ─── 5. 발송(가짜 SMTP) — 수신자 섞임 0, 닫혀도 발송, 기록은 건수만 ───────────

let sent; let logs; let writes;
const real = { collection: db.collection, log: console.log, error: console.error, warn: console.warn };
/* 가짜 발송 — mailer.sendToSubscribers 와 같은 꼴(수신자마다 htmlRenderer(email) 로 따로 조립) */
const send = async (subject, render, subs) => {
  const results = [];
  for (const to of subs) { sent.push({ to, subject, html: render(to) }); results.push({ success: true, to }); }
  return { sent: subs.length, failed: 0, total: subs.length, results };
};
beforeEach(() => {
  sent = []; logs = []; writes = [];
  db.collection = (name) => ({ doc: (id) => ({
    set: async (v) => { writes.push({ name, id, ...v }); },
    update: async (v) => { writes.push({ name, id, ...v }); },
    get: async () => ({ exists: false }),
  }) });
  console.log = (...a) => logs.push(a.join(' ')); console.error = console.log; console.warn = console.log;
});
afterEach(() => {
  db.collection = real.collection;
  console.log = real.log; console.error = real.error; console.warn = real.warn;
});

const SUBS = ['a@x.com', 'b@x.com', 'c@x.com'];
const article = { id: 's1', title: 'Signal', category: 'ai', totalScore: 20, link: 'https://example.com/a', isDmPick: true };

test('발송 — 열림 판정이 닫힘(revisit 없음)이어도 수신자 전원에게 나가고 줄은 0', async () => {
  const r = await dispatchDailyEmail(TODAY, [article], SUBS, null, null, null, { send });
  assert.equal(r.sent, 3);
  assert.deepEqual(sent.map((o) => o.to), SUBS);
  assert.ok(sent.every((o) => !o.html.includes(REVISIT_COPY.head)));
  const done = writes.find((w) => w.name === 'email_logs' && w.status === 'completed');
  assert.equal(done.revisitLineCount, 0);
});

test('발송 — 수신자 3명(줄 있음·없음·다른 사람 줄)에서 각 HTML 에 자기 줄만, 기록은 건수만, mailedOn 은 보낸 사람만', async () => {
  const s = fakeStore({
    users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }, { uid: 'C', email: 'c@x.com', emailVerified: true }],
    decisions: { A: [dec('aaa111', { text: 'A의 결정 문장' })], C: [dec('ccc333', { text: 'C의 결정 문장' })] },
  });
  const revisit = await collectRevisitLines(SUBS, TODAY, { ...s, log: quiet });
  const r = await dispatchDailyEmail(TODAY, [article], SUBS, null, null, revisit, { send });
  assert.equal(r.sent, 3);
  const html = Object.fromEntries(sent.map((o) => [o.to, o.html]));
  assert.ok(html['a@x.com'].includes('A의 결정 문장') && !html['a@x.com'].includes('C의 결정 문장'));
  assert.ok(!html['b@x.com'].includes(REVISIT_COPY.head) && !/결정 문장/.test(html['b@x.com']));
  assert.ok(html['c@x.com'].includes('C의 결정 문장') && !html['c@x.com'].includes('A의 결정 문장'));
  assert.ok(sent.every((o) => !/aaa111|ccc333/.test(o.html)), '메일에 결정 id 0');
  const subjects = new Set(sent.map((o) => o.subject));
  assert.equal(subjects.size, 1, '제목은 수신자와 관계없이 같다');
  // 기록: 건수만
  const done = writes.find((w) => w.name === 'email_logs' && w.status === 'completed');
  assert.equal(done.revisitLineCount, 2);
  const flat = JSON.stringify(writes) + logs.join('\n');
  assert.ok(!/aaa111|ccc333|결정 문장/.test(flat), '기록·로그에 결정 문장·id 0');
  assert.deepEqual(s.updates.map((u) => [u.uid, u.id, u.mailedOn]).sort(), [['A', 'aaa111', TODAY], ['C', 'ccc333', TODAY]]);
});

test('재실행 — mailedOn 이 오늘인 결정은 다시 넣지 않는다', async () => {
  const s = fakeStore({ users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }], decisions: { A: [dec('aaa111')] } });
  const first = await collectRevisitLines(['a@x.com'], TODAY, { ...s, log: quiet });
  await markMailed(first.refs, [{ to: 'a@x.com', success: true }], TODAY, { log: quiet });
  s.updates.forEach((u) => { const d = (u.uid === 'A') && dec('aaa111'); if (d) Object.assign(d, u); });
  const again = fakeStore({ users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }], decisions: { A: [dec('aaa111', { mailedOn: TODAY })] } });
  const second = await collectRevisitLines(['a@x.com'], TODAY, { ...again, log: quiet });
  assert.equal(second.lines.size, 0);
});

test('markMailed — 발송 실패한 수신자는 적지 않는다', async () => {
  const s = fakeStore({ users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }], decisions: { A: [dec('aaa111')] } });
  const r = await collectRevisitLines(['a@x.com'], TODAY, { ...s, log: quiet });
  assert.equal(await markMailed(r.refs, [{ to: 'a@x.com', success: false }], TODAY, { log: quiet }), 0);
  assert.equal(s.updates.length, 0);
});

test('v1 폴백 메일에는 줄을 넣지 않는다(revisitSupported=false)', () => {
  const prepared = prepareDailyEmail(buildDailyEmailParams({ date: TODAY, articles: [article] }), { renderV2: () => { throw new Error('x'); }, log: quiet });
  assert.equal(prepared.version, 'v1');
  assert.equal(prepared.revisitSupported, false);
});

test('composer — 열림 판정을 읽고, 열렸을 때만 모아서 발송에 넘긴다', () => {
  const src = readFileSync(new URL('../pipeline/src/composer.mjs', import.meta.url), 'utf8');
  assert.match(src, /const gate = await fetchDecisionsOpen\(\);/);
  assert.match(src, /gate\.open \? await collectRevisitLines\(/);
  assert.match(src, /dispatchDailyEmail\(todayStr, finalArticles, subscribers, studyData, trackFeed, revisit\)/);
});

// ─── 6. 위기 결정(ISO 12/17 (a)~(d)) ─────────────────

test('위기 (a)(c) — 위기 결정만 있는 사람: 메일은 나가고 상자만 없다, HTML·텍스트판에 결정 글 0, 제외 흔적 0', async () => {
  const s = fakeStore({
    users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }],
    decisions: { A: [dec('k1', { crisis: true, text: '위기 문장 하나' }), dec('k2', { crisis: true, text: '위기 문장 둘' })] },
  });
  const revisit = await collectRevisitLines(['a@x.com'], TODAY, { ...s, log: quiet });
  assert.equal(revisit.lines.size, 0);
  const r = await dispatchDailyEmail(TODAY, [article], ['a@x.com'], null, null, revisit, { send });
  assert.equal(r.sent, 1);
  const o = sent[0];
  assert.ok(!o.html.includes(REVISIT_COPY.head));
  assert.ok(!/위기 문장|k1|k2|제외|건 뺌/.test(o.html));
  assert.equal(o.text, undefined, '발송은 HTML 한 벌');
  const mailerSrc = readFileSync(new URL('../pipeline/src/lib/mailer.mjs', import.meta.url), 'utf8');
  assert.ok(!/\btext\s*:/.test(mailerSrc.slice(mailerSrc.indexOf('const mailOptions'), mailerSrc.indexOf('for (let attempt'))), '텍스트판을 따로 만들지 않는다 — 만들게 되면 이 시험을 텍스트판 검사로 바꾼다');
  assert.ok(!/위기 문장/.test(JSON.stringify(writes) + logs.join('\n')));
});

test('위기 (a) — 섞여 있으면 위기 아닌 것만, 넘침 n 에 위기 건을 세지 않는다', async () => {
  const s = fakeStore({
    users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }],
    decisions: { A: [dec('n1'), dec('n2'), dec('n3'), dec('n4'), dec('k1', { crisis: true, text: '위기 문장' }), dec('k2', { crisis: true, text: '위기 문장2' })] },
  });
  const r = await collectRevisitLines(['a@x.com'], TODAY, { ...s, log: quiet });
  const v = r.lines.get('a@x.com');
  assert.equal(v.items.length, 3);
  assert.equal(v.more, 1, '위기 2건을 빼고 4건 중 3건을 넘은 수');
  const h = renderDailyEmailParts({ ...base, revisit: v }).html;
  assert.ok(h.includes('나머지 1개와 함께'));
  assert.ok(!/위기 문장/.test(h));
});

test('위기 (b) — 위기 결정은 메일 때문에 상태가 바뀌지 않는다(mailedOn 0, 그 밖의 필드 0)', async () => {
  const s = fakeStore({
    users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }],
    decisions: { A: [dec('n1'), dec('k1', { crisis: true })] },
  });
  const revisit = await collectRevisitLines(['a@x.com'], TODAY, { ...s, log: quiet });
  await dispatchDailyEmail(TODAY, [article], ['a@x.com'], null, null, revisit, { send });
  assert.deepEqual(s.updates.map((u) => u.id), ['n1']);
  assert.deepEqual(Object.keys(s.updates[0]).sort(), ['id', 'mailedOn', 'uid']);
});

test('위기 (d) — 사람별 위기 건수를 기록·로그에 남기지 않는다', async () => {
  const s = fakeStore({ users: [{ uid: 'A', email: 'a@x.com', emailVerified: true }], decisions: { A: [dec('k1', { crisis: true })] } });
  const seen = [];
  await collectRevisitLines(['a@x.com'], TODAY, { ...s, log: { log: (m) => seen.push(m), error: (m) => seen.push(m) } });
  assert.ok(seen.every((m) => !/위기|crisis/i.test(m)), seen.join('\n'));
  const src = readFileSync(new URL('../pipeline/src/lib/diary-revisit.mjs', import.meta.url), 'utf8');
  assert.ok(!/crisisCount|crisis\w*Count|위기 \$\{/.test(src));
});

test('디자이너 실측 1차 — 날짜 꼬리 nowrap·13 MU, 끄는 법 안내 줄 MU(대비 4.5 이상)', () => {
  const html = renderDailyEmailParts({ ...SNAP_INPUT, revisit: { items: [{ id: 'a', text: '주 1회 회고', createdDate: '2026-12-03' }], more: 0 } }).html;
  assert.match(html, /“주 1회 회고” <span style="white-space:nowrap;font-size:13px;color:#94A3B8;">— 12월 3일에 정한 것<\/span>/);
  const box = html.slice(html.indexOf('다시 볼 날이 온 결정'));
  const off = box.slice(0, box.indexOf('메일로 묻지 않게 하려면'));
  assert.match(off, /color:#94A3B8;word-break:keep-all;">$/);
});
