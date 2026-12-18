import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/layout/Layout';
import GoogleAnalytics from './components/common/GoogleAnalytics';
import ErrorBoundary from './components/common/ErrorBoundary';
import { DIARY_BASE, DIARY_TODAY } from '../pipeline/src/lib/diaryPath.mjs';

/* ── Code Splitting: page-level lazy imports ── */
const Home = lazy(() => import('./pages/Home'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const DailyView = lazy(() => import('./pages/DailyView'));
const ReLearnLanding = lazy(() => import('./pages/ReLearnLanding'));
const PlannersView = lazy(() => import('./pages/PlannersView'));
const PlannersViewDetail = lazy(() => import('./pages/PlannersViewDetail'));
const BuildersLog = lazy(() => import('./pages/BuildersLog'));
const BuildersLogDetail = lazy(() => import('./pages/BuildersLogDetail'));

/* ── Sylphio Pages ── */
const SylphioLanding = lazy(() => import('./pages/SylphioLanding'));
const ApiKeyGuide = lazy(() => import('./pages/ApiKeyGuide'));

/* ── Waymark (의사결정 동반 서비스) ── */
const WaymarkLanding = lazy(() => import('./pages/WaymarkLanding'));
const WaymarkApp = lazy(() => import('./pages/waymark/WaymarkApp'));
const LegalCenter = lazy(() => import('./pages/LegalCenter'));

/** Minimal loading fallback — invisible, prevents layout shift */
const PageFallback = (
  <div style={{ minHeight: '100vh', background: 'var(--bg-void)' }} />
);

function ScrollToTop() {
  const { pathname, state } = useLocation();

  // 즉시 이동 — 전역 scroll-behavior: smooth 를 따르면, 부드럽게 올라가는 사이에 새 지면의 본문이
  // 늦게 들어와 페이지가 길어질 때 WebKit(사파리)이 맨 위가 아니라 아래쪽에서 멈췄다(글을 열면 본문 끝 근처에서 열림).
  // 다이어리 날짜 넘김·소개↔오늘 메뉴는 책 위끝을 스스로 맞추고 state.keepScroll 을 싣는다(pageFlip.mjs KEEP_SCROLL, WL:RYbvqpz8UrUCXFWkn3Dy)
  useEffect(() => {
    if (state?.keepScroll) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps -- 주소가 바뀔 때만, state 는 그때의 값을 읽는다

  return null;
}

function App() {
  return (
    <ErrorBoundary>
      <ScrollToTop />
      <GoogleAnalytics />
      <Suspense fallback={PageFallback}>
        <Routes>
          {/* Admin — Layout 밖 (독립 레이아웃) */}
          <Route path="admin" element={<AdminDashboard />} />

          {/* Public — Layout 안 (GNB/Footer) */}
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            {/* Planner's View — 루트=목록, 슬러그=퍼머링크 (publishing_guide v2.0).
                'archive'·'all'·'index'는 향후 하위 라우트를 위한 예약 슬러그로 쓰지 않는다. */}
            <Route path="planners-view" element={<PlannersView />} />
            <Route path="planners-view/:slug" element={<PlannersViewDetail />} />

            <Route path="builders-log" element={<BuildersLog />} />
            <Route path="builders-log/:slug" element={<BuildersLogDetail />} />

            {/* Daily Digest·Pace Note는 ReLearn으로 통합 — 서버 301이 선행 처리 */}
            {/* 다이어리 — 소개 랜딩(DIARY_BASE) + 앱(DIARY_TODAY, noindex) 분리 (개편 3단계).
                날짜 뷰(DailyView): date 없으면 오늘, 있으면 그 날짜 (일자축 Phase 2).
                옛 주소 /relearn 은 서버가 301 로 넘긴다(WL:hBOB7D93kV4rYUY1Unv1) */}
            <Route path={DIARY_BASE.slice(1)} element={<ReLearnLanding />} />
            <Route path={DIARY_TODAY.slice(1)} element={<DailyView />} />
            <Route path={`${DIARY_BASE.slice(1)}/daily/:date`} element={<DailyView />} />
            
            {/* Sylphio Routes */}
            <Route path="sylphio" element={<SylphioLanding />} />
            <Route path="sylphio/guide" element={<Navigate to="/guide/api-key?for=sylphio" replace />} />
            <Route path="sylphio/privacy" element={<Navigate to="/legal/sylphio" replace />} />
            <Route path="privacy" element={<LegalCenter svc="site" doc="privacy" metaKey="/privacy" />} />
            <Route path="legal" element={<LegalCenter svc="site" doc="privacy" metaKey="/legal" />} />
            <Route path="legal/sylphio" element={<LegalCenter svc="sylphio" doc="privacy" metaKey="/legal/sylphio" />} />

            {/* Waymark — 의사결정 동반 서비스 소개 랜딩 (Candela 슬롯 피벗) */}
            <Route path="waymark" element={<WaymarkLanding />} />
            {/* Waymark 앱(인증 게이트) — 통합·server REST. M0 스캐폴드 */}
            <Route path="waymark/app/*" element={<WaymarkApp />} />
            <Route path="waymark/terms" element={<LegalCenter svc="waymark" doc="terms" metaKey="/waymark/terms" />} />
            <Route path="waymark/privacy" element={<LegalCenter svc="waymark" doc="privacy" metaKey="/waymark/privacy" />} />
            <Route path="guide/api-key" element={<ApiKeyGuide />} />
            
            {/* Legacy Redirects */}
            <Route path="signal/*" element={<Navigate to={DIARY_BASE} replace />} />
            <Route path="study/*" element={<Navigate to={DIARY_BASE} replace />} />
            
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default App;
