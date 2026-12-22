#!/usr/bin/env node
/**
 * 세션 비우기 관리 — Mac 에서 10분마다 도는 프로그램 (WL:zSwvW700vJXZqPfqX2ca)
 *
 *   node ci/session-reset.mjs measure     세션 길이를 재고, 판정하고, Mac 알림을 띄운다. 네트워크를 쓰지 않는다
 *   node ci/session-reset.mjs upload      measure 가 남긴 status.json 을 Firestore session_reset/current 에 덮어쓴다
 *   node ci/session-reset.mjs measure --dry-run [--now <ISO 시각>] [--home <폴더>] [--state <폴더>]
 *       시험 모드(QC용). 알림을 띄우지 않고 띄울 글만 출력한다. 올리기는 부르지 않는다.
 *       --state 가 없으면 아무 파일도 쓰지 않는다. --now·--home·--state 는 --dry-run 과 함께일 때만 받는다.
 *
 * 설치·끄기는 ci/session-reset-install.mjs. 실제 실행은 병합 커밋에서 꺼낸 고정 사본으로 한다.
 *
 * 세션 기록에는 대화 글이 들어 있다. 그래서
 *   - 설정 파일(~/PriSincera-ops/token_usage/config.json)에 적힌 폴더만 읽는다. 심볼릭 링크는 거절하고 O_NOFOLLOW 로 연다.
 *   - 파일마다 앞 64KB 에서 이름 줄(agent-name)과 첫 시각만 꺼낸다. 이름이 정해진 역할이 아니거나 없으면 건너뛰고 건수만 센다.
 *   - 역할마다 시작 시각이 가장 늦은 대화만 끝까지 읽는다. 꺼내는 값은 마지막 답의 토큰 숫자, 그 시각, 자동 요약 횟수뿐이다.
 *   - 인계 메모는 열지 않고 고친 시각만 본다.
 *   - 오류가 나도 줄 내용, 파일 이름, 경로, 토큰, 응답 본문을 출력하지 않는다.
 * 남기는 파일(~/PriSincera-ops/session_reset/, 폴더 700·파일 600, 올리지 않음): status.json, sent.json, upload_state.json, 로그.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { readConfig } from './token-usage.mjs';
import {
  ROLES, LIMITS, STATUS_COL, STATUS_DOC, UPLOAD_REASONS, SessionResetError,
  judge, pickLatest, pickNotices, pickUploadNotice, markSent, seedSent, checkSent, checkStatus,
} from '../src/data/sessionReset.mjs';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const HEAD_BYTES = 64 * 1024;
const RUN_LIMIT_MS = 120e3;
const LOCK_STALE_MS = 15 * 60e3;
const PROJECT = 'prisincera';
export const HOSTS = ['oauth2.googleapis.com', 'firestore.googleapis.com'];
export const DOC_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${STATUS_COL}/${STATUS_DOC}`;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export const paths = (home) => {
  const dir = path.join(home, 'PriSincera-ops', 'session_reset');
  return {
    dir,
    status: path.join(dir, 'status.json'),
    sent: path.join(dir, 'sent.json'),
    upload: path.join(dir, 'upload_state.json'),
    lock: path.join(dir, 'run.lock'),
    projects: path.join(home, '.claude', 'projects'),
    config: path.join(home, 'PriSincera-ops', 'token_usage', 'config.json'),
    handoff: path.join(home, 'PriSincera-ops', 'handoff'),
    adc: path.join(home, '.config', 'gcloud', 'application_default_credentials.json'),
  };
};

// ─── 파일 ───

function privateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(dir);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new SessionResetError('기록 폴더가 일반 폴더가 아닙니다');
  if (st.mode & 0o077) throw new SessionResetError('기록 폴더 권한이 700 이 아닙니다');
}

/** 600 인 일반 파일만 읽는다. 없으면 null */
function readPrivate(file) {
  let st;
  try { st = fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return null; throw new SessionResetError('기록 파일을 읽지 못했습니다'); }
  if (st.isSymbolicLink() || !st.isFile()) throw new SessionResetError('기록 파일이 일반 파일이 아닙니다');
  if (st.mode & 0o077) throw new SessionResetError('기록 파일 권한이 600 이 아닙니다');
  return fs.readFileSync(file, 'utf8');
}

/** 새 파일을 600 으로 쓰고 이름을 바꿔 끼운다 */
function writePrivate(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  try { fs.unlinkSync(tmp); } catch { /* 없음 */ }
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600, flag: 'wx' });
  fs.renameSync(tmp, file);
}

