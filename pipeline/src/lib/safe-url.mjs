/**
 * 외부에서 온 URL(RSS og:image 등)을 https 절대 URL 로만 통과시키는 판정 — SSR 메타 출력과 수집기가 함께 쓴다.
 *  - https 만, userinfo 없음, 직렬화 결과 2048자 이하
 *  - base 를 주면 상대 경로를 그 기준으로 절대화한다(수집기 og:image)
 *  - 통과하면 WHATWG URL 직렬화 값(따옴표·공백 등은 퍼센트 인코딩)을, 아니면 null
 * 의존성 없음 — 파이프라인 이미지(pipeline/ 만 복사)와 웹 서버 양쪽에서 import 한다.
 */
export const SAFE_URL_MAX = 2048;

export function safeHttpsUrl(value, base) {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s || s.length > SAFE_URL_MAX) return null;
  let u;
  try { u = base === undefined ? new URL(s) : new URL(s, base); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  return u.href.length <= SAFE_URL_MAX ? u.href : null;
}
