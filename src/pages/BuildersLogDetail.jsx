import React, { useState, useEffect, useMemo, useRef } from 'react';
import Icon from '../components/common/Icon';
import ArticleNav from '../components/common/ArticleNav';
import { useParams, Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkCjkFriendly from 'remark-cjk-friendly'; // 한·중·일 문장 강조(**…**) 규칙 보정 — 닫는 ** 뒤 한글이 붙어도 굵게 (CommonMark 맹점)
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/atom-one-dark.css'; // Premium dark theme for code
import useSEO from '../hooks/useSEO';
import { PAGE_META } from '../data/seoMeta.mjs';
import logMeta from '../data/buildersLogMeta.json';
import { useTranslation } from '../contexts/LanguageContext';
import { slugify, nodeText, buildToc } from '../lib/toc';
import { otherChaptersOf, chapterNavOf } from '../lib/articleNav'; // '다른 챕터'와 이전·다음 챕터 고르기 — 첫 HTML 조각과 같은 함수
import { stripLeadingTitle } from '../lib/mdTitle'; // 본문 첫 `# 제목` 은 히어로와 중복 — 빌드 조각과 같은 규칙(QC-1207-04)
import remarkHighlight from '../lib/remarkHighlight';
import useMarkReveal from '../hooks/useMarkReveal';
import useScrollSpy from '../hooks/useScrollSpy';
import '../styles/markdown-body.css';
import './BuildersLogDetail.css';
import { shouldRecordView } from '../lib/internalTraffic';

/* 히어로 마크 폐지(2026-11-01, design_system §9-1 v5.24) — 타이틀이 이미 섹션을 말하므로
   마크는 정보를 더하지 않는다. 제목 선두 이모지의 '아이콘 승격'(구 v5.21)도 함께 폐지했다.

   이후 **발행물 이모지 금지**(publishing_guide §6)로 제목에서 이모지 자체가 사라졌다 —
   승격할 것도, 떼어낼 것도 없다. 그래서 이 함수는 제목을 그대로 통과시키는 항등 함수다.
   `ci/design-check.mjs`의 articleEmojiGate가 메타 제목에 이모지가 돌아오는 것을 막으므로
   여기서 방어 분리를 다시 들여올 필요는 없다. 호출부 호환을 위해 형태만 유지한다. */
const splitTitle = (title) => ({ icon: null, text: title || '' });

export default function BuildersLogDetail() {
  const { slug } = useParams();
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const bodyRef = useRef(null);
  const { t, locale, localize } = useTranslation();

  const articleMeta = logMeta.find(m => m.slug === slug);
  const localizedTitle = articleMeta ? localize(articleMeta.title) : "Builder's Log";
  const localizedSubtitle = articleMeta ? localize(articleMeta.subtitle) : '';
  const localizedDescription = articleMeta ? localize(articleMeta.description) : t('buildersLog.detail.fallbackDesc');

  const toc = useMemo(() => buildToc(content), [content]);
  const otherChapters = useMemo(
    () => otherChaptersOf(slug, logMeta),
    [slug]
  );

  const markdownComponents = useMemo(() => ({
    h2: ({ children }) => <h2 id={slugify(nodeText(children))}>{children}</h2>,
    h3: ({ children }) => <h3 id={slugify(nodeText(children))}>{children}</h3>,
  }), []);

  useSEO({
    title: `${localizedTitle} — Builder's Log`,
    description: localizedDescription,
    keywords: articleMeta && articleMeta.tags ? articleMeta.tags.join(', ') : PAGE_META['/builders-log'].keywords,
    ogImage: PAGE_META['/builders-log'].ogImage, // 글 상세도 섹션 OG — 빠져 있어 사이트 기본 이미지로 떨어지던 것(2026-12-06)
    ogUrl: `https://www.prisincera.com/builders-log/${slug}`
  });

  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => {
      document.body.classList.remove('hero-ready');
    };
  }, []);

  useEffect(() => {
    if (!articleMeta) {
      setLoading(false);
      return;
    }

    setLoading(true);
    // Waterfall loading: Try slug_locale.md first, fall back to slug.md
    const targetFile = locale && locale !== 'ko' ? `/content/logs/${slug}_${locale}.md` : `/content/logs/${slug}.md`;

    fetch(`${targetFile}?t=${Date.now()}`)
      .then(async res => {
        const text = await res.text();
        // SPA Fallback check (if 404 is rerouted to index.html)
        if (!res.ok || text.trim().toLowerCase().startsWith('<!doctype html>')) {
          if (locale && locale !== 'ko') {
            // Try default Korean file as fallback
            const fallbackRes = await fetch(`/content/logs/${slug}.md?t=${Date.now()}`);
            const fallbackText = await fallbackRes.text();
            if (!fallbackRes.ok || fallbackText.trim().toLowerCase().startsWith('<!doctype html>')) {
              throw new Error('Failed to fetch article');
            }
            return fallbackText;
          }
          throw new Error('Failed to fetch article');
        }
        return text;
      })
      .then(text => {
        setContent(text);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setContent(t('buildersLog.detail.loadFail'));
        setLoading(false);
      });
  }, [slug, articleMeta, locale, localize]);

  /* 조회수 기록 — **글(slug)당 한 번**. 본문 로딩 effect 는 locale 에도 다시 돌아서, 같은 글에서 언어를
     바꿀 때마다 조회가 한 번 더 쌓였다(2026-12-08). 그래서 POST 만 slug 하나에 묶은 effect 로 뗐다.
     없는 글(articleMeta 없음)은 예전처럼 보내지 않는다 — articleMeta 는 slug 로 정해지므로 deps 는 slug 하나.
     내부·자동화 브라우저는 보내지 않는다(어드민 '콘텐츠가 읽히고 있나' 앰버 선 이후 = 외부 조회만). */
  useEffect(() => {
    if (!articleMeta) return;
    if (shouldRecordView(window.location.search)) {
      fetch(`/api/builderslog/${slug}/view`, { method: 'POST' }).catch(e => console.error(e));
    }
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // 하이라이트는 뷰포트 진입 시 좌→우로 그어진다 (본문 렌더 후 관찰)
  useMarkReveal(bodyRef, [content, loading]);

  // 목차 스크롤스파이 — 공통 훅(문서 끝이면 마지막 항목, 목차 클릭은 클릭한 항목 우선).
  // 본문은 비동기로 받으므로 loading 중에는 빈 목록 → 로드 뒤 제목 요소가 생기면 다시 붙는다.
  const activeId = useScrollSpy(loading ? [] : toc.map((h) => h.id), slug);

  if (!articleMeta) {
    return (
      <div className="builders-log-detail-wrapper error-state">
        <h2>Article Not Found</h2>
        <Link to="/builders-log" className="back-btn"><Icon name="arrowLeft" /> {t('buildersLog.backToLog')}</Link>
      </div>
    );
  }

  const { text: heroTitleText } = splitTitle(localizedTitle);
  const chapterNav = chapterNavOf(slug, logMeta);
  const navCard = (m) => m && { to: `/builders-log/${m.slug}`, title: localize(m.title) };

  return (
    <div className="builders-log-detail-wrapper">
      <div className="detail-container" style={{ '--accent-color': articleMeta.accent }}>
        {/* 위치 경로 브레드크럼 — 전폭(1200) 배치 (design_system §9-9) */}
        <nav className="detail-crumb" aria-label={t('buildersLog.detail.ariaPath')}>
          <Link to="/builders-log" className="detail-crumb-link">Builder's Log</Link>
          <span className="detail-crumb-sep" aria-hidden="true">›</span>
          {/* 두 번째 노드는 지면의 챕터 배지와 같은 표기를 쓴다 — 범용 라벨('아티클')은
              위치 정보를 주지 못하고 구조화 데이터에서도 값이 없었다(2026-11-26).
              Planner's View 가 시리즈명을 쓰는 것과 같은 역할이다. */}
          <span className="detail-crumb-cur" aria-current="page">Chapter {articleMeta.chapterNo}</span>
        </nav>

        {/* 상세 히어로 — §9-1 표준(아이콘 → h1 → 서브카피). 리런 아카이브 상세와 동일 규격.
            셸 전폭에 두고 내부 텍스트만 가독 단으로 제한한다(§9-11 상단 요소는 전폭). */}
        <header className="detail-hero">
          <div className="detail-hero-inner">
            <h1 className="detail-title">{heroTitleText}</h1>
            <p className="detail-subtitle">{localizedSubtitle}</p>
            <div className="detail-meta">
              <span className="chapter-badge">Chapter {articleMeta.chapterNo}</span>
              <span className="date-badge">{new Date(articleMeta.date).toLocaleDateString()}</span>
            </div>
            <div className="detail-tags">
              {articleMeta.tags.map(tag => (
                <span key={tag} className="tag-pill">#{tag}</span>
              ))}
            </div>
          </div>
        </header>

        {/* 본문(860 프로스 단) + 사이드바(목차·다른 챕터) 2단 레이아웃 */}
        <div className="detail-layout">
          <div className="detail-main">
            {loading ? (
              <div className="markdown-loading">
                <div className="admin-spinner"></div> {t('buildersLog.detail.loading')}
              </div>
            ) : (
              <article className="markdown-body" ref={bodyRef}>
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkCjkFriendly, remarkHighlight]}
                  rehypePlugins={[rehypeHighlight]}
                  components={markdownComponents}
                >
                  {stripLeadingTitle(content)}
                </ReactMarkdown>
              </article>
            )}

            {/* 사이드바의 '다른 챕터'는 최신 6편만 보여 준다 — 오래된 챕터로 가는 길은 여기뿐이다 */}
            <ArticleNav
              prev={navCard(chapterNav.prev)}
              next={navCard(chapterNav.next)}
              labels={{
                aria: t('buildersLog.detail.chapterNavAria'),
                prev: t('buildersLog.detail.prevChapter'),
                next: t('buildersLog.detail.nextChapter'),
                start: t('buildersLog.detail.firstChapter'),
                end: t('buildersLog.detail.latestChapter'),
              }}
            />

            <div className="detail-footer">
              <Link to="/builders-log" className="back-btn-large">
                {t('buildersLog.detail.explore')}
              </Link>
            </div>
          </div>

          {/* 사이드바 — 1200 셸의 남는 폭 활용(sticky). 목차가 주(主), 다른 챕터가 부(副) */}
          <aside className="detail-aside">
            {toc.length > 0 && (
              <nav className="detail-toc" aria-label={t('buildersLog.detail.tocAria')}>
                <div className="detail-aside-label">{t('buildersLog.detail.onThisPage')}</div>
                <ul>
                  {toc.map(h => (
                    <li key={h.id} className={`toc-item toc-l${h.level}${activeId === h.id ? ' active' : ''}`}>
                      <a href={`#${h.id}`}>{h.text}</a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            {otherChapters.length > 0 && (
              <nav className="detail-other" aria-label={t('buildersLog.detail.otherChaptersAria')}>
                <div className="detail-aside-label">{t('buildersLog.detail.otherChapters')}</div>
                <ul>
                  {otherChapters.map(m => (
                    <li key={m.slug}>
                      <Link to={`/builders-log/${m.slug}`}>
                        <span className="other-ch-no">Ch.{m.chapterNo}</span>
                        <span className="other-ch-title">{localize(m.title)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
