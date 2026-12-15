/**
 * DailyView — ReLearn 앱 (/relearn/today · /relearn/daily/:date)
 *
 * 개편 4단계(추진계획서 v1.7.1 §앱 화면 · §4단계): 첫 화면에서 고르고, 실행하고, 적을 수 있게.
 *   · 앱 헤더(AppHeader) — 날짜 칩·달력 팝오버·실천 배지·계정 메뉴. 루프 닫힘 푸터는 제거(계정은 헤더 메뉴로)
 *   · 왼쪽: Today's Picks(채널별 대표 1개) → Deep Dive(채널 탭 — 트랙 접힌 카드 · 시그널 대표 3 + 한 줄 행 · 프롬프트 · 일본어)
 *   · 오른쪽: Today's Run(TodayLoop) — Run → ReLearn → Run Log 세 단계를 한 번에
 * 담기 상태와 동작은 이 셸 하나가 소유한다 — 픽 띠·Deep Dive·딥링크가 같은 상태를 봐야 중복으로 담기지 않는다.
 *
 * 딥링크(6단계 메일이 쓴다 — 형식 고정):
 *   ?add={track:{cardId}|signal|prompt|jp} — 로그인 상태면 바로 담고 토스트, 비로그인은 sessionStorage에 두었다가
 *     로그인 뒤 이어서 담는다. 이미 담겼으면 두 번 담지 않는다. 처리 후 주소에서 add만 지운다(utm은 남긴다).
 *   ?level=senior — 트랙 수준을 Senior–Lead로 열고 기억값(rl.track)에도 반영
 *   #deep — 데이터가 로드된 뒤 Deep Dive 구역으로 스크롤
 * 주소 정리는 history.replaceState로 한다 — 라우터 navigate는 페이지뷰를 한 번 더 보내 GA 집계를 흐린다.
 * 날짜 없음 = 오늘(KST). 오늘 날짜의 /relearn/daily/:date 는 /relearn/today 로 수렴(3단계).
 */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, Navigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../contexts/LanguageContext';
import useSEO from '../hooks/useSEO';
import { PAGE_META } from '../data/seoMeta.mjs';
import usePaceNoteData from '../hooks/usePaceNoteData';
import { trackRelearn } from '../components/relearn/funnel';
import { readPref, writePref, PREF_CHANNEL, PREF_TRACK } from '../components/relearn/prefs';
import {
  DEEP_LINK_RE, buildPicks, taskTitleFor, trackBaseId, formatDay,
  readPending, writePending, clearPending,
} from '../components/relearn/picks';
import AppHeader from '../components/relearn/AppHeader';
import DiaryHead from '../components/relearn/DiaryHead';
import TodayPicks from '../components/relearn/TodayPicks';
import TodayLoop from '../components/relearn/TodayLoop';
import AddButton from '../components/relearn/AddButton';
import SignalSection from '../components/daily/SignalSection';
import PromptSection from '../components/daily/PromptSection';
import JapaneseSection from '../components/daily/JapaneseSection';
import TrackSignalFeed from '../components/daily/TrackSignalFeed';
import './ReLearn.css';
import './ReLearnDaily.css';
import '../components/relearn/ReLearnApp.css';
import '../components/relearn/ReLearnDiary.css';
import Icon from '../components/common/Icon';

const todayKST = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const tt = (v) => (typeof v === 'object' && v ? (v.ko || v.en || v.ja || '') : v);

const ZONE_ICONS = { track: 'satellite', signal: 'news', prompt: 'prompt', jp: 'globe' };
const ZONE_ORDER = ['track', 'signal', 'prompt', 'jp'];
const LEVELS = ['junior', 'senior'];
const SIGNAL_LIMIT = 10; // 시그널 첫 노출 상한 — 계획서 v1.7.1 §앱 화면 E

/** 첫 렌더 전에 주소의 딥링크 파라미터를 읽는다(리렌더마다 다시 읽지 않게 모듈 밖 함수) */
function readUrlParams() {
  if (typeof window === 'undefined') return { add: null, level: null };
  const q = new URLSearchParams(window.location.search);
  const add = q.get('add');
  const level = q.get('level');
  return { add: add && DEEP_LINK_RE.test(add) ? add : (add ? '' : null), level: LEVELS.includes(level) ? level : null };
}

/** add·level만 지우고 나머지(utm 등)와 해시는 남긴다 */
function stripParams(keys) {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    keys.forEach(k => { if (url.searchParams.has(k)) { url.searchParams.delete(k); changed = true; } });
    if (changed) window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch { /* 주소 정리 실패는 기능에 영향 없음 */ }
}

