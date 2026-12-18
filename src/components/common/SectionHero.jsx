import { createElement, Fragment, useEffect, useState } from 'react';
import { sectionHero, SVG_SCENES } from './heroMarkup.mjs';
import HeroScene from './HeroScene';
import './SectionHero.css';

import { decideArrive } from './heroArrive.mjs';

/**
 * 서비스 지면(목록·랜딩) 공통 히어로 — design_system §9-1, 히어로 4단계 공통 규칙 R1~R5(WL:BPWtl3Mv2tFh9fBl5lGV).
 * 새 서비스 지면도 이 컴포넌트를 쓴다. 지면별 히어로 마크업·CSS 는 두지 않는다.
 *
 * @param {string} title  h1 — 텍스트만
 * @param {string} copy   서브카피 — 텍스트만(줄바꿈은 언어팩의 \n: 1행 본문색, 2행 서비스 색)
 * @param children        서브카피 아래 칸(CTA·칩·요구사항) — 요소로만
 * @param look            장면 — 'pv' 서재 · 'bl' 과정 벽 · 'sy' 회의 창 자막 · 'dy' 하루 한 줄 · 'wm' 빈 무대. 값은 SectionHero.css
 * @param sr              h1 뒤 화면 읽기 전용 한 줄(PV 언어팩 plannersView.heroLabel "주간·Weekly·週刊") — 텍스트만
 * @param below           아래 칸 끝의 부가 요소(안내문·칩) — 769 이상은 글자 블록 안, 768 이하는 히어로 바로 아래(520 + 16).
 *                        390 에서 장면 그림·바닥판과 겹치거나 히어로 밖으로 넘쳐서(디자이너 판정 12/18 13:41 수정 1·2, R1·R4).
 *                        같은 요소를 두 자리에 그리고 CSS 로 한 곳만 보인다(display none — 화면 읽기도 한 번).
 */
/** 도착 동작 재생 판정(R5) — 목록·글 상세 히어로가 같은 꼴 열쇠를 쓴다(목록에서 글로 넘어오면 끝 상태) */
export function useHeroArrive(look) {
  const [arrive] = useState(() => {
    let store = null;
    let reduce = false;
    try { store = window.sessionStorage; } catch { /* 못 씀 */ }
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* 못 씀 — 재생 판정만 */ }
    return decideArrive(look, store || { getItem() { throw new Error('no storage'); }, setItem() {} }, reduce);
  });
  return arrive;
}

export default function SectionHero({ title, copy, children, look, sr, below }) {
  const arrive = useHeroArrive(look);
  // GNB 노출 — 히어로가 있는 지면은 모두 같은 신호를 쓴다(Header.jsx 가 body.hero-ready 를 본다)
  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => document.body.classList.remove('hero-ready');
  }, []);
  const kids = children == null ? [] : [].concat(children);
  const inner = below ? [...kids, createElement('div', { key: 'below', className: 'section-hero-below is-in' }, below)] : children;
  return createElement(Fragment, null,
    sectionHero(createElement, { title, copy, children: inner, look, arrive, sr }),
    below ? createElement('div', { className: 'section-hero-below is-out' }, below) : null,
    SVG_SCENES.includes(look) ? createElement(HeroScene, { look }) : null);
}
