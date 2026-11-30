import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../contexts/LanguageContext';
import useSEO from '../hooks/useSEO';
import { PAGE_META } from '../data/seoMeta.mjs';
import Icon from '../components/common/Icon';
import './WaymarkLegal.css';

/**
 * Waymark 법무 지면 — 이용약관 / 개인정보 처리방침.
 * kind='terms' | 'privacy' 로 i18n waymark.legal[kind] 를 렌더한다.
 * 정본 초안: docs/waymark/legal_drafts.md
 */
export default function WaymarkLegal({ kind }) {
  const { t } = useTranslation();
  const doc = t(`waymark.legal.${kind}`);
  const metaKey = kind === 'terms' ? '/waymark/terms' : '/waymark/privacy';

  useSEO({
    title: PAGE_META[metaKey].pageTitle,
    description: PAGE_META[metaKey].description,
    keywords: PAGE_META[metaKey].keywords,
    ogUrl: `https://www.prisincera.com${metaKey}`,
  });

  // GNB 노출 조건(§9-1)
  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => { document.body.classList.remove('hero-ready'); };
  }, []);

  const sections = Array.isArray(doc.sections) ? doc.sections : [];

  return (
    <div className="wm-page wm-legal">
      <header className="wm-legal-head">
        <span className="wm-eyebrow">{doc.badge}</span>
        <h1 className="wm-legal-title">{doc.title}</h1>
        <p className="wm-legal-updated">{t('waymark.legal.updatedLabel')}</p>
        <p className="wm-legal-intro u-prewrap">{doc.intro}</p>
      </header>

      <div className="wm-prose wm-legal-body">
        {sections.map((s, i) => (
          <section className="wm-legal-sec" key={i}>
            <h2>{s.h}</h2>
            <p className="u-prewrap">{s.body}</p>
          </section>
        ))}
      </div>

      <nav className="wm-legal-foot">
        <Link to="/waymark/app" className="wm-legal-back">
          <Icon name="arrowLeft" size={15} /><span>{t('waymark.access.backHome')}</span>
        </Link>
        {kind === 'terms'
          ? <Link to="/waymark/privacy" className="wm-legal-alt">{t('waymark.access.readPrivacy')}</Link>
          : <Link to="/waymark/terms" className="wm-legal-alt">{t('waymark.access.readTerms')}</Link>}
      </nav>
    </div>
  );
}