export default function DailyView() {
  const { date: dateParam } = useParams();
  const todayStr = todayKST();
  const isToday = !dateParam;
  const validParam = isToday || /^\d{4}-\d{2}-\d{2}$/.test(dateParam);
  const redirectToday = !isToday && dateParam === todayStr;
  const date = isToday ? todayStr : dateParam;
  const active = validParam && !redirectToday;

  const { user, token, loginWithGoogle, logout } = useAuth();
  const { t, locale } = useTranslation();
  const { data, loading: paceLoading, toggleTask, acceptTask, saveDiary, addTask, addOrbit, excludeTask, restoreTask } = usePaceNoteData();

  useSEO(isToday ? {
    title: PAGE_META['/relearn/today'].pageTitle,
    description: PAGE_META['/relearn/today'].description,
    keywords: PAGE_META['/relearn/today'].keywords,
    ogImage: PAGE_META['/relearn/today'].ogImage,
    ogUrl: 'https://www.prisincera.com/relearn/today',
    noindex: true, // 매일 바뀌는 중복 지면 — 색인은 랜딩(/relearn)과 날짜 아카이브가 맡는다
  } : {
    title: `${date} Daily Digest — ReLearn`,
    description: `${date} 데일리 다이제스트 아카이브 — IT 시그널·테크 트랙·AI 프롬프트·비즈니스 일본어 전체 기록.`, // i18n-ok — SSR 메타 로케일화는 i18n SSR 계획 Phase A 소관
    keywords: 'PriSincera, ReLearn, 데일리 다이제스트, 아카이브', // i18n-ok — 상동
    ogUrl: `https://www.prisincera.com/relearn/daily/${date}`,
  });

  // ── 딥링크 파라미터 (첫 렌더에서 한 번) ──
  const urlParams = useRef(null);
  if (urlParams.current === null) urlParams.current = readUrlParams();

  // ── 콘텐츠 ──
  const [daily, setDaily] = useState(null);
  const [dailyError, setDailyError] = useState(null);
  const [dates, setDates] = useState(null);
  const [juniorFeed, setJuniorFeed] = useState(null);   // { date, level, feed } — 픽 띠·딥링크·Deep Dive 공용
  const [activeCh, setActiveCh] = useState(() => (urlParams.current.level ? 'track' : readPref(PREF_CHANNEL, ZONE_ORDER, 'track')));
  const [level, setLevelState] = useState(() => {
    const lv = urlParams.current.level;
    if (lv) { writePref(PREF_TRACK, lv); return lv; }  // 메일의 "Senior–Lead 버전 보기"
    return readPref(PREF_TRACK, LEVELS, 'junior');
  });
  const setLevel = (k) => { setLevelState(k); writePref(PREF_TRACK, k); };
  const [trackCount, setTrackCount] = useState(0);

  // ── 계정 ──
  const [profile, setProfile] = useState(null);
  const [subState, setSubState] = useState('unknown');

  // ── 담기 ──
  const [busy, setBusy] = useState({});            // key → 'adding' | 'error'
  const [hintKey, setHintKey] = useState(null);    // 비로그인 담기 시도 → 그 버튼 아래 로그인 안내
  const [toast, setToast] = useState(null);        // { text, login? }
  const toastTimer = useRef(null);
  const showToast = useCallback((text, opts = {}) => {
    setToast({ text, ...opts });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), opts.login ? 9000 : 3600);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => document.body.classList.remove('hero-ready');
  }, []);

  // 그 날짜의 글로벌 콘텐츠 (공개)
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setDaily(null); setDailyError(null);
    fetch(`/api/daily/${date}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(
        r.status === 404
          ? (isToday ? t('relearn.status.todayPreparing') : t('relearn.status.noDigest'))
          : t('relearn.status.fetchFail', { status: r.status })))))
      .then(d => { if (!cancelled) setDaily(d); })
      .catch(e => { if (!cancelled) setDailyError(e.message); });
    return () => { cancelled = true; };
  }, [date, active, isToday]);

  // 트랙 주니어-미드 피드 — 픽 띠(트랙 대표)와 ?add=track: 이 같이 쓴다
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setJuniorFeed(null);
    fetch(`/api/daily/${date}/track/junior`)
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
      .then(feed => { if (!cancelled) setJuniorFeed({ date, level: 'junior', feed }); });
    return () => { cancelled = true; };
  }, [date, active]);

  // 아카이브 날짜 인덱스 (날짜 칩 이전/다음 · 달력)
  useEffect(() => {
    let cancelled = false;
    fetch('/api/daily/index')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!cancelled) setDates(d?.dates || []); })
      .catch(() => { if (!cancelled) setDates([]); });
    return () => { cancelled = true; };
  }, []);

  // 성장 프로파일 — 헤더 실천 배지 · Run Log · 개인화 렌즈
  useEffect(() => {
    if (!user) { setProfile(null); return; }
    let cancelled = false;
    const doFetch = (tok) => fetch('/api/pacenote/profile', { headers: { Authorization: `Bearer ${tok}` } });
    (async () => {
      try {
        let res = await doFetch(token);
        if (res.status === 401) { const fresh = await user.getIdToken(true); res = await doFetch(fresh); }
        if (!res.ok) return;
        const d = await res.json();
        if (!cancelled) setProfile(d);
      } catch { /* 무시 */ }
    })();
    return () => { cancelled = true; };
  }, [user, token]);
  const affinity = profile?.domainAffinity || null;

  // 메일 구독 상태 — 계정 메뉴
  useEffect(() => {
    if (!user?.email) { setSubState('unknown'); return; }
    let cancelled = false;
    user.getIdToken()
      .then(idToken => fetch('/api/subscribe/check', { headers: { Authorization: `Bearer ${idToken}` } }))
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!cancelled && d) setSubState(d.subscribed ? 'subscribed' : 'unsubscribed'); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [user]);

  const handleUnsubscribe = async () => {
    if (!user?.email || subState === 'loading') return;
    setSubState('loading');
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/unsubscribe', { method: 'POST', headers: { Authorization: `Bearer ${idToken}` } });
      setSubState(res.ok ? 'unsubscribed' : 'error');
    } catch { setSubState('error'); }
  };
  const handleSubscribe = async () => {
    if (!user?.email || subState === 'loading') return;
    setSubState('loading');
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/subscribe', { method: 'POST', headers: { Authorization: `Bearer ${idToken}` } });
      const d = await res.json();
      if (res.ok) trackRelearn('relearn_subscribe', { source: 'app_menu' });
      setSubState(res.ok ? (d.code === 'already_subscribed' ? 'subscribed' : 'done') : 'error');
    } catch { setSubState('error'); }
  };

  const onLogin = useCallback((source, pendingKey) => {
    if (pendingKey) writePending(pendingKey); // 로그인 뒤 이 항목을 이어서 담는다
    trackRelearn('relearn_login_cta', { source });
    loginWithGoogle().catch(() => { /* 팝업 닫힘 — 그대로 둔다 */ });
  }, [loginWithGoogle]);

  // ── 오늘의 할 일 파생값 ──
  const pace = data?.current?.currentPace || [];
  const paceTitles = useMemo(() => new Set(pace.map(x => tt(x.title))), [pace]);
  const orbitBase = useMemo(() => new Set(pace.map(x => x.id).filter(id => typeof id === 'string' && id.startsWith('orbit-')).map(id => id.replace(/-\d+$/, ''))), [pace]);
  const doneDates = useMemo(() => {
    const s = new Set((data?.timeline || []).filter(e => e.kind === 'day' && (e.tasks || []).length > 0).map(e => e.date));
    if (pace.some(x => x.completed && !x.excluded)) s.add(todayStr);
    return s;
  }, [data, pace, todayStr]);

  const picks = useMemo(
    () => (daily ? buildPicks(daily, juniorFeed?.date === date ? juniorFeed.feed : null, isToday ? affinity : null) : []),
    [daily, juniorFeed, date, affinity, isToday]
  );

  const findCard = useCallback(async (id) => {
    const inJunior = juniorFeed?.feed?.cards?.find(c => c.id === id);
    if (inJunior) return inJunior;
    try {
      const r = await fetch(`/api/daily/${date}/track/senior`);
      if (!r.ok) return null;
      const feed = await r.json();
      return (feed.cards || []).find(c => c.id === id) || null;
    } catch { return null; }
  }, [juniorFeed, date]);

  const channelOf = (key) => (key.startsWith('track:') ? 'track' : key.startsWith('sig:') ? 'signal' : key);

  /** 담기 하나 — 상태: added | already | notfound | error. card/article을 주면 조회를 건너뛴다 */
  const addByKey = useCallback(async (key, source, { card, article } = {}) => {
    if (key.startsWith('track:')) {
      const c = card || await findCard(key.slice(6));
      if (!c?.action_challenge) return { status: 'notfound' };
      if (orbitBase.has(trackBaseId(c))) return { status: 'already' };
      const r = await addOrbit(c.action_challenge, c.domain);
      if (r?.duplicate) return { status: 'already' };
      return { status: 'added', n: (c.action_challenge.tasks || []).length };
    }
    const title = taskTitleFor(key, daily, t, article);
    if (!title) return { status: 'notfound' };
    if (paceTitles.has(title)) return { status: 'already' };
    await addTask(title);
    return { status: 'added', n: 1 };
  }, [findCard, orbitBase, addOrbit, daily, t, paceTitles, addTask]);

  const runAdd = useCallback(async (key, source, extra) => {
    setBusy(b => ({ ...b, [key]: 'adding' }));
    try {
      const r = await addByKey(key, source, extra);
      setBusy(b => { const n = { ...b }; delete n[key]; return n; });
      if (r.status === 'added') {
        const channel = channelOf(key);
        trackRelearn('relearn_pick_add', { channel, source });
        trackRelearn('relearn_orbit_add', { source: channel }); // 퍼널 연속성(learn_view → orbit_add → …)
        showToast(r.n > 1 ? t('relearn.app.toast.addedN', { n: r.n }) : t('relearn.app.toast.added'));
      } else if (r.status === 'already') {
        showToast(t('relearn.app.toast.already'));
      } else {
        showToast(t('relearn.app.toast.notFound'));
      }
      return r.status;
    } catch (e) {
      console.error('[ReLearn] 담기 실패:', e);
      setBusy(b => ({ ...b, [key]: 'error' }));
      showToast(t('relearn.app.toast.fail'));
      return 'error';
    }
  }, [addByKey, showToast, t]);

  // 버튼 클릭 — 비로그인은 그 자리에 로그인 안내(다시 누르면 닫힘)
  const onAdd = useCallback((key, source, article) => {
    if (!user) { setHintKey(h => (h === key ? null : key)); return; }
    if (busy[key] === 'adding') return;
    const card = key.startsWith('track:') ? (picks.find(p => p.key === key)?.card) : undefined;
    runAdd(key, source, { card, article });
  }, [user, busy, picks, runAdd]);
  const onAddCard = useCallback((card) => {
    const key = `track:${card.id}`;
    if (!user) { setHintKey(h => (h === key ? null : key)); return; }
    if (busy[key] === 'adding') return;
    runAdd(key, 'deep', { card });
  }, [user, busy, runAdd]);
  const hintLogin = useCallback(() => onLogin(`add_hint_${hintKey ? channelOf(hintKey) : 'pick'}`, hintKey), [onLogin, hintKey]);

  useEffect(() => {
    if (!hintKey) return;
    const onKey = (e) => { if (e.key === 'Escape') setHintKey(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hintKey]);
  useEffect(() => { if (user) setHintKey(null); }, [user]);

  // 버튼 상태
  const stateOf = (key, isAdded) => busy[key] || (user && isAdded ? 'added' : 'idle');
  const pickState = (p) => stateOf(p.key, p.ch === 'track' ? orbitBase.has(trackBaseId(p.card)) : paceTitles.has(taskTitleFor(p.key, daily, t)));
  const cardState = (card) => stateOf(`track:${card.id}`, orbitBase.has(trackBaseId(card)));
  const itemState = (key, article) => stateOf(key, paceTitles.has(taskTitleFor(key, daily, t, article)));

  // ── ?add= 딥링크 · ?level= · 로그인 뒤 이어 담기 ──
  useEffect(() => {
    const { add, level: lv } = urlParams.current;
    if (add === null && !lv) return;
    if (add && isToday) {
      writePending(add);                                // 새로고침해도 한 번만 — 처리 후 지운다
      if (!user) showToast(t('relearn.app.toast.pending'), { login: true, pendingKey: add });
    }
    stripParams(['add', 'level']);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pendingRunning = useRef(false);
  useEffect(() => {
    if (!user || !isToday || pendingRunning.current) return;
    const key = readPending();
    if (!key) return;
    const needsFeed = key.startsWith('track:');
    if (!daily || paceLoading || !data || (needsFeed && juniorFeed?.date !== date)) return; // 데이터가 다 온 뒤에
    pendingRunning.current = true;
    clearPending();
    runAdd(key, 'deeplink').finally(() => { pendingRunning.current = false; });
  }, [user, isToday, daily, paceLoading, data, juniorFeed, date, runAdd]);

  // ── #deep — 데이터가 로드된 뒤 Deep Dive로 ──
  const deepScrolled = useRef(false);
  useEffect(() => {
    if (deepScrolled.current || !daily || typeof window === 'undefined' || window.location.hash !== '#deep') return;
    deepScrolled.current = true;
    requestAnimationFrame(() => document.getElementById('deep')?.scrollIntoView({ block: 'start' }));
  }, [daily]);

  // ── 채널 탭 ──
  const study = daily?.study;
  const zoneKeys = daily ? ['track', ...(daily.signal ? ['signal'] : []), ...(study?.prompt_snippet ? ['prompt'] : []), ...(study?.sentence_jp ? ['jp'] : [])] : [];
  const curCh = zoneKeys.includes(activeCh) ? activeCh : (zoneKeys[0] || 'track');
  const counts = {
    track: trackCount,
    signal: Math.min(SIGNAL_LIMIT, daily?.signal?.articles?.length || 0),
    prompt: 1, jp: 1,
  };
  const selectCh = useCallback((k) => {
    setActiveCh(k);
    writePref(PREF_CHANNEL, k);
    trackRelearn('relearn_channel_select', { channel: k });
  }, []);
  const openCh = (k) => {
    selectCh(k);
    requestAnimationFrame(() => document.getElementById('deep')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const onTabKey = (e) => {
    const i = zoneKeys.indexOf(curCh);
    const n = zoneKeys.length;
    const next = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (next === undefined || n === 0) return;
    e.preventDefault();
    const k = zoneKeys[next];
    selectCh(k);
    document.getElementById(`rl-tab-${k}`)?.focus();
  };

  // ── GA4 퍼널 ──
  useEffect(() => { if (isToday) trackRelearn('relearn_learn_view'); }, [isToday]);
  const doneCount = pace.filter(x => x.completed && !x.excluded).length;
  const handleToggle = async (taskId) => {
    const before = doneCount;
    const r = await toggleTask(taskId);
    trackRelearn('relearn_complete_toggle');
    const after = (r?.currentPace || []).filter(x => x.completed && !x.excluded).length;
    if (before === 0 && after > 0 && !(data?.current?.statement || '').trim()) showToast(t('relearn.app.toast.first'));
    return r;
  };
  const handleExclude = async (taskId) => { const r = await excludeTask(taskId); trackRelearn('relearn_orbit_exclude'); return r; };
  const handleRestore = async (taskId) => { const r = await restoreTask(taskId); trackRelearn('relearn_orbit_restore'); return r; };
  const handleAccept = async (taskId) => { const r = await acceptTask(taskId); trackRelearn('relearn_orbit_add', { source: 'recommend' }); return r; };
  const handleAddCustom = async (title) => { const r = await addTask(title); trackRelearn('relearn_orbit_add', { source: 'custom' }); return r; };
  const handleReflectSave = async (text) => { const r = await saveDiary(text); trackRelearn('relearn_reflect_save'); return r; };

  if (!active) return <Navigate to="/relearn/today" replace />;

  const solo = !isToday && !user; // 지난 날짜 + 비로그인 = 패널 없이 콘텐츠만
  const channelAdd = (ch) => (isToday ? (
    <AddButton
      state={pickState({ ch, key: ch })}
      label={t('relearn.app.btn.add')}
      onClick={() => onAdd(ch, 'deep')}
      hint={!user && hintKey === ch}
      onLogin={hintLogin}
    />
  ) : null);
  const picksLoading = !daily && !dailyError;

  return (
    <div className={`rl-page rl-app${isToday ? '' : ' rl-past'}`}>
      <AppHeader
        date={date} isToday={isToday} todayStr={todayStr} dates={dates} doneDates={doneDates}
        user={user} onLogin={onLogin} onLogout={logout} monthDays={profile?.practice?.monthDays || 0}
        subState={subState} onSubscribe={handleSubscribe} onUnsubscribe={handleUnsubscribe}
      />
      {isToday && <h1 className="u-sr-only">{t('relearn.today.title')}</h1>}

      {/* 펼친 훈련 다이어리(WL:YYMHjsPSwESEq2VJUdlA) — 표지·제본·리본은 그림, 내용과 동작은 그대로 */}
      <div className="dy-cover">
      <div className={`rl-split dy-spread${solo ? ' solo' : ''}`}>
        {isToday
          ? <span className="dy-ribbon" aria-hidden="true" />
          : <Link className="dy-totoday haptic-trigger" to="/relearn/today">{t('relearn.app.toToday')}</Link>}
        {!solo && <span className="dy-stitch" aria-hidden="true" />}
        <div className="rl-split-main dy-page">
          {!isToday && <h1 className="rl-past-title">{t('relearn.app.pastTitle', { date: formatDay(date, locale) })}</h1>}
          <DiaryHead date={date} locale={locale} />
          {dailyError && <p className="rl-status">{dailyError}</p>}
          {!dailyError && (
            <TodayPicks
              picks={picks} isToday={isToday} loading={picksLoading} user={user}
              addState={pickState} onAdd={(key, src) => onAdd(key, src)} onOpen={openCh}
              hintKey={hintKey} onLogin={hintLogin}
            />
          )}

          {daily && (
            <section className="rl-deep" id="deep" aria-labelledby="rlDeepTitle">
              <div className="rl-ptitle">
                <h2 id="rlDeepTitle">{t('relearn.app.deepTitle')}</h2>
                <span>{t('relearn.app.deepSub')}</span>
              </div>
              <div className="rl-tabs" role="tablist" aria-label={t('relearn.app.tabsAria')} onKeyDown={onTabKey}>
                {zoneKeys.map(z => (
                  <button
                    key={z} type="button" id={`rl-tab-${z}`} role="tab"
                    aria-selected={curCh === z} aria-controls="rl-ch-panel" tabIndex={curCh === z ? 0 : -1}
                    className="rl-tab haptic-trigger" onClick={() => selectCh(z)}
                  >
                    <Icon name={ZONE_ICONS[z]} />
                    <span className="rl-tab-long">{t(`relearn.app.channel.${z}`)}</span>
                    <span className="rl-tab-short">{t(`relearn.app.channelShort.${z}`)}</span>
                    {counts[z] > 0 && <span className="rl-tab-n">{counts[z]}</span>}
                  </button>
                ))}
              </div>
              <div className="rl-ch-sec" id="rl-ch-panel" role="tabpanel" aria-labelledby={`rl-tab-${curCh}`}>
                {curCh === 'track' && (
                  <TrackSignalFeed
                    date={date} level={level} onLevel={setLevel} prefetched={juniorFeed}
                    affinity={isToday ? affinity : null} isToday={isToday} user={user}
                    cardState={cardState} onAddCard={onAddCard} hintKey={hintKey} onLogin={hintLogin}
                    onCount={setTrackCount}
                  />
                )}
                {curCh === 'signal' && daily.signal && (
                  <SignalSection key={date} signal={daily.signal} limit={SIGNAL_LIMIT}
                    isToday={isToday} user={user} itemState={itemState} onAdd={onAdd} hintKey={hintKey} onLogin={hintLogin} />
                )}
                {curCh === 'prompt' && study?.prompt_snippet && <PromptSection study={study} compact headerAction={channelAdd('prompt')} />}
                {curCh === 'jp' && study?.sentence_jp && <JapaneseSection study={study} compact headerAction={channelAdd('jp')} />}
              </div>
            </section>
          )}
        </div>

        {!solo && (
          <div className="rl-split-side dy-page is-right">
            <TodayLoop
              isToday={isToday} date={date} todayStr={todayStr}
              user={user} token={token} onLogin={onLogin} paceLoading={paceLoading}
              current={data?.current} timeline={data?.timeline}
              profile={profile} affinity={affinity} doneDates={doneDates}
              onToggle={handleToggle} onAccept={handleAccept} onAddCustom={handleAddCustom}
              onExclude={handleExclude} onRestore={handleRestore} onReflectSave={handleReflectSave}
            />
          </div>
        )}
      </div>
      </div>

      {toast && (
        <div className="rl-toast" role="status" aria-live="polite">
          <span>{toast.text}</span>
          {toast.login && !user && (
            <button type="button" className="rl-abtn is-gold haptic-trigger" onClick={() => { setToast(null); onLogin('deeplink_toast', toast.pendingKey); }}>
              {t('relearn.loginHint.cta')}
            </button>
          )}
          <button type="button" className="rl-textbtn haptic-trigger" onClick={() => setToast(null)} aria-label={t('relearn.app.toast.close')}>
            <Icon name="close" />
          </button>
        </div>
      )}
    </div>
  );
}
