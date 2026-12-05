/**
 * TodayLoop — Today's Run 패널 (개편 4단계 D3: DiaryDock 재작성)
 *
 * 탭을 없애고 세 단계를 한 번에 보인다: ① Run → ② ReLearn → ③ Run Log (추진계획서 v1.7.1 §7·§Today's Run 패널).
 *   · 로그인 오늘   — ① 체크리스트(OrbitSection) ② 한 줄 회고(ReflectionSection, 첫 완료 전에는 잠금 안내)
 *                     ③ 이번 달 N일 · 최근 7일 점 · 회고 수 · .md 내보내기(텍스트 링크)
 *   · 첫 완료 직후  — ②가 강조되고 안내 문구가 방금 끝낸 할 일을 인용한다(relearn_reflect_nudge)
 *   · 비로그인 오늘 — 세 단계를 예시로 흐리게 채우고 그 위에 로그인 CTA 하나. 요약 수치는 숨김
 *   · 지난 날짜     — 그날 완료한 할 일·그날의 회고를 읽기 전용으로(비로그인에게는 셸이 패널을 숨긴다)
 * 레이아웃: 데스크톱은 오른쪽 열(sticky), 모바일(<1024)은 하단 바 → 탭하면 시트(전체 높이 시트는 5단계).
 * 색(§9-18): 패널 면은 cyan 4.5% 존 배경, 지금 할 단계는 cyan 6% 강조, 완료 체크·저장은 green.
 */
import { useEffect, useRef, useState } from 'react';
import OrbitSection from './OrbitSection';
import ReflectionSection from './ReflectionSection';
import { trackRelearn } from './funnel';
import { formatDay } from './picks';
import { useTranslation } from '../../contexts/LanguageContext';
import Icon from '../common/Icon';

const tt = (v) => (typeof v === 'object' && v ? (v.ko || v.en || v.ja || '') : v);
const NUDGE_QUOTE_MAX = 26;
const isDesktop = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(min-width: 1024px)').matches;

/** 오늘(todayStr) 포함 최근 7일 ISO 목록 — 오래된 날부터 */
const last7 = (todayStr) => {
  const [y, m, d] = todayStr.split('-').map(Number);
  return Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(y, m - 1, d - 6 + i)).toISOString().slice(0, 10));
};

function Stage({ no, title, desc, meta, hot, lock, children }) {
  return (
    <div className={`rl-stp${hot ? ' hot' : ''}${lock ? ' lock' : ''}`}>
      <div className="rl-sh">
        <b><i>{no}</i>{title}{desc && <em>{desc}</em>}</b>
        {meta && <span className="rl-sh-meta">{meta}</span>}
      </div>
      {children}
    </div>
  );
}

