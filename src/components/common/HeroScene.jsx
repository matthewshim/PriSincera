import { useEffect } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';

/**
 * 히어로 장면 SVG 넣기(WL:BPWtl3Mv2tFh9fBl5lGV, report_hero_stage4_v2 8장) — bl·sy·dy.
 *
 * 장면은 저장소에 든 고정 파일(src/components/common/scenes/<꼴>_<폭>.svg · 다이어리는 dy_<언어>_<폭>.svg, tools/hero-scenes/README.md)뿐이다.
 * 사용자 입력·서버 값은 한 글자도 섞이지 않는다 — 그래서 그림 문자열을 그대로 넣는다(innerHTML).
 * 도착 동작이 SVG 안의 묶음(class hs-*)을 CSS 로 움직여야 해서 <img> 로는 쓸 수 없다(보고서 8장 "인라인 SVG").
 * 폭에 맞는 한 벌만 늦게 불러 온다(768 이하 390 · 1900 이상 1920 · 그 사이 1440, 디자이너 전달 R1 구간). 폭 구간·언어가 바뀌면 다시 넣는다.
 * 다이어리 손글씨는 사이트 언어(ko·en·ja)를 따른다 — 없으면 ko.
 * 그림 층은 aria-hidden(무대 .section-hero-stage) — 장면 안 글자(자막 등)도 화면 읽기에 읽히지 않는다.
 */
const LOAD = import.meta.glob('./scenes/*.svg', { query: '?raw', import: 'default' });
const MQ = ['(max-width: 768px)', '(min-width: 1900px)'];
const DY_LOCALES = ['ko', 'en', 'ja'];
export const sceneWidth = (narrow, wide) => (narrow ? 390 : wide ? 1920 : 1440);
export const sceneFile = (look, w, locale = 'ko') => {
  if (look === 'dy') return `./scenes/dy_${DY_LOCALES.includes(locale) ? locale : 'ko'}_${w}.svg`;
  return `./scenes/${look === 'sy' ? 'sy_d' : look}_${w}.svg`;
};

export default function HeroScene({ look }) {
  const { locale } = useTranslation();
  useEffect(() => {
    // 지면에 히어로는 하나 — 같은 꼴의 장면 자리를 찾는다(감싸는 요소를 두지 않아 지면 CSS·첫 HTML 조각과 마크업이 같다)
    const host = document.querySelector(`.section-hero--${look} .section-hero-scene`);
    if (!host || typeof window === 'undefined') return undefined;
    let alive = true;
    let shown = '';
    const mqs = MQ.map((q) => { try { return window.matchMedia(q); } catch { return null; } });
    const put = () => {
      const file = sceneFile(look, sceneWidth(!!mqs[0]?.matches, !!mqs[1]?.matches), locale);
      if (file === shown) return;
      const load = LOAD[file];
      if (!load) return;
      shown = file;
      load().then((svg) => { if (alive && shown === file && typeof svg === 'string') host.innerHTML = svg; }).catch(() => { /* 장면 없이 글자만 */ });
    };
    put();
    mqs.forEach((m) => m?.addEventListener?.('change', put));
    return () => { alive = false; mqs.forEach((m) => m?.removeEventListener?.('change', put)); };
  }, [look, locale]);
  return null;
}
