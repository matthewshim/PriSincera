/**
 * 작업 일지 API — admin-api.mjs 가 requireAdmin 뒤에 /worklog 로 마운트한다.
 * 데이터는 어드민 전용 Firestore(worklog_items). 클라이언트 직접 접근은 보안 규칙으로 막혀 있다.
 *
 *   GET   /worklog?month=YYYY-MM       월 조회 + 오늘·내일 + 육안 QA 대기
 *   GET   /worklog/summary             대시보드 「작업 현황」 요약(읽기만) — 열람 권한은 위 월 조회와 같다
 *   POST  /worklog                     등록 (admin 이상) — body.note(선택, 1~200자)는 history 첫 줄 메모
 *   PATCH /worklog/:id                 필드 수정·상태 전이(전이표 검사, history 기록)
 *   POST  /worklog/:id/owner-qa        오너 QA pass|issue — super_admin 만, qc_passed 일 때만
 */
import { Router } from 'express';
import { WorklogError, scrub } from './src/data/worklogModel.mjs';
import { listMonth, workSummary, createItem, patchItem, ownerQa } from './src/data/worklogStore.mjs';

export function createWorklogRouter({ getDb }) {
  const r = Router();
  const by = (req) => (req.adminUser && req.adminUser.email) || 'unknown';
  const fail = (res, err) => {
    if (err instanceof WorklogError) return res.status(err.status).json({ error: err.message });
    console.error('[Worklog]', scrub(err && err.message));
    return res.status(500).json({ error: '작업 일지 처리 중 오류가 발생했습니다' });
  };

  r.get('/', async (req, res) => {
    try { res.json(await listMonth(await getDb(), String(req.query.month || ''))); } catch (e) { fail(res, e); }
  });
  r.get('/summary', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try { res.json(await workSummary(await getDb())); } catch (e) { fail(res, e); }
  });
  r.post('/', async (req, res) => {
    try { res.status(201).json(await createItem(await getDb(), req.body || {}, by(req))); } catch (e) { fail(res, e); }
  });
  r.patch('/:id', async (req, res) => {
    try { res.json(await patchItem(await getDb(), req.params.id, req.body || {}, by(req))); } catch (e) { fail(res, e); }
  });
  r.post('/:id/owner-qa', async (req, res) => {
    if (req.adminRole !== 'super_admin') return res.status(403).json({ error: '오너(슈퍼 관리자)만 누를 수 있습니다' });
    try { res.json(await ownerQa(await getDb(), req.params.id, req.body || {}, by(req))); } catch (e) { fail(res, e); }
  });
  return r;
}
