/**
 * 내부 보고서 저장소 — Firestore admin_reports/<id> (WL:iKmUh9WYZZ2IeKlZOvfH, 관문 A R1·R2·R7·R9)
 * 서버(reports-api.mjs)·CLI(ci/report.mjs) 전용이라 src/ 밖(레포 루트)에 둔다 — 브라우저 번들에 들어가지 않는다.
 * DB 를 주입받는다(서버·CLI 는 Admin SDK, 테스트는 가짜). 보고서 원문은 레포에 두지 않는다.
 *
 *   admin_reports/<무작위 20자>  { title, kind, wl, html, bytes, sha256, createdAt, createdBy }
 *
 * - id 는 서버(이 파일)가 crypto 로 만든다. 라벨·날짜·파일명에서 만들지 않는다(R1).
 * - 본문 검사는 공용 validateReportHtml 하나(R3~R5·R8). 업로드는 CLI 만, 웹 PUT 없음(R2).
 * - 저장과 작업 일지 reportDocs 추가({label, id, kind})를 한 트랜잭션으로 — 반쯤 붙은 상태가 남지 않는다(R7).
 * - kind=sec 는 요약판만: isoOk 가 본문 sha256 과 같아야 한다(R9).
 * - 고치기·지우기는 만들지 않는다. 판을 바꾸려면 새로 올리고 작업 일지에서 옛 id 를 뺀다(history 에 남는다).
 */
import { createHash, randomInt } from 'node:crypto';
import { validateReportHtml, ReportHtmlError } from './src/data/reportHtml.mjs';
import {
  COL, WorklogError, REPORT_ID_RE, REPORT_DOC_KINDS, reportDocs, pushHistory,
} from './src/data/worklogModel.mjs';
import { docsEntry } from './src/data/worklogStore.mjs';

export { ReportHtmlError };
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const WL_ID_RE = /^[A-Za-z0-9]{20}$/;
export const LIST_MAX = 200;

/** 무작위 20자 [A-Za-z0-9] — crypto.randomInt(편향 없음) */
export function newReportId(rand = randomInt) {
  let s = '';
  for (let i = 0; i < 20; i++) s += ALNUM[rand(ALNUM.length)];
  return s;
}
export const sha256 = (s) => createHash('sha256').update(String(s), 'utf8').digest('hex');

const assertId = (id) => {
  if (typeof id !== 'string' || !REPORT_ID_RE.test(id)) throw new WorklogError('보고서 id 형식이 아닙니다', 400);
};

/**
 * 보고서 저장 + 작업 일지 항목에 붙이기. → { id, bytes, sha256, wl, reportDocs }
 * input: { html, label, kind, wl, isoOk? }
 */
export async function putReport(db, input = {}, by, { now = new Date(), makeId = newReportId } = {}) {
  const { html, wl, isoOk } = input;
  const bytes = validateReportHtml(html);                          // R3~R5·R8 — 걸리면 규칙·줄만 담아 거절
  if (!REPORT_DOC_KINDS.includes(input.kind)) throw new WorklogError(`kind 는 ${REPORT_DOC_KINDS.join('|')} 중 하나입니다`);
  if (typeof wl !== 'string' || !WL_ID_RE.test(wl)) throw new WorklogError('--wl 은 작업 일지 id(20자)입니다');
  const hash = sha256(html);
  if (input.kind === 'sec' && String(isoOk || '').toLowerCase() !== hash) {
    throw new WorklogError('kind=sec 는 ISO 가 확인한 요약판만 올립니다 — --iso-ok 가 본문 sha256 과 다릅니다');
  }
  const id = makeId();
  assertId(id);
  const at = now.toISOString();
  const itemRef = db.collection(COL.ITEMS).doc(wl);
  const repRef = db.collection(COL.REPORTS).doc(id);
  return db.runTransaction(async (tx) => {
    const [snap, clash] = await Promise.all([tx.get(itemRef), tx.get(repRef)]);
    if (!snap.exists || snap.data().deleted) throw new WorklogError('작업 일지 항목이 없습니다', 404);
    if (clash.exists) throw new WorklogError('보고서 id 충돌 — 다시 실행해 주세요', 409);
    const cur = snap.data();
    // 라벨·kind 검증과 개수 상한·중복은 작업 일지 모델이 한다(같은 규칙)
    const next = reportDocs([...(cur.reportDocs || []), { label: input.label, id, kind: input.kind }], cur.reportDocs);
    const label = next[next.length - 1].label;
    tx.set(repRef, { title: label, kind: input.kind, wl, html, bytes, sha256: hash, createdAt: at, createdBy: String(by || 'unknown') });
    tx.update(itemRef, { reportDocs: next, updatedAt: at, history: pushHistory(cur.history, docsEntry(cur.status, cur.reportDocs, next, at, by)) });
    return { id, bytes, sha256: hash, wl, reportDocs: next };
  });
}

/** 단건 — 본문 포함. id 형식이 아니면 400, 없으면 404. */
export async function getReport(db, id) {
  assertId(id);
  const s = await db.collection(COL.REPORTS).doc(id).get();
  if (!s.exists) throw new WorklogError('보고서가 없습니다', 404);
  const d = s.data();
  return { id, title: d.title, kind: d.kind, wl: d.wl, bytes: d.bytes, sha256: d.sha256, createdAt: d.createdAt, createdBy: d.createdBy, html: d.html };
}

/** 목록 — 메타만(html 은 select 로 읽지 않는다), 최신순 상한 LIST_MAX */
export async function listReports(db, limit = LIST_MAX) {
  const n = Math.min(Math.max(1, Number(limit) || LIST_MAX), LIST_MAX);
  const s = await db.collection(COL.REPORTS).select('title', 'kind', 'wl', 'bytes', 'sha256', 'createdAt', 'createdBy')
    .orderBy('createdAt', 'desc').limit(n).get();
  return s.docs.map((d) => { const x = d.data(); return { id: d.id, title: x.title, kind: x.kind, wl: x.wl, bytes: x.bytes, sha256: x.sha256, createdAt: x.createdAt, createdBy: x.createdBy }; });
}