export default function TodayLoop({
  isToday, date, todayStr, user, token, onLogin, paceLoading,
  current, timeline, profile, affinity, doneDates,
  onToggle, onAccept, onAddCustom, onExclude, onRestore, onReflectSave,
}) {
  const { t, locale } = useTranslation();
  const [open, setOpen] = useState(false);           // 모바일 시트
  const [pastFetched, setPastFetched] = useState(null);
  const [desktop, setDesktop] = useState(isDesktop);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setDesktop(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  useEffect(() => { setOpen(false); }, [date]);

  // ── 지난 날짜: 타임라인(GET / 윈도우)에서 우선 표시, 윈도우 밖은 per-date 엔드포인트로 확정 조회 ──
  const tlDay = !isToday ? (timeline || []).find(e => e.kind === 'day' && e.date === date) : null;
  const tlWeek = !isToday && !tlDay
    ? (timeline || []).find(e => e.kind === 'week' && e.startDate && e.endDate && e.startDate <= date && date <= e.endDate)
    : null;
  useEffect(() => {
    if (isToday || !user) { setPastFetched(null); return; }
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
  const pace = (current?.currentPace || []).filter(x => !x.excluded);
  const done = pace.filter(x => x.completed).length;
  const total = pace.length;
  const statement = (current?.statement || '').trim();
  const lastDone = [...pace].reverse().find(x => x.completed);
  const locked = !!user && done === 0 && !statement;          // 끝낸 일이 없으면 회고는 잠금 안내
  const quote = lastDone ? String(tt(lastDone.title) || '') : '';
  const nudgeText = quote
    ? t('relearn.app.loop.nudge', { task: quote.length > NUDGE_QUOTE_MAX ? `${quote.slice(0, NUDGE_QUOTE_MAX)}…` : quote })
    : t('relearn.app.loop.placeholder');

  // 회고 유도 — 이 화면에서 0 → 1 완료로 넘어간 순간 한 번(이미 회고가 있으면 유도하지 않는다)
  const prevDone = useRef(null);
  const [nudged, setNudged] = useState(false);
  useEffect(() => {
    if (!isToday || !user || paceLoading) return;
    if (prevDone.current === 0 && done > 0 && !statement && !nudged) {
      setNudged(true);
      trackRelearn('relearn_reflect_nudge', { done, total });
    }
    prevDone.current = done;
  }, [done, isToday, user, paceLoading, statement, total, nudged]);

  // ── Run Log ──
  const practice = profile?.practice || {};
  const days7 = last7(todayStr).map(iso => ({ iso, on: !!doneDates?.has(iso) }));
  const n7 = days7.filter(x => x.on).length;
  const reflections = (profile?.recentReflections || []).length;
  const rate = Math.round(((profile?.completion?.rate) || 0) * 100);
  const isNewUser = !(profile?.completion?.picked) && reflections === 0 && !(timeline || []).length && done === 0;

  // .md 내보내기 — 구 기록 뷰의 내보내기 승계 (오늘 + 타임라인 전체)
  const exportRecords = () => {
    const lines = [`# ${t('relearn.diary.exportHeader')}`, '', t('relearn.diary.exportDate', { date }), ''];
    const rows = [];
    if (current?.date) rows.push({ label: t('relearn.diary.exportInProgress', { date: current.date }), tasks: (current.currentPace || []).filter(p => p.completed), statement: current.statement || '' });
    (timeline || []).forEach(e => rows.push({
      label: e.kind === 'day' ? e.date : `${e.weekId} (${e.startDate} – ${e.endDate})`,
      tasks: e.tasks || [], statement: e.statement || '',
    }));
    rows.forEach(r => {
      lines.push(`## ${r.label}`, t('relearn.app.loop.exportDoneCount', { n: r.tasks.length }));
      r.tasks.forEach(task => lines.push(`- [x] ${tt(task.title)}`));
      if (r.tasks.length === 0) lines.push(`- ${t('relearn.app.loop.exportNoTasks')}`);
      lines.push('', `### ReLearn`, r.statement ? `> ${r.statement}` : `> ${t('relearn.diary.exportNoReflect')}`, '');
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `relearn-run-log-${date}.md`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    trackRelearn('relearn_export_records');
  };

  const s1 = t('relearn.app.loop.s1'), s2 = t('relearn.app.loop.s2'), s3 = t('relearn.app.loop.s3');
  const dayLabel = formatDay(isToday ? todayStr : date, locale);

  // ── 모바일 하단 바 요약 ──
  const barSub = !user ? t('relearn.diary.summaryGuest')
    : !isToday ? t('relearn.app.loop.readonly')
    : total === 0 ? t('relearn.app.loop.mobileEmpty')
    : done > 0 && !statement ? `${t('relearn.app.loop.progress', { done, total })} · ${t('relearn.app.loop.mobileReflect')}`
    : t('relearn.app.loop.progress', { done, total });

  let body;
  if (!isToday) {
    body = paceLoading && !pastEntry ? <p className="rl-status">{t('relearn.diary.loading')}</p>
      : !pastEntry ? <p className="rl-empty">{t('relearn.app.loop.pastEmpty')}</p>
      : (
        <>
          {weekEntry && <p className="rl-legacy">{t('relearn.diary.weekLegacy', { weekId: weekEntry.weekId, start: weekEntry.startDate, end: weekEntry.endDate })}</p>}
          <Stage no={1} title={t('relearn.app.loop.pastS1')} meta={String((pastEntry.tasks || []).length)}>
            {(pastEntry.tasks || []).length > 0 ? (
              <ul className="rl-tl">
                {pastEntry.tasks.map(task => (
                  <li key={task.id} className="rl-ti done">
                    <span className="rl-ck on" aria-hidden="true"><Icon name="check" /></span>
                    <span className="rl-tt">{tt(task.title)}{task.category && <span className="rl-tc">{task.category}</span>}</span>
                    <span />
                  </li>
                ))}
              </ul>
            ) : <p className="rl-empty">{t('relearn.app.loop.pastNoDone')}</p>}
          </Stage>
          <Stage no={2} title={t('relearn.app.loop.pastS2')}>
            {(pastEntry.statement || '').trim()
              ? <p className="rl-rd">{pastEntry.statement}</p>
              : <p className="rl-empty">{t('relearn.app.loop.pastNoReflect')}</p>}
          </Stage>
        </>
      );
  } else if (!user) {
    // 비로그인 — 예시를 흐리게 + 로그인 CTA 하나
    body = (
      <div className="rl-ghost">
        <div className="rl-ghost-in" aria-hidden="true">
          <Stage no={1} title={s1} meta="1/2">
            <ul className="rl-tl">
              <li className="rl-ti done"><span className="rl-ck on"><Icon name="check" /></span><span className="rl-tt">{t('relearn.app.loop.sampleTask1')}<span className="rl-tc">{t('relearn.app.loop.sampleTask1Cat')}</span></span><span /></li>
              <li className="rl-ti"><span className="rl-ck" /><span className="rl-tt">{t('relearn.app.loop.sampleTask2')}<span className="rl-tc">{t('relearn.app.loop.sampleTask2Cat')}</span></span><span /></li>
            </ul>
          </Stage>
          <Stage no={2} title={s2}><p className="rl-rd">{t('relearn.app.loop.sampleReflect')}</p></Stage>
          <Stage no={3} title={s3}>
            <div className="rl-rec7">{[1, 1, 1, 1, 0, 1, 1].map((on, i) => <i key={i} className={on ? 'on' : ''} />)}</div>
          </Stage>
        </div>
        <div className="rl-ghost-cta">
          <p>{t('relearn.app.loop.guest')}</p>
          <button type="button" className="rl-abtn is-gold is-lg haptic-trigger" onClick={() => onLogin('loop_guest')}>{t('relearn.app.loop.guestBtn')}</button>
          <small>{t('relearn.app.loop.sample')}</small>
        </div>
      </div>
    );
  } else if (paceLoading) {
    body = <p className="rl-status">{t('relearn.diary.loading')}</p>;
  } else {
    body = (
      <>
        <Stage no={1} title={s1} desc={t('relearn.app.loop.s1d')} hot={total === 0}
          meta={total ? t('relearn.app.loop.progress', { done, total }) : ''}>
          <OrbitSection current={current} onToggle={onToggle} onAccept={onAccept} onAdd={onAddCustom}
            onExclude={onExclude} onRestore={onRestore} affinity={affinity}
            emptyText={desktop ? t('relearn.app.loop.empty') : t('relearn.app.loop.emptyMobile')} />
        </Stage>
        <Stage no={2} title={s2} desc={t('relearn.app.loop.s2d')} hot={done > 0 && !statement} lock={locked}>
          <ReflectionSection
            statement={current?.statement || ''} onSave={onReflectSave}
            locked={locked}
            placeholder={locked ? t('relearn.app.loop.lockHint') : nudgeText}
            foot={locked ? '' : t('relearn.app.loop.reflectFoot')}
            ariaLabel={t('relearn.app.loop.reflectAria')}
          />
        </Stage>
        <Stage no={3} title={s3} meta={t('relearn.app.practiceLabel') + ' ' + t('relearn.app.practiceDays', { n: practice.monthDays || 0 })}>
          {isNewUser ? <p className="rl-empty">{t('relearn.app.loop.firstLog')}</p> : (
            <>
              <div className="rl-rec7" role="img" aria-label={t('relearn.app.loop.recent', { n: n7 })}>
                {days7.map(x => <i key={x.iso} className={`${x.on ? 'on' : ''}${x.iso === todayStr ? ' td' : ''}`} title={x.iso} />)}
                <span>{t('relearn.app.loop.recent', { n: n7 })}</span>
              </div>
              <div className="rl-rnums">
                <span>{t('relearn.app.loop.reflections', { n: reflections })}</span>
                <span>{t('relearn.app.loop.rate', { pct: rate })}</span>
                <button type="button" className="rl-textbtn haptic-trigger" onClick={exportRecords}>{t('relearn.app.loop.export')}</button>
              </div>
            </>
          )}
        </Stage>
      </>
    );
  }

  return (
    <aside className={`rl-loop${open ? ' open' : ''}`} aria-label={t('relearn.app.loop.aria')}>
      {/* 모바일 하단 바 — 탭하면 시트. 데스크톱에서는 숨김 */}
      <button type="button" className="rl-mbar haptic-trigger" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <span className="rl-mbar-t"><Icon name="loop" /> {isToday ? t('relearn.app.loop.title') : t('relearn.app.loop.pastTitle', { date: dayLabel })}</span>
        <small>{barSub}</small>
        <span className="rl-mbar-chev" aria-hidden="true"><Icon name="arrowDown" /></span>
      </button>
      <div className="rl-lh">
        <h2><Icon name="loop" /> {isToday ? t('relearn.app.loop.title') : t('relearn.app.loop.pastTitle', { date: dayLabel })}</h2>
        <span>{isToday ? dayLabel : t('relearn.app.loop.readonly')}</span>
      </div>
      <div className="rl-lb">{body}</div>
    </aside>
  );
}
