#!/usr/bin/env node
/**
 * 담당별 토큰 사용량 CLI — Service Operator 가 이 Mac 에서 손으로 실행한다 (WL:FWaIFg7rVyj6XEHHGxyE).
 *
 *   node ci/token-usage.mjs collect                                  세션 기록을 집계해 결과 파일만 만든다. 아무것도 올리지 않는다
 *   node ci/token-usage.mjs push                                     결과 파일을 검사한 뒤 Firestore 에 올린다
 *   node ci/token-usage.mjs push --replace <날짜> --reason "<이유>"   그 날짜만, 값이 줄어도 바꾼다. Product Director 지시가 있을 때만
 *
 * 세션 기록에는 대화 글이 들어 있다. 그래서
 *   - 설정 파일에 적힌 폴더만 읽고, 상위 폴더는 나열하지 않는다. 심볼릭 링크는 거절한다.
 *   - 한 줄에서 메시지 id·시각·모델·토큰 숫자·세션 이름만 꺼내고 줄은 버린다. id 는 중복을 빼는 데만 쓰고 남기지 않는다.
 *   - 오류가 나도 줄 내용, 파일 이름, 경로를 출력하지 않는다. 건수만 알린다(JSON 오류 글에는 원문이 섞일 수 있다).
 * 폴더 이름에는 계정 이름이 들어 있어 레포에 적지 않는다 — 설정 파일은 ~/PriSincera-ops/token_usage/config.json(권한 600).
 * 결과 파일의 항목은 올리는 값과 같다: 날짜, 담당, 종류별 합, 환산, 집계 시각. 인증은 gcloud ADC.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { todayKST } from '../src/data/worklogModel.mjs';
import { USAGE_COL, START_DATE, OTHER, USAGE_ROLES, KINDS, FIELDS, TokenUsageError, isDate, checkDay, checkDays, dayTotals, shrank } from '../token-usage-store.mjs';

/**
 * 공식 요금($/100만 토큰) — 새 입력, 캐시 쓰기 5분, 캐시 쓰기 1시간, 캐시 읽기, 출력.
 * 출처: Claude API 공식 요금 페이지, 2026-12-13 확인. 표에 없는 모델이 나오면 추정하지 않고 멈춘다.
 */
export const PRICES = {
  'claude-opus-5-5': [4, 5, 8, 0.2, 20],
  'claude-opus-5': [5, 6.25, 10, 0.5, 25],
  'claude-opus-4-8': [5, 6.25, 10, 0.5, 25],
  'claude-sonnet-5-5': [2, 2.5, 4, 0.1, 10],
  'claude-haiku-5-5': [0.1, 0.125, 0.2, 0.01, 0.5],
  'claude-haiku-4-5': [1, 1.25, 2, 0.1, 5],
  'claude-haiku-4-5-20251001': [1, 1.25, 2, 0.1, 5],
  'claude-fable-5': [10, 12.5, 20, 1, 50],
  'claude-fable-5-2': [8, 10, 16, 0.2, 40],
};
// Haiku 5.5 는 요청 하나의 입력(캐시 포함)이 10만 토큰을 넘으면 요금이 5배다
const HAIKU_LONG = [0.5, 0.625, 1, 0.05, 2.5];
const HAIKU_LONG_FROM = 100_000;
const BASE_PRICE = 4;                         // Opus 5.5 새 입력 — '새 입력 1토큰 = 1'

const priceOf = (model, t) => (model === 'claude-haiku-5-5' && t[0] + t[1] + t[2] + t[3] > HAIKU_LONG_FROM ? HAIKU_LONG : Object.hasOwn(PRICES, model) ? PRICES[model] : null);
export const weigh = (model, t) => { const p = priceOf(model, t); return p && p.reduce((n, x, i) => n + x * t[i], 0) / BASE_PRICE; };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const FOLDER = /^[A-Za-z0-9_-]{1,200}$/;      // '/', '..', '*' 는 여기서 걸린다
const kstDate = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;

