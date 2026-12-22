/**
 * 세션 비우기 API — admin-api.mjs 가 requireAdmin 뒤에 /session-reset 으로 마운트한다. 읽기만 있다 (WL:zSwvW700vJXZqPfqX2ca)
 *   GET /session-reset   열람(운영 체계·토큰 사용량과 같은 역할) → { status: { updatedAt, sessions } | null }
 * 쓰기는 Mac 의 ci/session-reset.mjs upload 뿐이다(Firestore REST, 사용자 ADC). 정한 항목만 다시 골라 돌려준다.
 */
import { Router } from 'express';
import { canViewOpmodel } from './src/data/opmodelAccess.mjs';
import { logText } from './pipeline/src/lib/redact.mjs';
import { STATUS_COL, STATUS_DOC, checkStatus } from './src/data/sessionReset.mjs';

/** 저장된 문서 → 응답. 모양이 다르면 없는 것으로 본다(값을 그대로 내보내지 않는다) */
export async function readStatus(db) {
  const snap = await db.collection(STATUS_COL).doc(STATUS_DOC).get();
  if (!snap.exists) return { status: null };
  try { return { status: checkStatus(snap.data()) }; } catch { return { status: null, invalid: true }; }
}

export function createSessionResetRouter({ getDb }) {
  const r = Router();
  r.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!canViewOpmodel(req.adminRole)) return res.status(403).json({ error: '열람 권한이 없습니다' });
    try {
      res.json(await readStatus(await getDb()));
    } catch (e) {
      console.error('[session-reset]', logText(e));
      res.status(500).json({ error: '세션 상태를 불러오지 못했습니다' });
    }
  });
  return r;
}
