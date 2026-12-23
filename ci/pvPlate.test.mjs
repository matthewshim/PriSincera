// 연재 명판 규칙(src/data/pvPlate.mjs) — 기간 표기·주기 틀·상태·링크 (WL:086GXoM1HNEcwKzMsXhT)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { platePeriod, weekdayName, plateOf } from '../src/data/pvPlate.mjs';

const series = JSON.parse(readFileSync('src/data/plannersViewSeries.json', 'utf-8'));
const loc = Object.fromEntries(['ko', 'en', 'ja'].map((l) => [l, JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf-8'))]));
const tOf = (l) => (key, vars = {}) => String(key.split('.').reduce((a, k) => a?.[k], loc[l]) ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);

test('기간: 같은 해·해 넘김·연재 중·한 달', () => {
  assert.equal(platePeriod(['2026-10-05', '2026-08-03', '2026-09-01']), '2026.08 – 10');
  assert.equal(platePeriod(['2026-12-28', '2027-01-04']), '2026.12 – 2027.01');
  assert.equal(platePeriod(['2026-12-01', '2027-02-01'], true), '2026.12 –');
  assert.equal(platePeriod(['2026-11-02', '2026-11-30']), '2026.11');
  assert.equal(platePeriod([]), '');
});

test('요일 이름: ISO 1=월, 7=일, 범위 밖은 빈 값', () => {
  assert.equal(weekdayName('ko', 1), '월요일');
  assert.equal(weekdayName('en', 1), 'Monday');
  assert.equal(weekdayName('ja', 1), '月曜日');
  assert.equal(weekdayName('en', 7), 'Sunday');
  assert.equal(weekdayName('ko', 0), '');
  assert.equal(weekdayName('ko', 8), '');
});

test('연재 JSON: 연재마다 status 가 있고, cadence 는 형식에 맞는다', () => {
  for (const s of series) {
    assert.ok(['ongoing', 'complete'].includes(s.status), `${s.id} status`);
    if (s.cadence) {
      assert.equal(s.cadence.unit, 'week', `${s.id} cadence.unit`);
      assert.ok(Number.isInteger(s.cadence.every) && s.cadence.every >= 1, `${s.id} cadence.every`);
      assert.ok(Number.isInteger(s.cadence.weekday) && s.cadence.weekday >= 1 && s.cadence.weekday <= 7, `${s.id} cadence.weekday`);
    }
  }
});

test('명판: 연재 중이면 주기 줄, 완결이면 없음, 링크는 1편·aria 에 연재 제목', () => {
  const def = { id: 'x', title: { ko: '시험 연재', en: 'Test Series', ja: '試験連載' }, status: 'ongoing', cadence: { unit: 'week', every: 1, weekday: 1 } };
  const items = [{ slug: 'p1', date: '2026-12-07' }, { slug: 'p2', date: '2026-12-14' }];
  const ko = plateOf({ def, items }, tOf('ko'), 'ko');
  assert.equal(ko.statusText, '연재 중');
  assert.equal(ko.period, '2026.12 –');
  assert.equal(ko.cadenceText, '매주 월요일');
  assert.equal(ko.go.href, '/planners-view/p1');
  assert.equal(ko.go.label, '시험 연재 1편부터 읽기');
  assert.equal(plateOf({ def, items }, tOf('en'), 'en').cadenceText, 'Every Mon', 'en 은 요일 short(CM 문구 v2)');
  assert.equal(plateOf({ def: { ...def, cadence: { ...def.cadence, every: 2, weekday: 3 } }, items }, tOf('en'), 'en').cadenceText, 'Alternate Wed');
  assert.equal(plateOf({ def, items }, tOf('ja'), 'ja').cadenceText, '毎週月曜日');
  assert.equal(plateOf({ def: { ...def, cadence: { ...def.cadence, every: 2 } }, items }, tOf('ko'), 'ko').cadenceText, '격주 월요일');
  assert.equal(plateOf({ def: { ...def, cadence: { ...def.cadence, every: 3 } }, items }, tOf('ko'), 'ko').cadenceText, '', 'every 3 은 틀이 없어 줄을 내지 않는다');
  assert.equal(plateOf({ def: { ...def, cadence: undefined }, items }, tOf('ko'), 'ko').cadenceText, '', 'cadence 없으면 생략');
  const done = plateOf({ def: { ...def, status: 'complete' }, items }, tOf('ko'), 'ko');
  assert.equal(done.statusText, '완결');
  assert.equal(done.cadenceText, '');
  assert.equal(done.period, '2026.12');
});

test('명판: 단독 묶음은 기간만, 링크 없음', () => {
  const p = plateOf({ def: null, items: [{ slug: 'a', date: '2026-11-02' }, { slug: 'b', date: '2026-12-01' }] }, tOf('ko'), 'ko');
  assert.equal(p.kind, 'standalone');
  assert.equal(p.period, '2026.11 – 12');
  assert.equal(p.go, null);
  assert.equal(p.statusText, '');
});

test('언어팩: 명판 키가 세 언어에 다 있다', () => {
  for (const l of ['ko', 'en', 'ja']) {
    for (const k of ['plateOngoing', 'plateComplete', 'plateGo', 'plateGoLabel', 'plateCadence1', 'plateCadence2', 'plateWeekdayStyle']) {
      assert.ok(loc[l].plannersView?.[k], `${l} plannersView.${k}`);
    }
    assert.ok(loc[l].plannersView.plateGoLabel.includes('{title}'), `${l} plateGoLabel 에 {title}`);
    assert.ok(loc[l].plannersView.plateCadence1.includes('{weekday}'), `${l} plateCadence1 에 {weekday}`);
  }
});
