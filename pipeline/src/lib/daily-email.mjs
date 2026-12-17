/**
 * daily-email — 데일리 메일의 인자 조립 + 발송 전 렌더 가드 (ReLearn 개편 6단계)
 *
 * 이 모듈은 순수 함수만 둔다. Firestore·GCS·SMTP 를 부르지 않으므로 자격증명 없이
 * 단위 테스트와 로컬 미리보기가 같은 코드 경로를 탄다.
 *   - MailService.dispatchDailyEmail 이 발송 직전에 쓴다.
 *   - 미리보기 도구는 공개 GET API 데이터를 같은 함수에 넣는다.
 *
 * [렌더 가드] 템플릿 예외는 구독자 전원 발송 실패로 번진다. 그래서 발송(과 중복 발송
 * 방지 락) 전에 v2 를 한 번 렌더해 본다.
 *   v2 정상             → v2 로 발송
 *   v2 실패(예외·빈 값) → v1(email-template-v1.mjs)로 발송, 잡은 degraded
 *   v1 도 실패          → 발송 중단, 잡은 degraded
 * v1 폴백과 이 경로는 v2 배포일 + 28일에 지운다(docs/core/task_backlog.md §6).
 */
import { renderDailyEmailParts, formatDateShort, DIARY_NAME } from './email-template.mjs';
import { renderDailyEmail as renderDailyEmailV1 } from './email-template-v1.mjs';
import { DIARY_TODAY } from './diaryPath.mjs';

/**
 * 구독자 발송에 v2 를 쓸지 — 코드 상수(환경 변수 아님). gcloud 없이 커밋 한 줄로 켜고 되돌리기 위해서다(PD 결정 2026-12-05).
 *   false: 구독자에게 v1(Builder's Log·Pace Note 제외판) + 기존 제목 형식 "📬 ReLearn Daily - M/D(요)"
 *   true : v2 → (실패 시) v1 → 중단
 * 어드민 테스트 발송은 이 값과 무관하게 항상 v2 를 렌더한다(renderDailyEmailForTest).
 */
export const MAIL_V2_ENABLED = true;

/** 메일의 모든 "앱 열기" 목적지. v1 폴백의 dailyPageUrl 도 여기로 보낸다. */
export const TODAY_URL = `https://www.prisincera.com${DIARY_TODAY}`;

/** 렌더 점검용 해지 URL — 실제 발송에는 쓰이지 않는다. */
const PROBE_UNSUBSCRIBE_URL = 'https://www.prisincera.com/api/unsubscribe?probe=1';

/** degraded 보고 이름 (job_runs.degraded[].what) */
export const DEGRADED_V2_FALLBACK = 'mail_v2_render_fallback';
export const DEGRADED_RENDER_ABORT = 'mail_render_abort';

const LOCALES = ['ko', 'en', 'ja'];

/** {ko,en,ja} 맵이면 ko(없으면 en·ja 순) 문자열로. 서버 localizeObject 와 같은 판정. */
function isLocalizationMap(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const keys = Object.keys(obj);
  return keys.length > 0 && keys.every((k) => LOCALES.includes(k));
}
export function localizeKo(obj) {
  if (obj === null || obj === undefined) return obj;
  if (isLocalizationMap(obj)) return obj.ko || obj.en || obj.ja || '';
  if (Array.isArray(obj)) return obj.map(localizeKo);
  if (typeof obj === 'object') {
    const out = {};
    for (const k of Object.keys(obj)) out[k] = localizeKo(obj[k]);
    return out;
  }
  return obj;
}

/** 주니어-미드 트랙 피드(daily/junior_{date}.json)의 1번 카드. 없거나 모양이 틀리면 null(카드 생략). */
export function pickTrackCard(trackFeed) {
  const cards = trackFeed && Array.isArray(trackFeed.cards) ? trackFeed.cards : [];
  const card = cards[0];
  return card && typeof card === 'object' ? card : null;
}

/**
 * 발송 데이터 → 템플릿 인자. 구독자별로 달라지는 unsubscribeUrl 은 넣지 않는다.
 * Pace Note·Builder's Log 는 v2 에서 빠졌으므로 받지 않는다(M1·M2).
 *
 * @param {Object} p
 * @param {string} p.date        "YYYY-MM-DD"
 * @param {Array}  p.articles    daily_signals/{date}.articles (스코어링 완료본)
 * @param {Object} [p.studyData] study_content/{date} — prompt_snippet·explanation·[prompt_title]·sentence_jp·sentence_kr
 * @param {Object} [p.trackFeed] GCS daily/junior_{date}.json — { cards: [...] }
 */
export function buildDailyEmailParams({ date, articles, studyData, trackFeed } = {}) {
  const list = Array.isArray(articles) ? articles.filter(Boolean).map(localizeKo) : [];
  return {
    date,
    articles: list,
    totalCount: list.length,
    studyData: studyData ? localizeKo(studyData) : null,
    trackCard: localizeKo(pickTrackCard(trackFeed)),
  };
}

const nonEmpty = (s) => typeof s === 'string' && s.trim() !== '';

