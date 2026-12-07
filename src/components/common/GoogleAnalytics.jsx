import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import ReactGA from 'react-ga4';
import { isInternal, isAutomated, syncInternalFromSearch } from '../../lib/internalTraffic';

/**
 * Google Analytics 4 Page View Tracker
 * This component listens to React Router changes and sends pageviews to GA.
 *
 * 내부 트래픽(src/lib/internalTraffic.js): 플래그가 있으면 config 에 traffic_type=internal 을 실어
 * 페이지뷰·퍼널 이벤트 전부에 붙는다. 자동화 브라우저(navigator.webdriver)는 GA 를 초기화하지 않는다.
 */
export default function GoogleAnalytics() {
  const location = useLocation();

  useEffect(() => {
    if (isAutomated()) return;
    // ?internal=1|0 — 초기화 전에 반영해야 첫 페이지뷰부터 표시된다
    syncInternalFromSearch(location.search);

    // Make sure VITE_GA_MEASUREMENT_ID is set in .env, or use the hardcoded default
    const measurementId = import.meta.env.VITE_GA_MEASUREMENT_ID || 'G-90RY43JR26';

    if (measurementId) {
      if (!ReactGA.isInitialized) {
        ReactGA.initialize(measurementId, isInternal() ? { gtagOptions: { traffic_type: 'internal' } } : undefined);
      }
      // Send pageview with a custom path
      ReactGA.send({ hitType: 'pageview', page: location.pathname + location.search });
    }
  }, [location]);

  return null;
}
