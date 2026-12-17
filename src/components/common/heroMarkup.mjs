/**
 * 서비스 지면 공통 히어로 — 마크업을 그리는 순수 함수 (WL:kSj3Sbw5W3rbwS0m0yUX, design_system §9-1)
 *
 * 지면(SectionHero.jsx)과 첫 HTML 조각(ci/prerender-articles.mjs)이 같은 함수로 같은 마크업을 그린다.
 * JSX 없이 `h`(React.createElement)만 쓰는 이유는 조각 생성기가 번들 없이 Node 에서 바로 불러오기 때문이다.
 *
 * - title·copy 는 **텍스트만** 받는다(문자열이 아니면 그리지 않는다) — HTML 문자열 주입 경로를 두지 않는다.
 * - 지면마다 다른 것은 서브카피 아래 칸(CTA·칩·요구사항)과 꼴(look)뿐이다. 아래 칸은 요소(children)로만 받는다.
 * - 시각 값은 src/components/common/SectionHero.css 하나가 정한다. 지면 CSS 는 h1·서브카피를 다시 선언하지 않는다.
 *
 * 꼴(look) — 히어로 3단계 "제목을 그림 속 글자로"(WL:pYYeOewMjDdCeg1dSr73, 오너 "나머지는 권장대로"):
 *   pv — 책장 앞 표지(제목·서브카피가 표지 위 글자, 제목 금색)
 *   bl — 도면 표제란(제목·서브카피가 표제란 안, 제목 금색)
 *   sy — 파장이 제목·서브카피 뒤를 가로지름(사파이어 22%, 움직임 없음)
 *   없음 — 12/15 공통 시각 값 그대로(Waymark·다이어리 소개)
 *
 * 층 나누기(PD 12/17): 그림(PV 표지 상자·BL 모눈 종이·Sylphio 파장 SVG)은 각각 따로 움직일 수 있는 요소로 두고,
 * 제목·서브카피는 그 위의 실제 글자다. 그림에 글자를 굽지 않는다. 움직임은 아직 넣지 않는다.
 */
const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
export const HERO_LOOKS = ['pv', 'bl', 'sy'];

/* Sylphio 파장 — 막대 150개, 높이는 정해 둔 식(무작위 없음 — 지면·조각·시험이 같은 그림). 경로 하나로 그린다 */
const WAVE = { n: 150, w: 4, step: 8.6, h: 220 };
export function wavePath({ n, w, step, h } = WAVE) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const bh = Math.max(4, Math.round(Math.abs(Math.sin(i * 0.29) * Math.cos(i * 0.083)) * h));
    d += `M${+(i * step).toFixed(1)} ${(h - bh) / 2}h${w}v${bh}h-${w}z`;
  }
  return d;
}
const WAVE_D = wavePath();

export const HERO_ARRIVE = ['play', 'still'];

/* 그림 층 — aria-hidden, 나중에 움직일 층(움직임 값은 아직 없음). data-arrive 가 still 이면 transition 없음 */
function art(h, lk, arrive) {
  const layer = (...kids) => h('div', { key: 'art', className: 'section-hero-art', 'aria-hidden': 'true', 'data-arrive': arrive }, ...kids);
  if (lk === 'pv') return layer(h('span', { key: 'cv', className: 'section-hero-cover' }));
  if (lk === 'bl') return layer(
    h('span', { key: 'sh', className: 'section-hero-sheet' }),   // 모눈 — 배경 그대로
    ...['t', 'r', 'b', 'l', 'x'].map((side, d) =>                // 표제란 선 넷 + 칸 나눔 선 하나 — 선마다 따로, --d 는 순서
      h('span', { key: side, className: `section-hero-line is-${side}`, style: { '--d': d } })));
  if (lk === 'sy') return layer(
    h('div', { key: 'wb', className: 'section-hero-wavebox' },   // 나중에 mask 를 걸 자리
      h('svg', { className: 'section-hero-wave', viewBox: `0 0 ${WAVE.n * WAVE.step} ${WAVE.h}`, preserveAspectRatio: 'xMidYMid slice', focusable: 'false' },
        h('path', { d: WAVE_D, fill: 'currentColor' }))),
    h('span', { key: 'bd', className: 'section-hero-band' }));     // 자막 띠 — 서브카피 첫 줄 뒤
  return null;
}

export function sectionHero(h, { title, copy, children, look, arrive } = {}) {
  const kids = children == null ? [] : [].concat(children);
  const copyText = text(copy);
  const lk = HERO_LOOKS.includes(look) ? look : '';
  const words = [
    h('h1', { key: 't', className: 'section-hero-title' }, text(title)),
    copyText ? h('p', { key: 'c', className: 'section-hero-copy' }, copyText) : null,
  ];
  if (!lk) return h('header', { className: 'section-hero' }, ...words, ...kids);
  /* 판(plate) — 그림 층과 글자 층을 겹쳐 놓는 자리. 글자는 정지(§9-1 "진입 애니메이션 없음"은 글자에 그대로) */
  return h('header', { className: `section-hero section-hero--${lk}` },
    h('div', { key: 'plate', className: 'section-hero-plate' },
      art(h, lk, HERO_ARRIVE.includes(arrive) ? arrive : 'still'),
      ...words),
    ...kids);
}
