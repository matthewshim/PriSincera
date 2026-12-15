// 대시보드 맨 위 7칸·탭 표시·?view= (WL:5IUR7TskuBK03nnFDefT)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, readView, withView, mailTile, aiTile, trialTile, strip, tabBadge } from '../src/components/admin/dashboard/dashboardModel.mjs';

const NOW = Date.parse('2026-12-15T13:00:00+09:00');
const T = '2026-12-15';
const iso = (hm, d = T) => new Date(`${d}T${hm}:00+09:00`).toISOString();
const log = (date, total, ok) => ({ date, totalRecipients: total, successCount: ok });
const cells = (last) => [{ date: '2026-12-14', status: 'success', runs: 1 }, { date: T, ...last }];
const good = {
  got: { work: true, waymark: true, jobs: true, mail: true, ai: true, trial: true, tokens: true, firestore: true, series: true, bl: true, pv: true, study: true, pipeline: true, relearn: true },
  counts: { overdue: 0, overdueSince: '', qa: 0 }, waymarkPending: 0, isSuper: true,
  jobs: [{ job: 'composer', cells: cells({ status: 'success', runs: 1 }) }],
  logs: [log('2026-12-14', 10, 10)], providers: [], trial: { nearCap: 0, exhausted: 0 }, now: NOW,
};
const pick = (o, k) => { const t = strip({ ...good, ...o }).find((x) => x.k === k); return [t.tone, t.n, t.text]; };

test('?view= — 네 값 하나만 받고, 나머지는 모두 작업 탭', () => {
  for (const { k } of TABS) assert.equal(readView(`?view=${k}`), k);
  for (const bad of ['', '?', '?view=', '?view=OPS', '?view=ops%20', '?view=admins', '?view=waymark', '?view=ops&view=ops', '?view=ops&view=use', '?view[]=ops', '?view=<script>', '?view=__proto__', '?view=constructor', '?View=ops', undefined, null]) assert.equal(readView(bad), 'work', String(bad));
  assert.equal(readView('?a=1&view=use&b=2'), 'use');
});

test('주소에는 정해 둔 이름만 적는다 — 이상한 값이 있던 주소도 바로잡히고 다른 값은 그대로', () => {
  assert.equal(withView('https://x.test/admin?view=evil&view=ops&internal=1#a', 'content'), '/admin?internal=1&view=content#a');
  assert.equal(withView('https://x.test/admin', '"><img>'), '/admin?view=work');
});

test('메일 — 7일 안은 빨강, 그보다 오래되면 회색, 없으면 초록', () => {
  assert.deepEqual(mailTile([log('2026-12-10', 10, 9), log('2026-12-15', 10, 10)], T), { tone: 'bad', n: 1, text: '최근 7일, 12/10에 1통', short: '12/10에 1통' });
  assert.equal(mailTile([log('2026-12-09', 10, 8)], T).tone, 'bad');   // 오늘까지 7일의 첫날
  assert.deepEqual(mailTile([log('2026-12-08', 10, 8)], T), { tone: 'none', n: 2, text: '7일보다 오래된 실패', short: '오래된 실패' });
  assert.equal(mailTile([log('2026-12-08', 10, 8), log('2026-12-12', 10, 9), log('2026-12-14', 10, 7)], T).n, 4);   // 7일 안의 것만
  assert.equal(mailTile([], T).tone, 'ok');
});

test('AI — 오늘의 복구되지 않은 실패만 주황. 사유가 비어도 실패는 실패', () => {
  const p = (o) => ({ provider: 'gemini', lastFailReason: '오류 503', lastFailures: 3, lastFailAt: iso('11:20'), lastAt: iso('11:19'), ...o });
  assert.deepEqual(aiTile([p()], NOW), { tone: 'warn', n: 3, text: '오늘, 복구 안 됨', short: '복구 안 됨' });
  assert.equal(aiTile([p({ lastFailReason: null })], NOW).tone, 'warn');
  assert.equal(aiTile([p({ lastAt: iso('11:21') })], NOW).tone, 'ok');
  assert.equal(aiTile([p({ lastFailAt: iso('23:50', '2026-12-14'), lastAt: iso('23:49', '2026-12-14') })], NOW).tone, 'ok');
  assert.equal(aiTile([p({ lastFailAt: iso('00:05'), lastAt: iso('00:04') })], NOW).tone, 'warn');   // UTC 로는 어제
  assert.equal(aiTile([], NOW).tone, 'ok');
});