/** 폴더인지 본다. 링크면 멈추고, 없으면 null */
function dirEntries(dir) {
  let st;
  try { st = fs.lstatSync(dir); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (st.isSymbolicLink()) throw new TokenUsageError('심볼릭 링크가 있어 멈췄습니다');
  if (!st.isDirectory()) throw new TokenUsageError('폴더가 아닌 것이 있어 멈췄습니다');
  return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** 설정 파일 — 남이 읽을 수 있거나 링크면 쓰지 않는다 */
export function readConfig(file) {
  const raw = readPrivate(file, '설정 파일');
  let c; try { c = JSON.parse(raw); } catch { throw new TokenUsageError('설정 파일을 해석하지 못했습니다'); }
  const list = c && Array.isArray(c.folders) ? c.folders : [];
  if (!list.length || list.length > 10 || !list.every((f) => typeof f === 'string' && FOLDER.test(f))) throw new TokenUsageError('설정 파일의 폴더 이름이 정해진 모양이 아닙니다');
  return [...new Set(list)];
}

function readPrivate(file, what) {
  let st;
  try { st = fs.lstatSync(file); } catch { throw new TokenUsageError(`${what}이 없습니다`); }
  if (st.isSymbolicLink() || !st.isFile()) throw new TokenUsageError(`${what}이 일반 파일이 아닙니다`);
  if (st.mode & 0o077) throw new TokenUsageError(`${what} 권한이 600 이 아닙니다`);
  return fs.readFileSync(file, 'utf8');
}

/** 읽을 파일 목록: 폴더의 세션 파일과 <세션>/subagents 의 파일뿐 */
function listFiles(base, folders) {
  const files = []; let missing = 0;
  const add = (dir, e, session, main) => {
    if (e.isSymbolicLink()) throw new TokenUsageError('심볼릭 링크가 있어 멈췄습니다');
    if (e.isFile()) files.push({ path: path.join(dir, e.name), session, main });
  };
  for (const f of folders) {
    const dir = path.join(base, f);
    const entries = dirEntries(dir);
    if (!entries) { missing++; continue; }
    for (const e of entries) {
      if (e.name.endsWith('.jsonl') && UUID.test(e.name.slice(0, -6))) add(dir, e, e.name.slice(0, -6), true);
      else if (UUID.test(e.name)) {
        if (e.isSymbolicLink()) throw new TokenUsageError('심볼릭 링크가 있어 멈췄습니다');
        if (!e.isDirectory()) continue;
        const sub = path.join(dir, e.name, 'subagents');
        for (const s of dirEntries(sub) || []) if (s.name.endsWith('.jsonl')) add(sub, s, e.name, false);
      }
    }
  }
  return { files, missing };
}

/** 한 줄씩. O_NOFOLLOW — 목록을 만든 뒤 링크로 바뀌어도 따라가지 않는다 */
async function* lines(file) {
  const fh = await fs.promises.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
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

/**
 * 집계. 돌려주는 값에는 날짜·담당·숫자만 있다.
 * @returns {{ days: object[], stats: { files: number, missing: number, broken: number, messages: number } }}
 */
export async function collect({ base, folders, now = new Date() }) {
  const { files, missing } = listFiles(base, folders);
  if (!files.length) throw new TokenUsageError('읽을 세션 기록이 없습니다');
  const best = new Map();                     // 메시지 id → { session, date, model, t } (메모리에만)
  const names = new Map();                    // 세션 → 마지막 이름
  let broken = 0;
  for (const f of files) {
    for await (const l of lines(f.path)) {
      if (!l.includes('"usage"') && !l.includes('"agent-name"') && !l.includes('"custom-title"')) continue;
      let o; try { o = JSON.parse(l); } catch { broken++; continue; }
      if (f.main && (o?.type === 'agent-name' || o?.type === 'custom-title')) { names.set(f.session, o.type === 'agent-name' ? o.agentName : o.customTitle); continue; }
      if (o?.type !== 'assistant' || !o.message?.usage || typeof o.message.id !== 'string') continue;
      const u = o.message.usage, c = u.cache_creation, w = u.cache_creation_input_tokens ?? 0;
      const h1 = c?.ephemeral_1h_input_tokens ?? 0, m5 = c ? (c.ephemeral_5m_input_tokens ?? 0) : w;
      const t = [u.input_tokens ?? 0, m5, h1, u.cache_read_input_tokens ?? 0, u.output_tokens ?? 0];
      const ms = Date.parse(o.timestamp);
      if (!t.every(isCount) || Number.isNaN(ms)) { broken++; continue; }
      if (ms > now.getTime()) continue;
      if (t.every((n) => n === 0)) continue;  // 내부 표시용 줄
      const prev = best.get(o.message.id);
      if (!prev || t[4] > prev.t[4]) best.set(o.message.id, { session: f.session, date: kstDate(ms), model: String(o.message.model), t });
    }
  }

  const today = todayKST(now), unknown = new Map(), days = new Map();
  let messages = 0;
  for (const { session, date, model, t } of best.values()) {
    if (date < START_DATE || date > today) continue;
    const weighted = weigh(model, t);
    if (weighted === null) { unknown.set(model, (unknown.get(model) || 0) + 1); continue; }
    messages++;
    const role = USAGE_ROLES.includes(names.get(session)) ? names.get(session) : OTHER;
    if (!days.has(date)) days.set(date, {});
    const r = (days.get(date)[role] ||= Object.fromEntries(FIELDS.map((k) => [k, 0])));
    KINDS.forEach((k, i) => { r[k] += t[i]; });
    r.weighted += weighted;
  }
  if (unknown.size) {
    const safe = [...unknown].filter(([m]) => /^[A-Za-z0-9._-]{1,60}$/.test(m)), hidden = [...unknown].filter(([m]) => !/^[A-Za-z0-9._-]{1,60}$/.test(m)).reduce((n, [, k]) => n + k, 0);
    throw new TokenUsageError(`요금표에 없는 모델이 있어 멈췄습니다: ${[...safe.map(([m, n]) => `${m} ${n}건`), ...(hidden ? [`이름을 적을 수 없는 모델 ${hidden}건`] : [])].join(', ')}`);
  }
  const updatedAt = now.toISOString();
  const out = [...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, roles]) => ({
    date, updatedAt,
    roles: Object.fromEntries(USAGE_ROLES.filter((r) => roles[r]).map((r) => [r, { ...roles[r], weighted: Math.round(roles[r].weighted) }])),
  }));
  return { days: checkDays(out, today), stats: { files: files.length, missing, broken, messages } };
}

function privateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(dir);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new TokenUsageError('결과 폴더가 일반 폴더가 아닙니다');
  if (st.mode & 0o077) throw new TokenUsageError('결과 폴더 권한이 700 이 아닙니다');
}

