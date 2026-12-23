/**
 * PlannersView — 기획자의 시선 목록 (`/planners-view`)
 *
 * IA v2.0: 루트 = 목록, `/planners-view/:slug` = 글(PlannersViewDetail).
 * - 시리즈별로 묶고 **연재 정순**으로 나열한다. 연재는 1편부터 읽어야 하므로
 *   블로그 관습(역순)을 따르지 않는다(publishing_guide v2.0 / content_guide §3).
 * - 시리즈 제목·설명의 단일 소스는 plannersViewSeries.json — 글 메타에 복사하지 않는다.
 * - 책장 2판(WL:vJXFqbzb7UxgoN04rXvg): 연재 하나 = 책장 한 칸, 글 하나 = 책 한 권(그 글로 가는 링크 하나).
 *   표지 바탕은 연재 색 계열(디자인 규칙 §1-3-1 '예외 — 표지 그림', src/data/pvCover.mjs).
 *   링크·NEW·포커스·연재 제목은 예외 밖 — 지금 규칙(금색, 포커스는 남보라)을 따른다.
 * - 칸마다 id="series-연재id" — 글 화면의 경로와 '전체 글 살펴보기'가 이 칸으로 온다.
 */
import React, { useEffect, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import useSEO from '../hooks/useSEO';
import { PAGE_META } from '../data/seoMeta.mjs';
import notesMeta from '../data/plannersViewMeta.json';
import seriesMeta from '../data/plannersViewSeries.json';
import { useTranslation } from '../contexts/LanguageContext';
import { coverColor, bookHeight } from '../data/pvCover.mjs';
import { plateOf } from '../data/pvPlate.mjs';
import { PvGlyph, PV_HUES as HUES } from '../components/plannersView/PvCover';
import SectionHero from '../components/common/SectionHero'; // 서비스 지면 공통 히어로(§9-1)
import './PlannersView.css';

/* 표지의 날짜 — 'M/D'. 연도는 목록 순서와 글 화면이 말해 준다 */
const shortDate = (iso) => { const [, m, d] = String(iso).slice(0, 10).split('-').map(Number); return m && d ? `${m}/${d}` : ''; };

/* 연재 명판 — 북엔드(장식)와 나무판. 단독 묶음은 기간만, 링크 없음 */
function ShelfPlate({ plate }) {
  if (!plate.period && !plate.go) return null;
  return (
    <div className="pvl-plate" data-kind={plate.kind === 'standalone' ? 'standalone' : undefined}>
      <span className="pvl-plate-end" aria-hidden="true"></span>
      <div className="pvl-plate-card">
        {plate.statusText && <span className="pvl-plate-st" data-st={plate.status}>{plate.statusText}</span>}
        {plate.period && <span className="pvl-plate-per">{plate.period}</span>}
        {plate.cadenceText && <span className="pvl-plate-cad">{plate.cadenceText}</span>}
        {plate.go && <Link className="pvl-plate-go" to={plate.go.href} aria-label={plate.go.label}>{plate.go.text}</Link>}
      </div>
    </div>
  );
}

export default function PlannersView() {
  const { t, localize, locale } = useTranslation();

  useSEO({
    title: localize(PAGE_META['/planners-view'].pageTitle),
    description: localize(PAGE_META['/planners-view'].description),
    keywords: PAGE_META['/planners-view'].keywords,
    ogImage: PAGE_META['/planners-view'].ogImage,
    ogUrl: 'https://www.prisincera.com/planners-view',
  });


  // 글 화면의 경로·'전체 글 살펴보기'는 /planners-view#series-연재id 로 온다 — 그 연재 칸으로 내려간다.
  // App 의 ScrollToTop(부드럽게 맨 위로)이 같은 커밋에서 먼저 돌므로, 그 뒤 작업으로 미뤄 즉시 옮긴다.
  // requestAnimationFrame 은 쓰지 않는다 — 가려진 창·탭에서는 불리지 않아 칸으로 가지 않았다(WebKit 실측).
  // 'instant' 는 전역 scroll-behavior: smooth 와 맨 위로 가는 애니메이션을 끊고 바로 그 칸에 선다.
  // 칸 위 여백은 CSS scroll-margin-top 이 맡는다.
  const { hash } = useLocation();
  useEffect(() => {
    if (!/^#series-[a-z0-9-]+$/.test(hash)) return undefined;
    const id = setTimeout(() => {
      const el = document.getElementById(hash.slice(1));
      if (el) el.scrollIntoView({ block: 'start', behavior: 'instant' });
    }, 0);
    return () => clearTimeout(id);
  }, [hash]);

  // 배열 맨 앞이 최신 — NEW 배지 기준
  const latestSlug = notesMeta.length > 0 ? notesMeta[0].slug : '';

  // 시리즈별로 묶는다. **묶음 순서는 등록순이 아니라 '최신 글' 기준 내림차순** —
  // 지금 연재 중인 시리즈가 항상 최상단에 오도록 한다(새 시리즈를 수동으로 올릴 필요가 없다).
  // 묶음 '안'은 연재 정순 — 시리즈는 1편부터 읽어야 하므로 역순을 쓰지 않는다.
  // 시리즈에 속하지 않는 단독 글은 성격이 달라 항상 마지막에 둔다.
  const groups = useMemo(() => {
    const newest = (items) => items.reduce((max, n) => (n.date > max ? n.date : max), '');

    const out = seriesMeta
      .map((def) => ({
        key: def.id,
        def,
        items: notesMeta
          .filter((n) => n.series && n.series.id === def.id)
          .sort((a, b) => a.series.order - b.series.order),
      }))
      .filter((g) => g.items.length > 0)
      .sort((a, b) => newest(b.items).localeCompare(newest(a.items)));

    const standalone = notesMeta.filter((n) => !n.series);
    if (standalone.length > 0) {
      out.push({ key: '__standalone', def: null, items: standalone });
    }
    return out;
  }, []);

  return (
    <div className="pvl-wrapper">
      <div className="pvl-container">
        <SectionHero look="pv" title="Planner's View" sr={t('plannersView.heroLabel')} copy={t('plannersView.heroParagraph')} />

        {groups.length === 0 ? (
          <div className="pvl-empty">
            <p className="pvl-empty-msg">{t('plannersView.empty')}</p>
            <Link to="/builders-log" className="pvl-cross-cta">{t('plannersView.crossCta')}</Link>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.key} id={g.def ? `series-${g.key}` : undefined} className="pvl-series">
              <div className="pvl-series-head">
                {/* 묶음 라벨 — 아래 카드와 '같은 종류'로 보이지 않게 하는 장치.
                    모노·넓은 자간은 이 사이트에서 '구역 라벨'의 문법이다. */}
                {g.def && (
                  <div className="pvl-series-eyebrow">
                    {t('plannersView.seriesLabel')}
                    <span className="pvl-series-dot" aria-hidden="true">·</span>
                    {t('plannersView.seriesTotal', { n: g.items.length })}
                    {/* 라벨에서 오른쪽으로 흘러나가며 사라지는 선 — 묶음의 시작을 긋는다 */}
                    <span className="pvl-series-rule" aria-hidden="true"></span>
                  </div>
                )}

                <h2 className="pvl-series-title">
                  {g.def ? localize(g.def.title) : t('plannersView.standalone')}
                </h2>

                {g.def && <p className="pvl-series-desc">{localize(g.def.description)}</p>}
              </div>

              {/* 책장 한 칸 = 연재 하나. 책 하나가 그 글로 가는 링크 하나다(검색 노출은 지금과 같다).
                  부제는 화면에서 빼고 링크의 설명(aria-describedby)으로 남긴다 — 글 화면에는 그대로 있다. */}
              {/* 명판(연재 상태·기간·주기·1편 링크)은 책 목록(ol) 밖에 둔다 — 화면 읽기가 책 수를 n+1로 읽지 않게.
                  선반 줄(.pvl-row)이 flex 이고 ol 은 display: contents 라, 책과 명판이 한 줄에 흐른다. */}
              <div className="pvl-case">
                <div className="pvl-row">
                <ol className="pvl-books">
                  {g.items.map((n) => {
                    const part = n.series ? n.series.order : 1;
                    return (
                      <li key={n.slug} className="pvl-book" style={{ '--pv-cover': coverColor(HUES[g.key], part), '--pv-book-h': `${bookHeight(n.readMinutes)}px` }}>
                        <Link to={`/planners-view/${n.slug}`} aria-describedby={`pvl-sub-${n.slug}`}>
                          <PvGlyph className="pvl-glyph" seriesId={g.key} part={part} />
                          <span className="pvl-book-top">
                            {n.series && <b>{String(part).padStart(2, '0')}</b>}
                            {n.slug === latestSlug && <span className="pvl-new">{t('plannersView.newBadge')}</span>}
                          </span>
                          <span className="pvl-book-title">{localize(n.title)}</span>
                          <span className="pvl-book-meta">{t('plannersView.shelfMeta', { min: n.readMinutes || 1, date: shortDate(n.date) })}</span>
                          <span className="pvl-book-read" aria-hidden="true">{t('plannersView.shelfRead')}</span>
                        </Link>
                        <p className="pvl-book-sub" id={`pvl-sub-${n.slug}`}>{localize(n.subtitle)}</p>
                      </li>
                    );
                  })}
                </ol>
                <ShelfPlate plate={plateOf(g, t, locale)} />
                </div>
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
