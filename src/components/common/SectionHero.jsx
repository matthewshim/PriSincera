import { createElement, useEffect, useState } from 'react';
import { sectionHero } from './heroMarkup.mjs';
import './SectionHero.css';

import { decideArrive } from './heroArrive.mjs';

/**
 * 서비스 지면(목록·랜딩) 공통 히어로 — design_system §9-1.
 * 새 서비스 지면도 이 컴포넌트를 쓴다. 지면별 히어로 마크업·CSS 는 두지 않는다.
 *
 * @param {string} title  h1 — 텍스트만
 * @param {string} copy   서브카피 — 텍스트만(줄바꿈은 언어팩의 \n, CSS pre-line)
 * @param children        서브카피 아래 칸(CTA·칩·요구사항) — 요소로만
 * @param look            꼴 — 'pv'(표지) · 'bl'(표제란) · 'sy'(파장) · 없음(공통). 값은 SectionHero.css 가 정한다
 * @param label           표지 위 라벨(PV '주간') — 텍스트만
 * @param cells           표제란 아래 칸(BL SHEET·REV) — 텍스트 배열, 그림 층(aria-hidden)
 */
export default function SectionHero({ title, copy, children, look, label, cells }) {
  const [arrive] = useState(() => {
    let store = null;
    let reduce = false;
    try { store = window.sessionStorage; } catch { /* 못 씀 */ }
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* 못 씀 — 재생 판정만 */ }
    return decideArrive(look, store || { getItem() { throw new Error('no storage'); }, setItem() {} }, reduce);
  });
  // GNB 노출 — 히어로가 있는 지면은 모두 같은 신호를 쓴다(Header.jsx 가 body.hero-ready 를 본다)
  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => document.body.classList.remove('hero-ready');
  }, []);
  return sectionHero(createElement, { title, copy, children, look, arrive, label, cells });
}
