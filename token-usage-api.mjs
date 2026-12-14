/**
 * 담당별 토큰 사용량 API — admin-api.mjs 가 requireAdmin 뒤에 /token-usage 로 마운트한다. 읽기만 있다.
 *   GET /token-usage?from=YYYY-MM-DD&to=YYYY-MM-DD   열람(운영 체계·보고서와 같은 역할), 최대 92일
 *     → { from, to, lastAt, days: [{ date, roles: { 담당: 환산 } }] }
 * 쓰기는 Service Operator 의 CLI(ci/token-usage.mjs)뿐이다. 화면에 쓰는 환산만 돌려준다.
 */
import { Router } from 'express';
import { canViewOpmodel } from './src/data/opmodelAccess.mjs';
import { logText } from './pipeline/src/lib/redact.mjs';
import { USAGE_COL, USAGE_ROLES, MAX_DAYS, TokenUsageError, isDate } from './token-usage-store.mjs';

export function checkRange(from, to) {
  if (!isDate(from) || !isDate(to)) throw new TokenUsageError('from·to 는 YYYY-MM-DD 입니다');
  const n = (Date.parse(to) - Date.parse(from)) / 86400e3 + 1;
  if (n < 1 || n > MAX_DAYS) throw new TokenUsageError(`기간은 1~${MAX_DAYS}일입니다`);
}

export async function readUsage(db, from, to) {
  checkRange(from, to);
  const col = db.collection(USAGE_COL);
  const [range, last] = await Promise.all([
    col.where('date', '>=', from).where('date', '<=', to).orderBy('date').limit(MAX_DAYS).get(),
    col.orderBy('date', 'desc').limit(1).select('updatedAt').get(),   // 기간 안에 없어도 마지막 집계 시각은 알린다
  ]);
  return {
    from, to,
    lastAt: last.docs[0]?.data().updatedAt || '',
    days: range.docs.map((s) => {
      const d = s.data();
      return { date: d.date, roles: Object.fromEntries(USAGE_ROLES.filter((r) => Number.isSafeInteger(d.roles?.[r]?.weighted)).map((r) => [r, d.roles[r].weighted])) };
    }),
  };
}

export function createTokenUsageRouter({ getDb }) {
  const r = Router();
  r.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!canViewOpmodel(req.adminRole)) return res.status(403).json({ error: '열람 권한이 없습니다' });
    try {
      const q = req.query;
      checkRange(q.from, q.to);
      res.json(await readUsage(await getDb(), q.from, q.to));
    } catch (e) {
      if (e instanceof TokenUsageError) return res.status(e.status).json({ error: e.message });
      console.error('[token-usage]', logText(e));
      res.status(500).json({ error: '사용량을 불러오지 못했습니다' });
    }
  });
  return r;
}
