/**
 * 운영 체계 API — admin-api.mjs 가 requireAdmin 뒤에 /opmodel 로 마운트한다.
 *   GET /opmodel   열람(OPMODEL_VIEW_ROLES) → { html, version, updatedAt, updatedBy, bytes }
 *   GET /opmodel/info   대시보드 한 줄(같은 열람 역할) → { label, updatedAt } — 본문·메모 글은 읽어 보내지 않는다
 *   PUT /opmodel   갱신(super_admin) — Content-Type: text/html 본문 그대로. 이전 판은 history 로.
 * PUT 을 JSON 이 아니라 text/html 로 받는 이유: /admin/api 앞단 express.json(1mb) 은 이스케이프로 부푼
 * 본문을 먼저 잘라 버린다. text/html 은 그 파서를 지나치고 여기서 크기를 직접 잰다.
 */
import express, { Router } from 'express';
import { OpmodelError, getPage, getPageInfo, putPage, MAX_BYTES } from './opmodel-store.mjs';
import { canViewOpmodel } from './src/data/opmodelAccess.mjs';

export function createOpmodelRouter({ getDb }) {
  const r = Router();
  const fail = (res, err) => {
    if (err instanceof OpmodelError) return res.status(err.status).json({ error: err.message });
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: `html 이 너무 큽니다(상한 ${MAX_BYTES} bytes 미만)` });
    console.error('[Opmodel]', err && err.message);
    return res.status(500).json({ error: '운영 체계 처리 중 오류가 발생했습니다' });
  };
  r.get('/', async (req, res) => {
    if (!canViewOpmodel(req.adminRole)) return res.status(403).json({ error: '열람 권한이 없습니다' });
    try { res.set('Cache-Control', 'no-store'); res.json(await getPage(await getDb())); } catch (e) { fail(res, e); }
  });
  r.get('/info', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!canViewOpmodel(req.adminRole)) return res.status(403).json({ error: '열람 권한이 없습니다' });
    try { res.json(await getPageInfo(await getDb())); } catch (e) { fail(res, e); }
  });
  r.put('/', (req, res, next) => {
    if (req.adminRole !== 'super_admin') return res.status(403).json({ error: '슈퍼 관리자만 갱신할 수 있습니다' });
    next();
  }, express.text({ type: 'text/html', limit: MAX_BYTES + 1024 }), async (req, res) => {
    try {
      if (typeof req.body !== 'string') throw new OpmodelError('Content-Type: text/html 본문이 필요합니다', 415);
      const by = (req.adminUser && req.adminUser.email) || 'unknown';
      res.json(await putPage(await getDb(), { html: req.body, note: req.get('x-opmodel-note') }, by));
    } catch (e) { fail(res, e); }
  });
  r.use((err, req, res, _next) => fail(res, err));
  return r;
}