const readJson = (file) => { const raw = readPrivate(file); if (raw === null) return null; try { return JSON.parse(raw); } catch { return undefined; } };

/** 겹쳐 돌지 않게. 15분 넘은 잠금은 남은 찌꺼기로 본다 */
function takeLock(file, now) {
  try {
    fs.writeFileSync(file, String(now.getTime()), { mode: 0o600, flag: 'wx' });
  } catch (e) {
    if (e.code !== 'EEXIST') throw new SessionResetError('잠금 파일을 만들지 못했습니다');
    const st = fs.lstatSync(file);
    if (now.getTime() - st.mtimeMs < LOCK_STALE_MS) return null;
    fs.unlinkSync(file);
    fs.writeFileSync(file, String(now.getTime()), { mode: 0o600, flag: 'wx' });
  }
  return () => { try { fs.unlinkSync(file); } catch { /* 이미 없음 */ } };
}

// ─── 세션 기록 읽기 ───

/** 폴더 안의 메인 대화 파일. 링크면 멈춘다 */
function listFiles(base, folders) {
  const out = []; let missing = 0;
  for (const f of folders) {
    const dir = path.join(base, f);
    let st;
    try { st = fs.lstatSync(dir); } catch { missing++; continue; }
    if (st.isSymbolicLink() || !st.isDirectory()) throw new SessionResetError('세션 폴더가 일반 폴더가 아닙니다');
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.name.endsWith('.jsonl') || !UUID.test(e.name.slice(0, -6))) continue;
      if (e.isSymbolicLink()) throw new SessionResetError('심볼릭 링크가 있어 멈췄습니다');
      if (e.isFile()) out.push(path.join(dir, e.name));
    }
  }
  return { files: out, missing };
}

const openNoFollow = (file) => fs.promises.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);

/** 앞 64KB 의 온전한 줄에서 이름과 첫 시각 */
export async function readHead(file) {
  const fh = await openNoFollow(file);
  try {
    const buf = Buffer.alloc(HEAD_BYTES);
    const { bytesRead } = await fh.read(buf, 0, HEAD_BYTES, 0);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    const ls = text.split('\n');
    if (bytesRead === HEAD_BYTES) ls.pop();               // 잘린 마지막 줄은 버린다
    let role = null, startedAt = null;
    for (const l of ls) {
      if (!role && l.includes('"agent-name"')) { try { const o = JSON.parse(l); if (o?.type === 'agent-name' && typeof o.agentName === 'string') role = o.agentName; } catch { /* 건너뜀 */ } }
      if (!startedAt && l.includes('"timestamp"')) { try { const o = JSON.parse(l); if (typeof o?.timestamp === 'string' && !Number.isNaN(Date.parse(o.timestamp))) startedAt = new Date(o.timestamp).toISOString(); } catch { /* 건너뜀 */ } }
      if (role && startedAt) break;
    }
    return { role, startedAt };
  } finally { await fh.close(); }
}

async function* lines(file) {
  const fh = await openNoFollow(file);
  try {
    let rest = '';
    for await (const chunk of fh.createReadStream({ encoding: 'utf8', autoClose: false })) {
      const i = chunk.lastIndexOf('\n');
      if (i < 0) { rest += chunk; continue; }
      const part = (rest + chunk.slice(0, i)).split('\n');
      rest = chunk.slice(i + 1);
      yield* part;
    }
    if (rest) yield rest;
  } finally { await fh.close(); }
}

/** 끝까지 읽어 마지막 답의 길이·시각과 자동 요약 횟수 */
export async function readBody(file) {
  let tokens = 0, lastAt = null, compactions = 0, broken = 0;
  for await (const l of lines(file)) {
    if (l.includes('"compact_boundary"')) {
      try { if (JSON.parse(l)?.subtype === 'compact_boundary') compactions++; } catch { broken++; }
      continue;
    }
    if (!l.includes('"usage"')) continue;
    let o; try { o = JSON.parse(l); } catch { broken++; continue; }
    const u = o?.message?.usage;
    if (o?.type !== 'assistant' || o.isSidechain || !u || o.message.model === '<synthetic>') continue;
    const t = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    const ms = Date.parse(o.timestamp);
    if (!Number.isSafeInteger(t) || t <= 0 || Number.isNaN(ms)) continue;
    tokens = t; lastAt = new Date(ms).toISOString();
  }
  return { tokens, lastAt, compactions, broken };
}

