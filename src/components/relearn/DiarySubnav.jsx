/**
 * DiarySubnav — 다이어리 책 머리 줄 오른쪽의 하위 메뉴 "소개 · 오늘" (WL:LoRs2aBcftha3qfIxDhY)
 * 소개 화면과 오늘 화면(지난 날 포함)이 같은 자리(책 머리 줄 오른쪽 끝, DiaryBook)에 같은 메뉴를 둔다.
 * 링크 두 개, 가운뎃점은 구분 표시(aria-hidden). 지금 있는 칸의 링크에 aria-current="page". 지난 날 화면에서도 "오늘"이 현재 칸이다.
 * 링크다 — 소개↔오늘 쪽 넘김(인터랙션 v3 7장)을 대신함(히어로 4단계 WL:BPWtl3Mv2tFh9fBl5lGV 보고서 7장). 쪽 넘김은 날짜 바꿈(pageFlip.mjs)에만 남는다.
 * 세 화면 모두 같은 히어로라 책 자리가 같다(WL:RYbvqpz8UrUCXFWkn3Dy) — 누르면 책 위끝 − GNB 보다 아래일 때만 그 자리로 맞추고
 * 그 스크롤을 그대로 가져간다(state.keepScroll, 디자이너 dy4 2판 6-6장 · 맨 위로 되돌림을 대신함). 수정 키·새 탭은 브라우저 기본.
 */
import { Link } from 'react-router-dom';
import { alignBook, isPlainClick, KEEP_SCROLL } from './pageFlip.mjs';
import { useTranslation } from '../../contexts/LanguageContext';
import { DIARY_BASE, DIARY_TODAY } from '../../../pipeline/src/lib/diaryPath.mjs';

export default function DiarySubnav({ current }) {
  const { t } = useTranslation();
  const cur = (k) => (current === k ? 'page' : undefined);
  const onNav = (e) => { if (isPlainClick(e)) alignBook(window); };
  return (
    <nav className="dy-subnav" aria-label={t('relearn.subnav.label')}>
      <Link to={DIARY_BASE} state={KEEP_SCROLL} onClick={onNav} data-k="about" className="dy-subnav-link" aria-current={cur('about')}>{t('relearn.subnav.about')}</Link>
      <span className="dy-subnav-dot" aria-hidden="true">·</span>
      <Link to={DIARY_TODAY} state={KEEP_SCROLL} onClick={onNav} data-k="today" className="dy-subnav-link" aria-current={cur('today')}>{t('relearn.subnav.today')}</Link>
    </nav>
  );
}
