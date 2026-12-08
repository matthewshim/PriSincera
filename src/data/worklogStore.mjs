/**
 * 작업 일지 — 저장소 함수 (db 주입). admin-api 라우터와 CLI(ci/worklog.mjs)가 같은 함수를 쓴다.
 * db 는 firebase-admin Firestore(또는 테스트용 가짜 db). 검증·전이는 worklogModel.mjs.
 */
import {
  COL, WorklogError, validateNew, validateNote, validatePatch, pushHistory, monthRange, todayKST, QA_STATES,
} from './worklogModel.mjs';

const nowIso = () => new Date().toISOString();
const docData = (d) => ({ id: d.id, ...d.data() });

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

export async function createItem(db, input, by) {
  const v = validateNew(input);
  const note = validateNote(input.note);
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
    const at = nowIso();
    const upd = { ...fields, updatedAt: at };
    if (to) {
      upd.status = to;
      upd.history = pushHistory(cur.history, { from: cur.status, to, at, by, note: input.note ? String(input.note).slice(0, 200) : '' });
    }
    tx.update(ref, upd);
    return { id, changed: Object.keys(upd).filter((k) => k !== 'updatedAt'), status: to || cur.status };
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
    const n = note ? String(note).slice(0, 500) : '';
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
