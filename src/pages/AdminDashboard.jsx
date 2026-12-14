import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import './AdminDashboard.css';
import Icon, { IconOrGlyph } from '../components/common/Icon';
import { markInternal } from '../lib/internalTraffic';
/* Planner's View 메타는 API가 아니라 번들 정본을 직접 읽는다 — 공개 지면과 같은 소스다. */
import plannersViewMeta from '../data/plannersViewMeta.json';
import { canViewOpmodel } from '../data/opmodelAccess.mjs';
import ViewsTrend from '../components/admin/ViewsTrend';
// 「ReLearn이 쓰이고 있나」 — 구 '최근 데일리 발송 추이' 자리(2026-12-08)
import RelearnActivity from '../components/admin/RelearnActivity';

// 서비스 문서 허브 — docs 전체를 번들하므로 별도 청크로 lazy 로드
const ServiceDocs = lazy(() => import('../components/admin/ServiceDocs'));
// 작업 일지 — 월간 캘린더(시안 v2). 데이터는 /admin/api/worklog
const WorkLog = lazy(() => import('../components/admin/WorkLog'));
// 대시보드 맨 위 「작업 현황」 — 데이터는 /worklog/summary · /opmodel/info (요약만)
import WorkOverview from '../components/admin/WorkOverview';
import { dateLabel, md } from '../components/admin/workOverviewModel.mjs';
import TokenUsage from '../components/admin/TokenUsage';
import { usageRange } from '../components/admin/tokenUsageModel.mjs';
// 운영 체계 — PD 문서(HTML)를 sandbox iframe 으로 열람. 본문은 Firestore 에만, 레포에는 없다
const OpModel = lazy(() => import('../components/admin/OpModel'));
const Reports = lazy(() => import('../components/admin/Reports'));

import { quotaFailState } from '../components/admin/quotaFail.mjs';
import { countWaymarkAccess } from '../components/admin/waymarkAccess.mjs';

const API_BASE = '/admin/api';

/* 마지막 실패 표기(시각·복구 판정)는 src/components/admin/quotaFail.mjs 로 옮겼다(2026-12-08) */

/* LNB 하단 외부 링크. menuGroups 의 items 에 섞으면 안 된다:
   그쪽 항목은 전부 setActiveTab 을 부르는 <button> 이라 새 창으로 열리지 않는다. */
/* Q1 격자 셀의 상태. 클래스와 title 이 **같은 분기를 두 번** 쓰고 있어서, 상태를
   하나 늘리려면 두 곳을 고쳐야 했다 — 이 레포가 반복해 당한 모양이라 표로 만든다.
   'degraded' = 돌긴 했으나 내용이 기본값으로 대체됨(2026-12-01 신설). */
const CELL_STATE = {
  success: { cls: ' is-success', word: '성공' },
  degraded: { cls: ' is-degraded', word: '성능 저하', mark: '!' },
  failed: { cls: ' is-failed', word: '실패', mark: '×' },
  running: { cls: ' is-running', word: '실행 중' },
};
const cellState = (s) => CELL_STATE[s] || { cls: '', word: '미실행' };

const EXTERNAL_TOOLS = [
  { label: 'GA4 방문자 통계', href: 'https://analytics.google.com/analytics/web/' },
  { label: 'Search Console', href: 'https://search.google.com/search-console' },
  { label: 'Firestore 사용량·한도', href: 'https://console.cloud.google.com/firestore/databases/-default-/usage' },
];

const PACENOTE_CATEGORIES = [
  'Mindset',
  'Branding',
  'Deep Work',
  'Networking',
  'Productivity',
  'AI & Future',
  'Vision',
  'Inspiration',
  'Environment',
  'Problem Solving',
  'Learning',
  'Health'
];

/**
 * Firebase Auth — REST API 인증
 */
const FIREBASE_API_KEY = import.meta.env.VITE_FIREBASE_API_KEY || '';

import { initializeApp, getApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, setPersistence, browserSessionPersistence } from 'firebase/auth';

// ─── Admin 전용 별도 Firebase 인스턴스 (세션 분리) ───
const firebaseConfig = {
  apiKey: FIREBASE_API_KEY,
  authDomain: "prisincera.firebaseapp.com",
  projectId: "prisincera",
};
let adminApp;
try {
  adminApp = initializeApp(firebaseConfig, 'adminApp');
} catch (e) {
  // 이미 초기화된 경우
  adminApp = getApp('adminApp');
}
const adminAuth = getAuth(adminApp);
setPersistence(adminAuth, browserSessionPersistence);
const adminGoogleProvider = new GoogleAuthProvider();

// ─── Login Component ─────────────────────────────

function LoginForm({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const result = await signInWithEmailAndPassword(adminAuth, email, password);
      const token = await result.user.getIdToken();
      onLogin(token, result.user.email);
    } catch (err) {
      setError(err.code === 'auth/invalid-login-credentials' || err.code === 'auth/wrong-password'
        ? '이메일 또는 비밀번호가 올바르지 않습니다.'
        : err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await signInWithPopup(adminAuth, adminGoogleProvider);
      const token = await result.user.getIdToken();
      onLogin(token, result.user.email);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login">
      <div className="admin-login-card">
        <div className="admin-login-logo"><Icon name="shield" size={30} /></div>
        <h1>PriSincera Admin</h1>
        <p className="admin-login-sub">관리자 인증이 필요합니다</p>
        <form onSubmit={handleSubmit}>
          <input
            id="admin-email" type="email" placeholder="관리자 이메일"
            value={email} onChange={e => setEmail(e.target.value)} required autoFocus
          />
          <input
            id="admin-password" type="password" placeholder="비밀번호"
            value={password} onChange={e => setPassword(e.target.value)} required
          />
          {error && <div className="admin-error">{error}</div>}
          {/* className 을 두 번 쓰면 뒤가 앞을 덮는다 — btn-primary 가 사문이었다 */}
          <button id="admin-login-btn" type="submit" className="btn-primary adm-mb-12" disabled={loading}>
            {loading ? '인증 중...' : '이메일로 로그인'}
          </button>
          <button type="button" className="adm-btn-google" onClick={handleGoogleLogin} disabled={loading}>
            Google 계정으로 로그인
          </button>
        </form>
      </div>
    </div>
  );
}

// ─── API Helper ──────────────────────────────────

function useAdminApi(token) {
  const fetchApi = useCallback(async (path, options = {}) => {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    if (res.status === 401) throw new Error('AUTH_EXPIRED');
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `API Error: ${res.status}`);
    }
    return res.json();
  }, [token]);
  return fetchApi;
}

// ─── Dashboard Component ─────────────────────────