/** 인계 메모의 고친 시각 — 링크이거나 없으면 null(낡음) */
function handoffAt(dir, role) {
  try {
    const st = fs.lstatSync(path.join(dir, `${role}.md`));
    return st.isFile() ? new Date(st.mtimeMs).toISOString() : null;
  } catch { return null; }
}

/**
 * 잰다. 돌려주는 값에는 역할 이름·숫자·시각만 있다.
 * @returns {{ status: object, sessions: object[], stats: object }}
 */
export async function measure({ p, now }) {
  const { files, missing } = listFiles(p.projects, readConfig(p.config));
  const heads = []; let unnamed = 0;
  for (const f of files) {
    const h = await readHead(f);
    if (!h.role || !ROLES.includes(h.role) || !h.startedAt) { unnamed++; continue; }
    heads.push({ ...h, file: f });
  }
  const sessions = []; let broken = 0;
  for (const c of pickLatest(heads)) {
    const b = await readBody(c.file);
    broken += b.broken;
    const s = {
      role: c.role, startedAt: c.startedAt, tokens: b.tokens,
      lastActiveAt: b.lastAt && b.lastAt > c.startedAt ? b.lastAt : c.startedAt,
      handoffAt: handoffAt(p.handoff, c.role), compactions: b.compactions,
    };
    sessions.push({ ...s, ...judge(s, now) });
  }
  const status = {
    updatedAt: now.toISOString(),
    sessions: Object.fromEntries(sessions.map(({ role, state, memoFirst, tokens, startedAt, lastActiveAt, handoffAt: h, compactions }) => [role, { state, memoFirst, tokens, startedAt, lastActiveAt, handoffAt: h, compactions }])),
  };
  checkStatus(status);
  return { status, sessions, stats: { files: files.length, unnamed, missing, broken } };
}

// ─── 알림 ───

/** 글자는 osascript 문장에 끼워 넣지 않고 인자로만 넘긴다 */
export function osascriptArgs({ title, body, sound }) {
  return ['-e', 'on run argv',
    '-e', sound ? 'display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"' : 'display notification (item 2 of argv) with title (item 1 of argv)',
    '-e', 'end run', title, body];
}

export const macNotify = (n) => new Promise((resolve, reject) => {
  execFile('/usr/bin/osascript', osascriptArgs(n), { timeout: 15e3 }, (err) => (err ? reject(new SessionResetError('알림을 띄우지 못했습니다')) : resolve()));
});

/** 보냄 기록 — 없으면 빈 기록, 깨졌으면 옮겨 두고 null(= 이번에는 알리지 않고 지금 대상을 보냄으로 적는다) */
function loadSent(p, now, log) {
  let v; let bad = false;
  try { v = readJson(p.sent); } catch { bad = true; }
  if (!bad && v === null) return {};
  if (!bad && v !== undefined) { try { return checkSent(v); } catch { bad = true; } }
  const moved = path.join(p.dir, `sent.broken-${now.toISOString().replace(/[:.]/g, '-')}.json`);
  try { fs.renameSync(p.sent, moved); fs.chmodSync(moved, 0o600); } catch { /* 옮기지 못해도 새로 쓴다 */ }
  log('보냄 기록이 깨져 옮겨 두고 새로 시작합니다(이번에는 알리지 않음)');
  return null;
}

/** 옮겨 둔 깨진 기록은 7일 뒤 지운다 */
function pruneBroken(dir, now) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isFile() || !/^sent\.broken-.*\.json$/.test(e.name)) continue;
    const f = path.join(dir, e.name);
    if (now.getTime() - fs.lstatSync(f).mtimeMs > LIMITS.KEEP_SENT_MS) fs.unlinkSync(f);
  }
}

/**
 * measure 한 번. dry 면 알림 대신 out 으로 글을 내고, state 가 없으면 파일을 쓰지 않는다.
 */
