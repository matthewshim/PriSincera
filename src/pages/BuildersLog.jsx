import React, { createElement as h, useEffect, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import useSEO from '../hooks/useSEO';
import { PAGE_META } from '../data/seoMeta.mjs';
import useScrollReveal from '../hooks/useScrollReveal';
import logMeta from '../data/buildersLogMeta.json';
import { useTranslation } from '../contexts/LanguageContext';
import { indexTable, featuredSheet, sheetCard } from '../lib/blSheetView.mjs';
import './BuildersLog.css';

/* 도면철(WL:DzvPB7qZRBXabUD29WUT) — 챕터 목록표 · 최신 챕터 · 챕터 카드.
   그리는 함수는 첫 HTML 조각(ci/prerender-articles.mjs)과 같은 src/lib/blSheetView.mjs 다. */
const linkTo = (href, props, ...children) => h(Link, { to: href, ...props }, ...children);

export default function BuildersLog() {
  const { t, localize, locale } = useTranslation();
  const ctx = useMemo(() => ({ h, t, pick: localize, locale, link: linkTo }), [t, localize, locale]);
  useSEO({
    title: localize(PAGE_META['/builders-log'].pageTitle),
    description: localize(PAGE_META['/builders-log'].description),
    keywords: PAGE_META['/builders-log'].keywords,
    ogImage: PAGE_META['/builders-log'].ogImage, // 목록도 섹션 OG — 빠져 있어 하이드레이션 뒤 기본 이미지로 바뀌었다(2026-12-06)
    ogUrl: 'https://www.prisincera.com/builders-log'
  });

  const [headerRef, headerRevealed] = useScrollReveal();

  // 글 화면의 '다른 여정 살펴보기'는 /builders-log#index 로 온다 — 챕터 목록표로 내려간다.
  // Planner's View 연재 칸과 같은 방식: ScrollToTop 뒤로 미뤄 즉시 옮기고, 위 여백은 scroll-margin-top 이 맡는다.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== '#index') return undefined;
    const id = setTimeout(() => {
      const el = document.getElementById('index');
      if (el) el.scrollIntoView({ block: 'start', behavior: 'instant' });
    }, 0);
    return () => clearTimeout(id);
  }, [hash]);
  
  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => {
      document.body.classList.remove('hero-ready');
    };
  }, []);

  return (
    <div className="builders-log-wrapper">
      <section 
        className={`log-hero-section${headerRevealed ? ' revealed' : ''}`} 
        ref={headerRef}
      >
        <div className="log-hero-content">
          <h1 className="hero-heading">Builder's Log</h1>
          <p className="hero-paragraph">
            {t('buildersLog.heroParagraph')}
          </p>
        </div>
      </section>

      <div className="log-container">
        <section className="chapters-section">
          {logMeta.length > 0 && indexTable(ctx, logMeta)}
          {logMeta.length > 0 && featuredSheet(ctx, logMeta[0])}
          {logMeta.length > 1 && (
            <ol className="bl-sheets">
              {logMeta.slice(1).map((chapter) => <li key={chapter.id}>{sheetCard(ctx, chapter)}</li>)}
            </ol>
          )}
        </section>
        
        <section className="log-footer-note">
          <div className="pulse-dot"></div>
          <p>{t('buildersLog.journeyContinues')}</p>
        </section>
      </div>
    </div>
  );
}
