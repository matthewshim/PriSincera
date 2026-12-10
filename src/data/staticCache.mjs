/**
 * 정적 파일 Cache-Control 판정 (QC-1210-01) — server.mjs 의 express.static setHeaders 가 쓴다.
 * index.html 은 server.mjs 가 따로(no-store) 처리하고, 여기는 그 밖의 파일만 본다.
 *
 *  - Vite 해시 산출물(assets/<이름>-<8자>.js|css)  → 1년 immutable
 *  - 이미지                                         → 1일 (기존 유지)
 *  - 해시 없는 js·css(예: firebase-messaging-sw.js) → no-cache (매번 ETag 재검증)
 *  - 해시 없는 텍스트(txt·md·json·webmanifest·xml·html) → 5분
 *  - 그 밖(폰트·오디오 등)                           → null = express.static maxAge(1일) 그대로
 */
export const HASHED_ASSET_RE = /[\\/]assets[\\/][^\\/]+-[A-Za-z0-9_-]{8}\.(js|css)$/;
const IMAGE_RE = /\.(png|jpg|jpeg|gif|svg|webp|ico)$/;
const UNHASHED_CODE_RE = /\.(js|css)$/;
const SHORT_TEXT_RE = /\.(txt|md|json|webmanifest|xml|html)$/;

export function staticCacheControl(filePath) {
  const p = String(filePath || '');
  if (HASHED_ASSET_RE.test(p)) return 'public, max-age=31536000, immutable';
  if (IMAGE_RE.test(p)) return 'public, max-age=86400';
  if (UNHASHED_CODE_RE.test(p)) return 'no-cache';
  if (SHORT_TEXT_RE.test(p)) return 'public, max-age=300';
  return null;
}
