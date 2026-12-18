/**
 * 서비스 지면 공통 히어로 — 마크업을 그리는 순수 함수 (WL:kSj3Sbw5W3rbwS0m0yUX, design_system §9-1)
 *
 * 지면(SectionHero.jsx)과 첫 HTML 조각(ci/prerender-articles.mjs)이 같은 함수로 같은 마크업을 그린다.
 * JSX 없이 `h`(React.createElement)만 쓰는 이유는 조각 생성기가 번들 없이 Node 에서 바로 불러오기 때문이다.
 *
 * - title·copy 는 **텍스트만** 받는다(문자열이 아니면 그리지 않는다) — HTML 문자열 주입 경로를 두지 않는다.
 * - 지면마다 다른 것은 장면(look)과 서브카피 아래 칸(CTA·칩·요구사항)뿐이다. 아래 칸은 요소(children)로만 받는다.
 * - 시각 값은 src/components/common/SectionHero.css 하나가 정한다. 지면 CSS 는 h1·서브카피를 다시 선언하지 않는다.
 *
 * 히어로 4단계 공통 규칙 R1~R5(WL:BPWtl3Mv2tFh9fBl5lGV, report_hero_stage4_v2 · 오너 12/18 "시안 좋다"):
 *   높이 600/520 고정, 글자 블록은 컨테이너 왼쪽·제목 위끝 140/120·폭 560, 장면은 화면 전체 폭 뒤 무대(aria-hidden),
 *   글자 쪽 가림막 85%, 바닥판 72/48(장면 그림 안). 3단계의 "제목을 그림 속 글자로"(표지·표제란)를 대신한다 — 제목은 그림 밖 같은 자리.
 * 꼴(look) = 장면 — pv 서재(래스터 <picture>) · bl 과정 벽 · sy 회의 창 자막(D안) · dy 하루 한 줄이 쌓인다 · wm 빈 무대(장면은 다음 WL)
 *   bl·sy·dy 의 SVG 는 SectionHero.jsx 의 HeroScene 이 폭에 맞는 한 벌만 늦게 불러 .section-hero-scene 에 넣는다(조각에는 빈 자리).
 *
 * 층 나누기: 그림(장면·가림막)은 aria-hidden 그림 층, 제목·서브카피는 그 위의 실제 글자(정지). 그림에 글자를 굽지 않는다.
 * 도착 동작은 R5(인터랙션 v3 규칙 그대로, 값은 SectionHero.css), 재생 판정은 heroArrive.mjs.
 */
const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
export const HERO_LOOKS = ['pv', 'bl', 'sy', 'dy', 'wm'];
/** SVG 장면을 늦게 불러 넣는 꼴(나머지: pv 는 래스터, wm 은 장면 없음) */
export const SVG_SCENES = ['bl', 'sy', 'dy'];
export const HERO_ARRIVE = ['play', 'still'];

/* PV 서재 래스터 — 폭 세 벌(tools/hero-scenes/raster-pv.mjs 출력). 768 이하 390, 1900 이상 1920, 그 사이 1440(HeroScene 과 같은 구간) */
const PV_SRC = '/hero/pv_';
function pvPicture(h) {
  const set = (w, fmt) => `${PV_SRC}${w}.${fmt}`;
  return h('picture', { key: 'pic', className: 'section-hero-pic' },
    h('source', { key: 'm-a', media: '(max-width: 768px)', srcSet: set(390, 'avif'), type: 'image/avif' }),
    h('source', { key: 'm-w', media: '(max-width: 768px)', srcSet: set(390, 'webp'), type: 'image/webp' }),
    h('source', { key: 'x-a', media: '(min-width: 1900px)', srcSet: set(1920, 'avif'), type: 'image/avif' }),
    h('source', { key: 'x-w', media: '(min-width: 1900px)', srcSet: set(1920, 'webp'), type: 'image/webp' }),
    h('source', { key: 'd-a', srcSet: set(1440, 'avif'), type: 'image/avif' }),
    h('img', { key: 'img', src: set(1440, 'webp'), alt: '', width: 1440, height: 600, decoding: 'async', fetchPriority: 'high' }));
}

/* 무대(그림 층) — 장면 · (PV) 다운라이트 켜짐 층 · (글 화면) 흐림 · 글자 쪽 가림막 · GNB 뒤 가림막 · (wm) 바닥판
   글 상세 히어로(ArticleHero, WL:RUCJUC5VpJjjdFsh9Z7h)도 같은 무대를 쓴다 — blur 면 장면 위에 바탕색 한 겹(디자이너 report_detail_hero_v2 가안) */
export function heroStage(h, lk, arrive, { blur = false } = {}) {
  return h('div', { key: 'stage', className: 'section-hero-stage', 'aria-hidden': 'true', 'data-arrive': HERO_ARRIVE.includes(arrive) ? arrive : 'still' },
    lk === 'pv' ? pvPicture(h) : h('div', { key: 'scene', className: 'section-hero-scene', 'data-scene': lk }),
    lk === 'pv' ? h('span', { key: 'dim', className: 'section-hero-dim' }) : null,
    blur ? h('span', { key: 'blur', className: 'section-hero-blur' }) : null,
    h('span', { key: 'scrim', className: 'section-hero-scrim' }),
    h('span', { key: 'gnb', className: 'section-hero-gnbshade' }),
    lk === 'wm' ? h('span', { key: 'floor', className: 'section-hero-floor' }) : null);
}

/* 서브카피 — 줄(\n)마다 span(1행 본문색, 2행 서비스 색 85%) */
function copyLines(h, copyText) {
  const [l1, ...rest] = copyText.split('\n');
  const l2 = rest.join(' ');
  return h('p', { key: 'c', className: 'section-hero-copy' },
    h('span', { key: '1', className: 'section-hero-copy-l1' }, l1),
    l2 ? h('span', { key: '2', className: 'section-hero-copy-l2' }, l2) : null);
}

/**
 * @param sr  h1 바로 뒤 화면 읽기 전용 한 줄(PV 언어팩 기존 키 plannersView.heroLabel "주간" — 장면의 "WEEKLY" 표찰은 그림이라 이 글이 정보를 맡는다)
 */
export function sectionHero(h, { title, copy, children, look, arrive, sr } = {}) {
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
  const srText = text(sr);
  return h('header', { className: `section-hero section-hero--${lk}` },
    heroStage(h, lk, play),
    h('div', { key: 'text', className: 'section-hero-text' },
      h('h1', { key: 't', className: 'section-hero-title' }, text(title)),
      srText ? h('p', { key: 'sr', className: 'u-sr-only' }, srText) : null,
      copyText ? copyLines(h, copyText) : null,
      ...kids));
}
