/**
 * prefs — ReLearn 화면 선택 기억 (localStorage)
 *
 * 날짜를 바꿀 때마다 채널·트랙 선택이 초기화되던 문제(개편 1단계) 교정.
 * 허용값 목록 밖의 저장값·저장소 접근 실패(사파리 프라이빗 등)는 기본값으로 떨어진다.
 */
export const PREF_CHANNEL = 'rl.channel';
export const PREF_TRACK = 'rl.track';

export function readPref(key, allowed, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export function writePref(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* 저장 불가 환경 — 기억만 생략 */ }
}
