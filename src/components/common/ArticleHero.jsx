import { createElement } from 'react';
import { heroStage, SVG_SCENES } from './heroMarkup.mjs';
import HeroScene from './HeroScene';
import { useHeroArrive } from './SectionHero';
import './SectionHero.css';

/**
 * 글 상세 히어로(PV·BL 글 화면) — WL:RUCJUC5VpJjjdFsh9Z7h, 디자이너 report_detail_hero_v2 가안(오너 12/18 "권장대로 진행").
 * 목록과 같은 장면을 흐리게 깔고(heroStage blur), 글자 자리는 목록 R2 와 같다(제목 140/120 · x 컨테이너 왼쪽 · 폭 560).
 * 높이는 최소 600/520 이고 글자가 길면 늘어난다 — 장면은 아래에 붙는다(배율 1). 값은 SectionHero.css(.article-hero).
 * 글자(경로 줄·h1·부제·메타)는 지면이 children 으로 준다 — h1 은 글 제목(ci/heroMarkup.test H1_EXCEPTIONS 그대로).
 * 첫 HTML 조각(ci/prerender-articles.mjs)도 같은 heroStage 로 같은 마크업을 그린다.
 */
export default function ArticleHero({ look, children }) {
  const arrive = useHeroArrive(look);
  return createElement('div', { className: `article-hero article-hero--${look}` },
    heroStage(createElement, look, arrive, { blur: true }),
    createElement('div', { className: 'article-hero-text' }, children),
    SVG_SCENES.includes(look) ? createElement(HeroScene, { look }) : null);
}
