import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import './AdminDashboard.css';
import Icon, { IconOrGlyph } from '../components/common/Icon';
import { markInternal } from '../lib/internalTraffic';
/* Planner's View 메타는 API가 아니라 번들 정본을 직접 읽는다 — 공개 지면과 같은 소스다. */
import plannersViewMeta from '../data/plannersViewMeta.json';
import { canViewOpmodel } from '../data/opmodelAccess.mjs';
// 통합 대시보드 — 불러오기는 여기서, 그리기는 이 컴포넌트가 한다
import Overview from '../components/admin/dashboard/Dashboard';

// 서비스 문서 허브 — docs 전체를 번들하므로 별도 청크로 lazy 로드
const ServiceDocs = lazy(() => import('../components/admin/ServiceDocs'));
// 작업 일지 — 월간 캘린더(시안 v2). 데이터는 /admin/api/worklog
const WorkLog = lazy(() => import('../components/admin/WorkLog'));
import { usageRange } from '../components/admin/tokenUsageModel.mjs';
// 운영 체계 — PD 문서(HTML)를 sandbox iframe 으로 열람. 본문은 Firestore 에만, 레포에는 없다
const OpModel = lazy(() => import('../components/admin/OpModel'));
const Reports = lazy(() => import('../components/admin/Reports'));

import { countWaymarkAccess } from '../components/admin/waymarkAccess.mjs';

const API_BASE = '/admin/api';
/* 조회 결과 — 없음 불러오는 중 / true 읽음 / false 실패 */
/* 대시보드가 한꺼번에 부르는 조회 — 이름은 got 의 이름과 같다 */
const DASH_SOURCES = {
  study: '/pristudy/stats', bl: '/builderslog/stats', blMeta: '/builderslog/meta', pv: '/plannersview/stats', jobs: '/jobs/runs?days=14',
  ai: '/quota/usage?days=14', series: '/metrics/series?days=30', relearn: '/relearn/activity?days=30',
};
const settled = (r) => (r.data ? true : r.err ? false : undefined);

