import { useTranslation } from '../../contexts/LanguageContext';
import DiarySubnav from './DiarySubnav';
import { DIARY_NAME } from '../../data/diaryBrand.mjs';

/**
 * DiaryBook — 다이어리 두 화면(소개 · 오늘)이 함께 쓰는 책 껍데기(WL:LoRs2aBcftha3qfIxDhY, report_diary_inbook_v2)
 *
 * 표지 판(그라데이션 --dy-cover-edge → --dy-cover)이 머리 줄까지 올라온다. 세 화면(소개·오늘·지난 날짜) 모두 책 위에 공통 히어로(look dy)가 있다(WL:RYbvqpz8UrUCXFWkn3Dy).
 * 머리 줄 = 책 이름(쪽 머리, 모든 쪽 같은 자리) · 오늘 화면은 문구 1행 · 오른쪽 끝 하위 메뉴 "소개 · 오늘"(6afde23 DiarySubnav).
 * 쪽(.dy-page)만 바뀐다 — 쪽 넘김의 View Transition 이름(dy-page)은 넘기는 동안에만 붙는다(ReLearnDiary.css).
 *
 * @param current   'about' | 'today' — 메뉴 현재 표시
 * @param pageKey   쪽 표식(data-pg) — 쪽 넘김이 새 쪽을 기다리는 표식. 'about' · 'day:YYYY-MM-DD'
 * @param tagline   머리 줄 문구 1행 — 지금은 쓰는 화면이 없다(세 화면 모두 히어로가 문구를 싣는다, WL:RYbvqpz8UrUCXFWkn3Dy)
 * @param aside     표지 왼쪽 탭 열 자리(소개 화면 장 탭)
 * @param name      머리 줄 책 이름 — 소개 화면은 false(히어로 h1 이 이름을 맡는다, 히어로 4단계 WL:BPWtl3Mv2tFh9fBl5lGV)
 */
export default function DiaryBook({ current, pageKey, tagline = false, aside = null, name = true, className = '', children }) {
  const { t } = useTranslation();
  const line1 = tagline ? String(t('relearn.hero.tagline')).split('\n')[0] : '';
  return (
    <div className="dy-desk">
      <div className={`dy-cover dy-book${className ? ` ${className}` : ''}`}>
        <div className="dy-bookhead">
          {name ? (
            <p className="dy-bookname">
              <span className="dy-bookname-n">{DIARY_NAME}</span>
              {line1 && <span className="dy-bookname-s">{line1}</span>}
            </p>
          ) : <span className="dy-bookname" aria-hidden="true" />}
          <DiarySubnav current={current} />
        </div>
        {aside}
        <div className="dy-page" data-pg={pageKey}>{children}</div>
      </div>
    </div>
  );
}