export async function runMeasure({ home, stateDir = null, dry = false, now = new Date(), notify = macNotify, out = console.log, log = out }) {
  const p0 = paths(home);
  const p = stateDir ? { ...p0, dir: stateDir, ...Object.fromEntries(['status', 'sent', 'upload', 'lock'].map((k) => [k, path.join(stateDir, path.basename(p0[k]))])) } : p0;
  const write = !dry || Boolean(stateDir);
  if (write) privateDir(p.dir);
  const release = write ? takeLock(p.lock, now) : () => {};
  if (!release) { log('앞 실행이 아직 돌고 있어 건너뜁니다'); return { skipped: true }; }
  try {
    const m = await measure({ p, now });
    if (write) writePrivate(p.status, m.status);
    if (dry) for (const s of m.sessions) out(`${s.role}\t${s.tokens}\t${s.state}${s.memoFirst ? '(인계 메모 먼저)' : ''}\t요약 ${s.compactions}`);
    log(`측정: 세션 ${m.sessions.length}개, 파일 ${m.stats.files}개, 이름 없음 ${m.stats.unnamed}개, 읽지 못한 줄 ${m.stats.broken}건${m.stats.missing ? `, 없는 폴더 ${m.stats.missing}개` : ''}`);

    let sent = write ? loadSent(p, now, log) : {};
    if (write) pruneBroken(p.dir, now);
    if (sent === null) { writePrivate(p.sent, seedSent(m.sessions, now)); return { ...m, notice: null, seeded: true }; }

    const notice = pickNotices(m.sessions, sent, now);
    let upload = null; try { upload = write ? readJson(p.upload) : null; } catch { upload = null; }
    const up = pickUploadNotice(upload, sent, now);
    if (!notice && !up) { log('알림 없음'); return { ...m, notice: null }; }
    if (write) writePrivate(p.sent, sent);   // 쓸 수 있는지 먼저 본다 — 못 쓰면 여기서 멈춰 되풀이하지 않는다

    for (const n of [notice, up].filter(Boolean)) {
      if (dry) out(`[시험] 알림: ${n.title}\n${n.body}${n.sound ? '\n(소리)' : ''}`);
      else await notify(n);                  // 실패하면 던진다 — 보냄으로 적지 않는다
      sent = n.key ? { ...sent, [n.key]: { good: now.toISOString() } } : markSent(sent, n.items, now);
      if (write) writePrivate(p.sent, sent);
    }
    log(`알림: ${notice ? notice.items.length : 0}건${up ? ', 올리기 멈춤 1건' : ''}`);
    return { ...m, notice, upNotice: up };
  } finally { release(); }
}

// ─── 올리기 ───

/** 보내는 곳은 두 곳뿐 */
function guardedFetch(fetchImpl) {
  return (url, init) => {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !HOSTS.includes(u.hostname)) throw new SessionResetError('정해진 곳이 아닌 주소입니다');
    if (u.hostname === 'firestore.googleapis.com' && url.split('?')[0] !== DOC_URL) throw new SessionResetError('정해진 문서가 아닙니다');
    return fetchImpl(url, init);
  };
}

class UploadFail extends Error {
  constructor(reason, http = 0) { super(reason); this.reason = reason; this.http = http; }
}

/** Firestore REST 값 */
export function toFields(o) {
  const v = (x) => (x === null ? { nullValue: null }
    : typeof x === 'boolean' ? { booleanValue: x }
      : Number.isSafeInteger(x) ? { integerValue: String(x) }
        : typeof x === 'string' ? { stringValue: x }
          : { mapValue: { fields: toFields(x) } });
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, v(x)]));
}

/** ADC(사용자) 로 access token — refresh token 과 결과는 메모리에만 */
async function accessToken(adcFile, f) {
  let adc;
  try {
    const st = fs.lstatSync(adcFile);
    if (st.isSymbolicLink() || !st.isFile()) throw new Error();
    adc = JSON.parse(fs.readFileSync(adcFile, 'utf8'));
  } catch { throw new UploadFail('auth'); }
  if (adc?.type !== 'authorized_user' || typeof adc.refresh_token !== 'string') throw new UploadFail('auth');
  let res;
  try {
    res = await f(TOKEN_URL, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: adc.refresh_token, client_id: adc.client_id, client_secret: adc.client_secret }),
      signal: AbortSignal.timeout(20e3),
    });
  } catch (e) { if (e instanceof SessionResetError) throw e; throw new UploadFail('network'); }
  if (!res.ok) throw new UploadFail(res.status >= 500 ? 'server' : 'auth', res.status);
  let tok; try { tok = (await res.json())?.access_token; } catch { tok = null; }
  if (typeof tok !== 'string') throw new UploadFail('auth', res.status);
  const quota = typeof adc.quota_project_id === 'string' && /^[a-z][a-z0-9-]{4,29}$/.test(adc.quota_project_id) ? adc.quota_project_id : PROJECT;
  return { tok, quota };
}

