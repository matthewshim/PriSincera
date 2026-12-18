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
 *   pv — 서가 앞 표지(제목·서브카피가 표지 위 글자, 제목 금색, 표지 위 라벨 "주간")
 *   bl — 도면 표제란(제목·서브카피 1행이 표제란 안, 2행은 아래 칸, SHEET·REV 칸, 바깥 치수선 A—A′)
 *   sy — 파장이 제목·서브카피 뒤를 가로지름(사파이어 22%), 2행 사파이어 틴트, 1행 뒤 자막 띠
 *   없음 — 12/15 공통 시각 값 그대로(Waymark·다이어리 소개)
 *
 * 층 나누기(PD 12/17): 그림(장면·표지·표제란 선·파장)은 aria-hidden 그림 층, 제목·서브카피는 그 위의 실제 글자(정지).
 * 그림에 글자를 굽지 않는다. 도착 동작은 인터랙션 설계 v3(SEC-1217-15) — 값은 SectionHero.css, 재생 판정은 heroArrive.mjs.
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

/* BL 표제란 아래 칸 — SHEET = 챕터 수(목록과 같은 배열), REV = 가장 최근 장의 날짜 YY.MM.DD(개정 표기, 목록표 날짜와 같은 형식 —
   새 장이 실리면 저절로 바뀐다, 디자이너 12/18). 무드의 "REV 3"은 뜻 없는 값이라 쓰지 않는다. 언어별 문구 없음 */
export const blHeroCells = (chapters) => {
  const list = Array.isArray(chapters) ? chapters : [];
  const rev = /^\d{4}-\d{2}-\d{2}/.test(String(list[0]?.date || '')) ? String(list[0].date).slice(2, 10).replace(/-/g, '.') : '';
  return [`SHEET ${list.length}`, rev ? `REV ${rev}` : ''].filter(Boolean);
};

/* 책 실루엣 — PV 장면의 양쪽 묶음(시안 9권·8권). 높이·색은 SectionHero.css 의 nth-child 가 정한다(인라인 값 없음) */
const BOOKS = { l: 9, r: 8 };
const line = (h, key, cls, d) => h('span', { key, className: `section-hero-line ${cls}`, style: { '--d': d } });

/* 그림 층 — aria-hidden, 도착 때 한 번 움직이는 층(인터랙션 설계 v3). data-arrive 가 still 이면 transition 없음.
   장면(scene) = 히어로 뒤 무대(PV 서가 뒷판·책, BL 바깥 치수선·A—A′), 판 안 그림 = 표지·표제란·파장 */
