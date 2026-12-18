/**
 * 다이어리 주소 — 정본 한 곳 (WL:hBOB7D93kV4rYUY1Unv1)
 *
 * 웹(화면·서버)과 파이프라인(메일)이 함께 이 파일을 읽는다. 파이프라인 잡 이미지는 pipeline/ 만 담으므로
 * 정본을 여기에 둔다. 이름이 다시 바뀌면 DIARY_BASE 한 줄만 고친다.
 *
 * 옛 주소 /relearn 은 서버가 301 로 넘긴다. 넘길 곳은 고정 접두어를 바꿔서만 만든다
 * (Host·Referer 로 절대 주소를 만들지 않는다). 쿼리는 그대로 붙이고 다시 해석하지 않는다.
 */
export const DIARY_BASE = '/thinkers-diary';
export const DIARY_TODAY = `${DIARY_BASE}/today`;
export const diaryDaily = (date) => `${DIARY_BASE}/daily/${date}`;

export const LEGACY_DIARY_BASE = '/relearn';

/** base 와 같거나 base/ 로 시작할 때만 그 아래로 본다 — /thinkers-diary-x, /relearnx 는 아니다. */
export const isUnder = (path, base) => path === base || path.startsWith(`${base}/`);
export const isDiaryPath = (path) => isUnder(path || '', DIARY_BASE);

/** 원래 요청의 쿼리('?' 뒤 원문)를 고정 목적지에 그대로 붙인다. 다시 해석하지 않는다. */
export const keepQuery = (target, originalUrl) => {
  const url = String(originalUrl || ''); const q = url.indexOf('?');
  return q >= 0 ? `${target}${url.slice(q)}` : target;
};

/**
 * 옛 주소(/relearn, /relearn/…)를 새 주소로. 옛 주소가 아니면 null.
 * 하위 경로는 앞의 빗금을 하나로 줄여 그대로 잇고(/relearn//x → /thinkers-diary/x), 쿼리는 원문 그대로 붙인다.
 * 결과는 늘 DIARY_BASE 로 시작한다.
 */
export function legacyDiaryTarget(originalUrl) {
  const url = String(originalUrl || '');
  const q = url.indexOf('?');
  const path = q >= 0 ? url.slice(0, q) : url;
  if (!isUnder(path, LEGACY_DIARY_BASE)) return null;
  const rest = path.slice(LEGACY_DIARY_BASE.length).replace(/^\/+/, '/');
  return keepQuery(`${DIARY_BASE}${rest}`, url);
}
