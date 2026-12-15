/* 체험형 대시보드(가상의 값으로 굳힌 HTML 한 장)의 주소와 응답 헤더 (WL:rDCaIHUQ9tfccHHEkK8c). 시험: ci/tourPage.test.mjs
 * 파일은 이미지에 들어가는 src/data 에 두고 dist 밖에서 읽는다 — 정적 파일 처리로는 어떤 주소로도 열리지 않는다. */
import { createHash } from 'node:crypto';

export { TOUR_PATH } from './tourPath.mjs';
export const TOUR_FILE = 'src/data/tourPage.html';

/** 파일 안의 짧은 스크립트(하나까지)의 해시. 없으면 null */
export function scriptHash(html) {
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  return m ? `sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}` : null;
}

export function tourHeaders(html) {
  const hash = scriptHash(html);
  return {
    'Content-Security-Policy': [
      `sandbox allow-popups allow-popups-to-escape-sandbox${hash ? ' allow-scripts' : ''}`,
      "default-src 'none'",
      ...(hash ? [`script-src '${hash}'`] : []),
      "style-src 'unsafe-inline'",
      'font-src data:',
      'img-src data:',
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join('; '),
    'X-Frame-Options': 'DENY',
    'X-Robots-Tag': 'noindex, nofollow',
    'Cache-Control': 'no-cache',
  };
}

/** 정해 둔 주소 하나만 받는다. 조금이라도 다르면 다음 처리로 넘긴다 */
export function tourHandler(html, path) {
  const headers = tourHeaders(html);
  return (req, res, next) => {
    if (req.path !== path) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    return res.type('html').send(html);
  };
}
