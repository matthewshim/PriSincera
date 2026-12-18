import React, { createElement, useState, useEffect, useMemo, useRef } from 'react';
import Icon from '../components/common/Icon';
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
import { chapterNavOf } from '../lib/articleNav'; // 이전·다음 챕터 — 첫 HTML 조각과 같은 함수
import { revBox, chapterNav, chapterBoard } from '../lib/blSheetView.mjs'; // 도면철 — 첫 HTML 조각과 같은 그리기 함수
import './BuildersLog.css'; // 도면 종이·표제란·개정 기록 표(.bl-paper 등)는 목록과 같은 규칙
import { stripLeadingTitle } from '../lib/mdTitle'; // 본문 첫 `# 제목` 은 히어로와 중복 — 빌드 조각과 같은 규칙(QC-1207-04)
import remarkHighlight from '../lib/remarkHighlight';
import useMarkReveal from '../hooks/useMarkReveal';
import useScrollSpy from '../hooks/useScrollSpy';
import '../styles/markdown-body.css';
import './BuildersLogDetail.css';
import { shouldRecordView } from '../lib/internalTraffic';
import { tourLinkProps } from '../data/tourPath.mjs';
import ArticleHero from '../components/common/ArticleHero';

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
  const { prev: prevChapter, next: nextChapter } = useMemo(() => chapterNavOf(slug, logMeta), [slug]);
  const sheetCtx = useMemo(() => ({
    h: createElement,
    t,
    pick: localize,
    locale,
    link: (href, props, ...children) => createElement(Link, { to: href, ...props }, ...children),
  }), [t, localize, locale]);

  const markdownComponents = useMemo(() => ({
    h2: ({ children }) => <h2 id={slugify(nodeText(children))}>{children}</h2>,
    h3: ({ children }) => <h3 id={slugify(nodeText(children))}>{children}</h3>,
    a: ({ node: _node, ...rest }) => <a {...rest} {...tourLinkProps(rest.href)} />,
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

  return (
    <div className="builders-log-detail-wrapper">
      <div className="detail-container" style={{ '--accent-color': articleMeta.accent }}>
        {/* 글 상세 히어로 — 목록과 같은 과정 벽 장면을 흐리게 깔고, 경로 줄·제목·부제·메타는 목록 R2 자리(WL:RUCJUC5VpJjjdFsh9Z7h, 디자이너 report_detail_hero_v2 가안).
            위치 경로 브레드크럼(design_system §9-9) — 한 줄(D1) */}
        <ArticleHero look="bl">
        <nav className="detail-crumb" aria-label={t('buildersLog.detail.ariaPath')}>
          <Link to="/builders-log" className="detail-crumb-link">Builder's Log</Link>
          <span className="detail-crumb-sep" aria-hidden="true">›</span>
          {/* 두 번째 노드는 지면의 챕터 배지와 같은 표기를 쓴다 — 범용 라벨('아티클')은
              위치 정보를 주지 못하고 구조화 데이터에서도 값이 없었다(2026-11-26).
              Planner's View 가 시리즈명을 쓰는 것과 같은 역할이다. */}
          <span className="detail-crumb-cur" aria-current="page">Chapter {articleMeta.chapterNo}</span>
        </nav>

        {/* 글자 — h1 글 제목 → 부제 → 메타·태그(D2–D5, 왼쪽 정렬) */}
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
        </ArticleHero>

        {/* 본문(860 프로스 단) + 사이드바(목차·챕터 번호판) 2단 레이아웃 */}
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

            {/* 도면철 — 개정 기록(표제란 포함) · 이전·다음 챕터(작은 그림 카드). 0건이어도 칸은 남긴다 */}
            {revBox(sheetCtx, articleMeta)}
            {chapterNav(sheetCtx, prevChapter, nextChapter)}

            <div className="detail-footer">
              {/* 목록의 챕터 목록표로 돌아간다 */}
              <Link to="/builders-log#index" className="back-btn-large">
                <svg className="back-shelf" viewBox="0 0 18 14" aria-hidden="true" focusable="false"><rect x="1" y="1" width="16" height="12" rx="1" /><path d="M1 5h16M5 5v8M1 9h4" /></svg>
                {t('buildersLog.detail.explore')}
              </Link>
            </div>
          </div>

          {/* 사이드바 — 1200 셸의 남는 폭 활용(sticky). 목차가 주(主), 챕터 번호판이 부(副) */}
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
            {chapterBoard(sheetCtx, logMeta, slug)}
          </aside>
        </div>
      </div>
    </div>
  );
}
