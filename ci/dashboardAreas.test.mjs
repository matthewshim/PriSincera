// 대시보드 영역의 재료와 차트 좌표 — 실패를 0 으로 바꾸지 않는다, 막대와 표가 같은 값 (WL:5IUR7TskuBK03nnFDefT)
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { contentView, productRows, aiView } from '../src/components/admin/dashboard/areasModel.mjs';
import { DIARY_NAME } from '../src/data/diaryBrand.mjs';
import { countScale, dayLabels, dayTotals, columnGeometry, rowParts, trendGeometry } from '../src/components/admin/dashboard/chartModel.mjs';
import { layoutOf } from '../src/components/admin/dashboard/dashboardModel.mjs';

const NOW = Date.parse('2026-12-15T13:00:00+09:00');
const day = (back) => new Date(Date.parse('2026-12-15T00:00:00Z') - back * 86400e3).toISOString().slice(0, 10);
const D30 = Array.from({ length: 30 }, (_, i) => day(29 - i)), D14 = D30.slice(16);
const st = (f, total) => ({ total, daily: 0, series: D30.map((date, i) => ({ date, v: f(i) })) });
const meta = { pv: [{ slug: 'p1', title: '글 하나', date: day(3) }, { slug: 'p2', title: { ko: '글 둘' }, date: day(40) }], bl: [{ slug: 'b1', title: { ko: '기록 하나' }, date: day(3) }] };
const stats = { pv: { p1: st(() => 1, 50), p2: st((i) => (i < 16 ? 2 : 0), 90) }, bl: { b1: st(() => 3, 120), gone: st(() => 0, 7) } };

test('콘텐츠 — 합계·앞선 14일·30일·새 글·글 순서', () => {
  const v = contentView({ meta, stats, ok: { pv: true, bl: true, blMeta: true } });
  assert.deepEqual(v.dates, D14);
  assert.equal(v.sum14, 14 * 4); assert.equal(v.avg, 4);
  assert.equal(v.prev14, 14 * 6); assert.equal(v.sum30, 14 * 4 + 16 * 6);
  assert.deepEqual(v.series.map((s) => [s.k, s.values[0]]), [['pv', 1], ['bl', 3]]);
  assert.equal(v.fresh[D14.indexOf(day(3))], 2); assert.equal(v.fresh.reduce((a, b) => a + b), 2);
  assert.equal(v.cut, D14.indexOf('2026-12-08'));
  assert.deepEqual(v.top.map((a) => [a.slug, a.today, a.n, a.total]), [['b1', 3, 42, 120], ['p1', 1, 14, 50], ['p2', 0, 0, 90], ['gone', 0, 0, 7]]);
});

test('콘텐츠 — 한 곳이 실패하면 그 줄은 비고(0 아님) 무엇이 빠졌는지 안다, 둘 다 없으면 null', () => {
  const v = contentView({ meta, stats: { ...stats, bl: {} }, ok: { pv: true, bl: false } });
  assert.deepEqual([v.both, v.missing], [false, ["Builder's Log"]]);
  assert.ok(v.series.find((s) => s.k === 'bl').values.every((x) => x === null));
  assert.equal(v.sum14, 14);
  assert.ok(v.top.every((a) => a.sec === 'pv'));
  assert.equal(contentView({ meta, stats: { pv: {}, bl: {} }, ok: { pv: false, bl: false } }), null);
  assert.equal(contentView({ meta, stats: { pv: {}, bl: {} }, ok: { pv: true, bl: true } }), null);
});

test('콘텐츠 — 글 목록만 실패하면 새 글 수는 0 이나 일부가 아니라 비고, 조회 수는 그대로', () => {
  const full = contentView({ meta, stats, ok: { pv: true, bl: true, blMeta: true } });
  for (const blMeta of [false, undefined]) {
    const v = contentView({ meta: { ...meta, bl: [] }, stats, ok: { pv: true, bl: true, blMeta } });
    assert.ok(v.fresh.every((x) => x === null), String(blMeta));
    assert.equal(v.noList, blMeta === false);   // 불러오는 중에는 실패라고 적지 않는다
    assert.deepEqual([v.both, v.sum14, v.series], [true, full.sum14, full.series]);
  }
  assert.equal(full.noList, false);
});