function Dashboard({ token, adminEmail, onLogout }) {
  const fetchApi = useAdminApi(token);
  const [activeTab, setActiveTab] = useState('overview');
  // 모바일(≤768px)에서 사이드바는 서랍이다 — 열고 닫는 상태(QC-1207-01)
  const [navOpen, setNavOpen] = useState(false);
  const navToggleRef = useRef(null);
  // 열린 서랍은 Esc 로 닫고 포커스를 메뉴 버튼으로 돌려준다(QC-1208-03 — 키보드·보조기기 사용자)
  useEffect(() => {
    if (!navOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setNavOpen(false);
      if (navToggleRef.current) navToggleRef.current.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navOpen]);
  const [waymarkUsers, setWaymarkUsers] = useState([]);
  const [stats, setStats] = useState(null);
  const [subscribers, setSubscribers] = useState([]);
  const [emailLogs, setEmailLogs] = useState([]);
  const [pipeline, setPipeline] = useState(null);
  const [loading, setLoading] = useState(true);
  const [testEmail, setTestEmail] = useState('');
  const [sendStatus, setSendStatus] = useState(null);

  // Role & Profile
  const [role, setRole] = useState('admin');
  const [profile, setProfile] = useState(null);
  const [profileModal, setProfileModal] = useState(false);
  const [profileForm, setProfileForm] = useState({ displayName: '', password: '' });
  const [profileAction, setProfileAction] = useState(null);

  // Admin CRUD
  const [admins, setAdmins] = useState([]);
  const [adminModal, setAdminModal] = useState(null);
  const [adminForm, setAdminForm] = useState({ email: '', password: '', displayName: '', role: 'admin' });
  const [adminAction, setAdminAction] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  // PriStudy & Content
  const [priStudyStats, setPriStudyStats] = useState(null);
  const [dailyContent, setDailyContent] = useState([]);
  const [contentModal, setContentModal] = useState(null);
  // 배움 콘텐츠 서브탭 — track(자동 파이프라인)이 기본, legacy(수동)·pipeline(수집 현황) 병렬
  const [contentSubTab, setContentSubTab] = useState('track'); // 'track' | 'legacy' | 'pipeline'
  const [trackStatus, setTrackStatus] = useState(null);
  const [trackJobStatus, setTrackJobStatus] = useState(null);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackRunning, setTrackRunning] = useState(false);
  const [trackDetail, setTrackDetail] = useState(null); // { date, junior, senior } 모달
  const [trackDetailLoading, setTrackDetailLoading] = useState(false);
  const [contentModalTab, setContentModalTab] = useState('basic');
  const [contentForm, setContentForm] = useState(null);
  const [contentAction, setContentAction] = useState(null);
  const [contentFormLocale, setContentFormLocale] = useState('ko');

  // Pace Note
  const [pacers, setPacers] = useState([]);
  const [paceInsights, setPaceInsights] = useState([]);
  const [pacePool, setPacePool] = useState([]);
  const [paceMeta, setPaceMeta] = useState({});
  const [poolModal, setPoolModal] = useState(null);
  const [poolForm, setPoolForm] = useState({ id: '', title: { ko: '', en: '', ja: '' }, category: '', color: '#A5B4FC', difficulty: 1, weight: 1.0, isActive: true });
  const [poolFormLocale, setPoolFormLocale] = useState('ko');
  const [poolAction, setPoolAction] = useState(null);

  // Builder's Log
  const [buildersLogMeta, setBuildersLogMeta] = useState([]);
  const [buildersLogStats, setBuildersLogStats] = useState({});
  const [plannersViewStats, setPlannersViewStats] = useState({});
  const [jobRuns, setJobRuns] = useState(null);
  const [aiUsage, setAiUsage] = useState(null);
  const [series, setSeries] = useState(null);
  /* undefined = 아직 안 옴, 응답 객체 = 도착(ga4.ok 로 GA4 성패), relearnErr = 엔드포인트 자체 실패 */
  const [relearn, setRelearn] = useState(undefined);
  const [relearnErr, setRelearnErr] = useState(null);

  /* 「작업 현황」 — err 가 있으면 화면은 0 이 아니라 '–' 를 적는다 */
  const [work, setWork] = useState({ data: null, err: null, loading: false });
  const [usage, setUsage] = useState({ data: null, err: null, loading: false });   // 담당별 토큰 사용량
  const [opInfo, setOpInfo] = useState({ data: null, err: null });
  const [worklogTarget, setWorklogTarget] = useState(null);
  const [got, setGot] = useState({});               // 조회 결과: 없음 = 불러오는 중, true = 읽음, false = 실패(0 이 아니라 '–' 와 이유)
  const mark = (k, ok) => setGot((g) => ({ ...g, [k]: ok }));
  const [ovReady, setOvReady] = useState(false);   // 개요 조회가 끝나기 전에는 '실패'가 아니라 '불러오는 중'

  const isSuperAdmin = role === 'super_admin';

  const parseLocaleField = (val) => {
    if (!val) return { ko: '', en: '', ja: '' };
    if (typeof val === 'object') {
      return {
        ko: val.ko || '',
        en: val.en || '',
        ja: val.ja || '',
      };
    }
    return { ko: val, en: '', ja: '' };
  };

  useEffect(() => { loadDashboard(); }, []);

  async function loadDashboard() {
    setLoading(true);
    try {
      const [statsRes, pipelineRes, verifyRes] = await Promise.allSettled([
        fetchApi('/stats'),
        fetchApi('/pipeline/status'),
        fetchApi('/auth/verify'),
      ]);
      setStats(statsRes.status === 'fulfilled' ? statsRes.value : {
        subscribers: { active: 0, total: 0, unsubscribed: 0 },
        emails: { totalSent: 0, lastSentDate: null },
      });
      setPipeline(pipelineRes.status === 'fulfilled' ? pipelineRes.value : {
        collector: { status: 'unknown', lastRun: null }, totalDates: null, recentDates: [], unavailable: true,
      });
      if (verifyRes.status === 'fulfilled') {
        setRole(verifyRes.value.role || 'admin');
      }
    } catch (err) {
      if (err.message === 'AUTH_EXPIRED') onLogout();
    }
    setLoading(false);
  }

  // ─── Profile ──────────────────────────────────

  async function openProfile() {
    try {
      const data = await fetchApi('/profile');
      setProfile(data);
      setProfileForm({ displayName: data.displayName || '', password: '' });
    } catch (err) {
      if (err.message === 'AUTH_EXPIRED') return onLogout();
      // API 실패해도 기본 정보로 모달 열기
      setProfile({ uid: '', email: adminEmail, displayName: '', role, createdAt: null, lastSignIn: null });
      setProfileForm({ displayName: '', password: '' });
    }
    setProfileAction(null);
    setProfileModal(true);
  }

  async function handleProfileSubmit(e) {
    e.preventDefault();
    setProfileAction({ type: 'loading', msg: '저장 중...' });
    try {
      const hasNameChange = profileForm.displayName !== (profile?.displayName || '');
      const hasPasswordChange = !!profileForm.password;
      if (!hasNameChange && !hasPasswordChange) {
        setProfileAction({ type: 'error', msg: '변경할 내용이 없습니다' });
        return;
      }
      if (hasPasswordChange && profileForm.password.length < 8) {
        setProfileAction({ type: 'error', msg: '비밀번호는 8자 이상이어야 합니다' });
        return;
      }

      // 모든 프로필 변경을 Firebase Client REST API로 직접 처리 (서버 불필요)
      const updateBody = { idToken: token, returnSecureToken: true };
      if (hasPasswordChange) updateBody.password = profileForm.password;
      if (hasNameChange) updateBody.displayName = profileForm.displayName;

      const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${FIREBASE_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updateBody),
        }
      );
      if (!res.ok) {
        const err = await res.json();
        const msg = err.error?.message || '프로필 수정 실패';
        if (msg === 'WEAK_PASSWORD : Password should be at least 6 characters') throw new Error('비밀번호가 너무 약합니다');
        if (msg.includes('TOKEN_EXPIRED') || msg.includes('INVALID_ID_TOKEN')) throw new Error('세션이 만료되었습니다. 다시 로그인해주세요.');
        throw new Error(msg);
      }
      const result = await res.json();

      // 새 토큰으로 세션 갱신
      if (result.idToken) {
        sessionStorage.setItem('admin_token', result.idToken);
      }

      setProfileAction({ type: 'success', msg: '프로필이 수정되었습니다' });
      setTimeout(() => {
        setProfileModal(false);
        window.location.reload();
      }, 1200);
    } catch (err) {
      setProfileAction({ type: 'error', msg: `${err.message}` });
    }
  }

  // ─── Data Loaders ─────────────────────────────

  async function loadSubscribers() {
    try {
      const data = await fetchApi('/subscribers?limit=50');
      setSubscribers(data.subscribers || []);
    } catch (err) { if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }

  async function loadEmailLogs() {
    try {
      const data = await fetchApi('/email/logs?limit=20');
      setEmailLogs(data.logs || []); mark('mail', !data.unavailable);
    } catch (err) { setEmailLogs([]); mark('mail', false); if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }

  async function exportCsv() {
    try {
      const res = await fetch(`${API_BASE}/subscribers/export`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `subscribers_${new Date().toISOString().slice(0,10)}.csv`;
      a.click(); URL.revokeObjectURL(url);
    } catch (err) { console.error('Export failed:', err); }
  }

  async function sendTestEmail() {
    if (!testEmail) return;
    setSendStatus({ type: 'loading', msg: '발송 중...' });
    try {
      const result = await fetchApi('/email/send-test', {
        method: 'POST', body: JSON.stringify({ to: testEmail }),
      });
      setSendStatus({ type: 'success', msg: `발송 성공 (${result.messageId})` });
    } catch (err) {
      setSendStatus({ type: 'error', msg: `발송 실패: ${err.message}` });
    }
  }

  // ─── Study Loaders & Handlers ─────────────────
  
  async function loadPriStudyStats() {
    /* 일곱 호출은 서로 독립이다 — 한 곳의 실패가 다른 패널을 막지 않는다(2026-12-08).
       예전엔 /pristudy/stats 를 먼저 await 하고 그 뒤에 나머지를 불러, 그것 하나가 실패하면
       조회수·잡·한도 패널이 통째로 비었다. 인증 만료(401)만은 어느 호출에서 나와도 로그아웃한다. */
    const [studyRes, logRes, pvRes, jobRes, aiRes, seriesRes, relearnRes] = await Promise.allSettled([
      fetchApi('/pristudy/stats'),
      fetchApi('/builderslog/stats'),
      fetchApi('/plannersview/stats'),
      fetchApi('/jobs/runs?days=14'),
      fetchApi('/quota/usage?days=14'),
      fetchApi('/metrics/series?days=30'),
      fetchApi('/relearn/activity?days=30'),
    ]);
    if ([studyRes, logRes, pvRes, jobRes, aiRes, seriesRes, relearnRes].some((r) => r.status === 'rejected' && r.reason?.message === 'AUTH_EXPIRED')) {
      onLogout();
      return;
    }
    setOvReady(true);
    setGot((g) => ({ ...g, bl: logRes.status === 'fulfilled', pv: pvRes.status === 'fulfilled', trial: aiRes.status === 'fulfilled' && Boolean(aiRes.value.trial) }));
    if (studyRes.status === 'fulfilled') setPriStudyStats(studyRes.value);   // 조회 실패는 unavailable 로 온다 — 0 이 아니다
    /* G2 이전 배포본에는 /jobs/runs 가 없다 — 실패해도 나머지 섹션은 돈다. */
    if (jobRes.status === 'fulfilled') setJobRuns(jobRes.value);
    /* 구 배포본에는 /quota/usage 가 없다 — 실패해도 나머지 섹션은 돈다. */
    if (aiRes.status === 'fulfilled') setAiUsage(aiRes.value);
    /* 구 배포본에는 /metrics/series 가 없다 — 실패해도 나머지는 돈다. */
    if (seriesRes.status === 'fulfilled') setSeries(seriesRes.value);
    /* GA4 실패는 200 + ga4.ok=false 로 온다. 여기서 잡히는 건 엔드포인트 자체 실패(구 배포본·5xx) */
    if (relearnRes.status === 'fulfilled') { setRelearn(relearnRes.value); setRelearnErr(null); }
    else setRelearnErr(relearnRes.reason?.message || '요청 실패');
    if (logRes.status === 'fulfilled') setBuildersLogStats(logRes.value);
    /* G1(2026-11-27) 이전 배포본에는 이 엔드포인트가 없다 — 실패해도 대시보드는 돈다. */
    if (pvRes.status === 'fulfilled') setPlannersViewStats(pvRes.value);
  }

  async function loadWork() {
    setWork((w) => ({ ...w, loading: true }));
    try { setWork({ data: await fetchApi('/worklog/summary'), err: null, loading: false }); }
    catch (err) {
      if (err.message === 'AUTH_EXPIRED') return onLogout();
      setWork({ data: null, err: err.message, loading: false });
    }
  }
  async function loadUsage() {
    setUsage((u) => ({ ...u, loading: true }));
    const { from, to } = usageRange();
    try { setUsage({ data: await fetchApi(`/token-usage?from=${from}&to=${to}`), err: null, loading: false }); }
    catch (err) {
      if (err.message === 'AUTH_EXPIRED') return onLogout();
      setUsage({ data: null, err: err.message, loading: false });
    }
  }
  async function loadOpInfo() {
    try { setOpInfo({ data: await fetchApi('/opmodel/info'), err: null }); }
    catch (err) {
      if (err.message === 'AUTH_EXPIRED') return onLogout();
      setOpInfo({ data: null, err: err.message });
    }
  }
  /* 대시보드 → 작업 일지. 메뉴에서 직접 열 때는 target 을 비워 오늘부터 보인다 */
  function openWorklog(target = null) { setWorklogTarget(target); setActiveTab('worklog'); }

  async function loadDailyContent() {
    try {
      const data = await fetchApi('/daily/content');
      setDailyContent(data.contents || []);
    } catch (err) { if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }

  // ── 테크 트랙 모니터링 핸들러 ──
  async function loadTrackStatus() {
    setTrackLoading(true);
    // status/job을 독립적으로 로드 — 하나가 실패해도 다른 하나는 표시
    let authExpired = false;
    const status = await fetchApi('/daily/tracks/status?limit=14').catch(err => {
      if (err.message === 'AUTH_EXPIRED') authExpired = true; return null;
    });
    const job = await fetchApi('/daily/tracks/job-status').catch(err => {
      if (err.message === 'AUTH_EXPIRED') authExpired = true; return null;
    });
    setTrackStatus(status);
    setTrackJobStatus(job);
    setTrackLoading(false);
    if (authExpired) onLogout();
  }

  async function openTrackDetail(date) {
    setTrackDetail({ date, junior: null, senior: null });
    setTrackDetailLoading(true);
    try {
      const d = await fetchApi(`/daily/tracks/${date}`);
      setTrackDetail(d);
    } catch (err) {
      if (err.message === 'AUTH_EXPIRED') onLogout();
    } finally {
      setTrackDetailLoading(false);
    }
  }

  async function runTechComposer() {
    if (!window.confirm('지금 tech-composer를 실행할까요?\n\nGemini Flash 2회 호출(주니어/시니어 각 1회). 무료 API 키 한도 내에서는 과금되지 않습니다.')) return;
    setTrackRunning(true);
    try {
      // 트리거 직전 최신 실행 시각(새 실행 완료 감지용)
      const beforeCreate = trackJobStatus?.createTime || '';
      await fetchApi('/daily/tracks/run', { method: 'POST' });
      // 하이브리드(RSS 수집 + Gemini 2회)는 보통 90~180초 소요 → 완료까지 폴링(최대 ~5분). 버튼은 '실행 중…' 유지.
      let finalJob = null;
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 15000));
        const job = await fetchApi('/daily/tracks/job-status').catch(() => null);
        if (job?.exists && (job.createTime || '') > beforeCreate && job.status !== 'running') {
          finalJob = job;
          break;
        }
      }
      await loadTrackStatus();
      if (!finalJob) {
        window.alert('아직 실행 중입니다. 잠시 후 새로고침으로 확인하세요.');
      } else if (finalJob.status === 'succeeded') {
        window.alert('생성 완료 — 결과가 반영됐습니다.');
      } else {
        window.alert('실행 실패\n\n무료 Gemini 일일 할당량(모델당 20회/일) 초과일 수 있습니다.\n할당량은 매일 리셋되며, 매일 06:45 자동 실행만으로도 피드는 갱신됩니다.');
      }
    } catch (err) {
      window.alert('실행 실패: ' + err.message);
    } finally {
      setTrackRunning(false);
    }
  }

  async function loadPacers() {
    try {
      const data = await fetchApi('/pacenotes/users');
      setPacers(data.pacers || []);
    } catch (err) { setPacers([]); if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }

  async function loadPaceInsights() {
    try {
      const data = await fetchApi('/pacenotes/insights');
      setPaceInsights(data.insights || []);
    } catch (err) { setPaceInsights([]); if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }

  async function loadPacePool() {
    try {
      const data = await fetchApi('/pacenotes/pool');
      setPacePool(data.pool || []);
      setPaceMeta(data.meta || {});
    } catch (err) { setPacePool([]); if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }

  function openCreatePool() {
    setPoolForm({ id: `rec-${Date.now()}`, title: { ko: '', en: '', ja: '' }, category: 'Mindset', color: '#A5B4FC', difficulty: 1, weight: 1.0, isActive: true });
    setPoolFormLocale('ko');
    setPoolModal('create');
  }

  function openEditPool(item) {
    setPoolForm({ 
      ...item,
      title: parseLocaleField(item.title)
    });
    setPoolFormLocale('ko');
    setPoolModal({ mode: 'edit', id: item.id });
  }

  async function handlePoolSubmit(e) {
    e.preventDefault();
    try {
      let newPool = [...pacePool];
      if (poolModal === 'create') {
        newPool.unshift({ ...poolForm, createdAt: new Date().toISOString() });
      } else {
        newPool = newPool.map(p => p.id === poolModal.id ? { ...poolForm } : p);
      }
      await fetchApi('/pacenotes/pool', { method: 'PUT', body: JSON.stringify({ pool: newPool }) });
      setPoolModal(null);
      loadPacePool();
    } catch (err) { alert(err.message); }
  }

  async function handleDeletePool(id) {
    if (!confirm('정말 삭제하시겠습니까?')) return;
    try {
      const newPool = pacePool.filter(p => p.id !== id);
      await fetchApi('/pacenotes/pool', { method: 'PUT', body: JSON.stringify({ pool: newPool }) });
      loadPacePool();
    } catch (err) { alert(err.message); }
  }

  function openEditContent(item) {
    setContentForm({ 
      date: item.date,
      study: {
        ...item.study,
        theme: parseLocaleField(item.study?.theme),
        explanation: parseLocaleField(item.study?.explanation),
        sentence_kr: parseLocaleField(item.study?.sentence_kr),
        business_context: parseLocaleField(item.study?.business_context),
      },
      signal: item.signal || {},
      vocabulary: JSON.stringify(item.study?.vocabulary || [], null, 2),
      articles: JSON.stringify(item.signal?.articles || [], null, 2),
      parameters: JSON.stringify(item.study?.parameters || [], null, 2)
    });
    setContentAction(null);
    setContentFormLocale('ko');
    setContentModalTab('basic');
    setContentModal({ mode: 'edit', date: item.date });
  }

  function openCreateContent() {
    setContentForm({ 
      date: '', 
      study: {
        theme: { ko: '', en: '', ja: '' },
        sentence_jp: '',
        sentence_furigana: '',
        sentence_pronunciation_kr: '',
        sentence_kr: { ko: '', en: '', ja: '' },
        business_context: { ko: '', en: '', ja: '' },
        prompt_snippet: '',
        explanation: { ko: '', en: '', ja: '' }
      },
      signal: { articles: [] },
      vocabulary: '[]',
      articles: '[]',
      parameters: '[]'
    });
    setContentAction(null);
    setContentFormLocale('ko');
    setContentModalTab('basic');
    setContentModal({ mode: 'create' });
  }

  async function handleContentSubmit(e) {
    e.preventDefault();
    setContentAction({ type: 'loading', msg: '저장 중...' });
    try {
      let parsedVocab = [], parsedArticles = [], parsedParams = [];
      try { parsedVocab = JSON.parse(contentForm.vocabulary || '[]'); } catch(e) {}
      try { parsedArticles = JSON.parse(contentForm.articles || '[]'); } catch(e) {}
      try { parsedParams = JSON.parse(contentForm.parameters || '[]'); } catch(e) {}

      const body = { 
        date: contentForm.date,
        study: { ...contentForm.study, vocabulary: parsedVocab, parameters: parsedParams },
        signal: { ...contentForm.signal, articles: parsedArticles }
      };
      
      if (contentModal.mode === 'create') {
        await fetchApi('/daily/content', { method: 'POST', body: JSON.stringify(body) });
      } else {
        await fetchApi(`/daily/content/${contentModal.date}`, { method: 'PUT', body: JSON.stringify(body) });
      }
      setContentAction({ type: 'success', msg: '저장 완료!' });
      setTimeout(() => { setContentModal(null); loadDailyContent(); }, 1000);
    } catch (err) {
      setContentAction({ type: 'error', msg: `오류: ${err.message}` });
    }
  }

  // ─── Builder's Log Loaders & Handlers ─────────
  
  async function loadBuildersLogMeta() {
    try {
      const data = await fetchApi('/builderslog/meta');
      setBuildersLogMeta(data.meta || []);
      if (!data.meta || data.meta.length === 0) {
        console.warn('API returned empty meta array.', data);
      }
    } catch (err) { 
      console.error('[loadBuildersLogMeta error]', err);
      alert(`데이터를 불러오는 중 오류가 발생했습니다: ${err.message}`);
      if (err.message === 'AUTH_EXPIRED') onLogout(); 
    }
  }

  async function handlePoolAiTranslate() {
    if (!poolForm.title || !poolForm.title.ko) {
      setPoolAction({ type: 'error', msg: 'AI 완역을 진행하려면 최소한 한국어 목표가 필요합니다.' });
      return;
    }
    setPoolAction({ type: 'loading', msg: 'AI가 한국어 목표를 바탕으로 영어 및 일본어로 자동 완역 중입니다...' });
    try {
      const res = await fetchApi('/ai/translate', {
        method: 'POST',
        body: JSON.stringify({
          title: poolForm.title.ko
        })
      });
      setPoolForm(prev => ({
        ...prev,
        title: {
          ko: prev.title.ko,
          en: res.en?.title || prev.title.en || '',
          ja: res.ja?.title || prev.title.ja || ''
        }
      }));
      setPoolAction({ type: 'success', msg: 'AI 번역 완료! 각 탭에서 번역된 내용을 확인하실 수 있습니다.' });
    } catch (err) {
      setPoolAction({ type: 'error', msg: `AI 완역 실패: ${err.message}` });
    }
  }

  // ─── Admin CRUD ───────────────────────────────

  async function loadWaymarkAccess() {
    try { const data = await fetchApi('/waymark/access'); setWaymarkUsers(data.users || []); mark('waymark', true); }
    catch (err) { mark('waymark', false); if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }
  async function approveWaymark(uid) {
    try { await fetchApi('/waymark/access/' + uid + '/approve', { method: 'POST' }); loadWaymarkAccess(); }
    catch (err) { if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }
  async function rejectWaymark(uid) {
    try { await fetchApi('/waymark/access/' + uid + '/reject', { method: 'POST' }); loadWaymarkAccess(); }
    catch (err) { if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }

  async function loadAdmins() {
    try {
      const data = await fetchApi('/admins');
      setAdmins(data.admins || []);
    } catch (err) { if (err.message === 'AUTH_EXPIRED') onLogout(); }
  }

  function openCreateAdmin() {
    setAdminForm({ email: '', password: '', displayName: '', role: 'admin' });
    setAdminAction(null); setAdminModal('create');
  }

  function openEditAdmin(admin) {
    setAdminForm({ email: admin.email, password: '', displayName: admin.displayName || '', role: admin.role || 'admin' });
    setAdminAction(null); setAdminModal({ mode: 'edit', admin });
  }

  async function handleAdminSubmit(e) {
    e.preventDefault();
    setAdminAction({ type: 'loading', msg: '처리 중...' });
    try {
      if (adminModal === 'create') {
        await fetchApi('/admins', { method: 'POST', body: JSON.stringify(adminForm) });
        setAdminAction({ type: 'success', msg: '관리자가 생성되었습니다' });
      } else {
        const body = {};
        if (adminForm.email !== adminModal.admin.email) body.email = adminForm.email;
        if (adminForm.password) body.password = adminForm.password;
        if (adminForm.displayName !== (adminModal.admin.displayName || '')) body.displayName = adminForm.displayName;
        if (adminForm.role !== (adminModal.admin.role || 'admin')) body.role = adminForm.role;
        await fetchApi(`/admins/${adminModal.admin.uid}`, { method: 'PUT', body: JSON.stringify(body) });
        setAdminAction({ type: 'success', msg: '관리자 정보가 수정되었습니다' });
      }
      setTimeout(() => { setAdminModal(null); loadAdmins(); }, 1000);
    } catch (err) {
      setAdminAction({ type: 'error', msg: `${err.message}` });
    }
  }

  async function handleDeleteAdmin(uid) {
    try {
      await fetchApi(`/admins/${uid}`, { method: 'DELETE' });
      setDeleteConfirm(null); loadAdmins();
    } catch (err) { alert(err.message); setDeleteConfirm(null); }
  }

  useEffect(() => {
    if (activeTab === 'subscribers') { loadSubscribers(); loadEmailLogs(); }
    if (activeTab === 'admins' && isSuperAdmin) loadAdmins();
    if (activeTab === 'waymark' && isSuperAdmin) loadWaymarkAccess();
    if (activeTab === 'overview') {
      loadPriStudyStats(); loadBuildersLogMeta(); loadEmailLogs();
      loadWork();
    }
    if (activeTab === 'content') loadDailyContent();
    if (activeTab === 'pacenotes') { loadPacers(); loadPaceInsights(); }
    if (activeTab === 'pacenote_pool') loadPacePool();
  }, [activeTab]);

  /* 역할에 달린 조회는 역할이 정해진 뒤에 건다 — 위 effect 는 첫 화면에서 역할 확인보다 먼저 돌아,
     슈퍼 관리자인데도 승인 대기를 읽지 않고 0 으로 보였다(2026-12-13 발견). */
  useEffect(() => {
    if (activeTab !== 'overview' || loading) return;
    if (canViewOpmodel(role)) { loadOpInfo(); loadUsage(); }
    if (isSuperAdmin) loadWaymarkAccess();   // '내가 지금 처리할 것'의 승인 대기 건수
  }, [activeTab, role, loading]);

  useEffect(() => {
    if (activeTab === 'content' && contentSubTab === 'track') loadTrackStatus();
  }, [activeTab, contentSubTab]);

  /* ⚠ 이 메모는 아래 `if (loading) return` **위**에 있어야 한다.
     아래로 내려가면 첫 렌더(loading=true)에서는 실행되지 않고 다음 렌더에서만
     실행되어 훅 개수가 늘어난다 → **React #310 "Rendered more hooks than during
     the previous render"** 로 앱 전체가 ErrorBoundary 로 떨어진다.
     2026-11-29 어드민 장애가 정확히 이것이었다. 훅은 조기 반환보다 앞이다. */
  /* ── 통합 대시보드 데이터 (Q1~Q5) — admin_redesign_plan §3-2 ──────────────
     지면 순서 = 매일 아침 묻는 순서다. 누적 집계가 아니라 **질문의 답**을 만든다.
     없는 데이터는 빈칸이 아니라 '미집계'로 드러낸다 — Planner's View 가 3개월간
     대시보드에서 사라져 있던 이유가 '없다는 사실이 아무 데도 없어서'였다. */
  /* 메모 전체를 try/catch 로 감싼다 — 응답의 모양이 예상과 다르면 여기서 던지고,
     던지면 **어드민 전체가 ErrorBoundary 로 떨어진다.** 집계 하나가 틀렸다고
     로그인한 관리자가 아무것도 못 하게 될 이유는 없다. 실패하면 빈 집계를
     돌려주고 화면이 그 사실을 말한다(ovError). */
  const ov = useMemo(() => {
    try {
      return buildOverview();
    } catch (err) {
      console.error('[overview] 집계 실패:', err);
      return {
        jobs: [], jobsOk: 0, jobsDegraded: 0, jobsUnavailable: true, jobs7: 0,
        queue: [], products: [], quota: [],
        aiUnavailable: true, aiMissing: true, trial: null, todayViews: 0,
        ovError: String((err && err.message) || err).slice(0, 200),
      };
    }

    function buildOverview() {
    const sumTotal = (m) => Object.values(m || {}).reduce((n, v) => n + (v?.total || 0), 0);
    const sumDaily = (m) => Object.values(m || {}).reduce((n, v) => n + (v?.daily || 0), 0);

    // Q1 — job_runs 에서 읽는다(G2). 기록 없는 잡은 숨기지 않고 '기록 없음'으로 선다.
    const okCollector = pipeline?.collector?.status === 'success';
    const today = jobRuns?.days?.[jobRuns.days.length - 1];
    const jobs = (jobRuns?.jobs || []).map((j) => {
      const todayCell = (j.cells || []).find((c) => c.date === today);
      const st = todayCell?.status || 'none';
      /* 무엇이 몇 건 대체됐는지까지 적는다 — "성능 저하" 만으로는 조치가 안 선다 */
      const degText = (todayCell?.degraded || []).map((d) => `${d.what} ${d.count}건`).join(' · ');
      const state = !j.everRan ? '기록 없음'
        : st === 'success' ? (todayCell.runs > 1 ? `오늘 ${todayCell.runs}회 성공` : '오늘 성공')
        : st === 'degraded' ? `성능 저하 — ${degText || '기본값 적용'}`
        : st === 'failed' ? `실패 — ${todayCell.error || '사유 미기록'}`
        : st === 'running' ? '실행 중'
        : `미실행 (최근 ${j.last?.date || '-'})`;
      return { id: j.job, name: j.label, cells: j.cells || [], state,
        bad: st === 'failed', degraded: st === 'degraded', everRan: j.everRan };
    });
    /* 저하는 '정상'이 아니다 — 이 한 줄이 2026-12-01 에 "오늘 정상"을 말하게 했다 */
    const jobsOk = jobs.filter((j) => !j.bad && !j.degraded && j.everRan).length;
    const jobsDegraded = jobs.filter((j) => j.degraded).length;

    // Q2 — 흩어져 있던 대기를 한곳에
    const { pending: pendingWaymark, approved: approvedWaymark } = countWaymarkAccess(waymarkUsers);
    /* 캡에 닿은 체험자는 **조용히** AI 를 못 쓰게 된다 — 화면이 말해주지 않으면 이탈로만 보인다 */
    const aiNearCap = (aiUsage?.trial?.nearCap || 0) + (aiUsage?.trial?.exhausted || 0);
    const failedSends = emailLogs.reduce(
      (n, l) => n + Math.max(0, (l.totalRecipients || 0) - (l.successCount || 0)), 0);
    const queue = [
      { n: work.data?.counts.qa, ok: work.data ? true : work.err ? false : undefined, label: '육안 QA 대기', open: () => openWorklog({ filter: 'qa' }) },
      /* 승인 대기는 슈퍼 관리자만 읽을 수 있다 — 권한이 없으면 칸을 두지 않는다('–' 는 고장처럼 읽힌다) */
      ...(isSuperAdmin ? [{ n: pendingWaymark, ok: got.waymark, label: '체험신청 승인 대기', tab: 'waymark' }] : []),
      { n: failedSends, ok: got.mail, label: '발송 실패 누적', tab: 'subscribers' },
      { n: aiNearCap, ok: got.trial, label: '체험 캡 임박·소진', tab: 'waymark', warn: aiNearCap > 0 },
    ];

    // Q3 — 포트폴리오 5종 전부. 빠진 제품이 생기면 여기에 줄을 추가한다.
    const blViews = sumTotal(buildersLogStats);
    const pvViews = sumTotal(plannersViewStats);
    const products = [
      { name: 'ReLearn', role: '플래그십 · 성장 루프',
        size: `콘텐츠 ${priStudyStats?.totalContent ?? '–'}`,
        active: `학습자 ${priStudyStats?.totalLearners ?? '–'}`,
        state: !pipeline || pipeline.unavailable ? '수집 상태 –' : okCollector ? '수집 정상' : '수집 대기', gap: false },
      { name: "Builder's Log", role: '브랜딩 · 제작 기록',
        size: `${buildersLogMeta.length}편`, active: `조회 ${blViews}`,
        state: '수집 정상', gap: false },
      { name: "Planner's View", role: '브랜딩 · 관점 에세이',
        size: `${plannersViewMeta.length}편`, active: `조회 ${pvViews}`,
        state: '11/27부터 수집', gap: false },
      { name: 'Sylphio', role: '확장 제품 · 맥 앱',
        size: '랜딩 3지면', active: '—', state: '웹 지표 미집계', gap: true },
      { name: 'Waymark', role: '신제품 · 초대제 베타',
        size: `승인 ${got.waymark ? approvedWaymark : '–'}`, active: `대기 ${got.waymark ? pendingWaymark : '–'}`,
        state: 'M1 운영 중', gap: false },
    ];

    // Q4 — 일자별 추이는 ViewsTrend 가 집계 응답(series)에서 직접 만든다(2026-12-08).

    // Q5 — 한도. 제공자 한도는 관측 불가라 **참고치**이고, 실제 신호는 추세와 범인(byCaller)이다.
    const quota = (aiUsage?.providers || []).map((pr) => {
      const cells = pr.cells || [];
      const today = cells[cells.length - 1]?.calls || 0;
      const top = Object.entries(pr.byCaller || {}).sort((a, b) => b[1] - a[1])[0] || null;
      return {
        ...pr, cells, today,
        /* 한도가 null 이면 비율을 만들지 않는다 — 분모를 모르면 미터를 그릴 수 없다 */
        pct: pr.limit ? Math.min(100, Math.round((today / pr.limit) * 100)) : null,
        topCaller: top ? `${top[0]} ${top[1]}회` : null,
        fail: quotaFailState(pr),
      };
    });

    return {
      jobs, jobsOk, jobsDegraded, jobsUnavailable: Boolean(jobRuns?.unavailable), jobs7: jobs.length,
      queue, products, quota,
      aiUnavailable: Boolean(aiUsage?.unavailable), aiMissing: !aiUsage,
      trial: aiUsage?.trial || null,
      firestore: aiUsage?.firestore || null,
      series,
      todayViews: sumDaily(buildersLogStats) + sumDaily(plannersViewStats),
      ovError: null,
    };
    }
  }, [pipeline, waymarkUsers, emailLogs, priStudyStats, buildersLogMeta, buildersLogStats, plannersViewStats, jobRuns, aiUsage, series, work, got, isSuperAdmin]);

  if (loading) {
    return <div className="admin-loading"><div className="admin-spinner" />데이터 로딩 중...</div>;
  }

  const ROLE_LABEL = { super_admin: '슈퍼 관리자', admin: '관리자' };
  const waymarkAccess = countWaymarkAccess(waymarkUsers);
  const WM_STATUS = { pending: '대기', approved: '승인됨', rejected: '거절됨' };

  /* 1Depth 그룹: Common → ReLearn → Waymark (제품 단위).
     구 Daily Digest·Pace Note 는 리런 승계로 ReLearn 단일 그룹에 병합됐고,
     구 Builder's Log 그룹은 아티클 퍼블리싱 제거와 함께 소멸했다.
     Waymark 는 제품이 커지면서 Common 에 얹혀 있던 베타 승인 탭을 꺼내 세운 그룹이다.
     정본: docs/core/admin_console_specification.md */
  const menuGroups = [
    {
      id: 'common',
      label: 'Common',
      items: [
        { id: 'overview', label: '대시보드' },
        { id: 'worklog', label: '작업 일지' },
        ...(canViewOpmodel(role) ? [{ id: 'opmodel', label: '운영 체계' }] : []),
        { id: 'docs', label: '서비스 문서' },
        ...(canViewOpmodel(role) ? [{ id: 'reports', label: '보고서' }] : []),
        ...(isSuperAdmin ? [{ id: 'admins', label: '관리자' }] : [])
      ]
    },
    {
      id: 'relearn',
      label: 'ReLearn',
      items: [
        { id: 'content', label: '배움 콘텐츠' },
        { id: 'subscribers', label: '구독·발송' },
        { id: 'pacenotes', label: '학습자 현황' },
        { id: 'pacenote_pool', label: 'AI 추천 풀' },
      ]
    },
    {
      id: 'waymark',
      label: 'Waymark',
      items: [
        ...(isSuperAdmin ? [{ id: 'waymark', label: '체험신청 현황' }] : [])
      ]
    },
    /* 사이드바는 헤더를 무조건 그리고 items 만 조건부로 그린다 — 권한에 따라 빈 그룹이
       생기면 라벨만 떠 있는 유령 섹션이 된다. 그릴 것이 없는 그룹은 여기서 뺀다. */
  ].filter(group => group.items.length > 0);

  return (
    <div className="admin-dashboard">
      {/* Header */}
      <header className="admin-header">
        <div className="admin-header-inner">
          <div className="admin-header-left">
            {/* 모바일 전용 메뉴 버튼 — 데스크톱에서는 CSS 로 숨긴다 */}
            <button type="button" ref={navToggleRef} className="admin-nav-toggle btn-secondary"
              aria-expanded={navOpen} aria-controls="admin-sidebar"
              aria-label={navOpen ? '메뉴 닫기' : '메뉴 열기'}
              onClick={() => setNavOpen(o => !o)}>
              <Icon name={navOpen ? 'close' : 'more'} size={16} />
            </button>
            <span className="admin-logo"><Icon name="shield" /></span>
            <h1>PriSincera Admin</h1>
          </div>
          <div className="admin-header-right">
            <button className="admin-profile-btn btn-secondary" onClick={openProfile} title="마이페이지">
              <span className={`admin-avatar ${role}`}><Icon name="user" /></span>
              <span className="admin-profile-info">
                <span className="admin-profile-email">{adminEmail}</span>
                <span className={`admin-role-badge ${role}`}>{ROLE_LABEL[role] || role}</span>
              </span>
            </button>
            <button className="admin-logout-btn btn-secondary" onClick={onLogout}>로그아웃</button>
          </div>
        </div>
      </header>

      {/* Layout */}
      <div className="admin-layout">
        {/* Sidebar */}
        {navOpen && <div className="admin-nav-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />}
        <aside id="admin-sidebar" className={`admin-sidebar${navOpen ? ' is-open' : ''}`}>
          {menuGroups.map(group => (
            <div key={group.id} className="admin-sidebar-group">
              {/* 클릭 가능하면 시맨틱 button — div+onClick은 키보드로 도달·실행할 수 없다(P4-3) */}
              {group.onClick ? (
                <button
                  type="button"
                  className="admin-sidebar-header clickable"
                  onClick={group.onClick}
                >
                  {group.label}
                </button>
              ) : (
                <div className="admin-sidebar-header">{group.label}</div>
              )}
              {group.items.length > 0 && (
                <div className="admin-sidebar-items">
                  {group.items.map(item => (
                    <button key={item.id}
                      className={`admin-sidebar-item ${activeTab === item.id ? 'active' : ''}`}
                      onClick={() => { setWorklogTarget(null); setActiveTab(item.id); setNavOpen(false); }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}

          {/* 외부 도구 — 본문 숫자 자리에서 뺐다(2026-12-01). 탭과 달리 새 창으로
              열리므로 아이콘으로 그 사실을 표시한다. 링크는 button 이 아니라 a 다. */}
          <div className="admin-sidebar-group admin-sidebar-foot">
            <div className="admin-sidebar-header">외부 도구</div>
            <div className="admin-sidebar-items">
              {EXTERNAL_TOOLS.map((t) => (
                <a key={t.href} className="admin-sidebar-item is-external"
                  href={t.href} target="_blank" rel="noopener noreferrer">
                  <span>{t.label}</span><Icon name="external" size={12} />
                </a>
              ))}
            </div>
          </div>
        </aside>

        {/* Content */}
        <main className="admin-content">
        {activeTab === 'opmodel' && canViewOpmodel(role) && (
          <div>
            <div className="admin-section-header"><h2>운영 체계</h2></div>
            <Suspense fallback={<div className="admin-empty">운영 체계 불러오는 중…</div>}>
              <OpModel />
            </Suspense>
          </div>
        )}

        {activeTab === 'worklog' && (
          <div>
            <div className="admin-section-header"><h2>작업 일지</h2></div>
            <Suspense fallback={<div className="admin-empty">작업 일지 불러오는 중…</div>}>
              <WorkLog isSuperAdmin={isSuperAdmin} target={worklogTarget} />
            </Suspense>
          </div>
        )}

        {activeTab === 'docs' && (
          <div>
            <div className="admin-section-header"><h2>서비스 문서</h2></div>
            <Suspense fallback={<div className="admin-empty">문서 불러오는 중…</div>}>
              <ServiceDocs />
            </Suspense>
          </div>
        )}

        {activeTab === 'reports' && canViewOpmodel(role) && (
          <div>
            <div className="admin-section-header"><h2>보고서</h2></div>
            <Suspense fallback={<div className="admin-empty">보고서 불러오는 중…</div>}>
              <Reports />
            </Suspense>
          </div>
        )}

        {activeTab === 'overview' && stats && (
          <div>
            <div className="admin-section-header">
              <h2>통합 대시보드</h2>
              <span className="adm-panel-aside">{dateLabel()}</span>
            </div>

            <WorkOverview work={work} op={canViewOpmodel(role) ? opInfo : null} onRetry={loadWork}
              onOpenWorklog={() => openWorklog()} onOpenItem={(x) => openWorklog({ date: x.date, id: x.id })}
              onOpenOpmodel={() => setActiveTab('opmodel')} />
            {canViewOpmodel(role) && <TokenUsage usage={usage} onRetry={loadUsage} />}

            <div className="adm-pair">
            {/* 내가 지금 처리할 것 */}
            <section className="adm-panel" aria-labelledby="ov-q2">
              <div className="adm-panel-head"><h3 id="ov-q2">내가 지금 처리할 것</h3></div>
              <div className="adm-queue">
                {ov.queue.map(q => (
                  <button key={q.label} type="button" className="adm-queue-item"
                    onClick={() => (q.open ? q.open() : q.tab && setActiveTab(q.tab))}>
                    <span>{q.label}</span>
                    <span className={`adm-queue-n${q.warn ? ' is-warn' : ''}`}>{q.ok ? q.n : '–'}</span>
                    {!q.ok && <span className="adm-queue-why">{q.ok === false ? '불러오지 못했습니다' : '불러오는 중'}</span>}
                  </button>
                ))}
              </div>
            </section>

            {/* 자동화 실행 — 오늘 문제가 있는 잡만 글로 남기고 나머지 설명은 펼친다 */}
            <section className="adm-panel" aria-labelledby="ov-q1">
              <div className="adm-panel-head">
                <h3 id="ov-q1">자동화 실행</h3>
                <span className="adm-panel-aside">최근 14일</span>
              </div>
              {ov.jobs.length > 0 ? (
                <>
                  <div className="adm-grid">
                    {ov.jobs.map(j => (
                      <div className="adm-grid-row" key={j.id}>
                        <span className="adm-grid-name" title={j.name}>{j.name}</span>
                        <span className="adm-cells" role="img" aria-label={`${j.name} ${j.state}`}>
                          {j.cells.map(c => (
                            <i key={c.date}
                              className={`adm-cell${cellState(c.status).cls}`}
                              title={`${j.name} ${c.date} ${cellState(c.status).word}${c.degradedCount ? ` (${c.degradedCount}건 기본값)` : ''}`}>
                              {cellState(c.status).mark}
                            </i>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="adm-legend">
                    <span><i className="adm-cell is-success" aria-hidden="true" />성공</span>
                    <span><i className="adm-cell is-degraded" aria-hidden="true">!</i>성능 저하</span>
                    <span><i className="adm-cell is-failed" aria-hidden="true">×</i>실패</span>
                    <span><i className="adm-cell" aria-hidden="true" />미실행</span>
                  </div>
                </>
              ) : <p className="adm-note adm-m0">{ovReady ? '잡 이력을 불러오지 못했습니다. 미실행이라는 뜻이 아닙니다.' : '잡 이력을 불러오는 중입니다.'}</p>}
              {ov.jobs.filter(j => j.bad || j.degraded).map(j => (
                <p key={j.id} className={`adm-note adm-grid-state${j.bad ? ' is-bad' : ' is-warn'}`}>{j.name}: {j.state}</p>
              ))}
              {ov.ovError && (
                <p className="adm-note"><strong>집계가 실패했습니다</strong> — 화면은 살아 있고 숫자만 비었습니다. 사유: {ov.ovError}</p>
              )}
              {ov.jobs.length > 0 && (
                <details className="adm-more">
                  <summary>자세히</summary>
                  <p className="adm-note">
                    {ov.jobsUnavailable
                      ? <>이력 저장소를 읽지 못했습니다 — <strong>기록이 없는 것과 조회가 실패한 것은 다릅니다.</strong> 지금 화면은 후자입니다.</>
                      : <>잡 {ov.jobs7}종 중 <strong>{ov.jobsOk}종</strong>이 오늘 정상입니다
                          {ov.jobsDegraded > 0 && <> · <strong>{ov.jobsDegraded}종은 성능 저하</strong>(돌긴 했으나 내용이 기본값으로 대체됐습니다 — 잡은 성공으로 끝나므로 이 줄이 아니면 드러나지 않습니다)</>}.
                          한 번도 기록이 없는 잡은 <strong>실제로 돌지 않는 잡</strong>일 수 있습니다 — 은퇴 판단의 근거로 씁니다.</>}
                  </p>
                  <ul className="adm-joblines">
                    {ov.jobs.map(j => <li key={j.id}><span>{j.name}</span><span>{j.state}</span></li>)}
                  </ul>
                </details>
              )}
            </section>
            </div>

            <div className="adm-pair">
            {/* 제품 이용 — 사람이 오는가. 웹 요청수는 Cloud Monitoring 이 줄곧 모아온 값이다 */}
            <section className="adm-panel" aria-labelledby="ov-q3">
              <div className="adm-panel-head">
                <h3 id="ov-q3">제품 이용</h3>
                <span className="adm-panel-aside">웹 요청 30일</span>
              </div>
              <TrendChart height={180}
                points={ov.series?.traffic?.points}
                unavailable={ov.series?.unavailable}
                emptyNote="웹 요청 추세를 불러오지 못했습니다." />
              <details className="adm-more">
                <summary>자세히</summary>
                <p className="adm-note">웹 요청수는 Cloud Monitoring 집계입니다. 아래는 제품 5종의 규모와 활성입니다.</p>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr><th>제품</th><th>규모</th><th>활성</th><th>상태</th></tr>
                    </thead>
                    <tbody>
                      {ov.products.map(p => (
                        <tr key={p.name}>
                          <td className="admin-subject-cell">
                            {p.name}<div className="adm-sec-tag">{p.role}</div>
                          </td>
                          <td className="adm-muted">{p.size}</td>
                          <td><strong>{p.active}</strong></td>
                          <td>
                            <span className="adm-sec-tag">
                              {p.gap && <Icon name="warning" size={12} />} {p.state}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </section>

            {/* 콘텐츠 조회 — 일자별 누적 막대. 조건·글 목록은 자세히. 2026-12-08 */}
            <ViewsTrend blMeta={buildersLogMeta} pvMeta={plannersViewMeta} blStats={buildersLogStats} pvStats={plannersViewStats} blOk={got.bl} pvOk={got.pv} />
            </div>

            <div className="adm-pair">
            {/* AI 한도 — 미복구 실패만 바로 보이고, 추세와 설명은 자세히 */}
            <section className="adm-panel" aria-labelledby="ov-q5">
              <div className="adm-panel-head">
                <h3 id="ov-q5">AI 한도</h3>
                <span className="adm-panel-aside">
                  {ov.aiMissing ? (ovReady ? '불러오지 못함' : '불러오는 중') : ov.aiUnavailable ? '조회 실패' : '오늘 사용량'}
                </span>
              </div>
              {ov.aiMissing && ovReady && <p className="adm-note adm-m0">사용량을 불러오지 못했습니다. 0회라는 뜻이 아닙니다.</p>}

              {ov.quota.map(q => (
                <div className="adm-meter-row" key={q.provider}>
                  <div className="adm-meter-head">
                    <span>{q.label}</span>
                    <em>{q.everCalled ? `오늘 ${q.today}회` : '호출 없음'}{q.pct === null ? ' · 한도를 알 수 없음' : ` · 참고 한도 ${q.limit.toLocaleString()}`}</em>
                  </div>
                  {/* 분모를 모르면 미터를 그리지 않는다 — 0% 막대는 '안전하다'로 오독된다 */}
                  {q.pct !== null && (
                    <div className="adm-meter" role="img"
                      aria-label={`${q.label} 오늘 ${q.today}회, 참고 한도 ${q.limit} 대비 ${q.pct}퍼센트`}>
                      <div className="adm-meter-fill" style={{ width: `${q.pct}%` }} />
                    </div>
                  )}
                  {/* 미복구 실패만 경고로 남긴다. 복구된 실패는 자세히에 둔다(2026-12-08 규칙 유지) */}
                  {q.fail && !q.fail.recovered && (
                    <p className="adm-note adm-m0 adm-fail">
                      <svg className="adm-fail-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                        <path d="M8 1.5 15 14H1z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                        <path d="M8 6v3.5M8 11.5v.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      </svg>
                      {q.fail.text}
                    </p>
                  )}
                </div>
              ))}

              {/* Firestore — 분모가 공표된 무료 티어라 미터를 그릴 수 있다(§10-3) */}
              {ov.firestore && (
                <div className="adm-meter-row">
                  <div className="adm-meter-head">
                    <span>Firestore 읽기</span>
                    <em>
                      {ov.firestore.unavailable
                        ? '조회 실패 — 사용량 0 과 다릅니다'
                        : `오늘 ${ov.firestore.read.toLocaleString()}회 · 무료 티어 일 ${ov.firestore.limits.read.toLocaleString()}`}
                    </em>
                  </div>
                  {!ov.firestore.unavailable && (
                    <div className="adm-meter" role="img"
                      aria-label={`Firestore 읽기 오늘 ${ov.firestore.read}회, 무료 티어 ${ov.firestore.limits.read} 대비 ${Math.min(100, Math.round(ov.firestore.read / ov.firestore.limits.read * 100))}퍼센트`}>
                      <div className="adm-meter-fill" style={{ width: `${Math.min(100, Math.round(ov.firestore.read / ov.firestore.limits.read * 100))}%` }} />
                    </div>
                  )}
                </div>
              )}

              {/* 체험 캡은 서비스 총량이 아니라 사람별이다 — 막대 대신 사람 수를 글로 */}
              {ov.trial && (
                <div className="adm-meter-row">
                  <div className="adm-meter-head">
                    <span>체험 AI</span>
                    <em>{ov.trial.exhausted > 0 || ov.trial.nearCap > 0
                      ? <>다 쓴 사람 <strong>{ov.trial.exhausted}명</strong> · 곧 다 쓸 사람 <strong>{ov.trial.nearCap}명</strong></>
                      : '다 쓴 사람이 없습니다'}</em>
                  </div>
                </div>
              )}

              {!ov.aiMissing && (
                <details className="adm-more">
                  <summary>자세히</summary>
                  {ov.quota.map(q => (
                    <p className="adm-note" key={q.provider}>
                      <strong>{q.label}</strong>: 14일 {q.total}회{q.totalFailures > 0 ? ` · 14일 시도 실패 ${q.totalFailures}` : ''} · {q.limitNote}
                      {q.topCaller ? ` · 최다 호출 ${q.topCaller}` : ''}
                      {q.fail && q.fail.recovered ? ` · ${q.fail.text}` : ''}
                    </p>
                  ))}
                  {ov.firestore && !ov.firestore.unavailable && (
                    <p className="adm-note"><strong>Firestore</strong>: 오늘 쓰기 {ov.firestore.write.toLocaleString()}회</p>
                  )}
                  {ov.trial && (
                    <p className="adm-note"><strong>체험 AI</strong>: 한 사람이 {ov.trial.periodDays}일에 {ov.trial.cap}회 · 체험자 {ov.trial.users} · 창 활성 {ov.trial.active} · 누적 {ov.trial.usedSum}회</p>
                  )}
                  {/* 미터는 '오늘 얼마나', 추세는 '새고 있나' 를 답한다 */}
                  {ov.series?.firestoreRead?.points?.length >= 7 && (
                    <div className="adm-meter-row">
                      <TrendChart
                        points={ov.series.firestoreRead.points}
                        unavailable={ov.series.unavailable}
                        emptyNote="추세를 불러오지 못했습니다." />
                      <p className="adm-note adm-m0">Firestore 읽기 30일</p>
                    </div>
                  )}
                  <p className="adm-note">
                    <strong>시도 실패는 그 자체로 장애가 아닙니다</strong> — 1순위 모델이 503이면 2순위로 넘겨 다시 시도하므로
                    흡수된 재시도도 여기 들어갑니다. 내용이 실제로 상했는지는 자동화 실행의 성능 저하로 봅니다.
                  </p>
                  <p className="adm-note">
                    Firestore 수치는 Cloud Monitoring 집계이고, 한도는 공표된 무료 티어 값이라 <strong>참고치</strong>입니다.
                  </p>
                </details>
              )}
            </section>

            {/* ReLearn 활동 — 구 '최근 데일리 발송 추이' 자리(오너 승인 2026-12-08) */}
            <RelearnActivity data={relearn} loadError={relearnErr} lastLog={emailLogs?.[0]} logOk={got.mail} />
            </div>
          </div>
        )}

        {activeTab === 'subscribers' && (
          <div>
            <div className="admin-section-header">
              <h2>구독자 및 메일링 관리</h2>
              <button className="admin-btn-secondary" onClick={exportCsv}><Icon name="download" /> 구독자 CSV 내보내기</button>
            </div>

            <section className="adm-panel">
              <div className="adm-panel-head">
                <h3>수동 이메일 발송 (테스트)</h3>
              </div>
              <div className="admin-test-send-form">
                <input id="test-email-input" type="email" placeholder="수신 이메일"
                  value={testEmail} onChange={e => setTestEmail(e.target.value)} />
                <button className="admin-btn-primary" onClick={sendTestEmail}><Icon name="mail" /> 발송</button>
              </div>
              {sendStatus && <div className={`admin-send-status ${sendStatus.type}`}>{sendStatus.msg}</div>}
            </section>

            <section className="adm-panel">
              <div className="adm-panel-head">
                <h3>발송 이력</h3>
                <span className="adm-panel-aside">{got.mail ? `${emailLogs.length}회` : '–'}</span>
              </div>
            <div className="admin-table-wrap" >
              <table className="admin-table">
                <thead><tr><th>날짜</th><th>제목</th><th className="is-num">수신</th><th className="is-num">성공</th><th>발송 시각</th></tr></thead>
                <tbody>
                  {emailLogs.map((log, i) => (
                    <tr key={i}>
                      <td>{log.date}</td>
                      <td className="admin-subject-cell">{log.subject || '-'}</td>
                      <td className="is-num">{log.totalRecipients || 0}</td>
                      <td className="is-num">{log.successCount || 0}</td>
                      <td>{log.sentAt ? new Date(log.sentAt).toLocaleString('ko') : '-'}</td>
                    </tr>
                  ))}
                  {got.mail === undefined && <tr><td colSpan={5}>불러오는 중</td></tr>}
                  {got.mail === false && (
                    <EmptyRow colSpan={5} ok={false} lead="발송 이력을 불러오지 못했습니다."
                      why="이력이 없다는 뜻이 아닙니다. 발송됐는지는 이 화면만으로 알 수 없습니다.">
                      <button type="button" className="admin-btn-secondary" onClick={loadEmailLogs}>다시 불러오기</button>
                    </EmptyRow>
                  )}
                  {got.mail && emailLogs.length === 0 && (
                    <EmptyRow colSpan={5} ok={false} lead="발송 이력이 없습니다 — 매일 자동 발송이므로 비어 있으면 어딘가 멈췄습니다."
                      why="Scheduler, composer, 발송 중 어디서 멈췄는지는 대시보드의 자동화 실행이 말합니다.">
                      <button type="button" className="admin-btn-secondary" onClick={() => setActiveTab('overview')}>대시보드 자동화 실행 보기</button>
                    </EmptyRow>
                  )}
                </tbody>
              </table>
            </div>
            </section>

            <section className="adm-panel">
              <div className="adm-panel-head">
                <h3>구독자 목록</h3>
                <span className="adm-panel-aside">{subscribers.length}명</span>
              </div>
              <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>이메일</th><th>상태</th><th>구독일</th><th>가입 경로</th></tr></thead>
                <tbody>
                  {subscribers.map((sub, i) => (
                    <tr key={i}>
                      <td className="admin-email-cell">{sub.email}</td>
                      <td><span className={`admin-status-badge ${sub.status}`}>{sub.status === 'active' ? '활성' : '해지'}</span></td>
                      <td>{sub.subscribedAt ? new Date(sub.subscribedAt).toLocaleDateString('ko') : '-'}</td>
                      <td>{sub.source || '-'}</td>
                    </tr>
                  ))}
                  {subscribers.length === 0 && (
                    <EmptyRow colSpan={4} ok lead="구독자가 없습니다 — 초기 상태입니다."
                      why="홈과 ReLearn 지면의 구독 폼이 행을 만듭니다." />
                  )}
                </tbody>
              </table>
            </div>
            </section>
          </div>
        )}

        {activeTab === 'waymark' && isSuperAdmin && (
          <div>
            <div className="admin-section-header">
              <h2>체험신청 현황</h2>
              <button className="admin-btn-secondary" onClick={loadWaymarkAccess}>새로고침</button>
            </div>
            {/* 대시보드 Q 패널과 같은 규격이다 — 탭마다 구조가 다르면 탭을 옮길 때마다
                화면을 다시 읽어야 한다. 머리의 aside 는 §3-8 이 정의한 "이 탭이 답하는
                질문"의 답을 한 줄로 얹은 것이다 — 통일이 곧 정보 추가가 되게. */}
            <section className="adm-panel">
              <div className="adm-panel-head">
                <h3>신청 목록</h3>
                <span className="adm-panel-aside">대기 {waymarkAccess.pending} · 승인 {waymarkAccess.approved} · 전체 {waymarkAccess.total}</span>
              </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>이메일</th><th>상태</th><th>신청일</th><th>초대메일</th><th>관리</th></tr></thead>
                <tbody>
                  {waymarkUsers.length === 0 && (
                    <EmptyRow colSpan={5} ok lead="대기 중인 신청이 없습니다 — 정상입니다."
                      why="Waymark 소개 지면에서 체험을 신청하면 행이 생깁니다." />
                  )}
                  {waymarkUsers.map((u) => (
                    <tr key={u.uid}>
                      <td className="admin-email-cell">{u.email || u.uid.slice(0, 8)}</td>
                      <td>{WM_STATUS[u.accessStatus] || u.accessStatus}</td>
                      <td>{u.requestedAt ? new Date(u.requestedAt).toLocaleString('ko-KR') : '-'}</td>
                      <td>{u.inviteSentAt ? '발송됨' : '-'}</td>
                      <td>
                        {u.accessStatus === 'approved' ? (
                          <button className="admin-btn-secondary" onClick={() => rejectWaymark(u.uid)}>해제</button>
                        ) : (
                          <>
                            <button className="admin-btn-primary btn-primary" onClick={() => approveWaymark(u.uid)}>승인</button>
                            {' '}
                            <button className="admin-btn-secondary" onClick={() => rejectWaymark(u.uid)}>거절</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </section>
          </div>
        )}

        {activeTab === 'admins' && isSuperAdmin && (
          <div>
            <div className="admin-section-header">
              <h2>관리자 계정 관리</h2>
              <button className="admin-btn-primary btn-primary" onClick={openCreateAdmin}><Icon name="plus" /> 관리자 추가</button>
            </div>
            {/* 대시보드 Q 패널과 같은 규격이다 — 탭마다 구조가 다르면 탭을 옮길 때마다
                화면을 다시 읽어야 한다. 머리의 aside 는 §3-8 이 정의한 "이 탭이 답하는
                질문"의 답을 한 줄로 얹은 것이다 — 통일이 곧 정보 추가가 되게. */}
            <section className="adm-panel">
              <div className="adm-panel-head">
                <h3>계정 목록</h3>
                <span className="adm-panel-aside">{admins.length}명 · super_admin {admins.filter(a => a.role === 'super_admin').length}</span>
              </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>이메일</th><th>이름</th><th>역할</th><th>생성일</th><th>최근 로그인</th><th>관리</th></tr></thead>
                <tbody>
                  {admins.map((admin, i) => (
                    <tr key={i}>
                      <td className="admin-email-cell">
                        {admin.email}
                        {admin.email === adminEmail && <span className="admin-me-badge">나</span>}
                      </td>
                      <td>{admin.displayName || <span className="adm-muted">—</span>}</td>
                      <td><span className={`admin-role-badge ${admin.role}`}>{ROLE_LABEL[admin.role] || admin.role}</span></td>
                      <td>{admin.createdAt ? new Date(admin.createdAt).toLocaleDateString('ko') : '—'}</td>
                      <td>{admin.lastSignIn ? new Date(admin.lastSignIn).toLocaleDateString('ko') : '—'}</td>
                      <td className="admin-actions-cell">
                        {admin.uid && (
                          <>
                            <button className="admin-action-btn edit" onClick={() => openEditAdmin(admin)} title="수정"><Icon name="pen" label="수정" /></button>
                            {admin.email !== adminEmail && (
                              deleteConfirm === admin.uid ? (
                                <span className="admin-delete-confirm">
                                  <button className="admin-action-btn confirm-yes" onClick={() => handleDeleteAdmin(admin.uid)}>삭제</button>
                                  <button className="admin-action-btn confirm-no" onClick={() => setDeleteConfirm(null)}>취소</button>
                                </span>
                              ) : (
                                <button className="admin-action-btn delete" onClick={() => setDeleteConfirm(admin.uid)} title="삭제"><Icon name="trash" label="삭제" /></button>
                              )
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                  {admins.length === 0 && (
                    <EmptyRow colSpan={6} ok={false} lead="관리자 계정이 없습니다 — 최소 1명(지금 로그인한 계정)은 있어야 하므로 조회 실패일 가능성이 높습니다."
                      why="목록은 admin_config/settings.admins 화이트리스트를 읽습니다.">
                      <button type="button" className="admin-btn-secondary" onClick={loadAdmins}>다시 불러오기</button>
                    </EmptyRow>
                  )}
                </tbody>
              </table>
            </div>
            </section>
          </div>
        )}

        {activeTab === 'content' && (
          <div>
            <div className="admin-section-header">
              <h2>배움 콘텐츠</h2>
              {contentSubTab === 'legacy' && (
                <button className="admin-btn-primary btn-primary" onClick={openCreateContent}><Icon name="plus" /> 수동 발행</button>
              )}
            </div>

            {/* 서브탭 토글 — track(자동 생성)이 기본 운영 대상.
                인라인 8속성으로 직접 그리던 것을 공용 세그먼트 컨트롤로 교체(2026-11-29). */}
            <div className="adm-tabs is-bare">
              {[{ id: 'track', label: '테크 트랙' }, { id: 'legacy', label: '수동 콘텐츠' }, { id: 'pipeline', label: '수집 파이프라인' }].map(st => (
                <button
                  key={st.id}
                  type="button"
                  className={`adm-tab ${contentSubTab === st.id ? 'active' : ''}`}
                  onClick={() => setContentSubTab(st.id)}
                >{st.label}</button>
              ))}
            </div>

            {/* 수집 파이프라인 현황 (collector — 읽기 전용) */}
            {contentSubTab === 'pipeline' && pipeline && (
              /* 구 화면은 StatCard 2장(아이콘 → 큰 숫자 → 라벨)이었다. 패널 안에 또
                 카드를 넣는 꼴이라 §10-6 의 "상자 안의 상자"였고, 카드마다 액센트를
                 배정하는 §10-2 금지 패턴도 남아 있었다. 대시보드 Q1 이 같은 질문에
                 잡 7종 × 14일로 답하므로 여기는 collector 한 줄이면 된다 —
                 다만 **누적 데일리는 이 화면에만 있는 수치**라 aside 로 보존한다. */
              <section className="adm-panel">
                <div className="adm-panel-head">
                  <h3>수집 파이프라인</h3>
                  <span className="adm-panel-aside">누적 {pipeline.totalDates ?? '–'}일</span>
                </div>
                <div className="adm-meter-row">
                  <div className="adm-meter-head">
                    <span>Collector</span>
                    {/* 색 단독 금지(§10-2) — 아이콘 + 단어 + 색 삼중 */}
                    <span className={`adm-tag ${pipeline.collector.status === 'success' ? 'is-ok' : 'is-warn'}`}>
                      <Icon name={pipeline.unavailable ? 'warning' : pipeline.collector.status === 'success' ? 'check' : 'timer'} size={12} />
                      {pipeline.unavailable ? '불러오지 못했습니다' : pipeline.collector.status === 'success' ? '정상' : '대기'}
                    </span>
                  </div>
                </div>
                <p className="adm-note adm-m0">최근 7일 수집</p>
                <div className="admin-recent-dates">
                  {pipeline.unavailable && <span className="adm-note adm-m0">불러오지 못해 날짜를 알 수 없습니다.</span>}
                  {(pipeline.recentDates || []).map(d => (<span key={d} className="admin-date-chip">{d}</span>))}
                </div>
                <p className="adm-note">잡 7종 전체의 실행 이력은 <strong>대시보드 자동화 실행</strong>이 14일 격자로 보여줍니다 — 여기는 수집 하나입니다.</p>
              </section>
            )}

            {/* 수동 콘텐츠 (Signal + Study) */}
            {contentSubTab === 'legacy' && (
              <section className="adm-panel">
                <div className="adm-panel-head">
                  <h3>수동 콘텐츠</h3>
                  <span className="adm-panel-aside">{dailyContent.length}일</span>
                </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>날짜</th><th>IT 시그널</th><th>AI 프롬프트</th><th>일본어 문장</th><th>관리</th></tr></thead>
                  <tbody>
                    {dailyContent.map((item, i) => (
                      <tr key={i}>
                        <td>{item.date}</td>
                        <td>{item.signal?.articles?.length || 0}건</td>
                        <td>{item.study?.prompt_snippet ? '' : ''}</td>
                        <td className="admin-subject-cell">{item.study?.sentence_jp || '-'}</td>
                        <td className="admin-actions-cell">
                          <button className="admin-action-btn edit" onClick={() => openEditContent(item)} title="수정"><Icon name="pen" label="수정" /></button>
                        </td>
                      </tr>
                    ))}
                    {dailyContent.length === 0 && (
                      <EmptyRow colSpan={5} ok lead="수동 콘텐츠가 없습니다 — 수동 운영이라 비어 있을 수 있습니다."
                        why="'수동 발행'으로 날짜를 추가하면 행이 생깁니다. 이 콘텐츠는 메일 발송 소스를 겸합니다." />
                    )}
                  </tbody>
                </table>
              </div>
              </section>
            )}

            {/* 테크 트랙 모니터링 (tech-composer) */}
            {contentSubTab === 'track' && (
              <div>
                {/* 상태 배너 */}
                <div className="adm-panel is-row">
                  <div className="adm-panel-meta">
                    <span className="adm-muted"><Icon name="timer" /> 스케줄: <strong className="adm-accent">{trackStatus?.schedule || '매일 06:45 (Asia/Seoul)'}</strong></span>
                    <span className="adm-muted">index v: <strong className="adm-accent">{trackStatus?.indexVersion ?? '—'}</strong></span>
                    <span className="adm-muted">
                      최근 실행: {trackJobStatus?.exists ? (
                        <strong style={{ color: trackJobStatus.status === 'succeeded' ? 'var(--admin-green)' : trackJobStatus.status === 'failed' ? 'var(--admin-red)' : 'var(--admin-orange)' }}>
                          {trackJobStatus.status === 'succeeded' ? '성공' : trackJobStatus.status === 'failed' ? '실패' : '실행중'}
                          {trackJobStatus.completionTime ? ` · ${new Date(trackJobStatus.completionTime).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}
                        </strong>
                      ) : <strong className="adm-muted">기록 없음</strong>}
                    </span>
                  </div>
                  <div className="adm-panel-actions">
                    <button className="admin-btn-primary btn-primary" onClick={loadTrackStatus} disabled={trackLoading}><Icon name="cycle" /> 새로고침</button>
                    <button className="admin-btn-primary btn-primary" onClick={runTechComposer} disabled={trackRunning}>
                      {trackRunning ? '실행 중…' : '지금 생성'}
                    </button>
                  </div>
                </div>

              <section className="adm-panel">
                <div className="adm-panel-head">
                  <h3>트랙 피드</h3>
                  <span className="adm-panel-aside">{(trackStatus?.rows || []).length}일</span>
                </div>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead><tr><th>날짜</th><th>주니어</th><th>시니어</th><th>도메인</th><th>AC 완성</th><th>상태</th><th>관리</th></tr></thead>
                    <tbody>
                      {trackLoading && (<tr><td colSpan={7} className="admin-empty">불러오는 중…</td></tr>)}
                      {!trackLoading && (trackStatus?.rows || []).map((row, i) => {
                        const badge = row.status === 'ok'
                          ? { t: '정상', c: 'var(--admin-green)' }
                          : row.status === 'partial' ? { t: '부분', c: 'var(--admin-orange)' } : { t: '미생성', c: 'var(--admin-red)' };
                        const cell = (tk) => tk.exists
                          ? `${tk.cardCount}카드 · ${tk.generatedAt ? new Date(tk.generatedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '-'}`
                          : '—';
                        const acTotal = (row.junior.acTotal || 0) + (row.senior.acTotal || 0);
                        const acDone = (row.junior.acComplete || 0) + (row.senior.acComplete || 0);
                        return (
                          <tr key={i}>
                            <td><span className="admin-date-chip">{row.date}</span></td>
                            <td>{cell(row.junior)}</td>
                            <td>{cell(row.senior)}</td>
                            <td style={{ fontSize: 'var(--afs-sm)', color: 'var(--admin-text-muted)' }}>{(row.junior.domains || []).join(', ') || '—'}</td>
                            <td>{acTotal ? `${acDone}/${acTotal}` : '—'}</td>
                            <td><strong style={{ color: badge.c }}>{badge.t}</strong></td>
                            <td className="admin-actions-cell">
                              <button className="admin-action-btn edit" onClick={() => openTrackDetail(row.date)} title="상세 검수"><Icon name="search" label="상세 검수" /></button>
                            </td>
                          </tr>
                        );
                      })}
                      {!trackLoading && (trackStatus?.rows || []).length === 0 && (
                        <EmptyRow colSpan={7} ok={false} lead="트랙 피드가 없습니다 — tech-composer가 매일 자동 생성하므로 비어 있으면 점검이 필요합니다."
                          why="잡이 돌았는지는 대시보드의 자동화 실행에서 봅니다. 즉시 채우려면 수동 생성을 돌립니다." />
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              </div>
            )}
          </div>
        )}

        {/* 트랙 상세 검수 모달 — 기존 모달 시스템 재사용(2026-11-29) */}
        {trackDetail && (
          <div className="admin-modal-overlay" onClick={() => setTrackDetail(null)}>
            <div className="admin-modal is-wide" onClick={e => e.stopPropagation()}>
              <div className="admin-modal-header">
                <h3>트랙 피드 검수 — {trackDetail.date}</h3>
                <button className="admin-modal-close" onClick={() => setTrackDetail(null)}><Icon name="close" label="닫기" /></button>
              </div>
              <div className="admin-modal-body">
                {trackDetailLoading ? (
                  <div className="admin-empty">불러오는 중…</div>
                ) : (
                  ['junior', 'senior'].map(tk => (
                    <div key={tk} className="adm-track-group">
                      <h4>
                        {tk === 'junior' ? '주니어-미드' : '시니어-리더'} {trackDetail[tk] ? `(${(trackDetail[tk].cards || []).length}카드)` : '(없음)'}
                      </h4>
                      {!trackDetail[tk] && <div className="adm-card-summary">피드 없음</div>}
                      {(trackDetail[tk]?.cards || []).map(card => (
                        <div key={card.id} className="adm-card">
                          <div className="adm-card-meta">{card.domain} · {(card.tags || []).map(t => '#' + t).join(' ')}</div>
                          <div className="adm-card-title">{card.title}</div>
                          <div className="adm-card-summary">{card.summary}</div>
                          {card.learning && (card.learning.concept || (card.learning.key_points || []).length > 0) && (
                            <div className="adm-learn">
                              <div className="adm-learn-head"><Icon name="book" /> 학습</div>
                              {card.learning.concept && <div className="adm-learn-body">{card.learning.concept}</div>}
                              {(card.learning.key_points || []).length > 0 && (
                                <ul>
                                  {card.learning.key_points.map((pt, i) => (<li key={i}>{pt}</li>))}
                                </ul>
                              )}
                            </div>
                          )}
                          {card.action_challenge && (
                            <div className="adm-card-task">
                              <Icon name="target" /> {card.action_challenge.title}
                              <ol>
                                {(card.action_challenge.tasks || []).map(tsk => (<li key={tsk.seq}>{tsk.text}</li>))}
                              </ol>
                            </div>
                          )}
                          {card.sourceUrl && (
                            <a href={card.sourceUrl} target="_blank" rel="noopener noreferrer" className="adm-card-link">
                              <Icon name="link" /> {card.sourceName || '원문'} 읽기 <Icon name="arrowRight" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'pacenotes' && (
          <div>
            <div className="admin-section-header"><h2>학습자 현황</h2></div>
            {/* 대시보드 Q 패널과 같은 규격이다 — 탭마다 구조가 다르면 탭을 옮길 때마다
                화면을 다시 읽어야 한다. 머리의 aside 는 §3-8 이 정의한 "이 탭이 답하는
                질문"의 답을 한 줄로 얹은 것이다 — 통일이 곧 정보 추가가 되게. */}
            <section className="adm-panel">
              <div className="adm-panel-head">
                <h3>학습자 목록</h3>
                <span className="adm-panel-aside">{pacers.length}명</span>
              </div>
            <div className="admin-table-wrap" >
              <table className="admin-table">
                <thead><tr><th>이메일</th><th className="is-num">최근 활동(일/주)</th><th className="is-num">현재 미션(개)</th><th className="is-num">완료(개)</th></tr></thead>
                <tbody>
                  {pacers.map((l, i) => (
                    <tr key={i}>
                      <td className="admin-email-cell">{l.email}</td>
                      <td className="is-num"><strong>{l.lastActivity}</strong></td>
                      <td className="is-num">{l.currentTasks}</td>
                      <td className="is-num">{l.completedTasks}</td>
                    </tr>
                  ))}
                  {pacers.length === 0 && (
                    <EmptyRow colSpan={4} ok lead="학습자가 없습니다 — 초기 상태입니다."
                      why="ReLearn 가입자가 미션을 시작하면 행이 생깁니다." />
                  )}
                </tbody>
              </table>
            </div>
            </section>

            {/* 대시보드 Q 패널과 같은 규격이다 — 탭마다 구조가 다르면 탭을 옮길 때마다
                화면을 다시 읽어야 한다. 머리의 aside 는 §3-8 이 정의한 "이 탭이 답하는
                질문"의 답을 한 줄로 얹은 것이다 — 통일이 곧 정보 추가가 되게. */}
            <section className="adm-panel">
              <div className="adm-panel-head">
                <h3>유저 커스텀 목표 인사이트</h3>
                <span className="adm-panel-aside">{paceInsights.length}건</span>
              </div>
            <p className="adm-lead">
              학습자들이 AI 추천에 의존하지 않고 직접 등록한 목표들을 분석하여, 향후 서비스 및 AI 추천 고도화에 활용할 수 있습니다.
            </p>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>기간 (일/주)</th><th>등록된 목표 (Title)</th><th>달성 여부</th></tr></thead>
                <tbody>
                  {paceInsights.map((insight, i) => (
                    <tr key={i}>
                      <td><span className="admin-date-chip">{insight.period}</span></td>
                      <td className="adm-accent">{insight.title}</td>
                      <td>
                        {insight.completed
                          ? <span style={{ color: 'var(--admin-green)', fontWeight: 'bold' }}>달성 완료</span>
                          : <span className="adm-muted">진행 중</span>}
                      </td>
                    </tr>
                  ))}
                  {paceInsights.length === 0 && (
                    <EmptyRow colSpan={3} ok lead="직접 등록한 목표가 없습니다."
                      why="학습자가 커스텀 목표를 세우면 행이 생깁니다. 비어 있다는 것은 전원이 AI 추천 풀만 쓰고 있다는 뜻입니다." />
                  )}
                </tbody>
              </table>
            </div>
            </section>
          </div>
        )}

        {activeTab === 'pacenote_pool' && (
          <div>
            <div className="admin-section-header">
              <h2>AI 추천 풀 관리</h2>
              <button className="admin-btn-primary btn-primary" onClick={openCreatePool}><Icon name="plus" /> 항목 수동 추가</button>
            </div>

            <div className="adm-panel is-callout">
              <h3 className="adm-callout-title">파이프라인 최근 실행 로그</h3>
              {paceMeta && paceMeta.lastRunTime ? (
                <>
                  <p className="adm-callout-line"><strong>실행 일시:</strong> {new Date(paceMeta.lastRunTime).toLocaleString()}</p>
                  <p className="adm-callout-line is-detail"><strong>상세 내역:</strong> {paceMeta.lastRunLog}</p>
                </>
              ) : (
                <p className="adm-callout-line is-detail">아직 파이프라인이 실행되지 않아 기록된 로그가 없습니다.</p>
              )}
            </div>
            <p className="adm-lead">
              LLM 파이프라인이 매일 생성하는 목표들이 누적되며, 사용자는 이 풀에서 무작위 3개를 추천받습니다.
            </p>
            <section className="adm-panel">
              <div className="adm-panel-head">
                <h3>추천 항목</h3>
                <span className="adm-panel-aside">{pacePool.length}개</span>
              </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>카테고리</th><th>목표 (Title)</th><th>상태</th><th>생성일</th><th>관리</th></tr></thead>
                <tbody>
                  {pacePool.map((item, i) => (
                    <tr key={i}>
                      <td><span className="admin-date-chip is-tinted" style={{ backgroundColor: item.color || undefined }}>{item.category}</span></td>
                      <td className="admin-subject-cell" style={{ opacity: item.isActive === false ? 0.5 : 1 }}>{typeof item.title === 'object' ? item.title.ko : item.title}</td>
                      <td>{item.isActive !== false ? '활성' : '비활성'}</td>
                      <td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString('ko') : '-'}</td>
                      <td className="admin-actions-cell">
                        <button className="admin-action-btn edit" onClick={() => openEditPool(item)} title="수정"><Icon name="pen" label="수정" /></button>
                        <button className="admin-action-btn delete" onClick={() => handleDeletePool(item.id)} title="삭제"><Icon name="trash" label="삭제" /></button>
                      </td>
                    </tr>
                  ))}
                  {pacePool.length === 0 && (
                    <EmptyRow colSpan={5} ok={false} lead="추천 항목이 없습니다 — 풀이 비면 신규 학습자에게 추천할 미션이 없습니다."
                      why="'항목 수동 추가'로 목표를 넣고 AI 완역으로 en·ja를 채웁니다." />
                  )}
                </tbody>
              </table>
            </div>
            </section>
          </div>
        )}

        {/* Pool Modal */}
        {poolModal && (
          <div className="admin-modal-overlay" onClick={() => setPoolModal(null)}>
            <div className="admin-modal" onClick={e => e.stopPropagation()}>
              <div className="admin-modal-header">
                <h3>{poolModal === 'create' ? '추천 항목 추가' : '추천 항목 수정'}</h3>
                <button className="admin-modal-close" onClick={() => setPoolModal(null)}><Icon name="close" label="닫기" /></button>
              </div>
              <form onSubmit={handlePoolSubmit}>
                <div className="admin-modal-body">
                  <div className="adm-tabs is-bare is-split">
                    <div style={{ display: 'flex' }}>
                      {['ko', 'en', 'ja'].map(lang => (
                        <button
                          key={lang}
                          type="button"
                          className={`adm-tab ${poolFormLocale === lang ? 'active' : ''}`}
                          onClick={() => setPoolFormLocale(lang)}
                        >
                          {lang.toUpperCase()}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="admin-btn-primary btn-primary"
                      onClick={handlePoolAiTranslate}
                      className="adm-btn-compact"
                    >
                      <Icon name="core" /> AI 자동 완역 (en / ja)
                    </button>
                  </div>
                  <label className="admin-form-label">목표 (Title - {poolFormLocale.toUpperCase()})
                    <input type="text" required value={poolForm.title[poolFormLocale] || ''} onChange={e => setPoolForm({ ...poolForm, title: { ...poolForm.title, [poolFormLocale]: e.target.value } })} />
                  </label>
                  <label className="admin-form-label">카테고리
                    <select required value={poolForm.category} onChange={e => setPoolForm({ ...poolForm, category: e.target.value })} className="adm-select">
                      <option value="">카테고리 선택</option>
                      {PACENOTE_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </label>
                  <label className="admin-form-label">컬러 (Hex)
                    <input type="text" required value={poolForm.color} onChange={e => setPoolForm({ ...poolForm, color: e.target.value })} />
                  </label>
                  <label className="admin-form-label" style={{ flexDirection: 'row', alignItems: 'center' }}>
                    활성화 여부 (추천 리스트 노출)
                    <input type="checkbox" className="adm-check" checked={poolForm.isActive} onChange={e => setPoolForm({ ...poolForm, isActive: e.target.checked })} />
                  </label>
                  {poolAction && <div className={`admin-send-status ${poolAction.type}`}>{poolAction.msg}</div>}
                </div>
                <div className="admin-modal-footer">
                  <button type="button" className="admin-btn-secondary btn-secondary" onClick={() => setPoolModal(null)}>취소</button>
                  <button type="submit" className="admin-btn-primary btn-primary">저장</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Admin Create/Edit Modal */}
        {adminModal && (
          <AdminModal
            mode={adminModal === 'create' ? 'create' : 'edit'}
            form={adminForm} setForm={setAdminForm}
            action={adminAction} onSubmit={handleAdminSubmit}
            onClose={() => setAdminModal(null)}
            showRole={true}
          />
        )}

        {/* Profile Modal */}
        {profileModal && (
          <div className="admin-modal-overlay" onClick={() => setProfileModal(false)}>
            <div className="admin-modal" onClick={e => e.stopPropagation()}>
              <div className="admin-modal-header">
                <h3>마이페이지</h3>
                <button className="admin-modal-close" onClick={() => setProfileModal(false)}><Icon name="close" label="닫기" /></button>
              </div>
              <form onSubmit={handleProfileSubmit}>
                <div className="admin-modal-body">
                  <div className="admin-profile-card">
                    <div className="admin-profile-avatar-lg"><Icon name="user" size={36} /></div>
                    <div className="admin-profile-detail">
                      <div className="admin-profile-email-lg">{profile?.email}</div>
                      <span className={`admin-role-badge ${profile?.role}`}>{ROLE_LABEL[profile?.role] || profile?.role}</span>
                    </div>
                  </div>
                  <div className="admin-profile-meta">
                    <span>가입: {profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString('ko') : '—'}</span>
                    <span>최근 접속: {profile?.lastSignIn ? new Date(profile.lastSignIn).toLocaleDateString('ko') : '—'}</span>
                  </div>
                  <label className="admin-form-label">
                    이름
                    <input type="text" value={profileForm.displayName}
                      onChange={e => setProfileForm(f => ({ ...f, displayName: e.target.value }))}
                      placeholder="표시 이름" />
                  </label>
                  <label className="admin-form-label">
                    새 비밀번호
                    <input type="password" value={profileForm.password}
                      onChange={e => setProfileForm(f => ({ ...f, password: e.target.value }))}
                      placeholder="변경하지 않으려면 비워두세요" minLength={8} />
                  </label>
                  {profileAction && (
                    <div className={`admin-send-status ${profileAction.type}`}>{profileAction.msg}</div>
                  )}
                </div>
                <div className="admin-modal-footer">
                  <button type="button" className="admin-btn-secondary btn-secondary" onClick={() => setProfileModal(false)}>닫기</button>
                  <button type="submit" className="admin-btn-primary btn-primary">저장</button>
                </div>
              </form>
            </div>
          </div>
        )}
        {/* Content Create/Edit Modal */}
        {contentModal && (
          <div className="admin-modal-overlay" onClick={() => setContentModal(null)}>
            <div className="admin-modal" style={{ maxWidth: 600 }} onClick={e => e.stopPropagation()}>
              <div className="admin-modal-header">
                <h3>{contentModal.mode === 'create' ? '콘텐츠 수동 발행' : '콘텐츠 수정'}</h3>
                <button className="admin-modal-close" onClick={() => setContentModal(null)}><Icon name="close" label="닫기" /></button>
              </div>
              <form onSubmit={handleContentSubmit}>
                <div className="admin-modal-body">
                  <div className="adm-row-between">
                    <div className="adm-tabs is-bare is-flush">
                      {['ko', 'en', 'ja'].map(lang => (
                        <button
                          key={lang}
                          type="button"
                          className={`adm-tab ${contentFormLocale === lang ? 'active' : ''}`}
                          onClick={() => setContentFormLocale(lang)}
                        >
                          {lang.toUpperCase()}
                        </button>
                      ))}
                    </div>
                    <span style={{ fontSize: 'var(--afs-sm)', color: 'var(--text-muted)' }}>* 다국어 입력 선택</span>
                  </div>

                  <div className="adm-tabs">
                    <button type="button" className={`adm-tab ${contentModalTab === 'basic' ? 'active' : ''}`} onClick={() => setContentModalTab('basic')}><Icon name="calendar" /> 기본 정보</button>
                    <button type="button" className={`adm-tab ${contentModalTab === 'signal' ? 'active' : ''}`} onClick={() => setContentModalTab('signal')}><Icon name="news" /> IT Signal</button>
                    <button type="button" className={`adm-tab ${contentModalTab === 'prompt' ? 'active' : ''}`} onClick={() => setContentModalTab('prompt')}><Icon name="prompt" /> AI 프롬프트</button>
                    <button type="button" className={`adm-tab ${contentModalTab === 'jp' ? 'active' : ''}`} onClick={() => setContentModalTab('jp')}>일본어</button>
                  </div>

                  {contentModalTab === 'basic' && (
                    <>
                      <label className="admin-form-label">
                        날짜 (YYYY-MM-DD)
                        <input type="text" value={contentForm.date} onChange={e => setContentForm({...contentForm, date: e.target.value})} required disabled={contentModal.mode === 'edit'} />
                      </label>
                      <label className="admin-form-label">
                        공통 테마 (선택 - {contentFormLocale.toUpperCase()})
                        <input type="text" value={contentForm.study?.theme[contentFormLocale] || ''} onChange={e => setContentForm({...contentForm, study: {...contentForm.study, theme: { ...contentForm.study.theme, [contentFormLocale]: e.target.value }}})} />
                      </label>
                    </>
                  )}

                  {contentModalTab === 'signal' && (
                    <>
                      <label className="admin-form-label">
                        아티클 목록 (JSON 배열 - title, insight, summary, url, og_image, category 등)
                        <textarea value={contentForm.articles} onChange={e => setContentForm({...contentForm, articles: e.target.value})} rows={10} className="adm-mono" />
                      </label>
                    </>
                  )}

                  {contentModalTab === 'prompt' && (
                    <>
                      <label className="admin-form-label">
                        프롬프트 스니펫
                        <textarea value={contentForm.study?.prompt_snippet || ''} onChange={e => setContentForm({...contentForm, study: {...contentForm.study, prompt_snippet: e.target.value}})} rows={4} className="adm-mono" />
                      </label>
                      <label className="admin-form-label">
                        상세 설명 ({contentFormLocale.toUpperCase()})
                        <textarea value={contentForm.study?.explanation[contentFormLocale] || ''} onChange={e => setContentForm({...contentForm, study: {...contentForm.study, explanation: { ...contentForm.study.explanation, [contentFormLocale]: e.target.value }}})} rows={3} />
                      </label>
                      <label className="admin-form-label">
                        파라미터 설정 (JSON 배열 - name, description)
                        <textarea value={contentForm.parameters} onChange={e => setContentForm({...contentForm, parameters: e.target.value})} rows={4} className="adm-mono" />
                      </label>
                    </>
                  )}

                  {contentModalTab === 'jp' && (
                    <>
                      <label className="admin-form-label">
                        일본어 원문
                        <textarea value={contentForm.study?.sentence_jp || ''} onChange={e => setContentForm({...contentForm, study: {...contentForm.study, sentence_jp: e.target.value}})} rows={2} />
                      </label>
                      <label className="admin-form-label">
                        요미가나
                        <textarea value={contentForm.study?.sentence_furigana || ''} onChange={e => setContentForm({...contentForm, study: {...contentForm.study, sentence_furigana: e.target.value}})} rows={2} />
                      </label>
                      <label className="admin-form-label">
                        해석 (Translation - {contentFormLocale.toUpperCase()})
                        <textarea value={contentForm.study?.sentence_kr[contentFormLocale] || ''} onChange={e => setContentForm({...contentForm, study: {...contentForm.study, sentence_kr: { ...contentForm.study.sentence_kr, [contentFormLocale]: e.target.value }}})} rows={2} />
                      </label>
                      <label className="admin-form-label">
                        문장 한국어 발음
                        <textarea value={contentForm.study?.sentence_pronunciation_kr || ''} onChange={e => setContentForm({...contentForm, study: {...contentForm.study, sentence_pronunciation_kr: e.target.value}})} rows={2} placeholder="예: 사이킨노 에-아이..." />
                      </label>
                      <label className="admin-form-label">
                        단어장 (JSON 배열 - word, reading, pronunciation_kr, meaning)
                        <textarea value={contentForm.vocabulary} onChange={e => setContentForm({...contentForm, vocabulary: e.target.value})} rows={4} className="adm-mono" />
                      </label>
                      <label className="admin-form-label">
                        실무 활용 팁 (비즈니스 코멘트 - {contentFormLocale.toUpperCase()})
                        <textarea value={contentForm.study?.business_context[contentFormLocale] || ''} onChange={e => setContentForm({...contentForm, study: {...contentForm.study, business_context: { ...contentForm.study.business_context, [contentFormLocale]: e.target.value }}})} rows={3} />
                      </label>
                    </>
                  )}

                  {contentAction && <div className={`admin-send-status ${contentAction.type}`}>{contentAction.msg}</div>}
                </div>
                <div className="admin-modal-footer">
                  <button type="button" className="admin-btn-secondary btn-secondary" onClick={() => setContentModal(null)}>취소</button>
                  <button type="submit" className="admin-btn-primary btn-primary">저장</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
      </div>
    </div>
  );
}

// ─── Admin Modal ─────────────────────────────────

function AdminModal({ mode, form, setForm, action, onSubmit, onClose, showRole }) {
  return (
    <div className="admin-modal-overlay" onClick={onClose}>
      <div className="admin-modal" onClick={e => e.stopPropagation()}>
        <div className="admin-modal-header">
          <h3>{mode === 'create' ? '관리자 추가' : '관리자 수정'}</h3>
          <button className="admin-modal-close" onClick={onClose}><Icon name="close" label="닫기" /></button>
        </div>
        <form onSubmit={onSubmit}>
          <div className="admin-modal-body">
            <label className="admin-form-label">
              이메일
              <input type="email" value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                required placeholder="name@example.com" />
            </label>
            <label className="admin-form-label">
              {mode === 'create' ? '비밀번호' : '새 비밀번호 (변경 시에만)'}
              <input type="password" value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                {...(mode === 'create' ? { required: true, minLength: 8 } : {})}
                placeholder={mode === 'create' ? '8자 이상' : '변경하지 않으려면 비워두세요'} />
            </label>
            <label className="admin-form-label">
              이름 (선택)
              <input type="text" value={form.displayName}
                onChange={e => setForm(f => ({ ...f, displayName: e.target.value }))}
                placeholder="관리자 이름" />
            </label>
            {showRole && (
              <label className="admin-form-label">
                역할
                <select value={form.role}
                  onChange={e => setForm(f => ({ ...f, role: e.target.value }))}>
                  <option value="admin">관리자</option>
                  <option value="super_admin">슈퍼 관리자</option>
                </select>
              </label>
            )}
            {action && <div className={`admin-send-status ${action.type}`}>{action.msg}</div>}
          </div>
          <div className="admin-modal-footer">
            <button type="button" className="admin-btn-secondary btn-secondary" onClick={onClose}>취소</button>
            <button type="submit" className="admin-btn-primary btn-primary">{mode === 'create' ? '생성' : '저장'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* 단일 시리즈 추세 차트.

   §10-3 규격: 에어리어 + 2px 선 · 실선 헤어라인 격자 · 범례 없음(제목이 말한다) ·
   축 눈금 11px · 값 라벨 없음. 색은 --admin-accent 하나다 — 두 차트가 서로 다른
   색을 쓰면 "범주가 다르다"는 신호가 되는데, 둘 다 그냥 **양(量)**이다.

   데이터가 모자라면 그리지 않는다(§10-3). 7점 미만이면 차트 대신 사유를 적는다. */
function TrendChart({ points, unavailable, emptyNote, height = 140 }) {
  if (unavailable) return <p className="adm-note adm-m0">조회 실패 — 데이터 없음과 다릅니다.</p>;
  if (!points || points.length < 7) return <p className="adm-note adm-m0">{emptyNote}</p>;
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <AreaChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="adm-trend-fill" x1="0" y1="0" x2="0" y2="1">
              {/* 10% 워시 — 면이 선을 압도하지 않게 */}
              <stop offset="0%" stopColor="#22D3EE" stopOpacity={0.18} />
              <stop offset="100%" stopColor="#22D3EE" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
          <XAxis dataKey="date" stroke="#94A3B8" fontSize={11} tickLine={false}
            interval="preserveStartEnd" minTickGap={28} tickFormatter={md} />
          <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} width={44} interval={0}
            tickFormatter={(v) => v.toLocaleString()} />
          <Tooltip
            contentStyle={{ backgroundColor: 'var(--bg-void)', borderColor: 'var(--glass-border)', borderRadius: 'var(--radius-sm)', fontSize: 11 }}
            itemStyle={{ color: 'var(--text-secondary)' }}
            formatter={(v) => [Number(v).toLocaleString(), '']} />
          <Area type="monotone" dataKey="value" stroke="#22D3EE" strokeWidth={2}
            fill="url(#adm-trend-fill)" isAnimationActive={false} dot={false} activeDot={{ r: 4 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── 빈 상태 행 ─────────────────────────────────

/* 빈 상태는 세 가지를 말한다 — 승인 시안(Empty.dc.html) · 계획서 §3-8 규격:
     1) 비어 있는 것이 **정상인지**  2) **무엇이 행을 만드는지**  3) 지금 할 수 있는 일

   구 상태는 10곳이 전부 가운데 정렬된 "…이 없습니다" 한 줄이었다. 상태만 말하고
   다음 행동을 말하지 않으며, **비어 있는 것이 정상인지 고장인지 화면이 말하지
   않았다.** 대기 0인 승인 탭(정상)과 발송 이력 0(비정상)이 똑같이 보였다.

   클래스 조합이 아니라 컴포넌트로 만든 이유: 10곳에 같은 마크업을 베끼면 한 곳이
   먼저 낡는다. §10-5 가 적은 사슬("이름이 좁으면 다시 그린다")의 같은 종류다.

   ok=true 는 "비어 있는 것이 이 탭의 정상 상태" 라는 뜻이지 "지금 건강하다" 가
   아니다. 판정 근거는 계획서 §3-8 표의 마지막 열이다. */
function EmptyRow({ colSpan, ok, lead, why, children }) {
  return (
    <tr className="adm-empty-row">
      <td colSpan={colSpan}>
        <div className="adm-empty">
          <p className="adm-empty-lead">
            {/* 색 단독 금지(§10-2) — 아이콘 + 단어 + 색 삼중 */}
            <span className={`adm-tag ${ok ? 'is-ok' : 'is-warn'}`}>
              <Icon name={ok ? 'check' : 'warning'} size={12} />{ok ? '정상' : '점검 필요'}
            </span>
            {lead}
          </p>
          {why && <p className="adm-empty-why">{why}</p>}
          {children && <div className="adm-empty-acts">{children}</div>}
        </div>
      </td>
    </tr>
  );
}

// ─── Main Admin Page ─────────────────────────────

export default function AdminDashboard() {
  const [token, setToken] = useState(() => sessionStorage.getItem('admin_token'));
  const [adminEmail, setAdminEmail] = useState(() => sessionStorage.getItem('admin_email'));

  // 어드민 브라우저는 GA 내부 트래픽으로 표시한다(src/lib/internalTraffic.js) — 로그인 시와, 이미 로그인된 세션으로 들어올 때
  useEffect(() => { if (token) markInternal(); }, [token]);

  const handleLogin = (idToken, email) => {
    setToken(idToken); setAdminEmail(email);
    sessionStorage.setItem('admin_token', idToken);
    sessionStorage.setItem('admin_email', email);
  };

  const handleLogout = () => {
    setToken(null); setAdminEmail(null);
    sessionStorage.removeItem('admin_token');
    sessionStorage.removeItem('admin_email');
  };

  if (!token) return <LoginForm onLogin={handleLogin} />;
  return <Dashboard token={token} adminEmail={adminEmail} onLogout={handleLogout} />;
}
