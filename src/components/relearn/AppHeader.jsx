/**
 * AppHeader — ReLearn 앱 헤더 (개편 4단계, 추진계획서 v1.7.1 §앱 화면 A)
 *
 * 높이 56px 한 줄: ReLearn 워드마크 · ‹ 날짜 칩 › (누르면 주간 달력 팝오버 — 구 DailyWeekStrip을 이 안으로)
 * · 이번 달 실천 배지 · 계정 메뉴(구독·해지·로그아웃 — 구 루프 닫힘 푸터에서 옮김).
 * 비로그인은 배지·계정 대신 gold 로그인 버튼 하나(§9-18 gold = 로그인).
 * 해지는 confirm() 대신 메뉴 안 확인 바(1단계 원칙 유지).
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import DailyWeekStrip from '../daily/DailyWeekStrip';
import { formatDay } from './picks';
import { trackRelearn } from './funnel';
import Icon from '../common/Icon';

export default function AppHeader({
  date, isToday, todayStr, dates, doneDates,
  user, onLogin, onLogout, monthDays,
  subState, onSubscribe, onUnsubscribe,
}) {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const [pop, setPop] = useState(null);           // null | 'cal' | 'acct'
  const [confirmUnsub, setConfirmUnsub] = useState(false);
  const calRef = useRef(null);
  const acctRef = useRef(null);

  useEffect(() => { setPop(null); }, [date]);
  useEffect(() => { if (pop !== 'acct') setConfirmUnsub(false); }, [pop]);

  // 팝오버: Esc·바깥 클릭으로 닫힘
  useEffect(() => {
    if (!pop) return;
    const onKey = (e) => { if (e.key === 'Escape') setPop(null); };
    const onDown = (e) => {
      const box = pop === 'cal' ? calRef.current : acctRef.current;
      if (box && !box.contains(e.target)) setPop(null);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [pop]);

  // 이전/다음 날짜 — 발행 인덱스(최신순)에서 이웃을 찾는다. 오늘 이후는 열지 않는다.
  const list = (dates || []).filter(d => d <= todayStr);
  const older = list.find(d => d < date) || null;
  const newer = [...list].reverse().find(d => d > date) || (!isToday && date < todayStr ? todayStr : null);
  const go = (d) => {
    if (!d) return;
    trackRelearn('relearn_daily_jump', { zone: 'app_header' });
    navigate(d === todayStr ? '/relearn/today' : `/relearn/daily/${d}`);
  };

  const subscribed = subState === 'subscribed' || subState === 'done';

  return (
    <div className="rl-abar" role="region" aria-label={t('relearn.app.headerAria')}>
      <div className="rl-abar-in">
        <Link className="rl-abar-wm" to="/relearn">ReLearn</Link>
        <span className="rl-abar-sub">{isToday ? t('relearn.app.sessionSub') : t('relearn.app.pastSub')}</span>

        <div className="rl-dnav" ref={calRef}>
          <button type="button" className="rl-darr haptic-trigger" onClick={() => go(older)} disabled={!older} aria-label={t('relearn.app.prevDay')}>
            <Icon name="arrowLeft" />
          </button>
          <button
            type="button" className="rl-dchip haptic-trigger"
            onClick={() => setPop(p => (p === 'cal' ? null : 'cal'))}
            aria-haspopup="dialog" aria-expanded={pop === 'cal'}
          >
            <span className="rl-dchip-d">{formatDay(date, locale)}</span>
            {isToday && <span className="rl-dchip-td">{t('relearn.app.today')}</span>}
            <Icon name="calendar" />
          </button>
          <button type="button" className="rl-darr haptic-trigger" onClick={() => go(newer)} disabled={!newer} aria-label={t('relearn.app.nextDay')}>
            <Icon name="arrowRight" />
          </button>
          {!isToday && (
            <Link className="rl-abtn rl-totoday haptic-trigger" to="/relearn/today">{t('relearn.app.toToday')}</Link>
          )}
          {pop === 'cal' && (
            <div className="rl-pop rl-cal" role="dialog" aria-label={t('relearn.app.calAria')}>
              <DailyWeekStrip date={date} dates={list} doneDates={user ? doneDates : null} />
              <p className="rl-cal-f">
                {user
                  ? <><span className="rl-cal-dot" aria-hidden="true" /> {t('relearn.app.calDone')}</>
                  : t('relearn.app.calGuest')}
                {' · '}{t('relearn.app.calFuture')}
              </p>
            </div>
          )}
        </div>

        <div className="rl-aright" ref={acctRef}>
          {!user ? (
            <button type="button" className="rl-abtn is-gold haptic-trigger" onClick={() => onLogin('app_header')}>
              {t('relearn.app.login')}
            </button>
          ) : (
            <>
              <span className="rl-streak" title={t('relearn.app.practiceTitle')}>
                <Icon name="flame" />
                <span className="rl-streak-l">{t('relearn.app.practiceLabel')}</span>
                <span>{t('relearn.app.practiceDays', { n: monthDays })}</span>
              </span>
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
                  <div className="rl-acct-row is-end">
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