/** 플래그 off 일 때의 구독자 메일 제목 — 6단계 이전 MailService 와 같은 형식(첫날 경험을 바꾸지 않는다) */
export function legacySubject(date) {
  const [y, m, d] = String(date).split('-');
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const dateObj = new Date(Number(y), Number(m) - 1, Number(d));
  return `📬 ReLearn Daily - ${Number(m)}/${Number(d)}(${days[dateObj.getDay()]})`;
}

/** v1 폴백 제목 — v2 제목은 v2 렌더에서 나오므로 v2 가 깨진 날엔 쓸 수 없다. 이모지 없음. */
export function fallbackSubject(date) {
  return `${DIARY_NAME} · ${formatDateShort(date)}`;
}

/**
 * 발송 전 렌더 가드. 렌더 함수와 보고 채널을 주입받아 SMTP 없이 시험할 수 있다.
 *
 * @param {Object} params  buildDailyEmailParams 결과
 * @param {Object} [deps]
 * @param {Function} [deps.renderV2]   (params) => {subject, preheader, html}
 * @param {Function} [deps.renderV1]   (params) => html
 * @param {Function} [deps.onDegraded] (what, count) => void — 실제 실행에선 job-run 의 reportDegraded
 * @param {Object}   [deps.log]        console 호환
 * @returns {{ version: 'v2'|'v1'|null, subject: string|null, renderHtml: Function|null, errors: string[] }}
 *   version 이 null 이면 발송하지 않는다.
 */
export function prepareDailyEmail(params, deps = {}) {
  const {
    renderV2 = renderDailyEmailParts,
    renderV1 = renderDailyEmailV1,
    onDegraded = () => {},
    log = console,
    v2Enabled = MAIL_V2_ENABLED,
  } = deps;
  const errors = [];

  // 1) v2 — 플래그가 켜졌을 때만 시도한다. 꺼져 있으면 곧장 v1(정상 경로, degraded 아님)
  if (v2Enabled) try {
    const parts = renderV2({ ...params, unsubscribeUrl: PROBE_UNSUBSCRIBE_URL });
    if (!parts || !nonEmpty(parts.html) || !nonEmpty(parts.subject)) throw new Error('v2 렌더 결과가 비어 있음(html 또는 subject)');
    const subject = parts.subject;
    return {
      version: 'v2',
      subject,
      /* revisit: 수신자 한 사람의 다시 묻기 줄(B-3). 수신자마다 따로 조립한다 — 공용 본문에 끼워 넣지 않는다(ISO (라)) */
      renderHtml: (unsubscribeUrl, revisit = null) => renderV2({ ...params, unsubscribeUrl, revisit }).html,
      revisitSupported: true,
      errors,
    };
  } catch (err) {
    errors.push(`v2: ${err && err.message ? err.message : err}`);
    log.error(`[daily-email] ⚠ 메일 v2 렌더 실패 — v1 로 폴백합니다: ${errors[0]}`);
    onDegraded(DEGRADED_V2_FALLBACK, 1);
  }

  // 2) v1 폴백 — 앱 링크는 DIARY_TODAY, Pace Note·Builder's Log 는 넘기지 않는다
  const v1Params = {
    date: params.date,
    articles: params.articles || [],
    totalCount: params.totalCount,
    dailyPageUrl: TODAY_URL,
    studyData: params.studyData,
  };
  try {
    // 플래그 off 의 v1 은 정상 경로라 기존 제목, 플래그 on 에서 v2 가 깨진 날의 v1 은 이모지 없는 폴백 제목
    const subject = v2Enabled ? fallbackSubject(params.date) : legacySubject(params.date);
    const html = renderV1({ ...v1Params, unsubscribeUrl: PROBE_UNSUBSCRIBE_URL });
    if (!nonEmpty(html) || !nonEmpty(subject)) throw new Error('v1 렌더 결과가 비어 있음');
    return {
      version: 'v1',
      subject,
      renderHtml: (unsubscribeUrl) => renderV1({ ...v1Params, unsubscribeUrl }),
      revisitSupported: false,   // v1 폴백 메일에는 다시 묻기 줄을 넣지 않는다 → mailedOn 도 적지 않는다(다음 날 쪽지로 남음)
      errors,
    };
  } catch (err) {
    errors.push(`v1: ${err && err.message ? err.message : err}`);
    log.error(`[daily-email] ❌ 메일 v1 렌더도 실패 — 오늘 발송을 중단합니다: ${errors[1]}`);
    onDegraded(DEGRADED_RENDER_ABORT, 1);
  }

  return { version: null, subject: null, renderHtml: null, errors };
}

/**
 * 어드민 테스트 발송용 — MAIL_V2_ENABLED 와 무관하게 항상 v2 로 렌더한다(테스트의 목적이 v2 확인).
 * 실패하면 예외를 그대로 던진다(폴백하지 않는다 — 테스트에서 v2 가 깨졌다는 사실을 숨기지 않는다).
 * @returns {{ subject: string, html: string }} subject 앞에 "[TEST] "
 */
export function renderDailyEmailForTest(params, unsubscribeUrl, deps = {}) {
  const { renderV2 = renderDailyEmailParts } = deps;
  const parts = renderV2({ ...params, unsubscribeUrl });
  if (!parts || !nonEmpty(parts.html) || !nonEmpty(parts.subject)) throw new Error('v2 렌더 결과가 비어 있음(html 또는 subject)');
  return { subject: `[TEST] ${parts.subject}`, html: parts.html };
}
