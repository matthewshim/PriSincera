/**
 * 기존 보고서를 묶음으로 옮기기·어긋난 것 찾기 — ci/report.mjs 의 import·check 명령 (WL:rZZU8Ofq0NLrsMBfYUrV)
 * 표(JSON)에는 실제 제목이 들어가므로 레포 밖에 두고 커밋하지 않는다.
 *   { "groups": [ { title, category, kind, status, due?, approvedVer?, approvedAt?, isoOkTitle?(sec),
 *                   versions: [ { id, note? } … 1판부터 ] } … ] }
 * - 미리 보기는 아무것도 쓰지 않는다. 실행은 미리 보기 해시가 같을 때만 한다 — 그 사이 무엇이든 바뀌면 거절된다.
 * - 본문과 해시는 고치지 않는다. 보고서에는 group·ver 두 칸만 더한다. 이미 묶인 것은 건너뛴다.
 */
import { COL, WorklogError, REPORT_ID_RE } from '../src/data/worklogModel.mjs';
import {
  FIRST_NOTE, GROUP_STATUS, VERSIONS_MAX, groupTitle, groupNote, groupCategory, groupKind, groupDue, dateOrEmpty,
} from '../src/data/reportGroups.mjs';
import { newReportId, sha256 } from '../report-store.mjs';

const META = ['kind', 'wl', 'bytes', 'sha256', 'createdAt', 'group', 'ver'];

/** 보고서 메타 전부 + 본문 해시 다시 계산. 본문은 하나씩 읽고 바로 버린다. */
async function readReports(db) {
  const s = await db.collection(COL.REPORTS).select(...META).get();
  const out = new Map();
  for (const d of s.docs) {
    const [b] = await db.getAll(db.collection(COL.REPORTS).doc(d.id), { fieldMask: ['html'] });
    const html = b.exists ? String(b.data().html ?? '') : '';
    out.set(d.id, { ...d.data(), bodyHash: sha256(html), bodyBytes: Buffer.byteLength(html, 'utf8') });
  }
  return out;
}

/** 작업 일지에 붙어 있는 곳 → [{ id(보고서), item, deleted }] */
async function readAttached(db) {
  const s = await db.collection(COL.ITEMS).select('reportDocs', 'deleted').get();
  return s.docs.flatMap((d) => (d.data().reportDocs || []).filter((x) => x && x.id).map((x) => ({ id: x.id, item: d.id, deleted: !!d.data().deleted })));
}

function planGroup(g, n, reports, used, live) {
  const bad = []; const at = `${n + 1}번째 문서`;
  const tryOr = (f) => { try { return f(); } catch (e) { bad.push(`${at}: ${e.message}`); return undefined; } };
  const kind = tryOr(() => groupKind(g.kind));
  const status = GROUP_STATUS.includes(g.status) ? g.status : (bad.push(`${at}: status 는 ${GROUP_STATUS.join('|')} 중 하나입니다`), 'ref');
  const title = tryOr(() => groupTitle(g.title));
  const category = tryOr(() => groupCategory(g.category));
  const due = tryOr(() => groupDue(g.due, status));
  const approvedAt = tryOr(() => dateOrEmpty(g.approvedAt, 'approvedAt'));
  if (kind === 'sec' && title && String(g.isoOkTitle || '').toLowerCase() !== sha256(title)) bad.push(`${at}: 보안 보고의 제목 확인값(isoOkTitle)이 다릅니다`);
  const list = Array.isArray(g.versions) ? g.versions : [];
  if (!list.length || list.length > VERSIONS_MAX) bad.push(`${at}: 판은 1~${VERSIONS_MAX}개입니다`);
  const approvedVer = g.approvedVer || 0;
  if (!Number.isInteger(approvedVer) || approvedVer < 0 || approvedVer > list.length || (status === 'approved' && !approvedVer) || (approvedAt && !approvedVer)) bad.push(`${at}: approvedVer 가 맞지 않습니다`);
  const versions = [];
  list.forEach((v, i) => {
    const r = v && REPORT_ID_RE.test(String(v.id || '')) ? reports.get(v.id) : null;
    if (!r) { bad.push(`${at} ${i + 1}판: 보고서가 없습니다`); return; }
    if (used.has(v.id)) bad.push(`${at} ${i + 1}판: 표에 두 번 나옵니다`);
    used.add(v.id);
    // 보안 보고인지는 올린 때의 종류와 같아야 한다 — 옮기면서 바꿀 수 없다
    if ((r.kind === 'sec') !== (kind === 'sec')) bad.push(`${at} ${i + 1}판: 보안 보고 여부가 올린 때와 다릅니다`);
    if (versions.length && versions.at(-1).createdAt > r.createdAt) bad.push(`${at} ${i + 1}판: 올린 순서와 다릅니다`);
    const note = i === 0 ? FIRST_NOTE : (v.note ? tryOr(() => groupNote(v.note)) : '');
    versions.push({ ver: i + 1, id: v.id, wl: r.wl, note, createdAt: r.createdAt });
  });
  // 승인함은 '화면에 보이는 최신 판을 승인했다'는 뜻이다
  const newest = versions.filter((v) => live.has(v.id)).at(-1);
  if (status === 'approved' && newest && newest.ver !== approvedVer) bad.push(`${at}: 승인한 판이 보이는 최신 판이 아닙니다`);
  const owners = new Set(versions.map((v) => reports.get(v.id).group || ''));
  const done = owners.size === 1 && !owners.has('') && versions.every((v) => reports.get(v.id).ver === v.ver);
  if (!done && [...owners].some(Boolean)) bad.push(`${at}: 일부만 다른 묶음에 들어 있습니다`);
  return { bad, done, group: { title, category, kind, status, due, approvedVer, approvedAt, versions } };
}

