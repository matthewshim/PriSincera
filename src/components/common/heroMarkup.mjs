/**
 * 서비스 지면 공통 히어로 — 마크업을 그리는 순수 함수 (WL:kSj3Sbw5W3rbwS0m0yUX, design_system §9-1)
 *
 * 지면(SectionHero.jsx)과 첫 HTML 조각(ci/prerender-articles.mjs)이 같은 함수로 같은 마크업을 그린다.
 * JSX 없이 `h`(React.createElement)만 쓰는 이유는 조각 생성기가 번들 없이 Node 에서 바로 불러오기 때문이다.
 *
 * - title·copy 는 **텍스트만** 받는다(문자열이 아니면 그리지 않는다) — HTML 문자열 주입 경로를 두지 않는다.
 * - 지면마다 다른 것은 서브카피 아래 칸(CTA·칩·요구사항)뿐이며, 그것은 요소(children)로만 받는다.
 * - 시각 값은 src/components/common/SectionHero.css 하나가 정한다. 지면 CSS 는 h1·서브카피를 다시 선언하지 않는다.
 */
const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');

export function sectionHero(h, { title, copy, children } = {}) {
  const kids = children == null ? [] : [].concat(children);
  const copyText = text(copy);
  return h('header', { className: 'section-hero' },
    h('h1', { className: 'section-hero-title' }, text(title)),
    copyText ? h('p', { className: 'section-hero-copy' }, copyText) : null,
    ...kids);
}
