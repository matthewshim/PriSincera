/**
 * 운영 체계 문서 저장소 — Firestore admin_pages/operating_model (+ history 서브컬렉션).
 * 서버(opmodel-api.mjs)·CLI(ci/opmodel.mjs) 전용이라 src/ 밖(레포 루트)에 둔다 — 브라우저 번들에 들어가지 않는다.
 * DB 를 주입받는다(서버·CLI 는 Admin SDK, 테스트는 가짜). 본문 HTML 은 레포에 두지 않는다.
 *
 *   admin_pages/operating_model          { html, version, updatedAt, updatedBy, bytes, note? }
 *   admin_pages/operating_model/history/v{N}   이전 판 그대로 + archivedAt
 */
import { checkReportHtml } from './src/data/reportHtml.mjs';

export const PAGE = { COL: 'admin_pages', ID: 'operating_model', HISTORY: 'history' };
// Firestore 문서 한도가 1 MiB(필드명·메타 포함)라 본문은 그보다 작게 — "1MiB 미만"(PD 지시)을 문서 한도 안에서 지킨다.
export const MAX_BYTES = 1_000_000;

export class OpmodelError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function validateHtml(html) {
  if (typeof html !== 'string' || !html.trim()) throw new OpmodelError('html 이 비어 있습니다');
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes >= MAX_BYTES) throw new OpmodelError(`html 이 너무 큽니다(${bytes} bytes, 상한 ${MAX_BYTES} 미만)`, 413);
  if (!/<html[\s>]/i.test(html)) throw new OpmodelError('완전한 HTML 문서가 아닙니다(<html> 없음)');
  // 화면은 sandbox(스크립트 금지) iframe 이라 실행되지는 않지만, 실행·외부 로드·위험 태그·이메일·시크릿이 든 문서는
  // 애초에 받지 않는다 — 내부 보고서와 같은 검사 함수(src/data/reportHtml.mjs, 관문 A R3~R5·R8). 결과는 규칙·줄만.
  const chk = checkReportHtml(html);
  if (!chk.ok) throw new OpmodelError(`문서 검사 불통과 ${chk.findings.length}건: ${chk.findings.slice(0, 20).map((f) => `${f.rule}@${f.line}`).join(', ')}`);
  return bytes;
}

const ref = (db) => db.collection(PAGE.COL).doc(PAGE.ID);

export async function getPage(db) {
  const s = await ref(db).get();
  if (!s.exists) throw new OpmodelError('운영 체계 문서가 아직 없습니다', 404);
  const d = s.data();
  return { html: d.html, version: d.version, updatedAt: d.updatedAt, updatedBy: d.updatedBy, bytes: d.bytes };
}

/**
 * 대시보드 한 줄 — 개정 시각과 판 이름만. 본문(html)은 읽지 않는다(fieldMask).
 * 판 이름은 따로 저장하는 칸이 없어 개정 메모 맨 앞의 'v1.7.3' 모양만 떼어 낸다. 메모 글은 돌려주지 않는다.
 */
export const versionLabel = (note) => (/^v\d{1,3}(?:\.\d{1,3}){1,3}(?![\w.])/.exec(String(note || '')) || [''])[0];
export async function getPageInfo(db) {
  const [s] = await db.getAll(ref(db), { fieldMask: ['note', 'updatedAt'] });
  if (!s.exists) throw new OpmodelError('운영 체계 문서가 아직 없습니다', 404);
  const d = s.data();
  return { label: versionLabel(d.note), updatedAt: d.updatedAt || '' };
}

/** 새 판 저장. 기존 판은 history/v{N} 으로 옮긴다(트랜잭션). */
export async function putPage(db, { html, note }, by, now = new Date()) {
  const bytes = validateHtml(html);
  const page = ref(db);
  return db.runTransaction(async (tx) => {
    const cur = await tx.get(page);
    const prev = cur.exists ? cur.data() : null;
    const version = prev ? (Number(prev.version) || 0) + 1 : 1;
    if (prev) tx.set(page.collection(PAGE.HISTORY).doc(`v${prev.version}`), { ...prev, archivedAt: now.toISOString() });
    const next = { html, version, bytes, updatedAt: now.toISOString(), updatedBy: String(by || 'unknown') };
    if (note) next.note = String(note).slice(0, 200);
    tx.set(page, next);
    return { version, bytes, previous: prev ? prev.version : null };
  });
}

export async function listHistory(db, limit = 20) {
  const s = await ref(db).collection(PAGE.HISTORY).orderBy('version', 'desc').limit(limit).get();
  return s.docs.map((d) => { const x = d.data(); return { id: d.id, version: x.version, bytes: x.bytes, updatedAt: x.updatedAt, updatedBy: x.updatedBy, archivedAt: x.archivedAt }; });
}