test('제품 — 불러오지 못한 값은 –, 승인 수는 슈퍼 관리자에게만', () => {
  const base = { study: { totalContent: 1260, totalLearners: 0 }, pipeline: { collector: { status: 'success' } }, meta, stats, ok: { pv: true, bl: true, blMeta: true }, approved: 9, trialUsers: 6, isSuper: true };
  const rows = Object.fromEntries(productRows(base).map((r) => [r.name, [r.size, r.use]]));
  assert.deepEqual(rows[DIARY_NAME], ['콘텐츠 1,260개 · 오늘 수집됨', '학습자 0명']);
  assert.deepEqual(rows["Builder's Log"], ['글 1편', '조회 127회']);
  assert.deepEqual(rows.Waymark, ['승인 9명', '체험 6명']);
  const lost = productRows({ ...base, study: { totalContent: null, totalLearners: null, unavailable: true }, pipeline: { unavailable: true, collector: { status: 'unknown' } }, ok: { pv: false, bl: false, blMeta: false }, approved: null, trialUsers: undefined });
  assert.deepEqual(lost.map((r) => [r.size, r.use]), [['콘텐츠 – · 수집 상태 –', '학습자 –'], ['글 –', '조회 –'], ['글 2편', '조회 –'], ['승인 –', '체험 –'], ['소개 페이지 3개', '따로 세지 않음']]);
  assert.doesNotMatch(JSON.stringify(productRows({ ...base, isSuper: false })), /승인|9명/);
});

const usage = (o = {}) => ({
  days: D14, providers: [
    { provider: 'gemini', label: 'Gemini (긴 이름)', limit: 1500, cells: D14.map((date, i) => ({ date, calls: 100 + i, failures: i === 13 ? 3 : 0 })), byCaller: { pipeline: 300, 'admin-translate': 20, 'secret-code-name': 5 }, lastFailAt: '2026-12-15T02:20:00Z', lastAt: '2026-12-15T02:19:00Z', lastFailReason: '오류 503', ...o },
    { provider: 'groq', label: 'Groq', limit: null, cells: D14.slice(1).map((date) => ({ date, calls: 7, failures: 0 })), byCaller: { 'waymark-companion': 75 } },
  ], trial: { cap: 20 }, firestore: { unavailable: true },
});

test('AI — 날짜별 호출과 실패, 부르는 곳은 우리말, 모르는 코드 이름은 내보내지 않는다', () => {
  const v = aiView(usage(), NOW);
  assert.deepEqual(v.series.map((s) => [s.label, s.values[0], s.values[13]]), [['Gemini', 100, 113], ['Groq', 0, 7]]);
  assert.equal(v.failures[13], 3);
  assert.deepEqual(v.callers, [{ label: '메일·학습 글 자동 작업', n: 300 }, { label: 'Waymark 체험', n: 75 }, { label: '어드민 번역', n: 20 }, { label: '그 밖의 작업', n: 5 }]);
  assert.equal(v.callerTotal, 400);
  assert.deepEqual(v.meters, [{ label: 'Gemini', used: 113, limit: 1500 }, { label: 'Groq', used: 7, limit: null }]);
  assert.equal(v.firestore, null);
  assert.doesNotMatch(JSON.stringify(v), /secret-code-name/);
});

test('AI — 마지막 실패의 복구 여부, 실패 응답은 null', () => {
  assert.match(aiView(usage(), NOW).last.text, /^마지막 실패는 .+\(오류 503\)이며 아직 복구되지 않았습니다\.$/);
  const back = aiView(usage({ lastAt: '2026-12-15T02:21:00Z' }), NOW).last;
  assert.equal(back.recovered, true); assert.match(back.text, /다시 시도해 복구됐습니다/);
  assert.equal(aiView(usage({ lastFailAt: null }), NOW).last, null);
  assert.equal(aiView({ unavailable: true, providers: [], days: D14 }, NOW), null); assert.equal(aiView(null, NOW), null);
});

const series = [{ k: 'a', values: [3, 0, null, 2] }, { k: 'b', values: [1, 4, null, 0] }];

test('막대 — 합계는 표의 값과 같고, 값이 없는 날은 0 이 아니라 null', () => {
  assert.deepEqual(dayTotals(series, 4), [4, 4, null, 2]);
  for (const width of [390, 700]) {
    const g = columnGeometry({ series, n: 4, width, lab: 78, height: 166, scale: countScale(4) });
    assert.deepEqual(g.cols.map((c) => c.parts.map((p) => p.k)), [['a', 'b'], ['b'], [], ['a']]);
    assert.equal(g.cols[3].x0 + g.colw, width);   // 막대 칸의 끝 = 표의 끝
    assert.doesNotMatch(JSON.stringify(g), /NaN|null/);
  }
  const zero = columnGeometry({ series: [{ k: 'a', values: [0] }], n: 1, width: 300, lab: 78, height: 100, scale: countScale(0) });
  assert.deepEqual(zero.cols[0].parts, []); assert.doesNotMatch(JSON.stringify(zero), /NaN|null/);
});

test('누운 막대 — 가장 긴 날이 칸을 넘지 않고 작은 값도 보인다', () => {
  const p = rowParts(series, 0, 4, 100);
  assert.deepEqual(p.map((x) => x.k), ['a', 'b']);
  assert.ok(p.at(-1).x + p.at(-1).w <= 100.001);
  assert.equal(rowParts([{ k: 'a', values: [1] }], 0, 5000, 100)[0].w, 2);
  assert.deepEqual(rowParts(series, 2, 4, 100), []);
});