/* LNB 하단 외부 링크. menuGroups 의 items 에 섞으면 안 된다:
   그쪽 항목은 전부 setActiveTab 을 부르는 <button> 이라 새 창으로 열리지 않는다. */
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
import { DIARY_NAME } from '../data/diaryBrand.mjs';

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
  const [session, setSession] = useState({ data: null, err: null, loading: false });   // 세션 비우기
  const [opInfo, setOpInfo] = useState({ data: null, err: null });
  const [worklogTarget, setWorklogTarget] = useState(null);
  const [got, setGot] = useState({});               // 조회 결과: 없음 = 불러오는 중, true = 읽음, false = 실패(0 이 아니라 '–' 와 이유)
  const [retrying, setRetrying] = useState({});     // 지금 부르는 중인 조회
  const mark = (k, ok) => setGot((g) => ({ ...g, [k]: ok }));
  const [loadedAt, setLoadedAt] = useState(0);   // 자동화·AI 응답을 받은 시각 — 예정 시각이 지났는지 이 시각으로 본다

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
      const [pipelineRes, verifyRes] = await Promise.allSettled([
        fetchApi('/pipeline/status'),
        fetchApi('/auth/verify'),
      ]);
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
  
  /* 호출은 서로 독립이다 — 한 곳의 실패가 다른 패널을 막지 않는다(2026-12-08). 인증 만료(401)만은 어느 호출에서 나와도 로그아웃한다.
     names 를 주면 그것만 다시 부른다(영역의 '다시 불러오기'). */
  async function loadPriStudyStats(names = Object.keys(DASH_SOURCES)) {
    const flag = (v) => setRetrying((r) => ({ ...r, ...Object.fromEntries(names.map((k) => [k, v])) }));
    flag(true);
    const list = await Promise.allSettled(names.map((k) => fetchApi(DASH_SOURCES[k])));
    flag(false);
    if (list.some((r) => r.status === 'rejected' && r.reason?.message === 'AUTH_EXPIRED')) {
      onLogout();
      return;
    }
    const res = Object.fromEntries(names.map((k, i) => [k, list[i]]));
    if (res.jobs && res.ai) setLoadedAt(Date.now());   // 두 응답의 기준 시각이 하나라서 늘 함께 부른다
    /* 200 으로 와도 unavailable 이면 실패다 — 화면은 0 이 아니라 '–' 와 이유를 적는다 */
    const read = (r, has = () => true) => r.status === 'fulfilled' && !r.value.unavailable && Boolean(has(r.value));
    /* 글 목록이 비어 오면 파일을 읽지 못한 것이다 — 0편이 아니다 */
    const has = { relearn: (v) => v.ga4?.ok, blMeta: (v) => v.meta?.length };
    const next = Object.fromEntries(names.map((k) => [k, read(res[k], has[k])]));
    if (res.ai) Object.assign(next, { trial: read(res.ai, (v) => v.trial), firestore: read(res.ai, (v) => v.firestore && !v.firestore.unavailable) });
    setGot((g) => ({ ...g, ...next }));
    const put = { study: setPriStudyStats, bl: setBuildersLogStats, blMeta: (v) => setBuildersLogMeta(v.meta || []), pv: setPlannersViewStats, jobs: setJobRuns, ai: setAiUsage, series: setSeries, relearn: setRelearn };
    for (const k of names) if (res[k].status === 'fulfilled') put[k](res[k].value);
    /* GA4 실패는 200 + ga4.ok=false 로 온다. 여기서 잡히는 건 엔드포인트 자체 실패 */
    if (res.relearn) setRelearnErr(res.relearn.status === 'fulfilled' ? null : res.relearn.reason?.message || '요청 실패');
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
  async function loadSession() {
    setSession((u) => ({ ...u, loading: true }));
    try { setSession({ data: await fetchApi('/session-reset'), err: null, loading: false }); }
    catch (err) {
      if (err.message === 'AUTH_EXPIRED') return onLogout();
      setSession({ data: null, err: err.message, loading: false });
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
      loadPriStudyStats(); loadEmailLogs();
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
    if (canViewOpmodel(role)) { loadOpInfo(); loadUsage(); loadSession(); }
    if (isSuperAdmin) loadWaymarkAccess();   // 맨 위 '체험신청 승인' 칸
  }, [activeTab, role, loading]);

  useEffect(() => {
    if (activeTab === 'content' && contentSubTab === 'track') loadTrackStatus();
  }, [activeTab, contentSubTab]);

  /* 훅은 아래 `if (loading) return` 보다 **위**에 있어야 한다 — 렌더마다 훅 개수가 달라지면 React #310 으로
     어드민 전체가 떨어진다(2026-11-29 장애). */
  const meta = useMemo(() => ({ bl: buildersLogMeta, pv: plannersViewMeta }), [buildersLogMeta]);
  const viewStats = useMemo(() => ({ bl: buildersLogStats, pv: plannersViewStats }), [buildersLogStats, plannersViewStats]);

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
      label: DIARY_NAME,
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
    <div className={`admin-dashboard${activeTab === 'overview' ? ' is-dash' : ''}`}>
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
          <div className="admin-read">
            <div className="admin-section-header"><h2>운영 체계</h2></div>
            <Suspense fallback={<div className="admin-empty">운영 체계 불러오는 중…</div>}>
              <OpModel />
            </Suspense>
          </div>
        )}

        {activeTab === 'worklog' && (
          <div className="admin-worklog">
            <div className="admin-section-header"><h2>작업 일지</h2></div>
            <Suspense fallback={<div className="admin-empty">작업 일지 불러오는 중…</div>}>
              <WorkLog isSuperAdmin={isSuperAdmin} target={worklogTarget} />
            </Suspense>
          </div>
        )}

        {activeTab === 'docs' && (
          <div className="admin-read">
            <div className="admin-section-header"><h2>서비스 문서</h2></div>
            <Suspense fallback={<div className="admin-empty">문서 불러오는 중…</div>}>
              <ServiceDocs />
            </Suspense>
          </div>
        )}

        {activeTab === 'reports' && canViewOpmodel(role) && (
          <div className="admin-read">
            <div className="admin-section-header"><h2>보고서</h2></div>
            <Suspense fallback={<div className="admin-empty">보고서 불러오는 중…</div>}>
              <Reports />
            </Suspense>
          </div>
        )}

        {activeTab === 'overview' && (
          <Overview at={loadedAt}
            perm={{ isSuper: isSuperAdmin, canOp: canViewOpmodel(role) }}
            got={{ ...got, work: settled(work), tokens: canViewOpmodel(role) ? settled(usage) : undefined, session: canViewOpmodel(role) ? settled(session) : undefined, pipeline: pipeline ? !pipeline.unavailable : undefined }}
            data={{ work, usage, session, op: opInfo, jobs: jobRuns, ai: aiUsage, series, relearn, relearnErr, logs: emailLogs, study: priStudyStats, pipeline, waymark: waymarkAccess, meta, stats: viewStats }}
            actions={{
              retryWork: loadWork, retryUsage: loadUsage, retrySession: loadSession, retry: loadPriStudyStats, retrying, openWorklog: () => openWorklog(), openItem: (x) => openWorklog({ date: x.date, id: x.id }),
              openOpmodel: () => setActiveTab('opmodel'), openMenu: (m) => (m === 'qa' ? openWorklog({ filter: 'qa' }) : setActiveTab(m)),
            }} />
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
