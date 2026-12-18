/**
 * PlannersViewDetail — 기획자의 시선 글 상세 (`/planners-view/:slug`)
 *
 * 목록은 PlannersView.jsx 가 담당한다(루트 = 목록, publishing_guide v2.0).
 * - 브레드크럼(§9-9) → 표준 히어로(§9-1 아이콘 → h1 → 서브카피) → 본문 2단(§9-11)
 * - canonical 은 자기참조. 퍼머링크는 절대 리다이렉트하지 않는다(공유 링크 보전).
 * - 사이드바(목차 主 + 이 시리즈 副)는 1100px 이하에서 사라지므로, 하단 연재 내비를
 *   상시 배치해 모바일에서 순서 이동 수단이 0이 되지 않게 한다(§9-11 v5.22).
 */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import Icon from '../components/common/Icon';
import { useParams, Link, Navigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkCjkFriendly from 'remark-cjk-friendly'; // 한·중·일 문장 강조(**…**) 규칙 보정 — 닫는 ** 뒤 한글이 붙어도 굵게 (CommonMark 맹점)
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/atom-one-dark.css';
import useSEO from '../hooks/useSEO';
import { PAGE_META, BASE_URL } from '../data/seoMeta.mjs';
import notesMeta from '../data/plannersViewMeta.json';
import seriesMeta from '../data/plannersViewSeries.json';
import { useTranslation } from '../contexts/LanguageContext';
import { slugify, nodeText, buildToc } from '../lib/toc';
import { seriesNavOf } from '../lib/articleNav';
import { PvMiniCover, PvSpine } from '../components/plannersView/PvCover'; // 이전·다음 편 고르기 — 첫 HTML 조각과 같은 함수
import remarkHighlight from '../lib/remarkHighlight';
import useMarkReveal from '../hooks/useMarkReveal';
import useScrollSpy from '../hooks/useScrollSpy';
import '../styles/markdown-body.css';
import './PlannersViewDetail.css';
import ArticleHero from '../components/common/ArticleHero';
import { shouldRecordView } from '../lib/internalTraffic';

const CONTENT_DIR = '/content/planners-view';

/* 히어로 마크 폐지(2026-11-01) — 타이틀이 이미 섹션을 말하므로 마크는 정보를 더하지 않는다.
   제목 선두 이모지의 '아이콘 승격'(구 §9-1 v5.21)도 함께 폐지했다: 승격은 제목에서 이모지를
   떼어내는 조작이었고, 마크가 없어진 지금은 제목에 그대로 두는 것이 작성자 의도에 맞다. */
const splitTitle = (title) => ({ icon: null, text: title || '' });

export default function PlannersViewDetail() {
  const { slug } = useParams();
  const { t, locale, localize } = useTranslation();
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const bodyRef = useRef(null);

  const article = notesMeta.find((n) => n.slug === slug);
  const currentSlug = article ? article.slug : '';

  // 연재 순서(order)로 정렬한 같은 시리즈의 글 — 목차·이전/다음 내비의 단일 소스
  const seriesInfo = useMemo(() => {
    const nav = seriesNavOf(article, notesMeta);
    return nav && { def: seriesMeta.find((x) => x.id === article.series.id), ...nav };
  }, [article]);

  const title = article ? localize(article.title) : "Planner's View";
  const subtitle = article ? localize(article.subtitle) : '';
  const description = article ? localize(article.description) : localize(PAGE_META['/planners-view'].description);
  const canonical = article ? `${BASE_URL}/planners-view/${article.slug}` : `${BASE_URL}/planners-view`;

  const toc = useMemo(() => buildToc(content), [content]);
  const markdownComponents = useMemo(() => ({
    h2: ({ children }) => <h2 id={slugify(nodeText(children))}>{children}</h2>,
    h3: ({ children }) => <h3 id={slugify(nodeText(children))}>{children}</h3>,
    // 출처 섹션의 외부 링크는 새 탭으로 — 읽던 자리를 잃지 않게 한다.
    // rel=noopener,noreferrer 는 target=_blank 와 반드시 함께 둔다(탭나빙·리퍼러 유출 차단).
    // 내부 경로·앵커(#)는 같은 탭을 유지한다.
    a: ({ href, children, ...rest }) => {
      const external = typeof href === 'string' && /^https?:\/\//i.test(href);
      return external
        ? <a href={href} target="_blank" rel="noopener noreferrer" {...rest}>{children}</a>
        : <a href={href} {...rest}>{children}</a>;
    },
  }), []);

  useSEO({
    title: `${title} — Planner's View`,
    description,
    keywords: article && article.tags ? article.tags.join(', ') : PAGE_META['/planners-view'].keywords,
    ogImage: PAGE_META['/planners-view'].ogImage,
    ogUrl: canonical,
  });

  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => { document.body.classList.remove('hero-ready'); };
  }, []);

  useEffect(() => {
    if (!currentSlug) { setLoading(false); return; }
    setLoading(true);
    // 로케일 우선 → 없으면 한국어 원문 폴백 (SPA 404가 index.html로 되돌아오는 경우까지 판정)
    const target = locale && locale !== 'ko'
      ? `${CONTENT_DIR}/${currentSlug}_${locale}.md`
      : `${CONTENT_DIR}/${currentSlug}.md`;

    let cancelled = false;
    const isHtml = (text) => text.trim().toLowerCase().startsWith('<!doctype html>');

    fetch(`${target}?t=${Date.now()}`)
      .then(async (res) => {
        const text = await res.text();
        if (!res.ok || isHtml(text)) {
          if (locale && locale !== 'ko') {
            const fb = await fetch(`${CONTENT_DIR}/${currentSlug}.md?t=${Date.now()}`);
            const fbText = await fb.text();
            if (!fb.ok || isHtml(fbText)) throw new Error('Failed to fetch note');
            return fbText;
          }
          throw new Error('Failed to fetch note');
        }
        return text;
      })
      .then((text) => { if (!cancelled) { setContent(text); setLoading(false); } })
      .catch((err) => {
        console.error(err);
        if (!cancelled) { setContent(t('plannersView.loadFail')); setLoading(false); }
      });

    return () => { cancelled = true; };
  }, [currentSlug, locale, t]);

  /* 조회수 기록 — Builder's Log와 같은 집계 경로(server.mjs VIEW_COLLECTIONS).
     이 호출이 없어서 Planner's View 30편이 어드민 대시보드에 한 번도 뜨지 않았다
     (admin_redesign_plan G1). 실패해도 본문에는 영향이 없다.
     **글(slug)당 한 번** — 본문 로딩 effect 는 locale 에도 다시 돌아서, 같은 글에서 언어를 바꿀 때마다
     조회가 한 번 더 쌓였다(2026-12-08). 그래서 POST 만 slug 하나에 묶은 effect 로 뗐다.
     내부·자동화 브라우저는 기록하지 않는다(어드민 '콘텐츠가 읽히고 있나' 앰버 선 이후 = 외부 조회만). */
  useEffect(() => {
    if (!currentSlug) return;
    if (shouldRecordView(window.location.search)) {
      fetch(`/api/plannersview/${currentSlug}/view`, { method: 'POST' }).catch(() => {});
    }
  }, [currentSlug]);

  // 하이라이트는 뷰포트 진입 시 좌→우로 그어진다 (본문 렌더 후 관찰)
  useMarkReveal(bodyRef, [content, loading]);

  // 목차 스크롤스파이 — 공통 훅(문서 끝이면 마지막 항목, 목차 클릭은 클릭한 항목 우선).
  // 본문은 비동기로 받으므로 loading 중에는 빈 목록 → 로드 뒤 제목 요소가 생기면 다시 붙는다.
  const activeId = useScrollSpy(loading ? [] : toc.map((h) => h.id), slug);

  // 없는 슬러그는 목록으로 수렴 (목록이 루트이므로 리다이렉트 루프가 없다)
  if (!article) return <Navigate to="/planners-view" replace />;

  const readTime = t('plannersView.readTime', { min: article.readMinutes || 1 });
  const pullQuote = article.pullQuote ? localize(article.pullQuote) : '';
  const authorRole = article.author && article.author.role ? localize(article.author.role) : '';
  const { text: heroTitleText } = splitTitle(title);

  // 책장의 그 연재 칸 — 경로의 연재 이름과 '전체 글 살펴보기'가 이리로 간다(책장 2판, WL:vJXFqbzb7UxgoN04rXvg)
  const shelfHref = seriesInfo && seriesInfo.def ? `/planners-view#series-${seriesInfo.def.id}` : '/planners-view';
  const sid = article.series ? article.series.id : '';

  // 하단 연재 내비 — 사이드바가 숨겨지는 폭(≤1100px)에서 유일한 순서 이동 수단이므로 상시 배치(§9-11 v5.22)
  // 카드마다 그 편의 작은 표지(책장과 같은 색·문양)를 둔다
  const seriesNav = (
    <section className="pv-seriesnav" aria-label={t('plannersView.seriesNavAria')}>
      <div className="pv-seriesnav-grid">
        {seriesInfo && seriesInfo.prev ? (
          <Link to={`/planners-view/${seriesInfo.prev.slug}`} className="pv-seriesnav-card pv-seriesnav-prev">
            <PvMiniCover className="pv-thumb" seriesId={sid} part={seriesInfo.prev.series.order} />
            <span className="pv-seriesnav-text">
              <span className="pv-seriesnav-dir"><Icon name="arrowLeft" /> {t('plannersView.prevPart')}</span>
              <span className="pv-seriesnav-title">{localize(seriesInfo.prev.title)}</span>
            </span>
          </Link>
        ) : (
          <span className="pv-seriesnav-card pv-seriesnav-empty">
            <span className="pv-seriesnav-dir">{t('plannersView.seriesStart')}</span>
          </span>
        )}
        {seriesInfo && seriesInfo.next ? (
          <Link to={`/planners-view/${seriesInfo.next.slug}`} className="pv-seriesnav-card pv-seriesnav-next">
            <PvMiniCover className="pv-thumb" seriesId={sid} part={seriesInfo.next.series.order} />
            <span className="pv-seriesnav-text">
              <span className="pv-seriesnav-dir">{t('plannersView.nextPart')} <Icon name="arrowRight" /></span>
              <span className="pv-seriesnav-title">{localize(seriesInfo.next.title)}</span>
            </span>
          </Link>
        ) : (
          <span className="pv-seriesnav-card pv-seriesnav-empty">
            <span className="pv-seriesnav-dir">{t('plannersView.seriesEnd')}</span>
          </span>
        )}
      </div>
      <Link to={shelfHref} className="pv-backtolist">
        <svg viewBox="0 0 20 16" aria-hidden="true" focusable="false"><path d="M2 14h16M4 13V4m3 9V2m3 11V5m4.5 8L12 4.6" /></svg>
        {t('plannersView.backToList')}
      </Link>
    </section>
  );

  return (
    <div className="pv-wrapper">
      <div className="pv-container" style={{ '--accent-color': article.accent }}>
        {/* 글 상세 히어로 — 목록과 같은 서재 장면을 흐리게 깔고, 경로 줄·제목·부제·메타는 목록 R2 자리(WL:RUCJUC5VpJjjdFsh9Z7h, 디자이너 report_detail_hero_v2 가안).
            상단 내비 — 상위는 목록, 연재물이면 시리즈명(§9-9). 2뎁스를 유지한다. 한 줄, 넘치면 연재 이름을 말줄임(D1).
            시리즈명은 책장의 그 연재 칸으로 가는 링크이고, 앞에 지금 편의 작은 표지를 둔다(책장 2판). */}
        <ArticleHero look="pv">
        <nav className="pv-crumb" aria-label={t('plannersView.ariaPath')}>
          <Link to="/planners-view" className="pv-crumb-link">Planner&apos;s View</Link>
          <span className="pv-crumb-sep" aria-hidden="true">›</span>
          {seriesInfo && seriesInfo.def ? (
            <Link to={shelfHref} className="pv-crumb-series">
              <PvMiniCover className="pv-crumb-cover" seriesId={sid} part={article.series.order} />
              <span className="pv-crumb-name">{localize(seriesInfo.def.title)}</span>
            </Link>
          ) : (
            <span className="pv-crumb-cur" aria-current="page">{t('plannersView.crumbCurrent')}</span>
          )}
        </nav>

        {/* 글자 — h1 글 제목 → 부제 → 메타·저자·태그(D2–D5, 왼쪽 정렬) */}
        <header className="pv-hero">
          <div className="pv-hero-inner">
            <h1 className="pv-title">{heroTitleText}</h1>
            <p className="pv-subtitle">{subtitle}</p>

            <div className="pv-meta">
              <span className="pv-badge">
                {seriesInfo && seriesInfo.def
                  ? t('plannersView.part', { n: article.series.order })
                  : t('plannersView.badge')}
              </span>
              <span className="pv-meta-item">{new Date(article.date).toLocaleDateString()}</span>
              <span className="pv-meta-sep">•</span>
              <span className="pv-meta-item">{readTime}</span>
            </div>

            {article.author && (
              <div className="pv-byline">
                <span className="pv-byline-name">{article.author.name}</span>
                {authorRole && <span className="pv-byline-role">{authorRole}</span>}
              </div>
            )}

            {article.tags && article.tags.length > 0 && (
              <div className="pv-tags">
                {article.tags.map((tag) => (
                  <span key={tag} className="pv-tag">#{tag}</span>
                ))}
              </div>
            )}
          </div>
        </header>
        </ArticleHero>

        <div className="pv-layout">
          <div className="pv-main">
            {pullQuote && <p className="pv-pullquote">{pullQuote}</p>}

            {loading ? (
              <div className="pv-loading">
                <span className="pv-spinner" aria-hidden="true"></span>
                {t('plannersView.loading')}
              </div>
            ) : (
              <article className="markdown-body" ref={bodyRef}>
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkCjkFriendly, remarkHighlight]}
                  rehypePlugins={[rehypeHighlight]}
                  components={markdownComponents}
                >
                  {content}
                </ReactMarkdown>
              </article>
            )}

            <p className="pv-disclaimer">{t('plannersView.disclaimer')}</p>

            {seriesNav}
          </div>

          <aside className="pv-aside">
            {toc.length > 0 && (
              <nav className="pv-toc" aria-label={t('plannersView.tocAria')}>
                <div className="pv-aside-label">{t('plannersView.onThisPage')}</div>
                <ul>
                  {toc.map((h) => (
                    <li key={h.id} className={`pv-toc-item pv-toc-l${h.level}${activeId === h.id ? ' active' : ''}`}>
                      <a href={`#${h.id}`}>{h.text}</a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            {seriesInfo && seriesInfo.items.length > 1 && (
              <nav className="pv-other" aria-label={t('plannersView.seriesTocAria')}>
                <div className="pv-aside-label">
                  {seriesInfo.def ? localize(seriesInfo.def.title) : t('plannersView.otherNotes')}
                </div>
                <ul>
                  {seriesInfo.items.map((n) => {
                    const isCurrent = n.slug === article.slug;
                    return (
                      <li key={n.slug} className={isCurrent ? 'pv-other-current' : undefined}>
                        {isCurrent ? (
                          <span aria-current="true">
                            <PvSpine seriesId={sid} part={n.series.order} />
                            <span className="pv-other-no">{t('plannersView.part', { n: n.series.order })}</span>
                            <span className="pv-other-title">{localize(n.title)}</span>
                          </span>
                        ) : (
                          <Link to={`/planners-view/${n.slug}`}>
                            <PvSpine seriesId={sid} part={n.series.order} />
                            <span className="pv-other-no">{t('plannersView.part', { n: n.series.order })}</span>
                            <span className="pv-other-title">{localize(n.title)}</span>
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </nav>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
