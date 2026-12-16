/**
 * AppHeader — 다이어리 앱 헤더(다이어리 4판, WL:XnnsfVhm5demZxzhlzXM)
 *
 * 한 줄: 서비스 이름(DIARY_NAME) · 계정 메뉴(비로그인은 금색 로그인 단추 하나, §9-18 gold = 로그인).
 * 날짜 칩·주간 팝오버는 쓰는 면 위 요일 행(WeekRow)으로, "이번 달 n일" 배지는 요일 행 체크로 합쳐 없앴다(addendum 2장).
 * 계정 대화상자 줄 순서(addendum_b 3장, PD 확정): 이메일, 데일리 메일, 구독 해지, (메일로 다시 묻지 않기 — 2단계)
 *   구분선, 내 기록(.md 내보내기, 기록이 없으면 숨김), 로그아웃 차례.
 * 해지는 confirm() 대신 메뉴 안 확인 바(1단계 원칙 유지).
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import { DIARY_NAME } from '../../data/diaryBrand.mjs';
import Icon from '../common/Icon';

export default function AppHeader({
  date, user, onLogin, onLogout, onExport, canExport,
  subState, onSubscribe, onUnsubscribe,
}) {
  const { t } = useTranslation();
  const [pop, setPop] = useState(null);           // null | 'acct'
  const [confirmUnsub, setConfirmUnsub] = useState(false);
  const acctRef = useRef(null);

  useEffect(() => { setPop(null); }, [date]);
  useEffect(() => { if (pop !== 'acct') setConfirmUnsub(false); }, [pop]);

  // 팝오버: Esc·바깥 클릭으로 닫힘
  useEffect(() => {
    if (!pop) return;
    const onKey = (e) => { if (e.key === 'Escape') setPop(null); };
    const onDown = (e) => { if (acctRef.current && !acctRef.current.contains(e.target)) setPop(null); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [pop]);

  const subscribed = subState === 'subscribed' || subState === 'done';

  return (
    <div className="rl-abar" role="region" aria-label={t('relearn.app.headerAria', { name: DIARY_NAME })}>
      <div className="rl-abar-in">
        <Link className="rl-abar-wm" to="/relearn">{DIARY_NAME}</Link>
        <div className="rl-aright" ref={acctRef}>
          {!user ? (
            <button type="button" className="rl-abtn is-gold haptic-trigger" onClick={() => onLogin('app_header')}>
              {t('relearn.app.login')}
            </button>
          ) : (
            <>
              <button
                type="button" className="rl-abtn haptic-trigger"
                onClick={() => setPop(p => (p === 'acct' ? null : 'acct'))}
                aria-haspopup="dialog" aria-expanded={pop === 'acct'} aria-label={t('relearn.app.accountAria')}
              >
                <Icon name="user" /><span className="rl-abtn-l">{t('relearn.app.account')}</span>
              </button>
              {pop === 'acct' && (
                <div className="rl-pop rl-acct" role="dialog" aria-label={t('relearn.app.accountAria')}>
                  <div className="rl-acct-row">
                    <span className="rl-acct-mail" title={user.email}><Icon name="user" /> {user.email}</span>
                  </div>
                  <div className="rl-acct-row" aria-live="polite">
                    <span><Icon name="mail" /> {t('relearn.app.mail')}</span>
                    {subState === 'unknown' && <span className="rl-acct-muted">{t('relearn.sub.checking')}</span>}
                    {subState === 'loading' && <span className="rl-acct-muted">{t('relearn.sub.processing')}</span>}
                    {subscribed && <span className="rl-acct-ok">{t('relearn.sub.subscribed')}</span>}
                    {subState === 'unsubscribed' && (
                      <button type="button" className="rl-abtn haptic-trigger" onClick={onSubscribe}>{t('relearn.sub.subscribe')}</button>
                    )}
                    {subState === 'error' && (
                      <button type="button" className="rl-abtn haptic-trigger" onClick={onSubscribe}>{t('relearn.sub.retry')}</button>
                    )}
                  </div>
                  {(subState === 'unsubscribed' || subState === 'error') && (
                    /* 구독 고지(고지형, 체크박스 없음) — 문구는 처리방침 1·2항과 맞춘다. 해지 시 삭제 약속은 쓰지 않는다 */
                    <p className="rl-acct-note">
                      {t('relearn.sub.notice')}{' '}
                      <Link to="/privacy" onClick={() => setPop(null)}>{t('relearn.sub.noticePrivacy')}</Link>
                    </p>
                  )}
                  {subscribed && (confirmUnsub ? (
                    <div className="rl-acct-confirm" role="group" aria-label={t('relearn.sub.unsubscribe')}>
                      <p>{t('relearn.sub.confirmUnsub')}</p>
                      <div className="rl-acct-acts">
                        <button type="button" className="rl-abtn haptic-trigger" onClick={() => { setConfirmUnsub(false); onUnsubscribe(); }}>{t('relearn.sub.unsubscribe')}</button>
                        <button type="button" className="rl-textbtn haptic-trigger" onClick={() => setConfirmUnsub(false)} autoFocus>{t('relearn.sub.cancel')}</button>
                      </div>
                    </div>
                  ) : (
                    <div className="rl-acct-row">
                      <span className="rl-acct-muted">{t('relearn.app.unsubAsk')}</span>
                      <button type="button" className="rl-textbtn haptic-trigger" onClick={() => setConfirmUnsub(true)}>{t('relearn.app.unsubBtn')}</button>
                    </div>
                  ))}
                  {canExport && (
                    <div className="rl-acct-row is-sep">
                      <span className="rl-acct-muted">{t('relearn.app.acct.records')}</span>
                      <button type="button" className="rl-textbtn haptic-trigger" onClick={onExport} aria-label={t('relearn.app.acct.exportAria')}>
                        {t('relearn.app.loop.export')}
                      </button>
                    </div>
                  )}
                  <div className={`rl-acct-row is-end${canExport ? '' : ' is-sep'}`}>
                    <button type="button" className="rl-textbtn haptic-trigger" onClick={() => { setPop(null); onLogout(); }}>{t('relearn.sub.logout')}</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
