/**
 * 내부 보고서 저장소 — Firestore admin_reports/<id>, admin_report_groups/<id>
 * (WL:iKmUh9WYZZ2IeKlZOvfH 관문 A R1·R2·R7·R9 / WL:rZZU8Ofq0NLrsMBfYUrV 관문 A SEC-1214-43)
 * 서버(reports-api.mjs)·CLI(ci/report.mjs) 전용이라 src/ 밖(레포 루트)에 둔다 — 브라우저 번들에 들어가지 않는다.
 * DB 를 주입받는다(서버·CLI 는 Admin SDK, 테스트는 가짜). 보고서 원문은 레포에 두지 않는다.
 *
 *   admin_reports/<무작위 20자>        { title, kind, wl, html, bytes, sha256, createdAt, createdBy, group, ver }
 *   admin_report_groups/<무작위 20자>  { title, category, kind, status, due, approvedVer, approvedAt, approvals[],
 *                                       nextVer, versions[{ver,id,wl,note,createdAt}], createdAt, updatedAt, history[] }
 *
 * - id 는 이 파일이 crypto 로 만든다. 제목·날짜·파일명에서 만들지 않는다(R1).
 * - 본문 검사는 공용 validateReportHtml 하나(R3~R5·R8). 올리기와 묶음 고치기는 CLI 만 — 웹 쓰기 API 는 없다(R2).
 * - 본문 저장, 묶음에 판 추가, 작업 일지 연결을 한 트랜잭션으로 한다(R7). 판 번호는 그 안에서 nextVer 로 정하고 다시 쓰지 않는다.
 * - kind=sec 는 판마다 ISO 가 준 본문 해시가, 제목은 제목 해시가 있어야 한다(R9). 묶음의 종류는 바꿀 수 없다.
 * - 올린 본문은 고치거나 지우지 않는다. 뺀 판은 작업 일지에서 빼면 되고, 서버가 그 본문을 주지 않는다(openReport).
 */
import { createHash, randomInt } from 'node:crypto';
import { validateReportHtml, ReportHtmlError } from './src/data/reportHtml.mjs';
import { COL, WorklogError, REPORT_ID_RE, reportDocs, pushHistory, todayKST } from './src/data/worklogModel.mjs';
import { docsEntry } from './src/data/worklogStore.mjs';
import {
  FIRST_NOTE, SEC_NOTE, VERSIONS_MAX, groupTitle, groupNote, groupCategory, groupKind, groupDue, dateOrEmpty,
  versionLabel, isVisible, visibleVersions, publicGroup, pushGroupHistory,
} from './src/data/reportGroups.mjs';

export { ReportHtmlError };
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const WL_ID_RE = /^[A-Za-z0-9]{20}$/;
export const LIST_MAX = 200;
export const GROUP_LIST_MAX = 500;
const ITEM_FIELDS = ['reportDocs', 'deleted'];
const GROUP_FIELDS = ['title', 'category', 'kind', 'status', 'due', 'approvedVer', 'approvedAt', 'versions', 'updatedAt'];

/** 무작위 20자 [A-Za-z0-9] — crypto.randomInt(편향 없음) */
export function newReportId(rand = randomInt) {
  let s = '';
  for (let i = 0; i < 20; i++) s += ALNUM[rand(ALNUM.length)];
  return s;
}
export const sha256 = (s) => createHash('sha256').update(String(s), 'utf8').digest('hex');
const sameHash = (given, text) => String(given || '').toLowerCase() === sha256(text);

const assertId = (id, name = '보고서') => {
  if (typeof id !== 'string' || !REPORT_ID_RE.test(id)) throw new WorklogError(`${name} id 형식이 아닙니다`, 400);
};
const reportRef = (db, id) => db.collection(COL.REPORTS).doc(id);
const groupRef = (db, id) => db.collection(COL.REPORT_GROUPS).doc(id);
const itemRef = (db, id) => db.collection(COL.ITEMS).doc(id);

/** 판을 올린 작업들 → Map(작업 id → {reportDocs, deleted} | null). 필요한 두 칸만 읽는다. 읽지 못하면 던진다(뺀 판으로 보지 않는다). */
async function readItems(db, groups, reader = db) {
  const ids = [...new Set(groups.flatMap((g) => (g.versions || []).map((v) => v.wl)))];
  const out = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const snaps = await reader.getAll(...part.map((id) => itemRef(db, id)), { fieldMask: ITEM_FIELDS });
    snaps.forEach((s, k) => out.set(part[k], s.exists ? s.data() : null));
  }
  return out;
}