test('눈금은 정수, 좁으면 날짜는 첫 날과 달이 바뀌는 날만 길게', () => {
  for (const m of [0, 1, 3, 4, 7, 19, 41, 380]) assert.ok(countScale(m).ticks.every(Number.isInteger) && countScale(m).top >= m, String(m));
  assert.deepEqual(dayLabels(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'], 28), ['11/29', '30', '12/1', '2']);
  assert.deepEqual(dayLabels(['2026-12-01', '2026-12-02'], 40), ['12/1', '12/2']);
});

test('30일 흐름 — 최고값은 같은 값이면 나중 날, 점이 모자라거나 폭을 모르면 그리지 않는다', () => {
  const pts = [1, 5, 2, 5, 3].map((value, i) => ({ date: D14[i], value }));
  const g = trendGeometry(pts, 400, 120);
  assert.equal(g.peak.value, 5); assert.equal(g.end.value, 3); assert.ok(g.peak.x > 200);
  assert.equal(trendGeometry(pts.slice(0, 4), 400, 120).end, null);   // 마지막 날이 최고면 한 번만 적는다
  /* 마지막 값의 글은 그 자리의 선과 겹치지 않는다 — 위에 적으면 선보다 8 위, 자리가 없으면 선 아래 18 */
  for (const vals of [[9, 4, 8, 3, 7], [5, 9, 1, 2, 1], [1, 2, 3, 9, 8], Array.from({ length: 30 }, (_, i) => 900 + ((i * 137) % 600))]) {
    const w = 400, t = trendGeometry(vals.map((value, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, value })), w, 120);
    const ys = [...t.line.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].filter((m) => Number(m[1]) >= w - 48).map((m) => Number(m[2]));
    assert.ok(t.end.labelY <= Math.min(...ys) - 7.9 || t.end.labelY >= Math.max(...ys) + 17.9, vals.slice(0, 5).join());
  }
  assert.equal(trendGeometry(pts, 0, 120), null); assert.equal(trendGeometry([], 400, 120), null); assert.equal(trendGeometry(undefined, 400, 120), null);
  assert.doesNotMatch(JSON.stringify(trendGeometry(pts.map((p) => ({ ...p, value: 0 })), 400, 120)), /NaN/);
});

test('배치 — 1440 과 1280 은 두 칸, 1025 는 쌓기, 1920 은 둘씩, 390 은 휴대폰', () => {
  assert.deepEqual([1616, 1096, 976, 896, 721, 736, 358].map(layoutOf), ['is-x', 'is-l', 'is-l', 'is-l', 'is-m', 'is-m', 'is-s']);
});

test('화면 — 대시보드 부품은 스스로 조회하지 않고, 권한 없는 칸은 그리지 않으며, 탭은 방문 기록을 쌓지 않는다', () => {
  const dir = new URL('../src/components/admin/dashboard/', import.meta.url);
  const src = Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]));
  for (const [f, s] of Object.entries(src)) assert.doesNotMatch(s, /fetch\(|fetchApi|dangerouslySetInnerHTML|pushState/, f);
  const d = src['Dashboard.jsx'];
  assert.match(d, /token: perm\.canOp && /); assert.match(d, /session: perm\.canOp && /); assert.match(d, /canOp: perm\.canOp/); assert.match(d, /\{perm\.canOp && \(\s*<button/); assert.match(d, /isSuper: perm\.isSuper/);
  assert.equal((d.match(/location\.search/g) || []).length, 1);   // 주소는 readView 로만 읽는다
  assert.match(d, /readView\(window\.location\.search\)/);
  assert.match(d, /NARROW = '\(max-width: 1199px\)'/);   // 1,199 까지 탭
  /* 다시 불러오기 — 자동화와 AI 는 기준 시각이 하나라 늘 함께, 콘텐츠는 실패한 곳만 */
  assert.equal((d.match(/again\('jobs', 'ai'\)/g) || []).length, 2);
  assert.match(d, /\['bl', 'pv', 'blMeta'\]\.filter\(\(k\) => got\[k\] === false\)/);
  const page = readFileSync(new URL('../src/pages/AdminDashboard.jsx', import.meta.url), 'utf8');
  assert.match(page, /if \(res\.jobs && res\.ai\) setLoadedAt/);
  assert.match(page, /if \(canViewOpmodel\(role\)\) \{ loadOpInfo\(\); loadUsage\(\); loadSession\(\); \}/);   // 세션 비우기도 운영 열람 권한일 때만
  assert.match(page, /if \(isSuperAdmin\) loadWaymarkAccess\(\);/);
  assert.doesNotMatch(page, /[?&]view=/);
});
