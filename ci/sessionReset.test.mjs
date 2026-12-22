/* 세션 비우기 관리 — 판정·알림 고르기·측정·올리기·조회 API (WL:zSwvW700vJXZqPfqX2ca). 기록은 모두 지어낸 것이고 임시 폴더에만 만든다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  LIMITS, judge, handoffFresh, pickLatest, inNotifyHours, pickNotices, markSent, seedSent, pickUploadNotice,
  checkStatus, checkSent, sessionView, manLabel, barRatio,
} from '../src/data/sessionReset.mjs';
import { runMeasure, runUpload, runCli, parseArgs, osascriptArgs, toFields, DOC_URL, HOSTS } from './session-reset.mjs';

const T = (s) => new Date(s);
const MIN = 60e3, H = 3600e3;
const at = (base, ms) => new Date(Date.parse(base) + ms).toISOString();
// 한국 14:00
const NOW = T('2026-12-22T05:00:00.000Z');
const iso = (d) => d.toISOString();

// ─── 판정 ───

test('judge: 경계값 — 20만 미만 여유, 30만 이상 급함, 10분 이하 일하는 중', () => {
  const s = (tokens, idleMs, handoff = null) => judge({ tokens, lastActiveAt: iso(new Date(NOW - idleMs)), handoffAt: handoff }, NOW);
  assert.equal(s(199_999, H).state, 'roomy');
  assert.equal(s(200_000, 10 * MIN).state, 'working');            // 정확히 10분은 일하는 중
  assert.equal(s(200_000, 10 * MIN + 1).state, 'memo');           // 메모 없음 = 낡음
  assert.equal(s(299_999, H, iso(new Date(NOW - H))).state, 'good');
  assert.deepEqual(s(300_000, 0), { state: 'urgent', memoFirst: true });   // 급함이 일하는 중보다 앞선다
  assert.deepEqual(s(300_000, H, iso(NOW)), { state: 'urgent', memoFirst: false });
  assert.equal(s(400_000, 12 * H).state, 'urgent');               // 정확히 12시간은 아직 아님
  assert.equal(s(400_000, 12 * H + 1).state, 'idle');             // 오래 쉼이 급함보다 앞선다
  assert.equal(s(0, 13 * H).state, 'idle');
});

test('handoffFresh: 마지막 활동 30분 전과 같으면 새것, 1ms 앞이면 낡음, 없으면 낡음', () => {
  const a = '2026-12-22T05:00:00.000Z';
  assert.equal(handoffFresh(at(a, -30 * MIN), a), true);
  assert.equal(handoffFresh(at(a, -30 * MIN - 1), a), false);
  assert.equal(handoffFresh(null, a), false);
  assert.equal(handoffFresh(at(a, H), a), true);
});

test('pickLatest: 활동이 아니라 시작 시각이 늦은 대화 — 비운 직후 옛 대화가 잡히지 않는다', () => {
  const r = pickLatest([
    { role: 'Product Director', startedAt: '2026-12-21T05:00:00.000Z', lastActiveAt: '2026-12-21T13:04:00.000Z', tokens: 290_000 },
    { role: 'Product Director', startedAt: '2026-12-21T13:05:45.000Z', lastActiveAt: '2026-12-21T13:05:45.000Z', tokens: 0 },
    { role: '모르는 이름', startedAt: '2026-12-22T00:00:00.000Z' },
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].tokens, 0);
});

test('inNotifyHours: 08:00·23:30 정각 포함', () => {
  const k = (hm) => new Date(`2026-12-22T${hm}:00.000+09:00`);
  assert.equal(inNotifyHours(k('07:59')), false);
  assert.equal(inNotifyHours(k('08:00')), true);
  assert.equal(inNotifyHours(k('23:30')), true);
  assert.equal(inNotifyHours(k('23:31')), false);
  assert.equal(inNotifyHours(k('03:00')), false);
});

const ss = (role, state, tokens, startedAt = '2026-12-22T00:00:00.000Z', memoFirst = false) => ({ role, state, tokens, startedAt, memoFirst });

test('pickNotices: 비우기 좋음은 한 번, 여럿은 한 알림으로, 급함만 소리', () => {
  const list = [ss('Full-stack Developer', 'good', 290_000), ss('Product Director', 'urgent', 310_000, undefined, true), ss('Service Operator', 'roomy', 10)];
  const n = pickNotices(list, {}, NOW);
  assert.equal(n.title, '세션 비우기 · 급함');
  assert.equal(n.sound, true);
  assert.equal(n.body, 'Product Director: 급함 (31만) · 인계 메모 먼저\nFull-stack Developer: 지금 비우기 좋음 (29만)');
  const sent = markSent({}, n.items, NOW);
  assert.equal(pickNotices(list, sent, new Date(NOW.getTime() + 10 * MIN)), null);   // 두 번째 실행은 되풀이하지 않는다
  const good = pickNotices([list[0]], {}, NOW);
  assert.equal(good.title, '세션 비우기');
  assert.equal(good.sound, false);
});

test('pickNotices: 급함은 마지막으로 보낸 뒤 정확히 2시간이면 다시, 그 전엔 아니다', () => {
  const u = [ss('Product Director', 'urgent', 320_000)];
  const sent = markSent({}, u, NOW);
  assert.equal(pickNotices(u, sent, new Date(NOW.getTime() + 2 * H - 1)), null);
  assert.ok(pickNotices(u, sent, new Date(NOW.getTime() + 2 * H)));
});

test('pickNotices: 일하는 중을 오가도 다시 세지 않고, 비워서 새 대화면 처음부터', () => {
  const g = ss('Full-stack Developer', 'good', 250_000);
  const sent = markSent({}, [g], NOW);
  assert.equal(pickNotices([{ ...g, state: 'working' }], sent, NOW), null);
  assert.equal(pickNotices([g], sent, new Date(NOW.getTime() + 3 * H)), null);
  assert.ok(pickNotices([{ ...g, startedAt: '2026-12-22T06:00:00.000Z' }], sent, NOW));
});

test('pickNotices: 밤에는 고르지 않고, 아침 첫 실행 때 그때 상태로 한 번', () => {
  const night = new Date('2026-12-22T02:00:00+09:00'), morning = new Date('2026-12-22T08:01:00+09:00');
  const u = ss('Product Director', 'urgent', 320_000);
  assert.equal(pickNotices([u], {}, night), null);
  const n = pickNotices([u], {}, morning);
  assert.equal(n.items.length, 1);
  assert.equal(pickNotices([{ ...u, state: 'idle' }], {}, morning), null);          // 밤새 오래 쉼이 되면 보내지 않는다
  assert.equal(pickNotices([{ ...u, state: 'roomy', startedAt: '2026-12-22T07:00:00.000Z' }], {}, morning), null);   // 비웠으면 보내지 않는다
});

test('markSent: 7일 지난 기록은 지운다 · seedSent 는 지금 대상만 보냄으로', () => {
  const old = { 'A|x': { good: iso(new Date(NOW - 8 * 86400e3)) }, 'B|y': { urgent: iso(new Date(NOW - 86400e3)) } };
  assert.deepEqual(Object.keys(markSent(old, [], NOW)), ['B|y']);
  const seed = seedSent([ss('Full-stack Developer', 'good', 1), ss('Product Director', 'roomy', 1)], NOW);
  assert.deepEqual(Object.keys(seed), ['Full-stack Developer|2026-12-22T00:00:00.000Z']);
  assert.throws(() => checkSent({ k: { other: 'x' } }));
  assert.throws(() => checkSent([]));
});

test('pickUploadNotice: 인증 실패가 24시간을 넘으면 한 번, 다른 이유·모르는 값은 무시', () => {
  const since = iso(new Date(NOW - 24 * H - 1));
  const n = pickUploadNotice({ reason: 'auth', failSince: since }, {}, NOW);
  assert.equal(n.body, '숫자 올리기 멈춤(재로그인 필요)');
  assert.equal(pickUploadNotice({ reason: 'auth', failSince: iso(new Date(NOW - 24 * H)) }, {}, NOW), null);
  assert.equal(pickUploadNotice({ reason: 'network', failSince: since }, {}, NOW), null);
  assert.equal(pickUploadNotice({ reason: '<script>', failSince: since }, {}, NOW), null);
  assert.equal(pickUploadNotice({ reason: 'auth', failSince: since }, { [n.key]: { good: iso(NOW) } }, NOW), null);
});

test('manLabel 은 내림, barRatio 는 0~1', () => {
  assert.equal(manLabel(299_999), '29만');
  assert.equal(barRatio(500_000), 1);
  assert.equal(barRatio(LIMITS.BAR_MAX / 2), 0.5);
});

// ─── 저장 모양·화면 ───

const goodStatus = () => ({
  updatedAt: '2026-12-22T05:00:00.000Z',
  sessions: { 'Full-stack Developer': { state: 'good', memoFirst: false, tokens: 250000, startedAt: '2026-12-22T00:00:00.000Z', lastActiveAt: '2026-12-22T04:00:00.000Z', handoffAt: null, compactions: 0 } },
});

test('checkStatus: 정한 항목만 받는다', () => {
  assert.ok(checkStatus(goodStatus()));
  const extra = goodStatus(); extra.sessions['Full-stack Developer'].sessionId = 'x';
  assert.throws(() => checkStatus(extra));
  const role = goodStatus(); role.sessions['누군가'] = role.sessions['Full-stack Developer'];
  assert.throws(() => checkStatus(role));
  const top = { ...goodStatus(), path: '/Users/x' };
  assert.throws(() => checkStatus(top));
  const bad = goodStatus(); bad.sessions['Full-stack Developer'].state = 'zzz';
  assert.throws(() => checkStatus(bad));
});

test('sessionView: 30분을 넘으면 개수를 비우고, 줄은 상태 순', () => {
  const d = goodStatus();
  d.sessions['Product Director'] = { ...d.sessions['Full-stack Developer'], state: 'urgent', tokens: 310000 };
  const v = sessionView(d, new Date(Date.parse(d.updatedAt) + 30 * MIN));
  assert.equal(v.stale, false);
  assert.deepEqual(v.counts, { urgent: 1, good: 1, memo: 0 });
  assert.deepEqual(v.rows.map((r) => r.role), ['Product Director', 'Full-stack Developer']);
  const s = sessionView(d, new Date(Date.parse(d.updatedAt) + 30 * MIN + 1));
  assert.equal(s.stale, true);
  assert.equal(s.counts, null);
  assert.equal(sessionView(null), null);
});

// ─── 측정 (지어낸 홈 폴더) ───

const MARK = 'SECRET-MARK-비밀글';
const DIR = 'fake-project-folder';
const SID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const nameLine = (n) => JSON.stringify({ type: 'agent-name', agentName: n, sessionId: 'sess-id-should-not-leak' });
const userLine = (ts) => JSON.stringify({ type: 'user', timestamp: ts, message: { content: MARK } });
const answer = (ts, total, extra = {}) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { id: 'm', model: 'claude-opus-5-5', content: [{ type: 'text', text: MARK }], usage: { input_tokens: 10, cache_read_input_tokens: total - 10, cache_creation_input_tokens: 0, output_tokens: 5 } }, ...extra });
const compact = (ts) => JSON.stringify({ type: 'system', subtype: 'compact_boundary', timestamp: ts, content: MARK });

function fakeHome(files, { handoff = {} } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-'));
  const proj = path.join(home, '.claude', 'projects', DIR); fs.mkdirSync(proj, { recursive: true });
  for (const [n, ls] of Object.entries(files)) fs.writeFileSync(path.join(proj, `${SID(n)}.jsonl`), `${ls.join('\n')}\n`);
  const tu = path.join(home, 'PriSincera-ops', 'token_usage'); fs.mkdirSync(tu, { recursive: true });
  fs.writeFileSync(path.join(tu, 'config.json'), JSON.stringify({ folders: [DIR] }), { mode: 0o600 });
  const ho = path.join(home, 'PriSincera-ops', 'handoff'); fs.mkdirSync(ho, { recursive: true });
  for (const [role, t] of Object.entries(handoff)) { const f = path.join(ho, `${role}.md`); fs.writeFileSync(f, MARK); fs.utimesSync(f, t, t); }
  return home;
}

const capture = () => { const lines = []; return { lines, out: (s) => lines.push(String(s)) }; };
const noLeak = (text, home) => {
  for (const bad of [MARK, 'sess-id-should-not-leak', SID(1), SID(2), home, DIR]) assert.ok(!text.includes(bad), `출력에 ${bad.slice(0, 12)}… 가 섞였다`);
};

// 한국 14:00 기준 — FD 는 29만·1시간 쉼·인계 메모 새것, PD 는 비운 직후(옛 대화 31만)
function scene() {
  return fakeHome({
    1: [nameLine('Full-stack Developer'), userLine('2026-12-22T01:00:00.000Z'), compact('2026-12-22T02:00:00.000Z'), answer('2026-12-22T04:00:00.000Z', 290_000), answer('2026-12-22T03:00:00.000Z', 1, { isSidechain: true })],
    2: [nameLine('Product Director'), userLine('2026-12-21T20:00:00.000Z'), answer('2026-12-22T04:58:00.000Z', 310_000)],
    3: [nameLine('Product Director'), userLine('2026-12-22T04:59:00.000Z')],
    4: [userLine('2026-12-22T01:00:00.000Z'), answer('2026-12-22T04:00:00.000Z', 350_000)],   // 이름 없음 — 건너뛴다
  }, { handoff: { 'Full-stack Developer': new Date('2026-12-22T03:40:00.000Z') } });
}

test('measure --dry-run: 파일을 하나도 쓰지 않고, 비운 직후 대화를 고르며, 원문·id·경로를 내지 않는다', async () => {
  const home = scene();
  const { lines, out } = capture();
  const r = await runMeasure({ home, dry: true, now: NOW, out, notify: () => { throw new Error('부르면 안 됨'); } });
  assert.ok(!fs.existsSync(path.join(home, 'PriSincera-ops', 'session_reset')));
  const fd = r.sessions.find((s) => s.role === 'Full-stack Developer');
  assert.deepEqual([fd.tokens, fd.state, fd.compactions], [290_000, 'good', 1]);
  const pd = r.sessions.find((s) => s.role === 'Product Director');
  assert.deepEqual([pd.tokens, pd.state, pd.startedAt], [0, 'roomy', '2026-12-22T04:59:00.000Z']);
  assert.equal(r.stats.unnamed, 1);
  const text = lines.join('\n');
  assert.match(text, /\[시험\] 알림: 세션 비우기\nFull-stack Developer: 지금 비우기 좋음 \(29만\)/);
  noLeak(text, home);
});

test('measure: 첫 실행은 한 번 알리고, 두 번째 실행은 되풀이하지 않는다 · 파일은 600, 폴더 700', async () => {
  const home = scene();
  const sent = [];
  const notify = async (n) => { sent.push(n); };
  await runMeasure({ home, now: NOW, notify, out: () => {} });
  await runMeasure({ home, now: new Date(NOW.getTime() + 10 * MIN), notify, out: () => {} });
  assert.equal(sent.length, 1);
  const dir = path.join(home, 'PriSincera-ops', 'session_reset');
  assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
  for (const f of fs.readdirSync(dir)) assert.equal(fs.statSync(path.join(dir, f)).mode & 0o777, 0o600, f);
  const status = JSON.parse(fs.readFileSync(path.join(dir, 'status.json'), 'utf8'));
  assert.ok(checkStatus(status));
  noLeak(fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n'), home);
  assert.ok(!fs.existsSync(path.join(dir, 'run.lock')));
});

test('measure: 띄우기에 실패하면 보냄으로 적지 않는다', async () => {
  const home = scene();
  await assert.rejects(runMeasure({ home, now: NOW, notify: async () => { throw new Error('x'); }, out: () => {} }));
  const sent = [];
  await runMeasure({ home, now: NOW, notify: async (n) => { sent.push(n); }, out: () => {} });
  assert.equal(sent.length, 1);
});

test('measure: 보냄 기록이 깨졌으면 옮겨 두고(600) 이번엔 알리지 않으며, 다음에도 되풀이하지 않는다', async () => {
  const home = scene();
  const dir = path.join(home, 'PriSincera-ops', 'session_reset');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(dir, 'sent.json'), '{깨짐', { mode: 0o600 });
  const sent = [];
  const notify = async (n) => { sent.push(n); };
  const r = await runMeasure({ home, now: NOW, notify, out: () => {} });
  assert.equal(r.seeded, true);
  await runMeasure({ home, now: new Date(NOW.getTime() + 10 * MIN), notify, out: () => {} });
  assert.equal(sent.length, 0);
  const broken = fs.readdirSync(dir).filter((f) => f.startsWith('sent.broken-'));
  assert.equal(broken.length, 1);
  assert.equal(fs.statSync(path.join(dir, broken[0])).mode & 0o777, 0o600);
  // 7일이 지나면 지운다
  const old = new Date(NOW.getTime() - 8 * 86400e3);
  fs.utimesSync(path.join(dir, broken[0]), old, old);
  await runMeasure({ home, now: new Date(NOW.getTime() + 20 * MIN), notify, out: () => {} });
  assert.equal(fs.readdirSync(dir).filter((f) => f.startsWith('sent.broken-')).length, 0);
});

test('measure: 앞 실행의 잠금이 있으면 건너뛰고, 15분 지난 잠금은 치운다', async () => {
  const home = scene();
  const dir = path.join(home, 'PriSincera-ops', 'session_reset');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lock = path.join(dir, 'run.lock');
  fs.writeFileSync(lock, '1', { mode: 0o600 });
  assert.deepEqual(await runMeasure({ home, now: new Date(), notify: async () => {}, out: () => {} }), { skipped: true });
  const old = new Date(Date.now() - 16 * MIN); fs.utimesSync(lock, old, old);
  const r = await runMeasure({ home, now: new Date(), notify: async () => {}, out: () => {} });
  assert.ok(r.sessions);
});

test('measure: 세션 폴더의 심볼릭 링크는 거절한다', async () => {
  const home = scene();
  const proj = path.join(home, '.claude', 'projects', DIR);
  fs.symlinkSync('/etc/hosts', path.join(proj, `${SID(9)}.jsonl`));
  await assert.rejects(runMeasure({ home, dry: true, now: NOW, out: () => {} }), /심볼릭 링크/);
});

test('measure: 올리기가 인증 오류로 하루 넘게 멈췄으면 고정 문구로 한 번, 다른 값은 옮기지 않는다', async () => {
  const home = scene();
  const dir = path.join(home, 'PriSincera-ops', 'session_reset');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(dir, 'upload_state.json'), JSON.stringify({ lastOkAt: null, reason: 'auth', failSince: iso(new Date(NOW - 25 * H)) }), { mode: 0o600 });
  const got = [];
  const notify = async (n) => { got.push(n); };
  await runMeasure({ home, now: NOW, notify, out: () => {} });
  await runMeasure({ home, now: new Date(NOW.getTime() + 10 * MIN), notify, out: () => {} });
  assert.deepEqual(got.map((n) => n.body), ['Full-stack Developer: 지금 비우기 좋음 (29만)', '숫자 올리기 멈춤(재로그인 필요)']);
});

test('osascript: 글자는 인자로만 넘긴다', () => {
  const evil = '" & do shell script "touch /tmp/x" & "';
  const a = osascriptArgs({ title: '세션 비우기', body: evil, sound: false });
  assert.equal(a.at(-1), evil);
  assert.ok(a.filter((x, i) => a[i - 1] === '-e').every((x) => !x.includes(evil)));
  assert.match(osascriptArgs({ title: 't', body: 'b', sound: true })[3], /sound name/);
});

test('parseArgs: 자료 위치를 바꾸는 인자는 --dry-run 과 함께일 때만', () => {
  assert.throws(() => parseArgs(['measure', '--home', '/tmp']), /dry-run/);
  assert.throws(() => parseArgs(['measure', '--state', '/tmp']), /dry-run/);
  assert.throws(() => parseArgs(['upload', '--dry-run']));
  assert.throws(() => parseArgs(['measure', '--dry-run', '--home', 'rel']));
  assert.deepEqual(parseArgs(['measure', '--dry-run', '--state', '/tmp/s']).opt, { dry: true, state: '/tmp/s' });
});

test('runCli --dry-run --state: 시험용 폴더에만 쓰고 진짜 기록 폴더는 건드리지 않는다', async () => {
  const home = scene();
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-state-')); fs.chmodSync(state, 0o700);
  const { lines, out } = capture();
  await runCli(['measure', '--dry-run', '--home', home, '--state', state, '--now', NOW.toISOString()], { home: '/nonexistent', out });
  assert.ok(fs.existsSync(path.join(state, 'sent.json')));
  assert.ok(!fs.existsSync(path.join(state, 'upload_state.json')));
  assert.ok(!fs.existsSync(path.join(home, 'PriSincera-ops', 'session_reset')));
  await runCli(['measure', '--dry-run', '--home', home, '--state', state, '--now', new Date(NOW.getTime() + 10 * MIN).toISOString()], { home: '/nonexistent', out });
  assert.equal(lines.filter((l) => l.startsWith('[시험] 알림')).length, 1);
});

// ─── 올리기 ───

const ADC = { type: 'authorized_user', client_id: 'cid', client_secret: 'CSK9q', refresh_token: 'RTK9q', quota_project_id: 'prisincera', account: '' };
function uploadHome({ adc = ADC, status = goodStatus() } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sru-'));
  const dir = path.join(home, 'PriSincera-ops', 'session_reset'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (status) fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify(status), { mode: 0o600 });
  const g = path.join(home, '.config', 'gcloud'); fs.mkdirSync(g, { recursive: true });
  if (adc) fs.writeFileSync(path.join(g, 'application_default_credentials.json'), JSON.stringify(adc), { mode: 0o600 });
  return { home, dir };
}
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
const SECRETS = ['RTK9q', 'CSK9q', 'ATK9q', 'BODY-SHOULD-NOT-LEAK'];

test('upload: 두 곳에만 보내고, 문서는 session_reset/current 하나, 토큰은 어디에도 남기지 않는다', async () => {
  const { home, dir } = uploadHome();
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return url.startsWith('https://oauth2') ? res(200, { access_token: 'ATK9q' }) : res(200, {});
  };
  const { lines, out } = capture();
  const r = await runUpload({ home, now: NOW, fetchImpl, log: out });
  assert.equal(r.ok, true);
  assert.deepEqual(calls.map((c) => new URL(c.url).hostname), HOSTS);
  assert.equal(calls[1].url, DOC_URL);
  assert.match(DOC_URL, /\/documents\/session_reset\/current$/);
  assert.equal(calls[1].init.method, 'PATCH');
  assert.deepEqual(JSON.parse(calls[1].init.body).fields, toFields(goodStatus()));
  const saved = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n') + lines.join('\n');
  for (const s of SECRETS) assert.ok(!saved.includes(s));
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'upload_state.json'), 'utf8'))), ['lastOkAt', 'reason', 'failSince']);
});

test('upload: 인증 실패는 auth 한 단어와 HTTP 번호만 · 실패 시작 시각은 이어서 유지 · 본문은 내지 않는다', async () => {
  const { home, dir } = uploadHome();
  const fetchImpl = async () => res(400, { error: 'invalid_grant', error_description: 'BODY-SHOULD-NOT-LEAK rapt' });
  const { lines, out } = capture();
  await runUpload({ home, now: NOW, fetchImpl, log: out });
  await runUpload({ home, now: new Date(NOW.getTime() + 10 * MIN), fetchImpl, log: out });
  const st = JSON.parse(fs.readFileSync(path.join(dir, 'upload_state.json'), 'utf8'));
  assert.deepEqual(st, { lastOkAt: null, reason: 'auth', failSince: NOW.toISOString() });
  assert.deepEqual(lines, ['올리기 실패: auth (HTTP 400)', '올리기 실패: auth (HTTP 400)']);
  for (const s of SECRETS) assert.ok(!lines.join('').includes(s));
});

test('upload: 네트워크·서버·Firestore 거절·상태 파일 이상을 한 단어로 나눈다', async () => {
  const tok = (u) => u.startsWith('https://oauth2');
  const cases = [
    [async () => { throw new Error('ENOTFOUND BODY-SHOULD-NOT-LEAK'); }, 'network'],
    [async (u) => (tok(u) ? res(200, { access_token: 'a' }) : res(503, {})), 'server'],
    [async (u) => (tok(u) ? res(200, { access_token: 'a' }) : res(403, { error: 'BODY-SHOULD-NOT-LEAK' })), 'auth'],
    [async (u) => (tok(u) ? res(200, { access_token: 'a' }) : res(400, {})), 'other'],
  ];
  for (const [fetchImpl, want] of cases) {
    const { home } = uploadHome();
    const { lines, out } = capture();
    assert.equal((await runUpload({ home, now: NOW, fetchImpl, log: out })).reason, want);
    assert.ok(!lines.join('').includes('BODY-SHOULD-NOT-LEAK'));
  }
  const { home } = uploadHome({ status: { ...goodStatus(), extra: 1 } });
  assert.equal((await runUpload({ home, now: NOW, fetchImpl: async () => { throw new Error('부르면 안 됨'); }, log: () => {} })).reason, 'invalid');
  const noAdc = uploadHome({ adc: null });
  assert.equal((await runUpload({ home: noAdc.home, now: NOW, fetchImpl: async () => { throw new Error('부르면 안 됨'); }, log: () => {} })).reason, 'auth');
});

test('upload 가 실패해도 measure 는 그대로 돈다', async () => {
  const home = scene();
  const g = path.join(home, '.config', 'gcloud'); fs.mkdirSync(g, { recursive: true });
  const sent = [];
  await runMeasure({ home, now: NOW, notify: async (n) => { sent.push(n); }, out: () => {} });
  const r = await runUpload({ home, now: NOW, fetchImpl: async () => res(401, {}), log: () => {} });
  assert.equal(r.reason, 'auth');
  const m = await runMeasure({ home, now: new Date(NOW.getTime() + 10 * MIN), notify: async (n) => { sent.push(n); }, out: () => {} });
  assert.equal(m.sessions.length, 2);
  assert.equal(sent.length, 1);
});

// ─── 조회 API·상태 칸 ───
import express from 'express';
import { once } from 'node:events';
import { createAdminAuth, emailToKey } from '../admin-authz.mjs';
import { createSessionResetRouter } from '../session-reset-api.mjs';
import { strip, tabBadge } from '../src/components/admin/dashboard/dashboardModel.mjs';
import { sessionTile, sessionHeading, when } from '../src/components/admin/dashboard/sessionModel.mjs';

test('API — 로그인 없음 401, 관리자 아님 403, 관리자 200(no-store), 정한 항목만, 모양이 다르면 null', async () => {
  const toks = { ADMIN: 'ops@ex.com', PLAIN: 'p@ex.com' };
  const adminDb = { collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({ admins: { [emailToKey('ops@ex.com')]: { email: 'ops@ex.com', role: 'admin' } }, adminEmails: ['ops@ex.com'] }) }) }) }) };
  const auth = { verifyIdToken: async (t) => { if (!toks[t]) throw new Error('bad'); return { uid: t, email: toks[t], email_verified: true }; } };
  let stored = goodStatus(); const asked = [];
  const db = { collection: (c) => ({ doc: (d) => ({ get: async () => { asked.push(`${c}/${d}`); return { exists: stored !== null, data: () => stored }; } }) }) };
  const app = express();
  app.use(createAdminAuth({ loadFirestore: async () => ({ db: adminDb, auth, COLLECTIONS: { ADMIN_CONFIG: 'c' } }) }).requireAdmin);
  app.use('/session-reset', createSessionResetRouter({ getDb: async () => db }));
  const srv = app.listen(0, '127.0.0.1'); await once(srv, 'listening');
  const call = async (t) => { const r = await fetch(`http://127.0.0.1:${srv.address().port}/session-reset`, { headers: t ? { authorization: `Bearer ${t}` } : {}, signal: AbortSignal.timeout(10_000) }); return { status: r.status, cache: r.headers.get('cache-control'), body: await r.json() }; };
  try {
    assert.equal((await call()).status, 401); assert.equal((await call('PLAIN')).status, 403);
    const ok = await call('ADMIN');
    assert.equal(ok.status, 200); assert.equal(ok.cache, 'no-store');
    assert.deepEqual(ok.body, { status: goodStatus() });
    assert.deepEqual([...new Set(asked)], ['session_reset/current']);
    stored = { ...goodStatus(), note: MARK };
    const bad = await call('ADMIN');
    assert.equal(bad.body.status, null); assert.ok(!JSON.stringify(bad.body).includes(MARK));
    stored = null;
    assert.deepEqual((await call('ADMIN')).body, { status: null });
  } finally { srv.close(); }
  const r = createSessionResetRouter({ getDb: async () => db });
  assert.deepEqual(r.stack.flatMap((l) => Object.keys(l.route.methods)), ['get']);   // 쓰는 API 는 없다
});

test('상태 칸 — 운영 열람 권한일 때만 맨 앞에 8번째 칸, 급함·갱신 안 됨은 주황으로 운영 탭에 표시', () => {
  const base = { got: { work: true, waymark: true, jobs: true, mail: true, ai: true, trial: true, session: true }, counts: { overdue: 0, qa: 0 }, isSuper: true, jobs: [], logs: [], providers: [], trial: {}, now: NOW.getTime() };
  assert.equal(strip(base).length, 7);
  const doc = goodStatus(); doc.updatedAt = NOW.toISOString();
  const tiles = strip({ ...base, canOp: true, session: doc });
  assert.equal(tiles.length, 8);
  assert.deepEqual([tiles[0].k, tiles[0].tone, tiles[0].n, tiles[0].text, tiles[0].short], ['session', 'none', 1, 'Full-stack Dev', 'FD']);
  assert.deepEqual(tiles[0].go, { view: 'ops', id: 'dash-session' });
  doc.sessions['Product Director'] = { ...doc.sessions['Full-stack Developer'], state: 'urgent', tokens: 320000 };
  const u = strip({ ...base, canOp: true, session: doc })[0];
  assert.deepEqual([u.tone, u.n, u.text], ['warn', 2, 'Product Director 외 1']);
  assert.match(tabBadge('ops', strip({ ...base, canOp: true, session: doc }), base.got).say, /비울 세션/);
  const late = strip({ ...base, canOp: true, session: doc, now: NOW.getTime() + 31 * MIN })[0];
  assert.deepEqual([late.tone, late.n, late.text], ['warn', null, '갱신 안 됨']);
  assert.equal(strip({ ...base, canOp: true, got: { ...base.got, session: false } })[0].text, '불러오지 못함');
  assert.match(tabBadge('ops', strip({ ...base, canOp: true, got: { ...base.got, session: false } }), { ...base.got, session: false }).say, /불러오지 못함: 세션 비우기/);
  assert.deepEqual(sessionTile(null), { tone: 'none', n: null, text: '잰 값 없음', short: '잰 값 없음' });
  const memoOnly = { updatedAt: NOW.toISOString(), sessions: {
    'Full-stack Developer': { ...goodStatus().sessions['Full-stack Developer'], state: 'memo' },
    'Service Operator': { ...goodStatus().sessions['Full-stack Developer'], state: 'memo', tokens: 210000 },
    'Product Director': { ...goodStatus().sessions['Full-stack Developer'], state: 'roomy', tokens: 10 } } };
  const m = strip({ ...base, canOp: true, session: memoOnly })[0];
  assert.deepEqual([m.tone, m.n, m.text, m.short], ['none', 2, '메모 FD 외 1', '메모 FD +1']);   // 초록 '없음'이 아니라 회색 할 일
  assert.equal(tabBadge('ops', [m], base.got), null);   // 회색은 탭 표시를 붙이지 않는다
  assert.equal(sessionHeading(sessionView(memoOnly, NOW)), '인계 메모부터 쓸 세션 2개');   // 칸과 제목이 어긋나지 않는다
  assert.equal(sessionHeading(sessionView(memoOnly, NOW.getTime() + 31 * MIN)), '지금 비울 세션을 알 수 없습니다');
  const ad2 = structuredClone(memoOnly); ad2.sessions['Application Developer 2'] = { ...ad2.sessions['Full-stack Developer'], tokens: 290000 };
  assert.equal(strip({ ...base, canOp: true, session: ad2 })[0].short, '메모 AD2 +2');   // 360 에서 한 줄
  delete ad2.sessions['Full-stack Developer']; delete ad2.sessions['Service Operator'];
  assert.equal(strip({ ...base, canOp: true, session: ad2 })[0].short, '메모 AD2');
  // 순서: 갱신 없음 → 급함 → 비우기 좋음 → 메모 먼저 → 없음
  const old = strip({ ...base, canOp: true, session: memoOnly, now: NOW.getTime() + 31 * MIN })[0];
  assert.deepEqual([old.tone, old.n, old.text], ['warn', null, '갱신 안 됨']);   // 낡은 자료로 메모 먼저를 보이지 않는다
  const both = structuredClone(memoOnly); both.sessions['Product Director'].state = 'good'; both.sessions['Product Director'].tokens = 250000;
  const g = strip({ ...base, canOp: true, session: both })[0];
  assert.deepEqual([g.tone, g.n, g.text], ['none', 1, 'Product Director']);   // 비우기 좋음이 있으면 그쪽 글자
  assert.equal(sessionHeading(sessionView(doc, NOW)), '지금 비울 세션 2개');
  doc.sessions = {};
  assert.equal(sessionTile(sessionView(doc, NOW)).text, '비울 세션 없음');
  assert.equal(sessionHeading(sessionView(doc, NOW)), '지금 비울 세션이 없습니다');
});

test('when: 오늘이면 시각만, 아니면 날짜와 시각(한국)', () => {
  assert.equal(when('2026-12-22T04:05:00.000Z', NOW), '13:05');
  assert.equal(when('2026-12-21T13:00:00.000Z', NOW), '12/21 22:00');
  assert.equal(when(null, NOW), '–');
});

// ─── 설치 ───
import { plist, checkSha, FILES, JOBS, nodePath } from './session-reset-install.mjs';

test('설치: plist 에는 node 절대 경로·고정 사본·명령만 있고, 비밀 값·환경 변수·자료 위치 인자가 없다', () => {
  const sha = 'a'.repeat(40);
  for (const j of JOBS) {
    const x = plist('/Users/u', sha, j);
    assert.equal(nodePath('/Users/u'), '/Users/u/.local/node/bin/node');
    assert.match(x, new RegExp(`<string>${nodePath('/Users/u')}</string>\\s*<string>/Users/u/PriSincera-ops/session_reset/bin/${sha}/ci/session-reset.mjs</string>\\s*<string>${j.cmd}</string>\\s*</array>`));
    assert.doesNotMatch(x, /EnvironmentVariables|--dry-run|--home|--state|--now|token|secret|KeepAlive|RunAtLoad/i);
    assert.match(x, new RegExp(`<key>StandardErrorPath</key><string>/Users/u/PriSincera-ops/session_reset/${j.cmd}.log</string>`));
  }
  assert.deepEqual(JOBS.map((j) => j.minutes[0]), [1, 4]);
});

test('설치: sha 는 40자리, origin/main 에 병합된 것만', () => {
  assert.throws(() => checkSha('abc123'), /40자리/);
  assert.throws(() => checkSha('f'.repeat(40)), /병합된 커밋이 아닙니다/);
});

test('설치: 고정 사본의 파일끼리만 import 한다(작업 폴더를 부르지 않는다)', () => {
  const root = new URL('../', import.meta.url);
  for (const f of FILES) {
    const src = fs.readFileSync(new URL(f, root), 'utf8');
    for (const m of src.matchAll(/^import[^'"]*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1]));
      assert.ok(FILES.includes(target), `${f} → ${target}`);
    }
  }
});

test('대시보드: 세션 칸은 sessionNow 로 판정 — 켜 둔 채 30분이 지나면 다시 불러오지 않아도 갱신 안 됨', () => {
  const base = { got: { work: true, jobs: true, mail: true, ai: true, trial: true, session: true }, counts: { overdue: 0, qa: 0 }, jobs: [], logs: [], providers: [], trial: {}, canOp: true, now: NOW.getTime() };
  const doc = goodStatus(); doc.updatedAt = NOW.toISOString();
  assert.equal(strip({ ...base, session: doc, sessionNow: NOW.getTime() + 29 * MIN })[0].tone, 'none');
  assert.deepEqual([strip({ ...base, session: doc, sessionNow: NOW.getTime() + 31 * MIN })[0].text], ['갱신 안 됨']);
  const src = fs.readFileSync(new URL('../src/components/admin/dashboard/Dashboard.jsx', import.meta.url), 'utf8');
  assert.match(src, /setInterval\(\(\) => setClock\(Date\.now\(\)\), 60e3\)/);
  assert.match(src, /<SessionArea session=\{session\} now=\{sessionNow\}/);
});
