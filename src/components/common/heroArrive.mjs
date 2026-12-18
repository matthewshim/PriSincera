/* 그림 층 재생 판정(인터랙션 설계 v2 7장, WL:pYYeOewMjDdCeg1dSr73)
   ① 문서가 처음 그리는 히어로면 재생(모듈 변수). ② SPA 이동이면 sessionStorage 'hero-arrived:<서비스>' 가 없을 때만 재생하고 기록.
   sessionStorage 를 못 쓰면 ① 일 때만 재생. reduced-motion 이면 언제나 끝 상태(still) — 기록은 남긴다. 값은 고정 표시 '1' 뿐 — 시각·uid·이메일 등 식별값 없음, 서버·GA 로 보내지 않음(ISO SEC-1217-14) */
const ARRIVE_KEY = { pv: 'pv', bl: 'bl', sy: 'sylphio', dy: 'diary' };   // wm(Waymark)은 장면이 다음 WL 이라 동작 없음(R5 6장)
let firstHeroDrawn = false;
export function decideArrive(look, store, reduceMotion = false) {
  const first = !firstHeroDrawn;
  firstHeroDrawn = true;
  const key = ARRIVE_KEY[look];
  if (!key) return 'still';
  try {
    const k = `hero-arrived:${key}`;
    const seen = store.getItem(k) === '1';
    store.setItem(k, '1');
    return !reduceMotion && (first || !seen) ? 'play' : 'still';
  } catch {
    return !reduceMotion && first ? 'play' : 'still';
  }
}
export function _resetFirstHero() { firstHeroDrawn = false; }   // 시험용

