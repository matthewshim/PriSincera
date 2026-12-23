/**
 * GA4 동의 기본값 — WL:AK4DY8ySLwfX5MUqKAIe (ISO 검토서 review-AK4D-ga-consent ③ 권장 1)
 *
 * - EEA·영국·스위스: 동의 창이 없으므로 분석·광고 저장을 모두 denied 로 시작한다(쿠키 없이 동작).
 * - 그 밖의 지역: 기본값을 두지 않는다(지금과 같다).
 * - 전 지역: Google 신호·광고 개인화 신호를 끈다.
 * 이 모듈은 수집을 줄이기만 한다. granted·consent update 는 두지 않는다(ci/gaConsent.test.mjs 가 확인).
 */

/** EU 27 + EEA 3(IS·LI·NO) + 영국 + 스위스 — ISO 3166-1 alpha-2 */
export const CONSENT_DENIED_REGIONS = Object.freeze([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'IS', 'LI', 'NO',
  'GB', 'CH',
]);

export const DENIED_CONSENT = Object.freeze({
  analytics_storage: 'denied',
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
});

export const SIGNAL_OPTIONS = Object.freeze({
  allow_google_signals: false,
  allow_ad_personalization_signals: false,
});

/** GA 초기화(config)보다 먼저 dataLayer 에 동의 기본값을 넣는다. gtag.js 는 arguments 객체만 명령으로 읽는다. */
export function pushConsentDefault(w = window) {
  w.dataLayer = w.dataLayer || [];
  // eslint-disable-next-line prefer-rest-params
  const gtag = function gtag() { w.dataLayer.push(arguments); };
  gtag('consent', 'default', { ...DENIED_CONSENT, region: [...CONSENT_DENIED_REGIONS] });
}

/** config 에 실을 옵션 — 신호 끔은 늘 싣고, 내부 트래픽이면 traffic_type 을 더한다. */
export function gtagConfigOptions(internal) {
  return internal ? { ...SIGNAL_OPTIONS, traffic_type: 'internal' } : { ...SIGNAL_OPTIONS };
}
