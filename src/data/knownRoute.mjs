/**
 * 있는 화면 주소인가 — SPA 폴백(server.mjs 마지막 app.use)이 없는 주소에 404 를 주려고 쓴다(WL:N0ekVpXf23gkJTR3G2lc).
 *
 * 전에는 어떤 주소든 200 과 홈 메타를 받았다. 화면(App.jsx 의 path="*")은 홈으로 넘기지만, 크롤러는 그 주소를
 * 별개 문서로 보고 "알려지지 않음"·중복 후보로 쌓았다. 이제 아래 목록에 없는 주소는 404 + noindex 다.
 *
 * 목록은 src/App.jsx 의 <Route path> 와 같아야 한다 — ci/knownRoute.test.mjs 가 App.jsx 를 읽어 대조한다.
 * 이 함수 앞에서 처리되는 주소(정적 파일·.md·/api·/admin/api·301 넘김·투어·/docs-html)는 여기까지 오지 않는다.
 * 언어는 경로 접두사가 아니라 ?lang= 쿼리라서 경로 판정에 영향이 없다.
 */
import { DIARY_BASE, DIARY_TODAY } from '../../pipeline/src/lib/diaryPath.mjs';

/** 그대로 일치해야 하는 주소 */
export const EXACT = [
  '/', '/admin',
  '/planners-view', '/builders-log',
  DIARY_BASE, DIARY_TODAY,
  '/sylphio', '/sylphio/guide',
  '/privacy', '/legal', '/legal/sylphio',
  '/waymark', '/waymark/terms', '/waymark/privacy',
  '/guide/api-key',
];
/** 그 아래 어떤 주소든 화면이 받는 것(앱 내부 라우팅·옛 주소 넘김) — 자기 자신 포함 */
export const SUBTREE = ['/waymark/app', '/signal', '/study'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;   // DailyView 의 validParam 과 같은 형식

/**
 * @param {string} pathname  쿼리 없는 경로(req.path)
 * @param {{ pvSlugs?: Set<string>, blSlugs?: Set<string> }} slugs  글 메타의 슬러그. 비어 있으면(메타 읽기 실패) 슬러그 판정을 하지 않는다
 */
export function isKnownRoute(pathname, { pvSlugs = new Set(), blSlugs = new Set() } = {}) {
  const p = String(pathname || '/').replace(/\/+$/, '') || '/';
  if (EXACT.includes(p)) return true;
  if (SUBTREE.some((s) => p === s || p.startsWith(`${s}/`))) return true;
  const seg = p.split('/').slice(1);
  if (seg.length === 2 && seg[0] === 'planners-view') return pvSlugs.size === 0 || pvSlugs.has(seg[1]);
  if (seg.length === 2 && seg[0] === 'builders-log') return blSlugs.size === 0 || blSlugs.has(seg[1]);
  if (p.startsWith(`${DIARY_BASE}/daily/`)) return seg.length === 3 && DATE_RE.test(seg[2]);
  return false;
}