export async function runUpload({ home, now = new Date(), fetchImpl = globalThis.fetch, log = console.log }) {
  const p = paths(home);
  privateDir(p.dir);
  let prev = null; try { prev = readJson(p.upload) || null; } catch { prev = null; }
  const f = guardedFetch(fetchImpl);
  try {
    let status;
    try { status = checkStatus(JSON.parse(readPrivate(p.status) ?? 'null')); } catch { throw new UploadFail('invalid'); }
    const { tok, quota } = await accessToken(p.adc, f);
    let res;
    try {
      res = await f(DOC_URL, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json', 'x-goog-user-project': quota },
        body: JSON.stringify({ fields: toFields(status) }),
        signal: AbortSignal.timeout(20e3),
      });
    } catch (e) { if (e instanceof SessionResetError) throw e; throw new UploadFail('network'); }
    if (!res.ok) throw new UploadFail(res.status === 401 || res.status === 403 ? 'auth' : res.status >= 500 ? 'server' : 'other', res.status);
    writePrivate(p.upload, { lastOkAt: now.toISOString(), reason: null, failSince: null });
    log('올리기: 성공');
    return { ok: true };
  } catch (e) {
    const reason = e instanceof UploadFail && UPLOAD_REASONS.includes(e.reason) ? e.reason : 'other';
    const failSince = prev?.reason === reason && typeof prev.failSince === 'string' ? prev.failSince : now.toISOString();
    writePrivate(p.upload, { lastOkAt: typeof prev?.lastOkAt === 'string' ? prev.lastOkAt : null, reason, failSince });
    log(`올리기 실패: ${reason}${e instanceof UploadFail && e.http ? ` (HTTP ${e.http})` : ''}`);
    return { ok: false, reason };
  }
}

// ─── 명령 ───

const USAGE = '명령: measure [--dry-run [--now <ISO 시각>] [--home <폴더>] [--state <폴더>]] | upload';

export function parseArgs(argv) {
  const [cmd, ...rest] = argv; const opt = { dry: false };
  if (!['measure', 'upload'].includes(cmd)) throw new SessionResetError(USAGE);
  for (let i = 0; i < rest.length; i++) {
    const k = rest[i];
    if (cmd === 'measure' && k === '--dry-run') { opt.dry = true; continue; }
    if (cmd !== 'measure' || !['--now', '--home', '--state'].includes(k) || rest[i + 1] == null) throw new SessionResetError(USAGE);
    opt[k.slice(2)] = rest[++i];
  }
  if ((opt.now || opt.home || opt.state) && !opt.dry) throw new SessionResetError('--now·--home·--state 는 --dry-run 과 함께 씁니다');
  if (opt.now && Number.isNaN(Date.parse(opt.now))) throw new SessionResetError('--now 시각 모양이 다릅니다');
  for (const k of ['home', 'state']) if (opt[k] && !path.isAbsolute(opt[k])) throw new SessionResetError(`--${k} 는 절대 경로입니다`);
  return { cmd, opt };
}

const stamp = (now) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

export async function runCli(argv, { home = os.homedir(), now = new Date(), out = console.log, notify, fetchImpl } = {}) {
  const { cmd, opt } = parseArgs(argv);
  const at = opt.now ? new Date(opt.now) : now;
  const log = (s) => out(`${stamp(at)} ${s}`);
  if (cmd === 'upload') return runUpload({ home, now: at, fetchImpl, log });
  return runMeasure({ home: opt.home || home, stateDir: opt.state || null, dry: opt.dry, now: at, notify, out, log });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // 예상 밖 오류 글에는 경로나 원문이 섞일 수 있어 출력하지 않는다. node 스택도 나오지 않게 맨 바깥에서 잡는다
  const fail = (e) => { console.error(`${stamp(new Date())} ${e instanceof SessionResetError ? `오류: ${e.message}` : '실패'}`); process.exit(1); };
  // 로그(launchd 가 표준 출력을 붙임)는 1MB 를 넘으면 비운다 — 줄마다 건수와 시각뿐이라 잃는 것이 적다
  try { const log = path.join(paths(os.homedir()).dir, `${process.argv[2]}.log`); if (/^(measure|upload)$/.test(process.argv[2]) && fs.lstatSync(log).size > 1 << 20) fs.truncateSync(log, 0); } catch { /* 없음 */ }
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
  setTimeout(() => { console.error('실패: 제한 시간을 넘겼습니다'); process.exit(1); }, RUN_LIMIT_MS).unref();
  try {
    await runCli(process.argv.slice(2));
    process.exit(0);
  } catch (e) { fail(e); }
}
