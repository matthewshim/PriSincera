import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../contexts/LanguageContext';
import useSEO from '../hooks/useSEO';
import { PAGE_META } from '../data/seoMeta.mjs';
import './PrivacyPolicy.css';

/** 시행일 — 3개 언어가 이 값 하나를 쓴다(표기 형식은 Sylphio 방침과 같은 ISO). 개정 시 여기만 바꾼다. */
export const SITE_PRIVACY_EFFECTIVE_DATE = '2026-12-08';

/**
 * 사이트 개인정보 처리방침 (/privacy) — i18n sitePrivacy 를 렌더한다.
 * 근거: docs/core/privacy_data_lifecycle.md. Waymark·Sylphio 는 서비스별 처리방침으로 링크만 건다.
 */
export default function PrivacyPolicy() {
  const { t } = useTranslation();
  const doc = t('sitePrivacy');
  const meta = PAGE_META['/privacy'];

  useSEO({
    title: meta.pageTitle,
    description: meta.description,
    keywords: meta.keywords,
    ogUrl: 'https://www.prisincera.com/privacy',
  });

  // GNB 노출 조건(§9-1)
  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => { document.body.classList.remove('hero-ready'); };
  }, []);

  const sections = Array.isArray(doc?.sections) ? doc.sections : [];

  return (
    <main className="pp-page">
      <header className="pp-head">
        <span className="pp-badge">{doc.badge}</span>
        <h1 className="pp-title">{doc.title}</h1>
        <p className="pp-updated">{t('sitePrivacy.updatedLabel', { date: SITE_PRIVACY_EFFECTIVE_DATE })}</p>
        <p className="pp-intro u-prewrap">{doc.intro}</p>
      </header>

      {sections.map((s, i) => (
        <section className="pp-sec" key={i}>
          <h2>{s.h}</h2>
          <p className="u-prewrap">{s.body}</p>
        </section>
      ))}

      <nav className="pp-foot" aria-label={doc.otherPolicies}>
        <span className="pp-foot-label">{doc.otherPolicies}</span>
        <Link to="/waymark/privacy" className="pp-foot-link">Waymark</Link>
        <Link to="/sylphio/privacy" className="pp-foot-link">Sylphio</Link>
      </nav>
    </main>
  );
}