/** 새 파일을 600 으로 쓰고 이름을 바꿔 끼운다 — 반쯤 쓴 파일이 남지 않는다 */
function writePrivate(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600, flag: 'wx' });
  fs.renameSync(tmp, file);
}

const sameRoles = (a, b) => {
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every((r) => b[r] && FIELDS.every((f) => a[r][f] === b[r][f]));
};

/**
 * 올리기. 날짜마다 트랜잭션 하나에서 읽고, 비교하고, 쓴다.
 * 줄어든 날짜는 건드리지 않고 알린다. 값이 같은 지난 날짜는 다시 쓰지 않고, 마지막 날짜만 집계 시각을 새로 적는다.
 */
export async function push({ db, days, replace = '', backup, now = new Date() }) {
  const today = todayKST(now);
  checkDays(days, today);
  const last = days.map((d) => d.date).sort().at(-1);
  const targets = replace ? days.filter((d) => d.date === replace) : days;
  if (replace && !targets.length) throw new TokenUsageError('결과 파일에 그 날짜가 없습니다');
  const res = { saved: [], same: [], kept: [] };
  for (const day of targets) {
    const ref = db.collection(USAGE_COL).doc(day.date);
    const kind = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists ? snap.data() : null;
      if (cur) checkDay(cur, today);
      if (cur && cur.updatedAt > day.updatedAt) throw new TokenUsageError(`${day.date}: 저장된 값이 더 나중에 집계한 것입니다. collect 부터 다시 하세요`);
      if (cur && replace) await backup(cur);  // 바꾸기 전 값을 먼저 남긴다. 남기지 못하면 여기서 멈춘다
      if (cur && !replace && shrank(day, cur)) return 'kept';
      if (cur && !replace && day.date !== last && sameRoles(day.roles, cur.roles)) return 'same';
      tx.set(ref, day);
      return 'saved';
    });
    res[kind].push(day.date);
  }
  return res;
}

