/* 「ReLearn이 쓰이고 있나」(2026-12-08) — GA4 응답 파싱 · % 미표시 · 퍼널 문구 · 구독 순증감
   GA4 픽스처는 runReport 공식 응답 모양을 따른다: dimensionHeaders/metricHeaders,
   rows[].dimensionValues/metricValues 의 **문자열** 값, rowCount, metadata.timeZone.
   값이 없으면 rows·rowCount 가 아예 빠진다(실측: sessionSource 'mail' 행 0건 응답). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRelearnRequests, parseRelearnReports, reportRows, subscriberSummary } from '../pipeline/src/lib/ga4-relearn.mjs';
import { sliceActivity, funnelNote, subscriberNetLabel, lastSendView, pctAllowed, STAGES } from '../src/components/admin/relearnModel.mjs';

const META = { currencyCode: 'KRW', timeZone: 'Etc/GMT-9' };
const rep = (dims, mets, rows) => ({
  dimensionHeaders: dims.map((name) => ({ name })),
  metricHeaders: mets.map((name) => ({ name, type: 'TYPE_INTEGER' })),
  ...(rows.length ? { rows: rows.map(([dv, mv]) => ({ dimensionValues: dv.map((value) => ({ value })), metricValues: mv.map((value) => ({ value: String(value) })) })), rowCount: rows.length } : {}),
  metadata: META, kind: 'analyticsData#runReport',
});
const DATES = ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'];
const FIX = {
  daily: rep(['date'], ['totalUsers'], [[['20261206'], [2]], [['20261208'], [3]]]),
  dailyStages: rep(['date', 'eventName'], ['totalUsers'], [
    [['20261206', 'relearn_learn_view'], [2]], [['20261208', 'relearn_learn_view'], [3]],
    [['20261208', 'relearn_orbit_add'], [2]], [['20261208', 'relearn_complete_toggle'], [1]],
    [['20261208', 'relearn_reflect_save'], [1]],
  ]),
  /* dateRanges 가 여럿이면 GA4 가 dateRange 차원을 붙인다 — 값은 요청의 range name */
  periodActive: rep(['dateRange'], ['totalUsers'], [[['d14'], [5]], [['d30'], [7]], [['p14'], [2]]]),
  periodStages: rep(['eventName', 'dateRange'], ['totalUsers'], [
    [['relearn_learn_view', 'd14'], [4]], [['relearn_orbit_add', 'd14'], [2]], [['relearn_complete_toggle', 'd14'], [1]], [['relearn_reflect_save', 'd14'], [1]],
    [['relearn_learn_view', 'd30'], [6]], [['relearn_orbit_add', 'd30'], [3]], [['relearn_complete_toggle', 'd30'], [1]], [['relearn_reflect_save', 'd30'], [1]],
  ]),
  returning: rep(['newVsReturning'], ['totalUsers'], [[['new'], [3]], [['returning'], [2]]]),
  mail: rep(['date'], ['sessions'], []),   // 빈 응답 — rows·rowCount 없음
};

test('파싱 — 빈 날은 0, 문자열 지표는 숫자, 기간은 range name 으로, 빈 메일 응답은 0', () => {
  const p = parseRelearnReports(FIX, DATES);
  assert.deepEqual(p.daily.map((d) => d.active), [0, 2, 0, 3]);
  assert.deepEqual(p.daily[3], { date: '2026-12-08', active: 3, view: 3, add: 2, done: 1, ref: 1, mail: 0 });
  assert.deepEqual(p.periods[14], { active: 5, view: 4, add: 2, done: 1, ref: 1 });
  assert.deepEqual(p.periods[30], { active: 7, view: 6, add: 3, done: 1, ref: 1 });
  assert.equal(p.periods.prev14, 2);
  assert.equal(p.periods.prev30, 0);   // 행이 없으면 0 — '데이터 없음'과 구별하지 않는다(GA4 가 0 행을 안 준다)
  assert.equal(p.returning7, 2);
  assert.deepEqual(reportRows(FIX.mail), []);
});

test('질의 — 기간 칸은 따로 센다(14·30·직전14·직전30), 일별은 30일, 메일은 daily_mail', () => {
  const r = buildRelearnRequests(30);
  assert.deepEqual(r.daily.dateRanges, [{ startDate: '29daysAgo', endDate: 'today' }]);
  assert.deepEqual(r.periodActive.dateRanges.map((d) => [d.name, d.startDate, d.endDate]),
    [['d14', '13daysAgo', 'today'], ['d30', '29daysAgo', 'today'], ['p14', '27daysAgo', '14daysAgo'], ['p30', '59daysAgo', '30daysAgo']]);
  assert.equal(r.mail.dimensionFilter.filter.stringFilter.value, 'daily_mail');
  assert.equal(r.returning.dimensions[0].name, 'newVsReturning');
  assert.deepEqual(r.dailyStages.dimensionFilter.filter.inListFilter.values,
    ['relearn_learn_view', 'relearn_orbit_add', 'relearn_complete_toggle', 'relearn_reflect_save']);
});

