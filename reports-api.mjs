/**
 * 내부 보고서 API — admin-api.mjs 가 requireAdmin 뒤에 /reports 로 마운트한다 (WL:iKmUh9WYZZ2IeKlZOvfH, 관문 A R1·R2)
 *   GET /reports/:id   본문 단건(OPMODEL_VIEW_ROLES) → { id, title, kind, wl, bytes, createdAt, html }
 * 목록은 화면이 작업 일지 reportDocs 로 만든다(새 목록 API 없음). 업로드는 CLI(ci/report.mjs)만 — 웹 PUT·POST 를 만들지 않는다.
 */
import { Router } from 'express';
import { WorklogError } from './src/data/worklogModel.mjs';
import { getReport } from './report-store.mjs';
import { canViewOpmodel } from './src/data/opmodelAccess.mjs';

export function createReportsRouter({ getDb }) {
  const r = Router();
  r.get('/:id', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!canViewOpmodel(req.adminRole)) return res.status(403).json({ error: '열람 권한이 없습니다' });
    try {
      const d = await getReport(await getDb(), String(req.params.id));
      res.json({ id: d.id, title: d.title, kind: d.kind, wl: d.wl, bytes: d.bytes, createdAt: d.createdAt, html: d.html });
    } catch (e) {
      if (e instanceof WorklogError) return res.status(e.status).json({ error: e.message });
      console.error('[Reports] 조회 실패');
      res.status(500).json({ error: '보고서를 불러오지 못했습니다' });
    }
  });
  return r;
}
