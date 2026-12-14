// 대시보드 자동화 칸의 판정 (WL:5IUR7TskuBK03nnFDefT) — 시각은 모두 한국 시각
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOB_TIMES, jobToday, jobsTile, todayLabel, cellMark, latestProblem } from '../src/components/admin/dashboard/jobSchedule.mjs';

const at = (hm, d = '2026-12-14') => Date.parse(`${d}T${hm}+09:00`);
const D = Array.from({ length: 14 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);   // 12/1 ~ 12/14
const ok = { status: 'success', runs: 1, failures: 0 };
/** 지난 13일은 성공, 오늘은 today. past 로 뒤에서부터 덮어쓴다 */
const job = (id, today = { status: 'none' }, past = []) => ({ job: id, cells: D.map((date, i) => ({ date, ...(i === 13 ? today : past[12 - i] || ok) })) });
const none = { status: 'none' };
const ALL = Object.keys(JOB_TIMES);

test('예정 시각 앞뒤 — 10분 여유까지는 실행 전, 그때부터 기록 없음', () => {
  for (const [id, before, after] of [['composer', '08:09:59', '08:10:00'], ['collector', '06:09:59', '06:10:00'], ['tech-composer', '06:54:59', '06:55:00'], ['study-composer', '07:39:59', '07:40:00'],
    ['pacenote-composer', '00:09:59', '00:10:00'], ['waymark-nudge', '00:09:59', '00:10:00']]) {
    assert.equal(jobToday(job(id), at(before)), 'before', `${id} ${before}`);
    assert.equal(jobToday(job(id), at(after)), 'missing', `${id} ${after}`);
  }
});

test('자정 앞뒤 — 00:00 에 여섯 가지 모두 실행 전(회색), 00:10 에 두 가지가 주황', () => {
  const jobs = ALL.map((id) => job(id));
  for (const t of ['00:00:00', '00:05:00', '00:09:59']) assert.deepEqual(jobsTile(jobs, at(t)), { tone: 'none', n: 6, text: '오늘 실행 전 6종', short: '오늘 실행 전' }, t);
  assert.deepEqual(jobsTile(jobs, at('00:10:00')), { tone: 'warn', n: 2, text: '오늘 기록 없는 일 2종', short: '오늘 기록 없음' });
  /* 23:59 에 시작해 자정을 넘긴 화면: 오늘 칸은 아직 그날 것이다 */
  assert.equal(jobToday(job('composer', ok), at('23:59:59')), 'ok');
});

test('보는 컴퓨터의 시간대와 관계없다', () => {
  const tz = process.env.TZ;
  try { for (const z of ['UTC', 'America/Los_Angeles', 'Asia/Seoul']) { process.env.TZ = z; assert.equal(jobToday(job('composer'), at('08:09:00')), 'before', z); assert.equal(jobToday(job('composer'), at('08:11:00')), 'missing', z); } }
  finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('이어지는 기록 없음 — 이틀째, 이틀 넘게. 오늘 예정 시각 전에도 지난 이틀이 비었으면 주황', () => {
  assert.equal(jobToday(job('composer', none, [none]), at('07:00:00')), 'before');
  assert.equal(jobToday(job('composer', none, [none]), at('09:00:00')), 'missing2');
  assert.equal(jobToday(job('composer', none, [none, none]), at('07:00:00')), 'missing2');
  assert.equal(jobToday(job('composer', none, [none, none]), at('09:00:00')), 'missing3');
  assert.deepEqual(jobsTile([job('composer', none, [none, none, none])], at('09:00:00')), { tone: 'warn', n: 1, text: '이틀 넘게 기록 없음 1종', short: '이틀 넘게 없음' });
});

test('끝나지 않은 일 40분, 넛지 끊김 70분 — 시작 시각이 없으면 주장하지 않는다', () => {
  const run = (t) => ({ status: 'running', runs: 1, startedAt: new Date(at(t)).toISOString() });
  assert.equal(jobToday(job('composer', run('08:00:00')), at('08:40:00')), 'running');
  assert.equal(jobToday(job('composer', run('08:00:00')), at('08:40:01')), 'stuck');
  assert.equal(jobToday(job('composer', { status: 'running', startedAt: null }), at('23:00:00')), 'running');
  const nudge = (t) => ({ ...ok, runs: 9, startedAt: new Date(at(t)).toISOString() });
  assert.equal(jobToday(job('waymark-nudge', nudge('09:00:00')), at('10:10:00')), 'ok');
  assert.equal(jobToday(job('waymark-nudge', nudge('09:00:00')), at('10:10:01')), 'broken');
  assert.equal(jobToday(job('composer', nudge('08:00:00')), at('20:00:00')), 'ok');   // 하루 한 번 도는 일에는 쓰지 않는다
});

test('맨 위 칸 — 빨강은 실패와 저하를 더하고, 주황은 앞선 조건 하나만 적되 종수는 모두 합친다', () => {
  const now = at('09:00:00');
  const bad = job('collector', { status: 'failed', runs: 1, failures: 1 }), low = job('tech-composer', { status: 'degraded', runs: 1, degradedCount: 4 });
  assert.deepEqual(jobsTile([bad, low, job('composer')], now), { tone: 'bad', n: 2, text: '실패 1, 성능 저하 1', short: '실패 1, 저하 1' });
  assert.deepEqual(jobsTile([bad], now), { tone: 'bad', n: 1, text: '실패 1종', short: '실패 1종' });
  assert.deepEqual(jobsTile([low, job('composer'), job('study-composer', none, [none])], now), { tone: 'warn', n: 3, text: '이틀째 기록 없음 1종 외 2종', short: '기록 없음 외 2' });
  assert.deepEqual(jobsTile([low], now), { tone: 'warn', n: 1, text: '성능 저하 1종', short: '성능 저하' });
  assert.equal(jobsTile([job('composer', ok)], now).tone, 'ok');
  assert.equal(jobsTile([job('composer', { status: 'running', startedAt: new Date(at('08:59:00')).toISOString() })], now).tone, 'ok');   // 실행 중은 오늘 기록이 있는 것
  assert.equal(jobsTile([job('composer', ok), job('collector', none)], at('05:00:00')).text, '오늘 실행 전 1종');
});

test('오늘 칸의 글과 네모 — 주황이면 이유를 적고, 기록 없음은 빈 네모', () => {
  const now = at('10:30:00');
  const t = (j) => [todayLabel(j, now), cellMark(j, 13, now)];
  assert.deepEqual(t(job('composer')), [{ tone: 'warn', text: '기록 없음' }, 'n']);
  assert.deepEqual(t(job('composer', { status: 'running', startedAt: new Date(at('08:00:00')).toISOString() })), [{ tone: 'warn', text: '끝나지 않음' }, 'w']);
  assert.deepEqual(t(job('composer', { status: 'running', startedAt: new Date(at('10:29:00')).toISOString() })), [{ tone: 'none', text: '실행 중' }, 'n']);
  assert.deepEqual(t(job('waymark-nudge', { ...ok, runs: 9, startedAt: new Date(at('09:00:00')).toISOString() })), [{ tone: 'warn', text: '실행 끊김' }, 'w']);
  assert.deepEqual(t(job('waymark-nudge', { ...ok, runs: 11, startedAt: new Date(at('10:00:00')).toISOString() })), [{ tone: 'ok', text: '성공 11회' }, 'o']);
  assert.deepEqual(t(job('composer', { status: 'failed', runs: 1, failures: 1 })), [{ tone: 'bad', text: '실패' }, 'f']);
  assert.equal(cellMark(job('composer', ok, [{ status: 'running' }]), 12, now), 'w');
});

test('최근 14일의 문제 — 가장 최근 것 하나, 기록에 있는 값만', () => {
  const now = at('10:00:00');
  const p = (id, today, past) => latestProblem(job(id, today, past), now);
  assert.equal(p('composer', ok), '없음');
  assert.equal(p('composer', ok, [ok, ok, ok, { status: 'failed', runs: 1, failures: 1, error: '오류 503' }]), '12/10 실패 1회 · 오류 503');
  assert.equal(p('waymark-nudge', { status: 'failed', runs: 14, failures: 2, error: null }), '오늘 14회 중 2회 실패 · 사유 기록 없음');
  assert.equal(p('composer', { status: 'degraded', runs: 1, degradedCount: 4, degraded: [{ what: '에디터 코멘트', count: 4 }] }), '오늘 대체 4건 · 에디터 코멘트');
  assert.equal(p('pacenote-composer', { status: 'degraded', runs: 1, degradedCount: 1, degraded: [{ what: 'purge_failed', count: 1 }] }), '오늘 대체 1건 · 개인정보 파기 실패');
  assert.equal(p('composer', ok, [ok, ok, ok, ok, ok, none]), '12/8 기록 없음');
  assert.equal(p('composer'), '오늘 기록 없음');
  assert.equal(latestProblem(job('composer'), at('07:00:00')), '없음');   // 예정 시각 전의 오늘은 문제가 아니다
  assert.equal(latestProblem(job('composer', none, [none, none]), at('07:00:00')), '12/13 기록 없음');   // 오늘은 아직이고 어제가 비었다
  assert.equal(latestProblem({ job: 'composer', cells: D.map((date, i) => ({ date, ...(i < 10 ? none : ok) })) }, now), '없음');   // 기록을 시작하기 전의 빈 날
  assert.equal(p('waymark-nudge', { ...ok, runs: 10, failures: 1, startedAt: new Date(at('10:00:00')).toISOString() }), '오늘 10회 중 1회 실패');
});