test('20명 미만은 % 미표시 — 문구 어디에도 % 가 없다', () => {
  const v = sliceActivity({ ok: true, ...parseRelearnReports(FIX, DATES) }, 14);
  assert.equal(v.active, 5);
  assert.equal(pctAllowed(v.active), false);
  assert.equal(pctAllowed(19), false);
  assert.equal(pctAllowed(20), true);
  const notes = v.stages.slice(0, -1).map((s, i) => funnelNote(s.v, v.stages[i + 1].v));
  assert.ok(notes.every((t) => t === null || !t.includes('%')), notes.join(' / '));
  /* 화면 컴포넌트도 % 를 만들지 않는다 — 각주의 "% 미표시" 한 곳만 */
  const jsx = readFileSync(new URL('../src/components/admin/RelearnActivity.jsx', import.meta.url), 'utf8');
  const body = jsx.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  /* 나머지 연산자(' % ')와 막대 폭(SVG width %)은 표기가 아니다 */
  assert.deepEqual(body.match(/[^\n]*%[^\n]*/g).filter((l) => !/ % \w|\* 100}%`|100%"|% 미표시/.test(l)), []);
});

test('퍼널 문구 — 멈춘 사람 / 모두 다음 단계로 / 0명 단계는 문구 없음 / 다음이 더 많아도 음수 없음', () => {
  assert.equal(funnelNote(4, 2), '다음 단계로 2명, 2명은 여기서 멈춤');
  assert.equal(funnelNote(1, 1), '모두 다음 단계로');
  assert.equal(funnelNote(1, 3), '모두 다음 단계로');
  assert.equal(funnelNote(0, 0), null);
  assert.deepEqual(STAGES.map(([, l]) => l), ['학습 보기', '궤도에 담기', '완료 체크', '회고 저장']);
});

test('구독 순증감 — KST 날짜로 자르고, 해지·재구독을 센다', () => {
  const dates = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 10, 9 + i)).toISOString().slice(0, 10)); // 11-09 ~ 12-08
  const subs = [
    { status: 'active', subscribedAt: '2026-12-07T01:00:00.000Z' },               // 14일 안
    { status: 'active', subscribedAt: '2026-11-24T15:30:00.000Z' },               // UTC 11-24 = KST 11-25 → 14일 안(첫날)
    { status: 'active', subscribedAt: '2026-11-24T14:59:00.000Z' },               // KST 11-24 23:59 → 14일 밖, 30일 안
    { status: 'unsubscribed', subscribedAt: '2026-10-01T00:00:00.000Z', unsubscribedAt: '2026-12-01T00:00:00.000Z' },
    { status: 'active', subscribedAt: '2026-01-01T00:00:00.000Z', unsubscribedAt: null },
  ];
  const s = subscriberSummary(subs, dates);
  assert.equal(s.active, 4);
  assert.deepEqual(s.windows[14], { joined: 2, left: 1 });
  assert.deepEqual(s.windows[30], { joined: 3, left: 1 });
  assert.equal(subscriberNetLabel(s.windows[14], 14), '14일 순증감 +1 (가입 2 · 해지 1)');
  assert.equal(subscriberNetLabel({ joined: 0, left: 2 }, 30), '30일 순증감 −2 (가입 0 · 해지 2)');
  assert.equal(subscriberNetLabel({ joined: 1, left: 1 }, 14), '14일 순증감 ±0 (가입 1 · 해지 1)');
});

test('어제 발송 칸 — 어제/오늘/그 전, 실패 수', () => {
  assert.deepEqual(lastSendView({ date: '2026-12-07', totalRecipients: 142, successCount: 142 }, '2026-12-08'), { label: '어제 발송', total: 142, ok: 142, failed: 0 });
  assert.equal(lastSendView({ date: '2026-12-08', totalRecipients: 3, successCount: 3 }, '2026-12-08').label, '오늘 발송');
  assert.deepEqual(lastSendView({ date: '2026-12-04', totalRecipients: 10, successCount: 8 }, '2026-12-08'), { label: '최근 발송 (12-04)', total: 10, ok: 8, failed: 2 });
  assert.equal(lastSendView(undefined, '2026-12-08'), null);
});

test('GA4 실패 — 보기는 null(패널이 경고로 바꾼다), 대시보드는 allSettled 에 편입', () => {
  assert.equal(sliceActivity({ ok: false, error: 'PERMISSION_DENIED' }, 14), null);
  const dash = readFileSync(new URL('../src/pages/AdminDashboard.jsx', import.meta.url), 'utf8');
  assert.match(dash, /Promise\.allSettled\(\[[^\]]*fetchApi\('\/relearn\/activity\?days=30'\)/);
  assert.doesNotMatch(dash, /<LineChart/);
  const api = readFileSync(new URL('../admin-api.mjs', import.meta.url), 'utf8');
  assert.match(api, /router\.get\('\/relearn\/activity'/);
  /* 요청 라우터는 requireAdmin 을 모든 경로 앞에 건다 — 새 경로도 그 뒤에 있어야 한다 */
  assert.ok(api.indexOf('router.use(requireAdmin)') < api.indexOf("router.get('/relearn/activity'"));
});