function layer(h, key, cls, arrive, kids) {
  return h('div', { key, className: cls, 'aria-hidden': 'true', 'data-arrive': arrive }, ...kids);
}
function scene(h, lk, arrive) {
  if (lk === 'pv') return layer(h, 'scene', 'section-hero-art section-hero-scene', arrive, [
    h('span', { key: 'case', className: 'section-hero-case' }),
    ...['l', 'r'].map((side) => h('span', { key: side, className: `section-hero-books is-${side}` },
      ...Array.from({ length: BOOKS[side] }, (_, i) => h('i', { key: i })))),
    h('span', { key: 'shelf', className: 'section-hero-shelf' }),
  ]);
  if (lk === 'bl') return layer(h, 'scene', 'section-hero-art section-hero-scene', arrive, [
    line(h, 'base', 'is-base', 0),                       // ① 기준선 A—A′
    h('span', { key: 'lb', className: 'section-hero-dimlabel' }, 'A — A′'),
    line(h, 'dl', 'is-dim-l', 1), line(h, 'dr', 'is-dim-r', 1),   // ② 범위선
  ]);
  return null;
}
function art(h, lk, arrive, cells) {
  if (lk === 'pv') return layer(h, 'art', 'section-hero-art', arrive, [
    h('span', { key: 'sh', className: 'section-hero-shadow' }),  // 그림자 층 — 표지가 앞으로 나오며 생긴다
    h('span', { key: 'cv', className: 'section-hero-cover' }),
  ]);
  if (lk === 'bl') return layer(h, 'art', 'section-hero-art', arrive, [
    h('span', { key: 'sh', className: 'section-hero-sheet' }),   // 모눈 — 종이라 움직이지 않는다
    line(h, 't', 'is-t', 2), line(h, 'l', 'is-l', 2), line(h, 'r', 'is-r', 2),   // ③ 표제란 윗변·옆변
    line(h, 'b', 'is-b', 3), line(h, 'x', 'is-x', 3), line(h, 'y', 'is-y', 3),   // ④ 아랫변·칸 나눔(y 는 좁은 화면 둘째 칸)
    h('span', { key: 'cells', className: 'section-hero-cells' },  // SHEET·REV — 기록 번호 칸(도면 표기, 영문 고정)
      ...cells.map((c, i) => h('span', { key: i }, c))),
  ]);
  if (lk === 'sy') return layer(h, 'art', 'section-hero-art', arrive, [
    h('div', { key: 'wb', className: 'section-hero-wavebox' },   // 막대 묶음 한 상자 — mask 가 한 번 지나간다
      h('svg', { className: 'section-hero-wave', viewBox: `0 0 ${WAVE.n * WAVE.step} ${WAVE.h}`, preserveAspectRatio: 'xMidYMid slice', focusable: 'false' },
        h('path', { d: WAVE_D, fill: 'currentColor' }))),
  ]);
  return null;
}

/* 서브카피 — 꼴이 있으면 줄(\n)마다 span 으로 나눈다(글자는 그대로, 정지). BL 2행은 표제란 아래 칸, Sylphio 2행은 사파이어 틴트,
   Sylphio 1행 뒤에는 자막 띠(aria-hidden, 그림이라 data-arrive 를 함께 단다) */
function copyLines(h, lk, copyText, arrive) {
  const [l1, ...rest] = copyText.split('\n');
  const l2 = rest.join(' ');
  return h('p', { key: 'c', className: 'section-hero-copy' },
    h('span', { key: '1', className: 'section-hero-copy-l1' },
      lk === 'sy' ? h('span', { key: 'bd', className: 'section-hero-band', 'aria-hidden': 'true', 'data-arrive': arrive }) : null,
      l1),
    l2 ? h('span', { key: '2', className: 'section-hero-copy-l2' }, l2) : null);
}

export function sectionHero(h, { title, copy, children, look, arrive, label, cells } = {}) {
  const kids = children == null ? [] : [].concat(children);
  const copyText = text(copy);
  const lk = HERO_LOOKS.includes(look) ? look : '';
  if (!lk) {
    return h('header', { className: 'section-hero' },
      h('h1', { key: 't', className: 'section-hero-title' }, text(title)),
      copyText ? h('p', { key: 'c', className: 'section-hero-copy' }, copyText) : null,
      ...kids);
  }
  const play = HERO_ARRIVE.includes(arrive) ? arrive : 'still';
  const labelText = text(label);
  const cellTexts = Array.isArray(cells) ? cells.map(text).filter(Boolean) : [];
  /* 판(plate) — 그림 층과 글자 층을 겹쳐 놓는 자리. 글자는 정지(§9-1 v7.28 "진입 애니메이션 없음"은 글자에 그대로).
     PV 는 글자가 표지에 인쇄된 사물이라 판 전체가 표지와 함께 앞으로 나온다(투명도는 건드리지 않는다) */
  return h('header', { className: `section-hero section-hero--${lk}` },
    scene(h, lk, play),
    h('div', { key: 'plate', className: 'section-hero-plate' },
      art(h, lk, play, cellTexts),
      labelText ? h('span', { key: 'lb', className: 'section-hero-label' }, labelText) : null,
      h('h1', { key: 't', className: 'section-hero-title' }, text(title)),
      copyText ? copyLines(h, lk, copyText, play) : null),
    ...kids);
}