const assertIsoTitle = (kind, title, given) => {
  if (kind === 'sec' && !sameHash(given, title)) throw new WorklogError('보안 보고의 제목은 ISO 가 확인한 글자만 씁니다 — --iso-ok-title 이 제목 sha256 과 다릅니다');
};

/**
 * 보고서 올리기 — 새 문서의 1판(input.title) 또는 있는 문서의 새 판(input.group).
 * input: { html, wl, isoOk?, notSec?, title, category, kind, status, due?, isoOkTitle? } | { html, wl, isoOk?, notSec?, group, note, kind?, due? }
 * → { id, group, ver, bytes, sha256, wl, reportDocs }
 */
export async function putReport(db, input = {}, by, { now = new Date(), makeId = newReportId } = {}) {
  const { html, wl } = input;
  const bytes = validateReportHtml(html);                          // R3~R5·R8 — 걸리면 규칙·줄만 담아 거절
  if (typeof wl !== 'string' || !WL_ID_RE.test(wl)) throw new WorklogError('--wl 은 작업 일지 id(20자)입니다');
  const isNew = input.title != null;
  if (isNew === (input.group != null)) throw new WorklogError('새 문서면 --new "제목", 있는 문서의 새 판이면 --group <묶음 id> 하나를 줍니다');
  let fresh = null;
  if (isNew) {
    if (input.note != null) throw new WorklogError('새 문서의 1판에는 --note 를 적지 않습니다');
    if (!['pending', 'ref'].includes(input.status)) throw new WorklogError('--status 는 pending|ref 중 하나입니다(승인은 approve 로 적습니다)');
    const kind = groupKind(input.kind);
    const title = groupTitle(input.title);
    assertIsoTitle(kind, title, input.isoOkTitle);
    fresh = { title, category: groupCategory(input.category), kind, status: input.status, due: groupDue(input.due, input.status) };
  } else assertId(input.group, '묶음');
  const hash = sha256(html);
  const id = makeId();
  const gid = isNew ? makeId() : input.group;
  assertId(id); assertId(gid, '묶음');
  const at = now.toISOString();
  const who = String(by || 'unknown');

  return db.runTransaction(async (tx) => {
    const [item, clash, gsnap] = await Promise.all([tx.get(itemRef(db, wl)), tx.get(reportRef(db, id)), tx.get(groupRef(db, gid))]);
    if (!item.exists || item.data().deleted) throw new WorklogError('작업 일지 항목이 없습니다', 404);
    if (clash.exists || (isNew && gsnap.exists)) throw new WorklogError('보고서 id 충돌 — 다시 실행해 주세요', 409);
    if (!isNew && !gsnap.exists) throw new WorklogError('묶음이 없습니다', 404);
    const g = isNew
      ? { ...fresh, approvedVer: 0, approvedAt: '', approvals: [], nextVer: 1, versions: [], createdAt: at, history: [] }
      : gsnap.data();
    // 종류는 묶음을 따른다 — 분류나 인자를 바꿔 보안 확인을 피할 수 없다
    if (!isNew && input.kind != null && input.kind !== g.kind) throw new WorklogError(`이 문서의 종류는 ${g.kind} 입니다 — 다른 종류의 보고서는 새 문서로 올립니다`);
    let note;
    if (g.kind === 'sec') {
      if (input.notSec) throw new WorklogError('보안 보고 문서에는 --not-sec 을 쓸 수 없습니다');
      if (!sameHash(input.isoOk, html)) throw new WorklogError('kind=sec 는 ISO 가 확인한 요약판만 올립니다 — --iso-ok 가 본문 sha256 과 다릅니다');
      if (input.note != null) throw new WorklogError('보안 보고의 바뀐 것은 정해진 문구로 적습니다 — --note 를 빼 주십시오');
      note = isNew ? FIRST_NOTE : SEC_NOTE;
    } else {
      if (input.notSec !== true) throw new WorklogError('보안 보고가 아니면 --not-sec 으로 밝혀 주십시오(보안 보고는 --kind sec)');
      note = isNew ? FIRST_NOTE : groupNote(input.note);
    }
    const ver = g.nextVer;
    if (!Number.isInteger(ver) || ver < 1 || ver > VERSIONS_MAX) throw new WorklogError(`판은 ${VERSIONS_MAX}개까지입니다 — 새 문서로 올려 주십시오`);
    const next = { ...g, nextVer: ver + 1, updatedAt: at, versions: [...g.versions, { ver, id, wl, note, createdAt: at }] };
    if (!isNew) {
      if (g.status === 'approved') { next.status = 'pending'; next.due = groupDue(input.due, 'pending'); }   // 전 기한은 지운다. 승인했던 판과 날은 남긴다
      else if (input.due != null) next.due = groupDue(input.due, g.status);
    }
    next.history = pushGroupHistory(g.history, { at, by: who, action: isNew ? 'new' : 'version', ver, status: next.status, due: next.due });
    const cur = item.data();
    // 라벨·개수 상한·중복은 작업 일지 모델이 본다(같은 규칙)
    const docs = reportDocs([...(cur.reportDocs || []), { label: versionLabel(g.title, ver), id, kind: g.kind }]);
    tx.set(reportRef(db, id), { title: g.title, kind: g.kind, wl, html, bytes, sha256: hash, createdAt: at, createdBy: who, group: gid, ver });
    tx.set(groupRef(db, gid), next);
    tx.update(itemRef(db, wl), { reportDocs: docs, updatedAt: at, history: pushHistory(cur.history, docsEntry(cur.status, cur.reportDocs, docs, at, by)) });
    return { id, group: gid, ver, status: next.status, due: next.due, bytes, sha256: hash, wl, reportDocs: docs };
  });
}

