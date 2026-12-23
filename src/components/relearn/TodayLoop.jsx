/**
 * TodayLoop — 다이어리 4판 쓰는 면(WL:XnnsfVhm5demZxzhlzXM, 인계 v4b 2·3·4장, addendum 2장)
 *
 * 위에서부터: (쪽지 — 2단계) → 할 일 → 오늘 기록(남는 높이 전부) → (바닥 줄 — 2단계 플래그가 켜질 때만).
 * 탭·이름표·번호 원·"Today's Run"·Run Log(7일 점·회고 수·완료율)는 없다. 7일 점은 요일 행 체크로 합쳤고,
 * .md 내보내기는 계정 메뉴로 옮겼다(diaryExport.js). 1단계에서는 바닥 줄을 **아예 그리지 않는다**(addendum_b 2장).
 *   · 로그인 오늘   — 할 일(OrbitSection) + 오늘 기록(ReflectionSection, 빈 날은 첫 줄 흐린 안내)
 *   · 비로그인 오늘 — 할 일·기록을 흐린 예시(.38)로, 바닥 줄 자리에 로그인 상자(4-7)
 *   · 지난 날짜     — 그날 끝낸 할 일·기록을 읽기 전용으로(비로그인에게는 셸이 쓰는 면을 숨긴다)
 * <1024: 하단 바("할 일 1/3")를 누르면 시트로 연다. 시트 안 순서는 1440 쓰는 면과 같다.
 */
import { useEffect, useRef, useState } from 'react';
import OrbitSection from './OrbitSection';
import ReflectionSection from './ReflectionSection';
import { trackRelearn } from './funnel';
import { useTranslation } from '../../contexts/LanguageContext';
import { useDecisions, DecisionSlip, DecisionFloor } from './DiaryDecisions';

const reduceMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

const tt = (v) => (typeof v === 'object' && v ? (v.ko || v.en || v.ja || '') : v);
const NUDGE_QUOTE_MAX = 26;   // 넛지 자리표시에 인용하는 할 일 제목 상한(3판 그대로)
const Tick = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13 L9.5 18 L21 3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

