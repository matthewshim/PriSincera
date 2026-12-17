import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../contexts/LanguageContext';
import useSEO from '../hooks/useSEO';
import { PAGE_META, BASE_URL } from '../data/seoMeta.mjs';
import { LEGAL_EFFECTIVE } from '../data/legalDates.mjs';

/** 한국 시간 오늘(YYYY-MM-DD). 시행일이 아직 오지 않았으면 정보 줄을 "시행 예정"으로 보인다. */
const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
import useScrollSpy from '../hooks/useScrollSpy';
import './LegalCenter.css';

/**
 * 약관 및 정책 센터 — 서비스 선택(PriSincera·Waymark·Sylphio) × 문서 탭(처리방침·이용약관).
 * 원문은 기존 i18n 키를 그대로 읽는다(문구는 여기서 만들지 않는다):
 *   sitePrivacy · waymark.legal.privacy · waymark.legal.terms · sylphio.privacy
 * 주소는 기존 것을 유지한다 — /privacy · /waymark/privacy · /waymark/terms 는 이 화면의 해당 탭,
 * /legal 은 /privacy 와 같은 화면, /legal/sylphio 는 Sylphio 탭(정본 — 구 /sylphio/privacy 는 301·Navigate 로 이리 온다).
 * 문서가 없는 칸(PriSincera·Sylphio 의 이용약관)은 주소 없이 화면 안에서만 열고 사유를 적는다.
 */
const SERVICES = [
  { key: 'site', name: 'PriSincera', docs: { privacy: { path: '/privacy', src: 'sitePrivacy' } } },
  {
    key: 'waymark', name: 'Waymark', docs: {
      privacy: { path: '/waymark/privacy', src: 'waymark.legal.privacy' },
      terms: { path: '/waymark/terms', src: 'waymark.legal.terms' },
    },
  },
  { key: 'sylphio', name: 'Sylphio', docs: { privacy: { path: '/legal/sylphio', src: 'sylphio.privacy' } } },
];
const DOC_KINDS = ['privacy', 'terms'];

/** 원문 두 형태를 하나로 — {h, body} (사이트·Waymark) / {title, bullets|content} (Sylphio) */
function normalizeSections(sections) {
  if (!Array.isArray(sections)) return [];
  return sections.map((s) => ({
    h: s.h || s.title || '',
    body: s.body ?? s.content ?? '',
    bullets: Array.isArray(s.bullets) ? s.bullets : null,
  }));
}