/** 미리 보기 — 쓰지 않는다. → { hash, reports, plans, problems, removed } */
export async function previewImport(db, table) {
  if (!table || !Array.isArray(table.groups)) throw new WorklogError('표는 { "groups": [...] } 모양입니다');
  const [reports, attached] = [await readReports(db), await readAttached(db)];
  const used = new Set();
  const live = new Set(attached.filter((a) => !a.deleted).map((a) => a.id));
  const plans = table.groups.map((g, n) => planGroup(g || {}, n, reports, used, live));
  const problems = plans.flatMap((p) => p.bad);
  for (const [id, r] of reports) {
    if (r.bodyHash !== r.sha256 || r.bodyBytes !== r.bytes) problems.push(`본문이 저장된 해시와 다릅니다: ${id}`);
    if (!used.has(id) && !r.group) problems.push(`표에 없는 보고서: ${id}`);
  }
  for (const a of attached) {
    const r = reports.get(a.id);
    if (!r) problems.push(`작업 ${a.item} 에 붙은 보고서가 없습니다: ${a.id}`);
    else if (r.wl !== a.item) problems.push(`올린 작업이 아닌 곳에 붙어 있습니다: ${a.id} → ${a.item}`);
  }
  const state = [...reports].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, r]) => [id, r.bodyHash, r.bytes, r.wl, r.group || '', r.ver || 0, live.has(id)]);
  return {
    hash: sha256(JSON.stringify([state, plans.map((p) => [p.done, p.group])])), reports, plans, problems,
    removed: [...reports.keys()].filter((id) => !live.has(id)),
  };
}

const bodies = (reports) => JSON.stringify([...reports].map(([id, r]) => [id, r.sha256, r.bodyHash, r.bytes]).sort());

/** 실행 — 미리 보기를 다시 계산해 해시가 같고 어긋난 것이 없을 때만. 앞뒤 문서 수와 본문 해시를 대조한다. */
export async function applyImport(db, table, hash, by, { now = new Date(), makeId = newReportId } = {}) {
  const before = await previewImport(db, table);
  if (before.problems.length) throw new WorklogError(`어긋난 것이 ${before.problems.length}건 있어 옮기지 않았습니다`);
  if (before.hash !== hash) throw new WorklogError('미리 보기 해시가 다릅니다 — 미리 보기를 다시 해 주십시오', 409);
  const at = now.toISOString(); const who = String(by || 'unknown'); let made = 0;
  for (const p of before.plans) {
    if (p.done) continue;
    const gid = makeId();
    await db.runTransaction(async (tx) => {
      const g = p.group; const gref = db.collection(COL.REPORT_GROUPS).doc(gid);
      const refs = g.versions.map((v) => db.collection(COL.REPORTS).doc(v.id));
      const [clash, snaps] = [await tx.get(gref), await tx.getAll(...refs, { fieldMask: ['group', 'sha256'] })];
      if (clash.exists) throw new WorklogError('묶음 id 충돌 — 다시 실행해 주세요', 409);
      snaps.forEach((s, i) => { if (!s.exists || s.data().group || s.data().sha256 !== before.reports.get(g.versions[i].id).sha256) throw new WorklogError('옮기는 사이 보고서가 바뀌었습니다', 409); });
      tx.set(gref, {
        ...g, approvals: g.approvedVer ? [{ ver: g.approvedVer, approvedAt: g.approvedAt, at, by: who }] : [], nextVer: g.versions.length + 1,
        createdAt: g.versions[0].createdAt, updatedAt: g.versions.at(-1).createdAt, history: [{ at, by: who, action: 'import', ver: g.versions.length, status: g.status, due: g.due }],
      });
      refs.forEach((ref, i) => tx.update(ref, { group: gid, ver: i + 1 }));
    });
    made += 1;
  }
  const after = await readReports(db);
  if (bodies(after) !== bodies(before.reports)) throw new Error('옮긴 뒤 보고서 수나 본문 해시가 앞과 다릅니다');
  return { made, skipped: before.plans.length - made, reports: after.size };
}

