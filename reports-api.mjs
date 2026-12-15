/**
 * 내부 보고서 API — admin-api.mjs 가 requireAdmin 뒤에 /reports 로 마운트한다
 * (WL:iKmUh9WYZZ2IeKlZOvfH 관문 A R1·R2 / WL:rZZU8Ofq0NLrsMBfYUrV 관문 A SEC-1214-43)
 *   GET /reports       문서(묶음) 목록 → { groups: [...], truncated }  본문·작업 id·해시 없음
 *   GET /reports/:id   판 하나 → { id, ver, createdAt, note, group, html }
 *                      작업 일지에서 뺀 판이면 410 { code: 'removed', latestId } — 본문도 제목도 주지 않는다
 * 둘 다 열람 역할(canViewOpmodel)만, no-store. 올리기·고치기는 CLI(ci/report.mjs)만 — 웹 쓰기 경로를 만들지 않는다.
 * 실패해도 오류 원문을 응답이나 서버 기록에 남기지 않는다.
 */
import { Router } from 'express';
import { WorklogError } from './src/data/worklogModel.mjs';
import { listGroups, openReport, RemovedReportError } from './report-store.mjs';
import { canViewOpmodel } from './src/data/opmodelAccess.mjs';

export function createReportsRouter({ getDb }) {
  const r = Router();
  r.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!canViewOpmodel(req.adminRole)) return res.status(403).json({ error: '열람 권한이 없습니다' });
    return next();
  });
  r.get('/', async (_req, res) => {
    try {
      res.json(await listGroups(await getDb()));
    } catch {
      console.error('[Reports] 목록 조회 실패');
      res.status(500).json({ error: '보고서 목록을 불러오지 못했습니다' });
    }
  });
  r.get('/:id', async (req, res) => {
    try {
      res.json(await openReport(await getDb(), String(req.params.id)));
    } catch (e) {
      if (e instanceof RemovedReportError) return res.status(410).json({ code: 'removed', latestId: e.latestId });
      if (e instanceof WorklogError) return res.status(e.status).json({ error: e.message });
      console.error('[Reports] 조회 실패');
      res.status(500).json({ error: '보고서를 불러오지 못했습니다' });
    }
  });
  return r;
}
