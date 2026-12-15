/**
 * 작업 일지 — 저장소 함수 (db 주입). admin-api 라우터와 CLI(ci/worklog.mjs)가 같은 함수를 쓴다.
 * db 는 firebase-admin Firestore(또는 테스트용 가짜 db). 검증·전이는 worklogModel.mjs.
 */
import {
  COL, WorklogError, validateNew, validateNote, validatePatch, pushHistory, monthRange, todayKST, QA_STATES,
  reportDocs, memoText, dateHistoryEntry, ownerHistoryEntry, reportDocKey,
} from './worklogModel.mjs';
import { summarize, summaryWindow, SUMMARY_FIELDS, SUMMARY_READ_LIMIT } from './worklogSummary.mjs';

const nowIso = () => new Date().toISOString();
const docData = (d) => ({ id: d.id, ...d.data() });

/* 보고 문서 칸의 설정·변경·삭제는 상태 전이와 별개로 history 에 '이전값→새값'을 남긴다.
   상태는 그대로(from=to)라 진행 단계 표시에는 영향이 없다. */
const sameDocs = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
export const docsEntry = (status, prev, next, at, by) => ({
  from: status, to: status, at, by, field: 'reportDocs',
  prev: prev || [], next: next || [], note: `보고 문서 ${(prev || []).length}건 → ${(next || []).length}건`,
});

const newReportIds = (prev, next) => {
  const had = new Set((prev || []).map(reportDocKey));
  return (next || []).filter((d) => d.id && !had.has(d.id)).map((d) => d.id);
};
/**
 * 새로 붙는 보고서 검사 — 웹 수정(patchItem)과 CLI 수정(editReportDocs)이 이 함수 하나를 트랜잭션 안에서 쓴다.
 * 실제로 있어야 하고(관문 A R7), **그 보고서를 올린 원래 작업에만** 붙일 수 있다 —
 * 그래야 한 작업에서 뺀 판이 다른 작업의 링크로 다시 열리지 않는다(SEC-1214-43). 본문은 읽지 않는다.
 */
async function assertAttachable(db, tx, itemId, ids) {
  if (!ids.length) return;
  const snaps = await tx.getAll(...ids.map((id) => db.collection(COL.REPORTS).doc(id)), { fieldMask: ['wl'] });
  snaps.forEach((s, i) => {
    if (!s.exists) throw new WorklogError(`보고서가 없습니다: ${ids[i]}`, 404);
    if (s.data().wl !== itemId) throw new WorklogError(`보고서는 올린 작업에만 붙일 수 있습니다: ${ids[i]}`, 409);
  });
}

/** 월 조회 + 오늘·내일 + 육안 QA 대기(월과 무관하게 전부) */
export async function listMonth(db, month, now = new Date()) {
  const { start, end } = monthRange(month);
  const today = todayKST(now);
  const tomorrow = todayKST(new Date(now.getTime() + 86400000));
  const [inMonth, near, qc] = await Promise.all([
    db.collection(COL.ITEMS).where('date', '>=', start).where('date', '<=', end).get(),
    db.collection(COL.ITEMS).where('date', '>=', today).where('date', '<=', tomorrow).get(),
    db.collection(COL.ITEMS).where('status', '==', 'qc_passed').get(),
  ]);
  const live = (snap) => snap.docs.map(docData).filter((x) => !x.deleted);
  const byWhen = (a, b) => (a.date + (a.slot || '')).localeCompare(b.date + (b.slot || ''));
  return {
    month, today, tomorrow,
    items: live(inMonth).sort(byWhen),
    upcoming: live(near).sort(byWhen),
    qaPending: live(qc).filter((x) => !x.ownerQa || x.ownerQa.state !== 'pass').sort(byWhen),
  };
}

/**
 * 대시보드 「작업 현황」 요약 — 읽기만 한다. 화면에 쓰는 칸만(select), 조회마다 상한을 두고 읽는다.
 * 계산은 worklogSummary.mjs. 이력·메모는 읽지도 돌려주지도 않는다.
 */
export async function workSummary(db, now = new Date(), limit = SUMMARY_READ_LIMIT) {
  const today = todayKST(now);
  const { from, to } = summaryWindow(today);
  const col = () => db.collection(COL.ITEMS);
  const read = (q) => q.select(...SUMMARY_FIELDS).limit(limit).get();
  const snaps = await Promise.all([
    read(col().where('date', '>=', from).where('date', '<=', to)),
    read(col().where('status', '==', 'planned')),
    read(col().where('status', '==', 'in_progress')),
    read(col().where('status', '==', 'qc_passed')),
  ]);
  const [near, planned, inProgress, qc] = snaps.map((s) => s.docs.map(docData));
  return summarize({ near, open: [...planned, ...inProgress], qc, today, truncated: snaps.some((s) => s.docs.length >= limit) });
}

