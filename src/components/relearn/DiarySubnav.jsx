/**
 * DiarySubnav — 다이어리 히어로 아래 칸의 하위 메뉴 "소개 · 오늘" (WL:LoRs2aBcftha3qfIxDhY, D1)
 * 소개 화면과 오늘 화면(지난 날 포함)이 같은 자리에 같은 메뉴를 둔다. 링크 두 개, 가운뎃점은 구분 표시(aria-hidden).
 * 지금 있는 칸의 링크에 aria-current="page". 지난 날 화면에서도 "오늘"이 현재 칸이다.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import { DIARY_BASE, DIARY_TODAY } from '../../../pipeline/src/lib/diaryPath.mjs';

export default function DiarySubnav({ current }) {
  const { t } = useTranslation();
  const cur = (k) => (current === k ? 'page' : undefined);
  return (
    <nav className="dy-subnav" aria-label={t('relearn.subnav.label')}>
      <Link to={DIARY_BASE} className="dy-subnav-link" aria-current={cur('about')}>{t('relearn.subnav.about')}</Link>
      <span className="dy-subnav-dot" aria-hidden="true">·</span>
      <Link to={DIARY_TODAY} className="dy-subnav-link" aria-current={cur('today')}>{t('relearn.subnav.today')}</Link>
    </nav>
  );
}
