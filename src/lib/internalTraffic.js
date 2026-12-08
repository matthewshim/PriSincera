/**
 * GA4 내부 트래픽 표시 (2026-12-07)
 *
 * 12/5~12/7 방문의 70~95%가 내부 확인이라 외부 유입을 잴 수 없었다.
 * 내부 브라우저에 플래그를 두고, 플래그가 있으면 모든 GA 이벤트에 traffic_type=internal 을 붙인다
 * (GA4 기본 데이터 필터 "Internal Traffic" 이 이 값으로 거른다 — 요청에는 `tt=internal` 로 실린다).
 *
 * - `?internal=1` 로 한 번 접속하면 켜지고, `?internal=0` 이면 꺼진다(꺼짐은 다음 페이지 로드부터 반영).
 * - 어드민에 로그인한 브라우저는 자동으로 켜진다.
 * - 개인정보 추가 수집 없음: 브라우저 localStorage 에 '1' 하나만 둔다.
 */
import ReactGA from 'react-ga4';

export const INTERNAL_KEY = 'prs_internal';

export function isInternal() {
  try { return localStorage.getItem(INTERNAL_KEY) === '1'; } catch { return false; }
}

/** 이미 초기화된 GA 에도 즉시 반영한다 — 이후 이벤트부터 traffic_type 이 붙는다. */
export function markInternal() {
  try { localStorage.setItem(INTERNAL_KEY, '1'); } catch { /* 저장 불가 환경은 무시 */ }
  try { if (ReactGA.isInitialized) ReactGA.set({ traffic_type: 'internal' }); } catch { /* 계측 실패는 무시 */ }
}

export function clearInternal() {
  try { localStorage.removeItem(INTERNAL_KEY); } catch { /* 무시 */ }
}

/** URL 의 ?internal=1|0 을 플래그에 반영한다. */
export function syncInternalFromSearch(search) {
  const v = new URLSearchParams(search || '').get('internal');
  if (v === '1') markInternal();
  else if (v === '0') clearInternal();
}

/** 자동화 브라우저(헤드리스 QA·웹드라이버) — GA 를 아예 초기화하지 않는다. */
export function isAutomated() {
  try { return typeof navigator !== 'undefined' && navigator.webdriver === true; } catch { return false; }
}

/**
 * 조회수 기록(POST /api/<섹션>/<slug>/view)을 보낼지 — 내부·자동화 브라우저는 보내지 않는다(2026-12-08).
 * GA4 내부 표시와 같은 기준이다. URL 의 ?internal= 을 **먼저** 반영한다 — 상세 지면의 effect 가
 * GoogleAnalytics 의 effect 보다 먼저 돌 수 있어, 그대로 두면 ?internal=1 첫 진입이 한 번 기록된다.
 */
export function shouldRecordView(search) {
  if (isAutomated()) return false;
  if (search !== undefined) syncInternalFromSearch(search);
  return !isInternal();
}