export async function createItem(db, input, by) {
  const v = validateNew(input);
  const note = validateNote(input.note);
  // 새 작업에는 '올린 작업'이 있을 수 없다 — 보고서는 작업을 만든 뒤 ci/report.mjs put 으로 붙인다(SEC-1214-43)
  if (v.reportDocs.length) throw new WorklogError('새 작업을 등록할 때는 보고 문서를 붙일 수 없습니다');
  const at = nowIso();
  const doc = {
    ...v,
    ownerQa: { state: 'pending', note: '', at: '' },
    history: [{ from: '', to: v.status, at, by, ...(note ? { note } : {}) }],
    createdAt: at, updatedAt: at, createdBy: by, deleted: false,
  };
  const ref = await db.collection(COL.ITEMS).add(doc);
  return { id: ref.id, ...doc };
}

export async function patchItem(db, id, input, by) {
  const ref = db.collection(COL.ITEMS).doc(String(id));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().deleted) throw new WorklogError('항목이 없습니다', 404);
    const cur = snap.data();
    const { fields, to } = validatePatch(input, cur);
    const note = memoText(input.note, 200);
    if ('reportDocs' in fields) await assertAttachable(db, tx, ref.id, newReportIds(cur.reportDocs, fields.reportDocs));
    const at = nowIso();
    const upd = { ...fields, updatedAt: at };
    let history = cur.history;
    if ('date' in fields && fields.date !== cur.date) {
      history = pushHistory(history, dateHistoryEntry(cur.status, cur.date, fields.date, at, by));
    }
    if ('owner' in fields && fields.owner !== cur.owner) {
      history = pushHistory(history, ownerHistoryEntry(cur.status, cur.owner, fields.owner, at, by));
    }
    if ('reportDocs' in fields && !sameDocs(cur.reportDocs, fields.reportDocs)) {
      history = pushHistory(history, docsEntry(cur.status, cur.reportDocs, fields.reportDocs, at, by));
    }
    if (to) {
      upd.status = to;
      history = pushHistory(history, { from: cur.status, to, at, by, note });
    } else if (note.trim()) {
      // 상태 유지 메모 — 전이 없이 한 줄(from=to). by 는 호출 쪽(서버 인증 사용자·CLI) 값, 본문 by 는 쓰지 않는다.
      history = pushHistory(history, { from: cur.status, to: cur.status, at, by, note });
    }
    if (history !== cur.history) upd.history = history;
    tx.update(ref, upd);
    return { id, changed: Object.keys(upd).filter((k) => k !== 'updatedAt'), status: to || cur.status };
  });
}

/**
 * 보고 문서 칸만 고친다(상태 전이 없음) — CLI 'report' 하위 명령용.
 * add: [{label, id, kind?}] 뒤에 붙임(내부 보고서 id 만, 문서가 있어야 한다),
 * remove: [내부 id · 라벨] 하나씩 정확히 일치해야 한다.
 */
export async function editReportDocs(db, id, { add = [], remove = [] } = {}, by) {
  if (!add.length && !remove.length) throw new WorklogError('--add 또는 --remove 가 필요합니다');
  const ref = db.collection(COL.ITEMS).doc(String(id));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().deleted) throw new WorklogError('항목이 없습니다', 404);
    const cur = snap.data();
    let next = [...(cur.reportDocs || [])];
    for (const key of remove) {
      const hits = next.filter((d) => d.id === key || d.label === key);
      if (hits.length !== 1) throw new WorklogError(`지울 보고 문서를 하나로 특정할 수 없습니다: ${key} (${hits.length}건)`);
      next = next.filter((d) => d !== hits[0]);
    }
    next = reportDocs([...next, ...add]);
    if (sameDocs(cur.reportDocs, next)) throw new WorklogError('바뀐 것이 없습니다');
    await assertAttachable(db, tx, ref.id, newReportIds(cur.reportDocs, next));
    const at = nowIso();
    tx.update(ref, { reportDocs: next, updatedAt: at, history: pushHistory(cur.history, docsEntry(cur.status, cur.reportDocs, next, at, by)) });
    return { id, reportDocs: next, status: cur.status };
  });
}

/** 오너 QA — super_admin 검사는 라우터가, 상태 조건은 여기서 한다(qc_passed 일 때만). */
export async function ownerQa(db, id, { state, note } = {}, by) {
  if (!['pass', 'issue'].includes(state) || !QA_STATES.includes(state)) throw new WorklogError('state 는 pass|issue 입니다');
  const ref = db.collection(COL.ITEMS).doc(String(id));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().deleted) throw new WorklogError('항목이 없습니다', 404);
    const cur = snap.data();
    if (cur.status !== 'qc_passed') throw new WorklogError('오너 QA 는 QC 통과 뒤에만 누를 수 있습니다', 409);
    const at = nowIso();
    const n = memoText(note, 500);
    const upd = { ownerQa: { state, note: n, at, by }, updatedAt: at };
    if (state === 'pass') {
      upd.status = 'owner_confirmed';
      upd.history = pushHistory(cur.history, { from: cur.status, to: 'owner_confirmed', at, by, note: n });
    } else {
      // 이슈 — 상태는 qc_passed 에 두고 표시만 남긴다. MVP 는 www-76 이 list 로 조회해 PD 에 전달(알림 컬렉션은 후속).
      upd.history = pushHistory(cur.history, { from: cur.status, to: cur.status, at, by, note: `오너 이슈: ${n}` });
    }
    tx.update(ref, upd);
    return { id, ownerQa: state, status: upd.status || cur.status };
  });
}