export function parseArgs(argv) {
  const [cmd, ...rest] = argv; const opt = {};
  for (let i = 0; i < rest.length; i += 2) {
    const k = rest[i], v = rest[i + 1];
    if (cmd !== 'push' || !['--replace', '--reason'].includes(k) || v == null) throw new TokenUsageError('명령: collect | push [--replace <날짜> --reason "<이유>"]');
    opt[k.slice(2)] = v;
  }
  if (!['collect', 'push'].includes(cmd)) throw new TokenUsageError('명령: collect | push [--replace <날짜> --reason "<이유>"]');
  if (Boolean(opt.replace) !== Boolean(opt.reason && opt.reason.trim())) throw new TokenUsageError('--replace 는 --reason 과 함께 씁니다');
  if (opt.replace && !isDate(opt.replace)) throw new TokenUsageError('--replace 날짜 모양이 다릅니다');
  return { cmd, opt };
}

const M = (n) => (n / 1e6).toFixed(2);

export async function runCli(argv, { home = os.homedir(), getDb, out = console.log, now = new Date() }) {
  const { cmd, opt } = parseArgs(argv);
  const dir = path.join(home, 'PriSincera-ops', 'token_usage');
  const file = path.join(dir, 'usage.json');
  privateDir(dir);
  if (cmd === 'collect') {
    const r = await collect({ base: path.join(home, '.claude', 'projects'), folders: readConfig(path.join(dir, 'config.json')), now });
    writePrivate(file, r.days);
    out(`집계: 파일 ${r.stats.files}개, 메시지 ${r.stats.messages}건, 읽지 못한 줄 ${r.stats.broken}건${r.stats.missing ? `, 없는 폴더 ${r.stats.missing}개` : ''}`);
    out('날짜\t환산(백만)\t종류별 합(백만: 새 입력, 쓰기 5분, 쓰기 1시간, 읽기, 출력)');
    for (const d of r.days) { const t = dayTotals(d); out(`${d.date}\t${M(t.weighted)}\t${KINDS.map((k) => M(t[k])).join(', ')}`); }
    out('아직 올리지 않았습니다. 값을 확인한 뒤 push 를 실행하세요.');
    return r;
  }
  let days; try { days = JSON.parse(readPrivate(file, '결과 파일')); } catch (e) { throw e instanceof TokenUsageError ? e : new TokenUsageError('결과 파일을 해석하지 못했습니다'); }
  checkDays(days, todayKST(now));             // 파일을 읽은 뒤 다시 검사 — 통과하기 전에는 DB 를 열지 않는다
  const r = await push({
    db: await getDb(), days, replace: opt.replace, now,
    backup: async (old) => {
      const b = path.join(dir, `replaced_${old.date}_${now.toISOString().replace(/[:.]/g, '-')}.json`);
      if (!fs.existsSync(b)) writePrivate(b, old);   // 트랜잭션이 다시 돌아도 한 번만
    },
  });
  out(`저장 ${r.saved.length}일${r.saved.length ? ` (${r.saved.join(', ')})` : ''} · 그대로 ${r.same.length}일`);
  if (r.kept.length) out(`저장된 값보다 줄어 올리지 않은 날짜: ${r.kept.join(', ')} — 기록이 지워졌을 수 있습니다. Product Director 에게 알리세요.`);
  if (opt.replace) out(`${opt.replace} 의 옛 값을 결과 폴더에 보관했습니다. 작업 일지에 날짜와 이유를 남기세요.`);
  return r;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await runCli(process.argv.slice(2), { getDb: async () => (await import('../pipeline/src/lib/firestore.mjs')).db });
    process.exit(0);
  } catch (e) {
    // 예상 밖 오류 글에는 경로나 원문이 섞일 수 있어 출력하지 않는다
    console.error(e instanceof TokenUsageError ? `오류: ${e.message}` : '실패: 예상하지 못한 오류로 멈췄습니다');
    process.exit(1);
  }
}
