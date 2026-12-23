/**
 * DailyView — 다이어리 앱 (/thinkers-diary/today · /thinkers-diary/daily/:date) · 다이어리 4판(WL:XnnsfVhm5demZxzhlzXM)
 *
 * 펼친 책 한 장: 머리 줄(두 면에 걸친 한 행 — 날짜 · 요일 행), 읽는 면(인덱스 탭 + 패널 4개), 쓰는 면(할 일 · 오늘 기록).
 * DOM·Tab 순서는 날짜, 요일 행, 탭, 패널, 쓰는 면 차례(인계 v4b 2장, 1440·1024·390 공통).
 * 담기 상태와 동작은 이 셸 하나가 소유한다 — 패널·딥링크가 같은 상태를 봐야 중복으로 담기지 않는다.
 * 트랙 피드는 **고른 수준 하나**만 받는다. 추천·목록·딥링크가 같은 피드를 본다(인계 11장 결함 2건).
 *
 * 딥링크(메일이 쓴다 — 형식 고정):
 *   ?add={track:{cardId}|signal|prompt|jp} — 로그인 상태면 바로 담고 알림, 비로그인은 sessionStorage에 두었다가
 *     로그인 뒤 이어서 담는다. 이미 담겼으면 두 번 담지 않는다. 처리 후 주소에서 add만 지운다(utm은 남긴다).
 *   ?level=senior — 트랙 수준을 Senior–Lead로 열고 기억값(rl.track)에도 반영
 * 주소 정리는 history.replaceState로 한다 — 라우터 navigate는 페이지뷰를 한 번 더 보내 GA 집계를 흐린다.
 * 날짜 없음 = 오늘(KST). 오늘 날짜의 daily/:date 는 today 로 수렴. 주소 정본은 pipeline/src/lib/diaryPath.mjs.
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
  DEEP_LINK_RE, taskTitleFor, trackChallengeFor, trackBaseId, formatDay,
  readPending, writePending, clearPending,
} from '../components/relearn/picks';
import { DIARY_NAME } from '../data/diaryBrand.mjs';
import DiaryAccount from '../components/relearn/DiaryAccount';
import DiaryHead from '../components/relearn/DiaryHead';
import WeekRow, { ToToday } from '../components/relearn/WeekRow';
import DiaryPanels, { DIARY_TABS } from '../components/relearn/DiaryPanels';
import TodayLoop from '../components/relearn/TodayLoop';
import AddButton from '../components/relearn/AddButton';
import { downloadExport } from '../components/relearn/diaryExport';
import './ReLearn.css';
import './ReLearnDaily.css';
import '../components/relearn/ReLearnApp.css';
import '../components/relearn/ReLearnDiary.css';
import Icon from '../components/common/Icon';
import DiaryBook from '../components/relearn/DiaryBook';
import SectionHero from '../components/common/SectionHero';
import { DIARY_TODAY, diaryDaily } from '../../pipeline/src/lib/diaryPath.mjs';

const isNarrow = () => typeof window !== 'undefined' && !!window.matchMedia && !window.matchMedia('(min-width: 1024px)').matches;

const todayKST = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const tt = (v) => (typeof v === 'object' && v ? (v.ko || v.en || v.ja || '') : v);

const LEVELS = ['junior', 'senior'];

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
  const [heroCta, setHeroCta] = useState(false);   // 히어로 단추가 화면에 보이는가 — 768 이하 하단 바 숨김(WL:Jw8P9SqcQdx1RKs3aAy4)
  const [writeReq, setWriteReq] = useState(0);   // 히어로 "오늘의 한 줄 적기" — 누를 때마다 1 올려 쓰는 칸으로 초점(TodayLoop)
  const validParam = isToday || /^\d{4}-\d{2}-\d{2}$/.test(dateParam);
  const redirectToday = !isToday && dateParam === todayStr;
  const date = isToday ? todayStr : dateParam;
  const active = validParam && !redirectToday;

  const { user, token, loginWithGoogle, logout } = useAuth();
  const { t, locale } = useTranslation();
  const { data, loading: paceLoading, toggleTask, acceptTask, saveDiary, addTask, addOrbit, excludeTask, restoreTask } = usePaceNoteData();

  useSEO(isToday ? {
    title: PAGE_META[DIARY_TODAY].pageTitle,
    description: PAGE_META[DIARY_TODAY].description,
    keywords: PAGE_META[DIARY_TODAY].keywords,
    ogImage: PAGE_META[DIARY_TODAY].ogImage,
    ogUrl: `https://www.prisincera.com${DIARY_TODAY}`,
    noindex: true, // 매일 바뀌는 중복 지면 — 색인은 랜딩(DIARY_BASE)이 맡는다
  } : {
    title: `${date} Daily Digest — ${DIARY_NAME}`,
    description: `${date} 데일리 다이제스트 아카이브 — IT 시그널·테크 트랙·AI 프롬프트·비즈니스 일본어 전체 기록.`, // i18n-ok — SSR 메타 로케일화는 i18n SSR 계획 Phase A 소관
    keywords: `PriSincera, ${DIARY_NAME}, 데일리 다이제스트, 아카이브`, // i18n-ok — 상동
    ogUrl: `https://www.prisincera.com${diaryDaily(date)}`,
    noindex: true, // 날짜별 페이지도 색인하지 않는다 — 사이트맵에서도 뺐다(WL:K5KxHnCD1YJOVJORGXTN). 서버 SSR 과 같은 값
  });

  // ── 딥링크 파라미터 (첫 렌더에서 한 번) ──
  const urlParams = useRef(null);
  if (urlParams.current === null) urlParams.current = readUrlParams();

  // ── 콘텐츠 ──
  const [daily, setDaily] = useState(null);
  const [dailyError, setDailyError] = useState(null);
  const [dates, setDates] = useState(null);
  const [feeds, setFeeds] = useState({});              // `${date}:${level}` 별 feed | null — 받은 수준만(요청은 고른 수준 1회)
  const [activeCh, setActiveCh] = useState(() => (urlParams.current.level ? 'track' : readPref(PREF_CHANNEL, DIARY_TABS, 'track')));
  const [level, setLevelState] = useState(() => {
    const lv = urlParams.current.level;
    if (lv) { writePref(PREF_TRACK, lv); return lv; }  // 메일의 "Senior–Lead 버전 보기"
    return readPref(PREF_TRACK, LEVELS, 'junior');
  });
  const setLevel = (k) => { setLevelState(k); writePref(PREF_TRACK, k); };

  // ── 계정 ──
  const [profile, setProfile] = useState(null);
  const [subState, setSubState] = useState('unknown');

  // ── 담기 ──
  const [busy, setBusy] = useState({});            // key → 'adding' | 'error'
  const [hintKey, setHintKey] = useState(null);    // 비로그인 담기 시도 → 그 버튼 아래 로그인 안내
  const [toast, setToast] = useState(null);        // { text, login? }
  const [live, setLive] = useState('');            // 담기 낭독(polite) — 화면에는 보이지 않는다
  const [pulse, setPulse] = useState(false);       // <1024 하단 바 강조(5장 ③)
  const [weekOff, setWeekOff] = useState(0);       // 요일 줄에서 펼친 주(0 = 보는 날의 주) — 두 자리 "오늘로"가 함께 본다
  useEffect(() => { setWeekOff(0); }, [date]);
  /* 히어로 단추가 화면 안에 있는지 — 단추는 로그인·날짜에 따라 다른 요소라 그때마다 다시 본다 */
  useEffect(() => {
    const el = document.querySelector('.section-hero .rl-hero-cta');
    if (!el || typeof IntersectionObserver === 'undefined') { setHeroCta(false); return undefined; }
    const io = new IntersectionObserver(([e]) => setHeroCta(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [user, isToday]);
  const toastTimer = useRef(null);
  const pulseTimer = useRef(null);
  const showToast = useCallback((text, opts = {}) => {
    setToast({ text, ...opts });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), opts.ms || (opts.login ? 9000 : 3600));
  }, []);
  useEffect(() => () => { [toastTimer, pulseTimer].forEach((r) => r.current && clearTimeout(r.current)); }, []);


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

  // 트랙 피드 — 고른 수준 하나. 이미 받은 날짜·수준은 다시 받지 않는다(패널 4개를 겹쳐 그려도 요청은 그대로)
  const feedKey = `${date}:${level}`;
  useEffect(() => {
    if (!active || feedKey in feeds) return undefined;
    let cancelled = false;
    fetch(`/api/daily/${date}/track/${level}`)
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
      .then(feed => { if (!cancelled) setFeeds(f => ({ ...f, [feedKey]: feed })); });
    return () => { cancelled = true; };
  }, [feedKey, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const trackFeed = feeds[feedKey] || null;
  const trackLoading = !(feedKey in feeds);

  // 아카이브 날짜 인덱스 (요일 행)
  useEffect(() => {
    let cancelled = false;
    fetch('/api/daily/index')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!cancelled) setDates(d?.dates || []); })
      .catch(() => { if (!cancelled) setDates([]); });
    return () => { cancelled = true; };
  }, []);

  // 성장 프로파일 — 개인화 렌즈(관심 분야) · 내보내기 노출 판단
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

  // "메일로 다시 묻지 않기"(B-3) — 성공하면 true. 실패는 false(계정 메뉴가 체크를 되돌린다)
  const handleMailRevisit = async (noMailRevisit) => {
    if (!user) return false;
    try {
      const send = (tok) => fetch('/api/pacenote/decisions/me/mail-revisit', {
        method: 'PATCH', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ noMailRevisit }),
      });
      let res = await send(await user.getIdToken());
      if (res.status === 401) res = await send(await user.getIdToken(true));
      if (!res.ok) return false;
      setProfile((p) => (p ? { ...p, settings: { ...(p.settings || {}), noMailRevisit } } : p));
      return true;
    } catch { return false; }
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

  // 딥링크 카드 찾기 — 받은 피드에서 먼저, 없으면 받지 않은 수준을 한 번 받는다
  const findCard = useCallback(async (id) => {
    for (const lv of LEVELS) {
      const hit = feeds[`${date}:${lv}`]?.cards?.find(c => c.id === id);
      if (hit) return hit;
    }
    for (const lv of LEVELS.filter(l => !(`${date}:${l}` in feeds))) {
      try {
        const r = await fetch(`/api/daily/${date}/track/${lv}`);
        const feed = r.ok ? await r.json() : null;
        setFeeds(f => ({ ...f, [`${date}:${lv}`]: feed }));
        const hit = feed?.cards?.find(c => c.id === id);
        if (hit) return hit;
      } catch { /* 다음 수준 */ }
    }
    return null;
  }, [feeds, date]);

  const channelOf = (key) => (key.startsWith('track:') ? 'track' : key.startsWith('sig:') ? 'signal' : key);

  /** 담기 하나 — 상태: added | already | notfound | error. card/article을 주면 조회를 건너뛴다 */
  const addByKey = useCallback(async (key, source, { card, article } = {}) => {
    if (key.startsWith('track:')) {
      const c = card || await findCard(key.slice(6));
      if (!c?.action_challenge) return { status: 'notfound' };
      if (orbitBase.has(trackBaseId(c))) return { status: 'already' };
      const r = await addOrbit(trackChallengeFor(c.action_challenge, t), c.domain);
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
        // 담기 반응(인계 5장): 낭독은 늘, 보이는 알림은 <1024만 2초 + 하단 바 강조. ≥1024는 새 줄 바탕(OrbitSection)
        const msg = r.n > 1 ? t('relearn.app.toast.addedN', { n: r.n }) : t('relearn.app.toast.added');
        setLive(''); requestAnimationFrame(() => setLive(msg));
        if (isNarrow()) {
          showToast(msg, { ms: 2000 });
          setPulse(true);
          if (pulseTimer.current) clearTimeout(pulseTimer.current);
          pulseTimer.current = setTimeout(() => setPulse(false), 800);
        }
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
  const onAdd = useCallback((key, source, extra) => {
    if (!user) { setHintKey(h => (h === key ? null : key)); return; }
    if (busy[key] === 'adding') return;
    runAdd(key, source, extra);
  }, [user, busy, runAdd]);
  const hintLogin = useCallback(() => onLogin(`add_hint_${hintKey ? channelOf(hintKey) : 'pick'}`, hintKey), [onLogin, hintKey]);

  useEffect(() => {
    if (!hintKey) return;
    const onKey = (e) => { if (e.key === 'Escape') setHintKey(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hintKey]);
  useEffect(() => { if (user) setHintKey(null); }, [user]);

  // 버튼 상태 — 트랙은 실습 묶음 id, 나머지는 할 일 제목으로 담김을 판정
  const stateOf = (key, isAdded) => busy[key] || (user && isAdded ? 'added' : 'idle');
  const addedOf = (key, { card, article } = {}) => (key.startsWith('track:')
    ? orbitBase.has(trackBaseId(card))
    : paceTitles.has(taskTitleFor(key, daily, t, article)));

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
    if (!daily || paceLoading || !data || trackLoading) return; // 데이터가 다 온 뒤에
    pendingRunning.current = true;
    clearPending();
    runAdd(key, 'deeplink').finally(() => { pendingRunning.current = false; });
  }, [user, isToday, daily, paceLoading, data, trackLoading, runAdd]);

  // ── 인덱스 탭 ──
  const study = daily?.study;
  const chs = daily ? ['track', ...(daily.signal ? ['signal'] : []), ...(study?.prompt_snippet ? ['prompt'] : []), ...(study?.sentence_jp ? ['jp'] : [])] : [];
  const curCh = chs.includes(activeCh) ? activeCh : (chs[0] || 'track');
  const selectCh = useCallback((k) => {
    setActiveCh(k);
    writePref(PREF_CHANNEL, k);
    trackRelearn('relearn_channel_select', { channel: k });
  }, []);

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

  // 내 기록이 하나도 없으면 계정 메뉴의 내보내기 줄을 숨긴다(빈 파일 방지, addendum 2장)
  const hasRecords = !!(profile?.completion?.picked) || (profile?.recentReflections || []).length > 0
    || (data?.timeline || []).length > 0 || doneCount > 0 || !!(data?.current?.statement || '').trim();
  // 내보내기(B-3): 결정 사본을 그때 받아 함께 싣는다(/export — 위기 기록도 원문, PD 12/17). 플래그와 상관없이 열려 있다. 못 받으면 결정 없이 내보낸다
  const onExport = async () => {
    let decisions = null;
    try {
      const res = await fetch('/api/pacenote/decisions/export', { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      if (res.ok) decisions = (await res.json()).items || null;
    } catch { /* 결정 없이 */ }
    downloadExport({ t, date: todayStr, current: data?.current, timeline: data?.timeline, decisions });
  };

  if (!active) return <Navigate to={DIARY_TODAY} replace />;

  /* 지난 날짜 + 비로그인 = 쓰는 칸만 없다. ≥1024 에서도 펼친 두 면·제본·요일 칸은 그대로 그리고 오른쪽 면은 빈 종이로 둔다
     (solo 구조안 v1 C안, PD 12/17 — 옛 "읽는 면만 한 장"을 대신함: 격자가 한 칸이 되며 요일 칸이 표지 위로 밀려났다) */
  const solo = !isToday && !user;
  const addFor = (key, title, extra = {}) => (isToday ? (
    <AddButton
      state={stateOf(key, addedOf(key, extra))}
      ariaLabel={t('relearn.dy.addAria', { title })}
      onClick={() => onAdd(key, 'deep', extra)}
      hint={!user && hintKey === key}
      onLogin={hintLogin}
    />
  ) : null);

  // 설정(계정) 단추 — 앱 머리 줄을 대신해 책 안에 둔다(구조안 v2 3장). ≥1024 탭 열 맨 아래 · <1024 날짜 줄 오른쪽 끝
  const acct = (place) => (
    <DiaryAccount
      place={place} date={date} user={user} onLogout={logout}
      onExport={onExport} canExport={hasRecords}
      subState={subState} onSubscribe={handleSubscribe} onUnsubscribe={handleUnsubscribe}
      decisionsOn={!!profile?.features?.decisions} noMailRevisit={profile?.settings?.noMailRevisit === true}
      onMailRevisit={handleMailRevisit}
    />
  );

  return (
    <div className={`rl-page rl-app${isToday ? '' : ' rl-past'}`}>
      {/* 공통 히어로 look dy — 소개·오늘·지난 날짜 세 화면이 같은 히어로(WL:RYbvqpz8UrUCXFWkn3Dy, 디자이너 dy4 2판 6장 · 오너 12/18 "제안대로 진행").
          h1 은 히어로 제목, 날짜는 책 날짜 줄(DiaryHead)이 h2. 로그인 단추는 비로그인일 때만(source today_hero·past_hero) */}
      <SectionHero look="dy" title={DIARY_NAME} copy={t('relearn.hero.tagline')}>
        {!user ? (
          <button key="cta" className="rl-hero-cta haptic-trigger" onClick={() => onLogin(isToday ? 'today_hero' : 'past_hero')}>
            {t('relearn.hero.loginCta')}
          </button>
        ) : isToday ? (
          // 로그인 상태 — 같은 자리의 cyan 주 단추(WL:81mELE9cVgzvJAT7tefd). 오늘은 같은 화면의 쓰는 칸으로 초점만 옮긴다(저장·전송 없음)
          <button key="cta" type="button" className="rl-hero-cta is-cyan haptic-trigger" onClick={() => { trackRelearn('relearn_hero_write', { from: 'today' }); setWriteReq((n) => n + 1); }}>
            {t('relearn.hero.writeCta')}
          </button>
        ) : (
          // 지난 날짜는 오늘로
          <Link key="cta" className="rl-hero-cta is-cyan haptic-trigger" to={DIARY_TODAY} onClick={() => trackRelearn('relearn_hero_write', { from: 'past' })}>
            {t('relearn.hero.writeCta')}
          </Link>
        )}
      </SectionHero>

      {/* 펼친 다이어리 한 장(다이어리 4판) — 표지·제본·리본·종이는 그림(aria-hidden), 내용은 그 위 격자 칸.
          책 껍데기(DiaryBook) — 표지 판이 머리 줄(책 이름·문구·메뉴 "소개 · 오늘")까지 올라온다(책 안 v2, WL:LoRs2aBcftha3qfIxDhY) */}
      <DiaryBook current="today" pageKey={`day:${date}`} name={false}>
          <div className="dy-spread">
            <span className="dy-paper is-left" aria-hidden="true" />
            <span className="dy-paper is-right" aria-hidden="true" />
            <span className="dy-stitch" aria-hidden="true" />
            {isToday && <span className="dy-ribbon" aria-hidden="true" />}

            <div className="dy-cell dy-c-date"><DiaryHead date={date} locale={locale} label={isToday ? formatDay(date, locale) : t('relearn.app.pastTitle', { date: formatDay(date, locale) })} /><ToToday place="m" date={date} todayStr={todayStr} offset={weekOff} onOffset={setWeekOff} />{acct('m')}</div>
            <div className="dy-cell dy-c-week">
              <WeekRow date={date} todayStr={todayStr} dates={dates} doneDates={user ? doneDates : null} offset={weekOff} onOffset={setWeekOff} />
            </div>
            <div className="dy-cell dy-c-read">
              {dailyError && <p className="dy-status">{dailyError}</p>}
              {!daily && !dailyError && <p className="dy-status">{t('relearn.status.loading')}</p>}
              {daily ? (
                <DiaryPanels
                  daily={daily} trackFeed={trackFeed} trackLoading={trackLoading}
                  level={level} onLevel={setLevel} affinity={affinity} isToday={isToday} user={user}
                  curCh={curCh} onSelect={selectCh} addFor={addFor} chs={chs} tabFoot={acct('pc')}
                />
              ) : <div className="dy-tabcol">{acct('pc')}</div>}
            </div>
            {!solo && (
              <div className="dy-cell dy-c-write">
                <TodayLoop
                  isToday={isToday} date={date}
                  user={user} token={token} onLogin={onLogin} paceLoading={paceLoading}
                  current={data?.current} timeline={data?.timeline} affinity={affinity} pulse={pulse}
                  decisionsOn={!!profile?.features?.decisions}
                  onToggle={handleToggle} onAccept={handleAccept} onAddCustom={handleAddCustom}
                  onExclude={handleExclude} onRestore={handleRestore} onReflectSave={handleReflectSave}
                  writeReq={writeReq} heroCta={heroCta}
                />
              </div>
            )}
          </div>
      </DiaryBook>

      <div className="u-sr-only" role="status" aria-live="polite">{live}</div>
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
