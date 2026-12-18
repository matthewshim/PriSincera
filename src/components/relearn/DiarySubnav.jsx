/**
 * DiarySubnav — 다이어리 책 머리 줄 오른쪽의 하위 메뉴 "소개 · 오늘" (WL:LoRs2aBcftha3qfIxDhY)
 * 소개 화면과 오늘 화면(지난 날 포함)이 같은 자리(책 머리 줄 오른쪽 끝, DiaryBook)에 같은 메뉴를 둔다.
 * 링크 두 개, 가운뎃점은 구분 표시(aria-hidden). 지금 있는 칸의 링크에 aria-current="page". 지난 날 화면에서도 "오늘"이 현재 칸이다.
 * 다른 칸을 누르면 쪽 넘김(pageFlip.mjs) — 소개 → 오늘은 새 쪽이 오른쪽에서, 오늘 → 소개는 왼쪽에서. 새 탭·수정 키는 기본 동작.
 * 바뀐 뒤 초점은 누른 메뉴(새 쪽의 같은 링크)에 남긴다.
 */
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import { DIARY_BASE, DIARY_TODAY } from '../../../pipeline/src/lib/diaryPath.mjs';
import { flipTo, isPlainClick } from './pageFlip.mjs';

const TARGET = {
  about: { to: DIARY_BASE, dir: 'prev', match: (pg) => pg === 'about' },
  today: { to: DIARY_TODAY, dir: 'next', match: (pg) => String(pg).startsWith('day:') },
};

export default function DiarySubnav({ current }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const cur = (k) => (current === k ? 'page' : undefined);
  const onClick = (k) => (e) => {
    if (current === k || !isPlainClick(e)) return;   // 지금 칸은 링크 기본 동작(같은 주소)
    e.preventDefault();
    const { to, dir, match } = TARGET[k];
    // 초점은 누른 메뉴에 — 새 쪽이 그려진 뒤 새 쪽의 같은 링크로 옮긴다
    flipTo(navigate, to, { dir, kind: 'book', match, onDone: () => document.querySelector(`.dy-subnav-link[data-k="${k}"]`)?.focus({ preventScroll: true }) });
  };
  return (
    <nav className="dy-subnav" aria-label={t('relearn.subnav.label')}>
      <Link to={DIARY_BASE} data-k="about" className="dy-subnav-link" aria-current={cur('about')} onClick={onClick('about')}>{t('relearn.subnav.about')}</Link>
      <span className="dy-subnav-dot" aria-hidden="true">·</span>
      <Link to={DIARY_TODAY} data-k="today" className="dy-subnav-link" aria-current={cur('today')} onClick={onClick('today')}>{t('relearn.subnav.today')}</Link>
    </nav>
  );
}
