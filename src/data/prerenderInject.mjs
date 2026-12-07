/**
 * 글 지면 정적 조각 주입 — 순수 함수 (B1, 2026-12-07)
 *
 * server.mjs 가 쓰고, ci/prerenderInject.test.mjs 가 같은 함수를 검증한다.
 * 조각은 ci/prerender-articles.mjs 가 빌드 후 만든다.
 *
 * 2026-11-04 사고(홈 조각이 전 경로에 실림)를 되풀이하지 않기 위한 규칙:
 *  - 경로 키는 manifest 의 **정확 일치**만 본다. 접두 매칭·정규식 매칭을 하지 않는다.
 *  - 끼우기 직전에 조각의 data-prerender-route 가 요청 경로와 같은지 다시 본다.
 *  - 셸의 `<div id="root"></div>` 가 정확히 한 번 있을 때만 끼운다.
 * 셋 중 하나라도 어긋나면 **끼우지 않는다**(빈 #root — 지금까지의 동작으로 물러난다).
 */

/** 요청 URL → 조각 경로 키. 쿼리·해시를 버리고 끝 슬래시를 지운다(루트 '/'는 그대로). */
export function normalizePath(url) {
  const p = String(url || '').split(/[?#]/)[0];
  const trimmed = p.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** manifest 에서 조각 파일 상대 경로를 고른다. 로케일 조각이 없으면 ko. 없으면 null. */
export function pickFragmentFile(manifest, url, locale) {
  if (!manifest || typeof manifest !== 'object') return null;
  const key = normalizePath(url);
  if (!Object.prototype.hasOwnProperty.call(manifest, key)) return null;
  const entry = manifest[key];
  return entry[locale] || entry.ko || null;
}

/** 조각을 셸의 #root 에 끼운다. 검증에 실패하면 html 을 그대로 돌려준다. */
export function injectFragment(html, fragment, url) {
  if (!fragment) return html;
  const route = normalizePath(url);
  const m = /^<div data-prerender-route="([^"]+)"/.exec(fragment);
  if (!m || m[1] !== route) return html;
  const ROOT = '<div id="root"></div>';
  if (html.split(ROOT).length !== 2) return html;
  return html.replace(ROOT, () => `<div id="root">${fragment}</div>`);
}