/** 승인 기록 — ver 가 남은 판 가운데 최신일 때만. 그 사이 새 판이 올라왔으면 거절한다. approvals 는 history 와 달리 자르지 않는다. */
export async function approveReport(db, gid, { ver, at: day } = {}, by, { now = new Date() } = {}) {
  assertId(gid, '묶음');
  const n = Number(ver);
  if (!Number.isInteger(n) || n < 1) throw new WorklogError('--ver 는 승인한 판 번호입니다');
  const today = todayKST(now);
  const approvedAt = dateOrEmpty(day, '--at') || today;
  if (approvedAt > today) throw new WorklogError('승인한 날은 오늘보다 뒤일 수 없습니다');
  const at = now.toISOString();
  return db.runTransaction(async (tx) => {
    const s = await tx.get(groupRef(db, gid));
    if (!s.exists) throw new WorklogError('묶음이 없습니다', 404);
    const g = s.data();
    if (g.status !== 'pending') throw new WorklogError(`승인 대기 문서가 아닙니다(지금 ${g.status})`, 409);
    const latest = visibleVersions(g, await readItems(db, [g], tx)).at(-1);
    if (!latest || latest.ver !== n) throw new WorklogError(`${n}판은 최신 판이 아닙니다(최신 ${latest ? `${latest.ver}판` : '없음'})`, 409);
    const entry = { ver: n, approvedAt, at, by: String(by || 'unknown') };
    tx.update(groupRef(db, gid), {
      status: 'approved', due: '', approvedVer: n, approvedAt, approvals: [...(g.approvals || []), entry], updatedAt: at,
      history: pushGroupHistory(g.history, { at, by: entry.by, action: 'approve', ver: n }),
    });
    return { group: gid, ver: n, approvedAt };
  });
}

/** 묶음 정보 고치기 — 제목·분류·상태(pending|ref)·기한. 종류는 바꿀 수 없고 승인은 approve 로만 적는다. */
export async function editGroup(db, gid, input = {}, by, { now = new Date() } = {}) {
  assertId(gid, '묶음');
  if (input.kind != null) throw new WorklogError('문서의 종류는 바꿀 수 없습니다');
  const at = now.toISOString();
  return db.runTransaction(async (tx) => {
    const s = await tx.get(groupRef(db, gid));
    if (!s.exists) throw new WorklogError('묶음이 없습니다', 404);
    const g = s.data();
    const f = {};
    if (input.title != null) { f.title = groupTitle(input.title); assertIsoTitle(g.kind, f.title, input.isoOkTitle); }
    if (input.category != null) f.category = groupCategory(input.category);
    if (input.status != null) {
      if (!['pending', 'ref'].includes(input.status)) throw new WorklogError('--status 는 pending|ref 중 하나입니다(승인은 approve 로 적습니다)');
      f.status = input.status;
    }
    const status = f.status || g.status;
    if (input.due != null) f.due = groupDue(input.due, status);
    else if (status !== 'pending' && g.due) f.due = '';
    const changed = Object.keys(f).filter((k) => f[k] !== (g[k] ?? ''));
    if (!changed.length) throw new WorklogError('바뀐 것이 없습니다');
    const diff = Object.fromEntries(changed.map((k) => [k, { prev: g[k] ?? '', next: f[k] }]));
    tx.update(groupRef(db, gid), { ...f, updatedAt: at, history: pushGroupHistory(g.history, { at, by: String(by || 'unknown'), action: 'edit', diff }) });
    return { group: gid, changed };
  });
}

