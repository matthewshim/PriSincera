/**
 * DiaryAccount — 다이어리 책 안의 설정(계정) 단추와 계정 대화상자(WL:eNNSkssuZsahc4vG6As9, 구조안 v2 2·3장)
 *
 * 앱 머리 줄(워드마크 · 계정)을 없애고 계정 단추를 책 안으로 옮겼다(옛 AppHeader 를 대신함, 오너 지적 12/16).
 *  - place="pc": 탭 열 맨 아래(≥1024). 안 고른 탭 꼴, 대화상자는 단추 오른쪽 위로(아래끝 맞춤).
 *  - place="m" : 날짜 줄 오른쪽 끝(<1024). 44×44, 대화상자는 아래로·오른쪽 맞춤.
 *  - 비로그인은 그리지 않는다(로그인 길은 쓰는 면 로그인 상자). 옛 GA 로그인 출처 app_header 는 더 생기지 않는다.
 *  - 다이어리 무아이콘 규칙(12/15)의 예외는 이 단추의 설정 아이콘 하나뿐(오너 지시). 대화상자 안 아이콘 2개는 뺐다.
 * 계정 대화상자 줄 순서(addendum_b 3장, PD 확정): 이메일, 데일리 메일, 구독 해지, "메일로 다시 묻지 않기"(비구독이면 안내 줄), 구분선,
 *   내 기록(.md 내보내기, 기록이 없으면 숨김), 로그아웃.
 * B-3: 열면 첫 조작 요소로 초점을 옮긴다(PD 12/16). Esc 는 설정 단추로 돌려준다.
 *   "메일로 다시 묻지 않기"는 결정 기록이 열렸을 때(decisionsOn)만 보인다. 바꾸는 즉시 저장, 실패하면 되돌린다(handoff_v4b 16장).
 * 해지는 confirm() 대신 메뉴 안 확인 바(1단계 원칙 유지).
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import Icon from '../common/Icon';

export default function DiaryAccount({
  place, date, user, onLogout, onExport, canExport,
  subState, onSubscribe, onUnsubscribe,
  decisionsOn = false, noMailRevisit = false, onMailRevisit,
}) {
  const { t } = useTranslation();
  const [pop, setPop] = useState(null);           // null | 'acct'
  const [confirmUnsub, setConfirmUnsub] = useState(false);
  const acctRef = useRef(null);
  const btnRef = useRef(null);
  const [mailSave, setMailSave] = useState('idle');   // idle | saving | saved | error
  const [mailVal, setMailVal] = useState(noMailRevisit);
  useEffect(() => { setMailVal(noMailRevisit); }, [noMailRevisit]);
  const helpId = `dy-nomail-help-${place}`;

  const toggleMail = async (next) => {
    if (!onMailRevisit || mailSave === 'saving') return;
    const prev = mailVal;
    setMailVal(next); setMailSave('saving');
    const ok = await onMailRevisit(next).then((r) => r !== false, () => false);
    if (ok) setMailSave('saved');
    else { setMailVal(prev); setMailSave('error'); }
  };

  useEffect(() => { setPop(null); }, [date]);
  useEffect(() => { if (pop !== 'acct') { setConfirmUnsub(false); setMailSave('idle'); } }, [pop]);

  // 열면 첫 조작 요소로 초점(B-3, PD 12/16) — 대화상자가 열렸는데 초점이 단추에 남으면 화면 읽기 사용자가 안을 모른다
  useEffect(() => {
    if (pop !== 'acct') return undefined;
    const id = requestAnimationFrame(() => {
      acctRef.current?.querySelector('.rl-acct button, .rl-acct input, .rl-acct a[href]')?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [pop]);

  // 팝오버: Esc·바깥 클릭으로 닫힘
  useEffect(() => {
    if (!pop) return;
    const onKey = (e) => { if (e.key === 'Escape') { setPop(null); btnRef.current?.focus(); } };
    const onDown = (e) => { if (acctRef.current && !acctRef.current.contains(e.target)) setPop(null); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [pop]);

  const subscribed = subState === 'subscribed' || subState === 'done';

  if (!user) return null;

  return (
    <div className={`dy-acct is-${place}`} ref={acctRef}>
      <button
        type="button" ref={btnRef} className="dy-acct-btn haptic-trigger"
        onClick={() => setPop(p => (p === 'acct' ? null : 'acct'))}
        aria-haspopup="dialog" aria-expanded={pop === 'acct'} aria-label={t('relearn.app.accountAria')} title={t('relearn.app.accountAria')}
      >
        <Icon name="settings" />
      </button>
      {pop === 'acct' && (
        <div className="rl-pop rl-acct" role="dialog" aria-label={t('relearn.app.accountAria')}>
          <div className="rl-acct-row">
            <span className="rl-acct-mail" title={user.email}>{user.email}</span>
          </div>
          <div className="rl-acct-row" aria-live="polite">
            <span>{t('relearn.app.mail')}</span>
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
          {decisionsOn && subscribed && (
            <div className="rl-acct-row is-check" aria-live="polite">
              <label className="rl-acct-check">
                <input
                  type="checkbox" checked={mailVal} aria-describedby={helpId}
                  disabled={mailSave === 'saving'} onChange={(e) => toggleMail(e.target.checked)}
                />
                <span>{t('relearn.app.acct.noMailRevisit')}</span>
              </label>
              <p id={helpId} className="rl-acct-help">{t('relearn.app.acct.noMailRevisitHelp')}</p>
              {mailSave !== 'idle' && (
                <span className={`rl-acct-save is-${mailSave}`}>
                  {mailSave === 'saving' && t('relearn.app.acct.mailSaving')}
                  {mailSave === 'saved' && t('relearn.app.acct.mailSaved')}
                  {mailSave === 'error' && (
                    <button type="button" className="rl-textbtn haptic-trigger" onClick={() => toggleMail(!mailVal)}>{t('relearn.app.acct.mailFail')}</button>
                  )}
                </span>
              )}
            </div>
          )}
          {decisionsOn && (subState === 'unsubscribed' || subState === 'error') && (
            /* 비구독자: 효과 없는 체크 칸 대신 안내 한 줄(addendum 4장, PD 확정). 저장된 값은 지우지 않는다 */
            <p className="rl-acct-note is-nosub">{t('relearn.app.acct.noMailRevisitNoSub')}</p>
          )}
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
    </div>
  );
}