/** 어긋난 것 찾기 — 읽기만 한다 */
export async function checkGroups(db) {
  const reports = new Map((await db.collection(COL.REPORTS).select(...META).get()).docs.map((d) => [d.id, d.data()]));
  const groups = new Map((await db.collection(COL.REPORT_GROUPS).get()).docs.map((d) => [d.id, d.data()]));
  const problems = []; const listed = new Set();
  for (const [gid, g] of groups) {
    const vers = (g.versions || []).map((v) => v.ver);
    if (new Set(vers).size !== vers.length || Math.max(0, ...vers) >= g.nextVer) problems.push(`묶음 ${gid}: 판 번호가 맞지 않습니다`);
    for (const v of g.versions || []) {
      const r = reports.get(v.id);
      if (listed.has(v.id)) problems.push(`보고서 ${v.id}: 두 곳에 들어 있습니다`);
      listed.add(v.id);
      if (!r) problems.push(`묶음 ${gid} ${v.ver}판: 보고서가 없습니다`);
      else if (r.group !== gid || r.ver !== v.ver || r.wl !== v.wl) problems.push(`묶음 ${gid} ${v.ver}판: 보고서에 적힌 값과 다릅니다`);
      else if ((r.kind === 'sec') !== (g.kind === 'sec')) problems.push(`묶음 ${gid} ${v.ver}판: 보안 보고 여부가 다릅니다`);
    }
  }
  for (const id of reports.keys()) if (!listed.has(id)) problems.push(`보고서 ${id}: 묶음이 없습니다`);
  for (const a of await readAttached(db)) {
    const r = reports.get(a.id);
    if (!r) problems.push(`작업 ${a.item}: 없는 보고서가 붙어 있습니다(${a.id})`);
    else if (r.wl !== a.item) problems.push(`작업 ${a.item}: 다른 작업의 보고서가 붙어 있습니다(${a.id})`);
  }
  return { reports: reports.size, groups: groups.size, problems, warnings: await approvedButPending(db, groups) };
}

/* 승인 대기로 남은 승인 끝난 묶음(WL:hThGPpUxRIAa1MctmLwv) — 작업 일지 메모가 표지 「오너 승인 원문:」(앞에 MM/DD 가 붙기도)로
   시작하는데 그 작업의 묶음이 아직 pending 이면 한 줄. 12/18 승인 대기 15개 중 11개가 이미 승인된 것이었다.
   - approved·ref 묶음, 승인 메모보다 나중에 올라온 판이 있는 묶음(새 판 = 다시 승인 대기)은 건너뛴다.
   - 표지 없는 옛 꼴(「오너 승인」, 「오너 "…"으로」)은 잡지 않는다 — 문장 속 인용과 가릴 수 없어서. 한계는 operations_runbook §2-2.
   - 출력은 묶음 id·WL·메모 날짜(KST)뿐, 메모 본문·제목은 내지 않는다. 읽기만 한다. */
export const APPROVAL_MARK = /^\s*(?:\d{1,2}\/\d{1,2}\s+)?오너 승인 원문\s*:/;
const kstDate = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10);

async function approvedButPending(db, groups) {
  const marked = new Map();   // WL → 가장 늦은 승인 메모 시각
  for (const d of (await db.collection(COL.ITEMS).select('history', 'deleted').get()).docs) {
    const x = d.data();
    if (x.deleted) continue;
    for (const h of x.history || []) {
      if (!h || typeof h.note !== 'string' || !APPROVAL_MARK.test(h.note) || !Number.isFinite(Date.parse(h.at))) continue;
      if (!marked.has(d.id) || Date.parse(h.at) > Date.parse(marked.get(d.id))) marked.set(d.id, h.at);
    }
  }
  const out = [];
  for (const [gid, g] of groups) {
    if (g.status !== 'pending') continue;
    const vers = g.versions || [];
    const last = Math.max(0, ...vers.map((v) => Date.parse(v.createdAt) || 0));
    const hit = [...new Set(vers.map((v) => v.wl))].filter((wl) => marked.has(wl))
      .map((wl) => ({ wl, at: marked.get(wl) })).filter((m) => Date.parse(m.at) >= last)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    if (hit) out.push(`묶음 ${gid} · WL:${hit.wl} · 승인 메모 ${kstDate(hit.at)} — 승인 대기로 남아 있습니다(approve 또는 ref 확인)`);
  }
  return out.sort();
}