export default function TodayLoop({
  isToday, date, user, token, onLogin, paceLoading, current, timeline, pulse, decisionsOn = false,
  onToggle, onAccept, onAddCustom, onExclude, onRestore, onReflectSave, writeReq = 0, heroCta = false,
}) {
  const { t } = useTranslation();
  /* 하단 바 숨김(WL:Jw8P9SqcQdx1RKs3aAy4) — 768 이하에서 히어로 단추가 보이는 동안 바가 첫 화면의 장 탭 줄을 덮었다.
     단추가 보이면 숨기고(CSS 는 768 이하만), 한 번 담으면(pulse) 그 뒤로는 늘 보인다. 시트를 연 동안도 보인다 */
  const [added, setAdded] = useState(false);
  useEffect(() => { if (pulse) setAdded(true); }, [pulse]);
  const [open, setOpen] = useState(false);           // <1024 시트
  const barHidden = heroCta && !added && !pulse && !open;
  const [pastFetched, setPastFetched] = useState(null);
  const sheetRef = useRef(null);
  const barRef = useRef(null);
  const openerRef = useRef(null);   // 시트를 연 단추 — 닫힐 때 초점을 돌려준다(WL:gBGjZNmo3x3hsr7CQ5fr)
  // 결정 기록(2단계) — 목록은 플래그와 무관하게 받고, 적기·쪽지는 열렸을 때만
  const dec = useDecisions({ user, token });
  const [draft, setDraft] = useState(null);
  const [decLive, setDecLive] = useState('');
  useEffect(() => { setDraft(null); }, [date]);
  useEffect(() => { setOpen(false); }, [date]);
  // 히어로 "오늘의 한 줄 적기"(WL:81mELE9cVgzvJAT7tefd) — 같은 화면의 쓰는 칸으로 초점만 옮긴다(저장·전송 없음).
  // <1024 는 시트를 연 뒤, 기록 칸이 아직 없으면(불러오는 중 등) 쓰는 면까지 스크롤만
  // 초점은 시트가 열린 상태로 커밋된 뒤에 준다(WL:PWJ2nIaWVSs6BY7s46zZ) — 같은 effect 의 rAF 는 setOpen 커밋보다 먼저 돌 수 있어
  // display:none 인 칸에 초점을 주고 아무 일도 없던 경우가 있었다. 초점이 실제로 옮겨 가지 않으면 쓰는 면까지 스크롤만
  const [focusReq, setFocusReq] = useState(0);
  useEffect(() => {
    if (!writeReq) return;
    // 히어로 단추로 열 때 — 그 단추에 초점이 있으면 기억한다(눌러도 초점을 주지 않는 브라우저는 바로 돌아간다)
    const ae = document.activeElement;
    openerRef.current = ae && ae !== document.body && !sheetRef.current?.contains(ae) ? ae : null;
    setOpen(true);
    setFocusReq(writeReq);
  }, [writeReq]);
  useEffect(() => {
    if (!focusReq || !open) return undefined;
    const id = requestAnimationFrame(() => {
      setFocusReq(0);   // 한 번만 — 바로 시트를 다시 열 때는 초점을 옮기지 않는다
      const behavior = reduceMotion() ? 'instant' : 'smooth';
      const area = sheetRef.current?.querySelector('.rl-reflect-area:not(:disabled)');
      if (area) area.focus({ preventScroll: true });
      if (area && document.activeElement === area) {
        area.scrollIntoView({ block: 'center', behavior });
      } else {
        sheetRef.current?.closest('.dy-c-write')?.scrollIntoView({ block: 'start', behavior });
      }
    });
    return () => cancelAnimationFrame(id);
  }, [focusReq, open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  // 닫힐 때 초점 돌려주기(WL:gBGjZNmo3x3hsr7CQ5fr) — esc·덮개로 닫으면 시트 안 초점이 body 로 빠졌다.
  // 초점이 시트 안·덮개·body 에 있을 때만 옮긴다(날짜 탭을 눌러 닫힌 경우 등은 그대로 둔다).
  // 연 단추 → 하단 바 순서로, 화면에 없는 것(display:none·히어로 단추가 보이는 동안 숨는 바)은 건너뛴다.
  const wasOpen = useRef(false);
  const barWillHide = heroCta && !added && !pulse;
  useEffect(() => {
    const closing = wasOpen.current && !open;
    wasOpen.current = open;
    if (!closing) return;
    const opener = openerRef.current;
    openerRef.current = null;
    const ae = document.activeElement;
    const lost = !ae || ae === document.body || sheetRef.current?.contains(ae) || ae.classList?.contains('dy-shade');
    if (!lost) return;
    const shown = (el) => !!el && el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const bar = barWillHide ? null : barRef.current;
    const target = [opener, bar].find(shown);
    if (target) target.focus({ preventScroll: true });
  }, [open, barWillHide]);

  // ── 지난 날짜: 타임라인(GET / 윈도우)에서 우선 표시, 윈도우 밖은 per-date 엔드포인트로 확정 조회 ──
  const tlDay = !isToday ? (timeline || []).find((e) => e.kind === 'day' && e.date === date) : null;
  const tlWeek = !isToday && !tlDay
    ? (timeline || []).find((e) => e.kind === 'week' && e.startDate && e.endDate && e.startDate <= date && date <= e.endDate)
    : null;
  useEffect(() => {
    if (isToday || !user) { setPastFetched(null); return undefined; }
    let cancelled = false;
    setPastFetched(null);
    const doFetch = (tok) => fetch(`/api/pacenote/day/${date}`, { headers: { Authorization: `Bearer ${tok}` } });
    (async () => {
      try {
        let res = await doFetch(token);
        if (res.status === 401) { const fresh = await user.getIdToken(true); res = await doFetch(fresh); }
        if (!res.ok) return;
        const d = await res.json();
        if (!cancelled) setPastFetched(d);
      } catch { /* 타임라인 폴백 유지 */ }
    })();
    return () => { cancelled = true; };
  }, [isToday, date, user, token]);
  const resolved = pastFetched && pastFetched.kind !== 'none' ? pastFetched : null;
  const dayEntry = resolved?.kind === 'day' ? resolved : (!pastFetched ? tlDay : null);
  const weekEntry = resolved?.kind === 'week' ? resolved : (!pastFetched && !tlDay ? tlWeek : null);
  const pastEntry = dayEntry || weekEntry;

  // ── 오늘 진행 ──
  const pace = (current?.currentPace || []).filter((x) => !x.excluded);
  const done = pace.filter((x) => x.completed).length;
  const total = pace.length;
  const statement = (current?.statement || '').trim();
  // 회고 넛지 자리표시 — 마지막으로 끝낸 할 일을 인용한다. 끝낸 게 없으면 기본 안내(3판 TodayLoop 93~97행, PD 판정 12/16 B10)
  const lastDone = [...pace].reverse().find((x) => x.completed);
  const quote = lastDone ? String(tt(lastDone.title) || '') : '';
  const nudgeText = quote
    ? t('relearn.app.loop.nudge', { task: quote.length > NUDGE_QUOTE_MAX ? `${quote.slice(0, NUDGE_QUOTE_MAX)}…` : quote })
    : t('relearn.app.loop.placeholder');

  // 회고 유도 계측 — 이 화면에서 0 → 1 완료로 넘어간 순간 한 번(이벤트 이름 그대로, PD ④)
  const prevDone = useRef(null);
  const nudged = useRef(false);
  useEffect(() => {
    if (!isToday || !user || paceLoading) return;
    if (prevDone.current === 0 && done > 0 && !statement && !nudged.current) {
      nudged.current = true;
      trackRelearn('relearn_reflect_nudge', { done, total });
    }
    prevDone.current = done;
  }, [done, isToday, user, paceLoading, statement, total]);

  const decFloor = user ? (
    <DecisionFloor dec={dec} open={decisionsOn} isToday={isToday} draft={draft} setDraft={setDraft} say={setDecLive} />
  ) : null;

  let body;
  if (!isToday) {
    body = paceLoading && !pastEntry ? <p className="dy-status">{t('relearn.diary.loading')}</p>
      : !pastEntry ? <p className="dy-status">{t('relearn.app.loop.pastEmpty')}</p>
      : (
        <>
          {weekEntry && <p className="dy-status">{t('relearn.diary.weekLegacy', { weekId: weekEntry.weekId, start: weekEntry.startDate, end: weekEntry.endDate })}</p>}
          <div className="dy-todo">
            {(pastEntry.tasks || []).length > 0 ? (
              <ul className="dy-tasks" aria-label={t('relearn.dy.todoAria')}>
                {pastEntry.tasks.map((task) => (
                  <li key={task.id} className="dy-task done">
                    <span className="dy-box" role="img" aria-label={t('relearn.app.btn.added')}><Tick /></span>
                    <span className="dy-tt">{tt(task.title)}</span><span />
                  </li>
                ))}
              </ul>
            ) : <p className="dy-status">{t('relearn.app.loop.pastNoDone')}</p>}
          </div>
          <div className="dy-rec is-read" role="group" aria-label={t('relearn.dy.recordAria')}>
            {(pastEntry.statement || '').trim()
              ? <p className="dy-rec-text">{pastEntry.statement}</p>
              : <p className="dy-rec-empty">{t('relearn.app.loop.pastNoReflect')}</p>}
          </div>
        </>
      );
    if (user) body = <>{body}{decFloor}</>;
  } else if (!user) {
    // 비로그인 — 할 일·기록을 흐린 예시로, 바닥 줄 자리에 로그인 상자(4-7). 요일 체크·결정 모음 없음
    body = (
      <>
        <div className="dy-ghost" aria-hidden="true">
          <ul className="dy-tasks">
            <li className="dy-task done"><span className="dy-box"><Tick /></span><span className="dy-tt">{t('relearn.app.loop.sampleTask1')}</span><span /></li>
            <li className="dy-task"><span className="dy-box" /><span className="dy-tt">{t('relearn.app.loop.sampleTask2')}</span><span /></li>
          </ul>
          <div className="dy-rec"><p className="dy-rec-text">{t('relearn.app.loop.sampleReflect')}</p></div>
        </div>
        <div className="dy-login">
          <p>{t('relearn.dy.guest')}</p>
          <button type="button" className="rl-abtn is-gold haptic-trigger" onClick={() => onLogin('loop_guest')}>{t('relearn.dy.guestBtn')}</button>
        </div>
      </>
    );
  } else if (paceLoading) {
    body = <p className="dy-status">{t('relearn.diary.loading')}</p>;
  } else {
    body = (
      <>
        {decisionsOn && <DecisionSlip dec={dec} say={setDecLive}
          onRevise={(it) => setDraft({ key: Date.now(), text: it.text, revisedFrom: it.id })} />}
        <OrbitSection current={current} onToggle={onToggle} onAccept={onAccept} onAdd={onAddCustom}
          onExclude={onExclude} onRestore={onRestore} />
        <div className="dy-rec">
          <ReflectionSection
            statement={current?.statement || ''} onSave={onReflectSave}
            placeholder={nudgeText}
            ariaLabel={t('relearn.dy.recordAria')}
          />
        </div>
        {decFloor}
      </>
    );
  }

  const barSub = !user ? t('relearn.diary.summaryGuest')
    : !isToday ? t('relearn.app.loop.readonly')
    : t('relearn.dy.barTodo', { done, total });

  return (
    <div className={`dy-write${open ? ' open' : ''}`}>
      {/* <1024 하단 바 — 누르면 시트. ≥1024에서는 숨김 */}
      <button type="button" ref={barRef} className={`dy-bar haptic-trigger${pulse ? ' is-pulse' : ''}${barHidden ? ' is-hero' : ''}`}
        onClick={() => { if (!open) openerRef.current = barRef.current; setOpen((o) => !o); }}
        aria-expanded={open} aria-controls="dy-sheet">
        <b>{t('relearn.dy.barTitle')}</b>
        <small>{barSub}</small>
        <span className="dy-bar-up" aria-hidden="true">
          <svg viewBox="0 0 12 12"><path d="M3 7.5 6 4.5 9 7.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
        </span>
      </button>
      {open && <button type="button" className="dy-shade" tabIndex={-1} aria-label={t('relearn.app.toast.close')} onClick={() => setOpen(false)} />}
      <div className="dy-sheet" id="dy-sheet" ref={sheetRef} role="group" aria-label={t('relearn.dy.writeAria')}>
        <span className="dy-grip" aria-hidden="true" />
        {body}
        <div className="u-sr-only" role="status" aria-live="polite">{decLive}</div>
      </div>
    </div>
  );
}