test('체험 한도 — 곧 다 쓸 사람과 다 쓴 사람을 더한다', () => {
  assert.deepEqual(trialTile({ nearCap: 1, exhausted: 2 }), { tone: 'warn', n: 3, text: '곧 다 쓸 사람 1명, 다 쓴 사람 2명', short: '다 씀 2명' });
  assert.equal(trialTile({ nearCap: 0, exhausted: 0 }).tone, 'ok');
});

test('할 일은 회색, 날짜 지난 일은 주황, 0 은 초록', () => {
  assert.deepEqual(pick({ counts: { overdue: 2, overdueSince: '2026-12-13', qa: 1 } }, 'overdue'), ['warn', 2, '가장 오래된 날 12/13']);
  assert.deepEqual(pick({ counts: { overdue: 0, qa: 1 } }, 'qa'), ['none', 1, '직접 볼 화면 1개']);
  assert.deepEqual(pick({ waymarkPending: 2 }, 'waymark'), ['none', 2, '기다리는 사람 2명']);
  for (const t of strip(good)) assert.deepEqual([t.k, t.tone, t.n], [t.k, 'ok', 0]);
});

test('불러오지 못하면 어느 칸이든 회색 "–" 감 — 0 이 아니다. 불러오는 중과도 다르다', () => {
  const lost = strip({ now: NOW, isSuper: true, got: Object.fromEntries(Object.keys(good.got).map((k) => [k, false])) });
  assert.equal(lost.length, 7);
  for (const t of lost) { assert.equal(t.n, null, t.k); assert.equal(t.tone, 'none'); assert.equal(t.text, '불러오지 못함'); }
  for (const t of strip({ now: NOW, isSuper: true, got: {} })) { assert.equal(t.n, null); assert.equal(t.text, '불러오는 중'); }
});

test('권한 — 슈퍼 관리자가 아니면 승인 칸이 아예 없다', () => {
  const keys = strip({ ...good, isSuper: false, waymarkPending: 5 }).map((t) => t.k);
  assert.deepEqual(keys, ['overdue', 'qa', 'jobs', 'mail', 'ai', 'trial']);
});

test('탭 표시 — × 가 먼저, 할 일과 메일 실패는 탭에 붙지 않는다', () => {
  const b = (view, o = {}) => { const s = { ...good, ...o, got: { ...good.got, ...o.got } }; return tabBadge(view, strip(s), s.got); };
  for (const { k } of TABS) assert.equal(b(k), null, k);
  const jobs = (last) => [{ job: 'composer', cells: cells(last) }];
  assert.deepEqual(b('ops', { jobs: jobs({ status: 'failed', runs: 1, failures: 1 }), trial: { nearCap: 1 } }), { tone: 'bad', say: '실패: 자동화' });
  assert.deepEqual(b('ops', { jobs: jobs({ status: 'none' }) }), { tone: 'warn', say: '주의: 자동화' });
  assert.equal(b('ops', { jobs: jobs({ status: 'none' }), now: Date.parse(`${T}T07:00:00+09:00`) }), null);   // 실행 전은 표시 없음
  assert.equal(b('work', { counts: { overdue: 0, qa: 3 }, waymarkPending: 2, logs: [log(T, 5, 1)] }), null);
  assert.deepEqual(b('work', { counts: { overdue: 1, overdueSince: T, qa: 0 }, got: { tokens: false } }), { tone: 'warn', say: '주의: 날짜 지난 일. 불러오지 못함: 담당별 토큰 사용량' });
  assert.deepEqual(b('content', { got: { bl: false, pv: false } }), { tone: 'warn', say: '불러오지 못함: 콘텐츠 조회' });
  assert.deepEqual(b('content', { got: { blMeta: false } }), { tone: 'warn', say: '불러오지 못함: 글 목록' });
  assert.deepEqual(b('use', { got: { relearn: false } }), { tone: 'warn', say: '불러오지 못함: ReLearn 활동' });
  assert.equal(b('work', { got: { tokens: undefined } }), null);   // 권한이 없어 부르지 않은 조회는 실패가 아니다
});
