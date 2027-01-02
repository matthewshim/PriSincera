import { useEffect } from 'react';
import useSEO from '../hooks/useSEO';
import { PAGE_META } from '../data/seoMeta.mjs';
import MainHero from '../components/mainhero/MainHero';
import TelescopeCursor from '../components/hero/TelescopeCursor';
import BeliefSection from '../components/philosophy/PhilosophySection';
import JourneySection from '../components/journey/JourneySection';
import WorkSection from '../components/work/WorkSection';
import ConnectSection from '../components/connect/ConnectSection';
import './Home.css';

/**
 * Home page — 메인 리뉴얼 v2.7(WL:5SIwnbaCn4R57s8EVv0r, 주 WL:Yit37TxT5kGWD5zCWKak).
 * 옛 구조(고정 히어로 + 스크롤 간격 + 그 위로 올라오는 본문)를 대신해, 새 히어로(100vh) 다음에 본문이 그대로 이어진다.
 * 새 히어로는 글자·CTA를 처음부터 보여 주므로 GNB도 처음부터 보인다(hero-ready).
 */
function Home() {
  useSEO({
    title: '', // 빈 값 → 홈 브랜드 타이틀
    description: PAGE_META['/'].description,
    keywords: PAGE_META['/'].keywords,
    ogUrl: 'https://www.prisincera.com/'
  });

  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => document.body.classList.remove('hero-ready');
  }, []);

  return (
    <div className="home-wrapper">
      {/* 망원경 커서 — 홈 전용(D-3). 전역 마운트는 전 지면의 I-beam·pointer를 지웠다 → Layout에서 이관 */}
      <TelescopeCursor />

      <MainHero />

      <div className="content-layer">
        <div className="content-sections">
          <BeliefSection />
          <JourneySection />
          <WorkSection />
          <ConnectSection />
        </div>
      </div>
    </div>
  );
}

export default Home;