/**
 * 화면 목록 — 묶음마다 보이는 판만. 본문·작업 id·해시·이력은 읽지도 주지도 않는다.
 * 최근 GROUP_LIST_MAX 개까지 읽되, 승인 대기 문서는 상한과 상관없이 모두 넣는다.
 */
export async function listGroups(db, { limit = GROUP_LIST_MAX } = {}) {
  const col = () => db.collection(COL.REPORT_GROUPS);
  const [recent, pending] = await Promise.all([
    col().orderBy('updatedAt', 'desc').limit(limit + 1).select(...GROUP_FIELDS).get(),
    col().where('status', '==', 'pending').select(...GROUP_FIELDS).get(),
  ]);
  const byId = new Map();
  for (const d of [...recent.docs.slice(0, limit), ...pending.docs]) if (!byId.has(d.id)) byId.set(d.id, d.data());
  const items = await readItems(db, [...byId.values()]);
  return {
    groups: [...byId].map(([id, g]) => publicGroup(id, g, items)).filter(Boolean),
    truncated: recent.docs.length > limit,
  };
}

/** 뺀 판을 열려고 할 때 — 본문도 제목도 담지 않는다. latestId 는 남은 최신 판(없으면 ''). */
export class RemovedReportError extends Error {
  constructor(latestId) { super('볼 수 없는 판입니다'); this.status = 410; this.latestId = latestId || ''; }
}

/** 단건 열기(화면) — 보이는 판일 때만 본문을 읽는다. 묶음·작업을 읽지 못하면 던진다(본문을 내보내지 않는다). */
export async function openReport(db, id) {
  assertId(id);
  const [head] = await db.getAll(reportRef(db, id), { fieldMask: ['title', 'kind', 'wl', 'createdAt', 'group', 'ver'] });
  if (!head.exists) throw new WorklogError('보고서가 없습니다', 404);
  const d = head.data();
  let group; let cur;
  if (d.group) {
    const [gs] = await db.getAll(groupRef(db, d.group), { fieldMask: GROUP_FIELDS });
    if (!gs.exists) throw new Error('묶음 문서가 없습니다');
    group = publicGroup(d.group, gs.data(), await readItems(db, [gs.data()]));
    cur = group && group.versions.find((v) => v.id === id);
    if (!cur) throw new RemovedReportError(group ? group.versions.at(-1).id : '');
  } else {
    // 묶음이 없는 보고서 — 자기 작업에 붙어 있을 때만 판 하나짜리로 연다. 분류·상태는 짐작해서 채우지 않는다
    const items = await readItems(db, [{ versions: [{ wl: d.wl }] }]);
    if (!isVisible(id, items.get(d.wl))) throw new RemovedReportError('');
    cur = { ver: 1, id, note: '', createdAt: d.createdAt };
    group = { id: '', title: d.title, category: '', kind: d.kind, status: '', due: '', approvedVer: 0, approvedAt: '', versions: [cur] };
  }
  const [body] = await db.getAll(reportRef(db, id), { fieldMask: ['html'] });
  if (!body.exists) throw new WorklogError('보고서가 없습니다', 404);
  return { id, ver: cur.ver, createdAt: cur.createdAt, note: cur.note, group, html: body.data().html };
}

/** 단건 원문 — CLI(get) 전용. 뺀 판도 준다. 화면은 openReport 를 쓴다. */
export async function getReport(db, id) {
  assertId(id);
  const s = await reportRef(db, id).get();
  if (!s.exists) throw new WorklogError('보고서가 없습니다', 404);
  const d = s.data();
  return { id, title: d.title, kind: d.kind, wl: d.wl, bytes: d.bytes, sha256: d.sha256, createdAt: d.createdAt, createdBy: d.createdBy, group: d.group || '', ver: d.ver || 0, html: d.html };
}

/** 메타 목록 — CLI(list) 전용. html 은 select 로 읽지 않는다, 최신순 상한 LIST_MAX */
export async function listReports(db, limit = LIST_MAX) {
  const n = Math.min(Math.max(1, Number(limit) || LIST_MAX), LIST_MAX);
  const s = await db.collection(COL.REPORTS).select('title', 'kind', 'wl', 'bytes', 'sha256', 'createdAt', 'createdBy', 'group', 'ver')
    .orderBy('createdAt', 'desc').limit(n).get();
  return s.docs.map((d) => { const x = d.data(); return { id: d.id, title: x.title, kind: x.kind, wl: x.wl, bytes: x.bytes, sha256: x.sha256, createdAt: x.createdAt, createdBy: x.createdBy, group: x.group || '', ver: x.ver || 0 }; });
}