export default function LegalCenter({ svc = 'site', doc = 'privacy', metaKey = '/privacy' }) {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const [localDoc, setLocalDoc] = useState(null); // 주소가 없는 빈 칸(이용약관 없음)만 화면 안에서 연다

  useEffect(() => { setLocalDoc(null); }, [svc, doc]);

  const meta = PAGE_META[metaKey] || PAGE_META['/privacy'];
  useSEO({
    title: meta.pageTitle,
    description: meta.description,
    keywords: meta.keywords,
    ogImage: meta.ogImage,
    ogUrl: `${BASE_URL}${meta.canonicalPath || metaKey}`,
  });

  // GNB 노출 조건(§9-1)
  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => { document.body.classList.remove('hero-ready'); };
  }, []);

  const service = SERVICES.find((s) => s.key === svc) || SERVICES[0];
  const activeDoc = localDoc || doc;
  const entry = service.docs[activeDoc];
  const source = entry ? t(entry.src) : null;
  const sections = normalizeSections(source?.sections);
  const docLabel = (k) => t(`legalCenter.docs.${k}`);
  // 지금 읽는 조항 — 서비스·문서·언어가 바뀌면 다시 관찰하고 비운다(id 는 lc-s0… 로 문서마다 같으므로 resetKey 필요)
  const activeId = useScrollSpy(entry ? sections.map((_, i) => `lc-s${i}`) : [], `${service.key}:${activeDoc}:${locale}`);

  const pickService = (s) => { if (s.key !== service.key) navigate(s.docs.privacy.path); };
  const pickDoc = (k) => {
    const target = service.docs[k];
    if (target) { setLocalDoc(null); if (k !== doc) navigate(target.path); }
    else setLocalDoc(k);
  };

  const tocLinks = sections.map((s, i) => (
    <a
      key={i}
      href={`#lc-s${i}`}
      className={`lc-toc-link${activeId === `lc-s${i}` ? ' active' : ''}`}
      aria-current={activeId === `lc-s${i}` ? 'location' : undefined}
    >
      {s.h}
    </a>
  ));

  return (
    <main className="lc-page">
      <header className="lc-head">
        <span className="lc-eyebrow">{t('legalCenter.eyebrow')}</span>
        <h1 className="lc-title">{t('legalCenter.title')}</h1>
        <p className="lc-sub">{t('legalCenter.sub')}</p>
      </header>

      <div className="lc-svc" role="tablist" aria-label={t('legalCenter.serviceAria')}>
        {SERVICES.map((s) => (
          <button
            key={s.key}
            type="button"
            role="tab"
            aria-selected={s.key === service.key}
            className={`lc-svc-card lc-svc-${s.key}`}
            onClick={() => pickService(s)}
          >
            <span className="lc-svc-name">{s.name}</span>
            <span className="lc-svc-scope">{t(`legalCenter.services.${s.key}.scope`)}</span>
            <span className="lc-svc-docs">
              <span className="lc-chip">{docLabel('privacy')}</span>
              <span className={`lc-chip${s.docs.terms ? '' : ' lc-chip-off'}`}>
                {s.docs.terms ? docLabel('terms') : t('legalCenter.termsNone')}
              </span>
            </span>
          </button>
        ))}
      </div>

      <div className="lc-tabs" role="tablist" aria-label={t('legalCenter.docAria')}>
        {DOC_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={k === activeDoc}
            className={`lc-tab${service.docs[k] ? '' : ' lc-tab-none'}`}
            onClick={() => pickDoc(k)}
          >
            {docLabel(k)}
          </button>
        ))}
      </div>

      {entry ? (
        <>
          <p className="lc-meta">
            <span>{t(LEGAL_EFFECTIVE[service.key] > todayKst() ? 'legalCenter.effectiveUpcoming' : 'legalCenter.effective', { date: LEGAL_EFFECTIVE[service.key] })}</span>
            <span className="lc-meta-url">prisincera.com{entry.path}</span>
            <span>{t('legalCenter.scope', { name: service.name, scope: t(`legalCenter.services.${service.key}.scope`) })}</span>
          </p>

          <details className="lc-mtoc">
            <summary>{t('legalCenter.toc')}</summary>
            <nav aria-label={t('legalCenter.toc')}>{tocLinks}</nav>
          </details>

          <div className="lc-layout">
            <article className="lc-body">
              {source?.intro && <p className="lc-intro u-prewrap">{source.intro}</p>}
              {sections.map((s, i) => (
                <section className="lc-sec" id={`lc-s${i}`} key={i}>
                  <h2>{s.h}</h2>
                  {s.body && <p className="u-prewrap">{s.body}</p>}
                  {s.bullets && (
                    <ul>
                      {s.bullets.map((b, j) => <li key={j} className="u-prewrap">{b}</li>)}
                    </ul>
                  )}
                </section>
              ))}
            </article>
            {/* 목차는 본문 오른쪽(§9-11) — DOM 도 본문 다음이라 읽기 순서가 본문 → 목차 */}
            <nav className="lc-toc" aria-label={t('legalCenter.toc')}>
              <span className="lc-toc-label">{t('legalCenter.toc')}</span>
              {tocLinks}
            </nav>
          </div>
        </>
      ) : (
        <p className="lc-empty">{t(`legalCenter.services.${service.key}.noTerms`)}</p>
      )}
    </main>
  );
}
