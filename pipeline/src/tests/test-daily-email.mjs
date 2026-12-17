#!/usr/bin/env node
/**
 * 단위 테스트: lib/daily-email.mjs (메일 인자 조립 + 발송 전 렌더 가드) · email-template-v1.mjs · prompt-title.mjs
 *
 * 실행: node pipeline/src/tests/test-daily-email.mjs
 * SMTP·Firestore·GCS 를 부르지 않는다(렌더 함수와 보고 채널을 주입).
 */
import {
  MAIL_V2_ENABLED, legacySubject, renderDailyEmailForTest,
  buildDailyEmailParams, pickTrackCard, prepareDailyEmail, fallbackSubject, localizeKo,
  TODAY_URL, DEGRADED_V2_FALLBACK, DEGRADED_RENDER_ABORT,
} from '../lib/daily-email.mjs';
import { renderDailyEmail as renderV1 } from '../lib/email-template-v1.mjs';
import { renderDailyEmailParts } from '../lib/email-template.mjs';
import { normalizePromptTitle, PROMPT_TITLE_MAX } from '../lib/prompt-title.mjs';

let passed = 0;
let failed = 0;
function assert(condition, msg) {
  if (condition) { console.log(`  PASS ${msg}`); passed++; }
  else { console.error(`  FAIL ${msg}`); failed++; }
}
const quiet = { error() {}, log() {}, warn() {} };

// ── 대표 데이터 (daily_signals · study_content · daily/junior_{date}.json 의 실제 모양) ──
const art = (id, extra) => ({
  id, title: `Title ${id}`, url: `https://example.com/${id}`, source: 'Src', category: 'ai', tier: 1,
  weightedScore: 15, isDmPick: false, summary: `RSS summary ${id}`, summaryKr: `한국어 요약 ${id}`,
  publishedAt: 'Fri, 04 Dec 2026 18:00:00 +0000', ...extra,
});
const articles = [
  art('a1', { isDmPick: true, weightedScore: 21.6, editorComment: '첫 번째 코멘트' }),
  art('a2', { isDmPick: true, weightedScore: 19.2, category: 'product', editorComment: '두 번째 코멘트' }),
  art('a3', { isDmPick: true, weightedScore: 18.0, category: 'global', summaryKr: '' }),
  art('a4', { isDmPick: true, weightedScore: 17.5, category: 'attitude' }),
  art('a5', { isDmPick: true, weightedScore: 16.1, category: 'priority', editorComment: null }),
  art('a6', { weightedScore: 12 }),
  art('a7', { weightedScore: 11, category: 'product' }),
];
const studyData = {
  date: '2026-12-05', theme: '경영 및 전략',
  sentence_jp: '今期(こんき)の事業計画(じぎょうけいかく)を達成(たっせい)するためには、前例(ぜんれい)にとらわれない革新(かくしん)的(てき)なアプローチが不可欠(ふかけつ)です。',
  sentence_kr: '이번 분기 사업 계획을 달성하려면 전례에 얽매이지 않는 혁신적인 접근이 필수입니다.',
  vocabulary: [{ word: '今期', reading: 'こんき', pronunciation_kr: '콘키', meaning: '이번 분기' }],
  prompt_snippet: 'Act as a senior engineer. Review the following [CODE] for performance, security and readability.\\n...',
  explanation: '주어진 코드의 성능, 보안, 가독성을 시니어 엔지니어 관점에서 검토하는 프롬프트입니다.',
  parameters: [{ name: 'CODE', description: '검토할 코드' }],
};
const trackFeed = {
  schemaVersion: 2, date: '2026-12-05', track: 'junior',
  cards: [
    { id: 'card-2026-12-05-j-01', track: 'junior', domain: 'ai_llm', title: '에이전트 토큰 오용 탐지', summary: '두 단계 파이프라인 구조를 학습합니다.' },
    { id: 'card-2026-12-05-j-02', track: 'junior', domain: 'devops', title: '두 번째 카드', summary: 's' },
  ],
};

console.log('\n=== daily-email · v1 폴백 · prompt-title 단위 테스트 ===\n');

// ── 인자 조립 ──
console.log('[buildDailyEmailParams]');
const params = buildDailyEmailParams({ date: '2026-12-05', articles, studyData, trackFeed });
assert(params.trackCard && params.trackCard.id === 'card-2026-12-05-j-01', 'trackCard = 주니어 피드 cards[0]');
assert(params.totalCount === 7 && params.articles.length === 7, 'totalCount = 아티클 수');
assert(params.studyData.sentence_jp === studyData.sentence_jp, 'studyData(prompt·jp) 그대로 전달');
assert(!('paceNotes' in params) && !('latestBuilderLog' in params) && !('dailyPageUrl' in params), 'Pace Note·Builder\'s Log·dailyPageUrl 인자 없음');
assert(pickTrackCard(null) === null && pickTrackCard({}) === null && pickTrackCard({ cards: [] }) === null && pickTrackCard({ cards: 'x' }) === null,
  '트랙 피드 없음·빈 피드·모양 틀림 → null(카드 생략)');
const noTrack = buildDailyEmailParams({ date: '2026-12-05', articles, studyData: null, trackFeed: null });
assert(noTrack.trackCard === null && noTrack.studyData === null, '피드·study 없으면 null');
const empty = buildDailyEmailParams({ date: '2026-12-05' });
assert(Array.isArray(empty.articles) && empty.articles.length === 0 && empty.totalCount === 0, 'articles 없으면 빈 배열');
// Firestore 원본에 {ko,en,ja} 맵이 섞여 와도 문자열로 (서버 localizeObject 와 같은 판정, ko 우선)
const mapped = buildDailyEmailParams({
  date: '2026-12-05',
  articles: [art('m1', { isDmPick: true, title: { ko: '한국어 제목', en: 'English' }, summary: { en: 'only en' } })],
  studyData: { ...studyData, explanation: { ko: '설명', ja: '説明' } },
});
assert(mapped.articles[0].title === '한국어 제목' && mapped.articles[0].summary === 'only en' && mapped.studyData.explanation === '설명',
  '{ko,en,ja} 맵 → ko(없으면 en·ja) 문자열');
assert(localizeKo({ tags: ['a', 'b'], n: 3, ko_extra: { ko: 'x', other: 'y' } }).ko_extra.ko === 'x', '로케일 키가 아닌 키가 섞인 객체는 맵으로 보지 않음');
assert(articles[0].title === 'Title a1', '원본 아티클은 바꾸지 않음');

// ── v1 폴백 템플릿 ──
console.log('\n[email-template-v1 (폴백)]');
let v1html = '';
let v1err = null;
try {
  v1html = renderV1({ ...params, dailyPageUrl: TODAY_URL, unsubscribeUrl: 'https://www.prisincera.com/api/unsubscribe?email=a%40b.c&token=t' });
} catch (e) { v1err = e; }
assert(!v1err, `v1 이 대표 데이터로 예외 없이 렌더 ${v1err ? '(' + v1err.message + ')' : ''}`);
assert(v1html.startsWith('<!DOCTYPE html>') && v1html.includes('</html>'), 'v1 HTML 완결');
assert(v1html.includes('Title a1') && v1html.includes('今期') && v1html.includes('Act as a senior engineer'), 'v1: 시그널·일본어·프롬프트 포함');
assert(v1html.includes(TODAY_URL) && !v1html.includes('/thinkers-diary/daily/') && !v1html.includes('/relearn'), 'v1: 앱 링크 = /thinkers-diary/today');
assert(!v1html.includes("Builder's Log") && !v1html.includes('builderslog'), 'v1: Builder\'s Log 섹션 제거됨');
assert(v1html.includes('token=t'), 'v1: 개인화 해지 URL');
// v1 은 latestBuilderLog 를 받아도 무시한다(원본은 commits[].msg 객체에서 던졌다)
let v1blErr = null;
try {
  renderV1({ ...params, dailyPageUrl: TODAY_URL, unsubscribeUrl: 'u',
    latestBuilderLog: { title: { ko: 't' }, commits: [{ type: 'feat', hash: 'abc', msg: { ko: '커밋', en: 'c', ja: 'c' } }] } });
} catch (e) { v1blErr = e; }
assert(!v1blErr, 'v1: 실데이터 모양의 latestBuilderLog 가 와도 던지지 않음');
let v1minErr = null;
try { renderV1({ date: '2026-12-05', articles: [], totalCount: 0, dailyPageUrl: TODAY_URL, unsubscribeUrl: 'u' }); } catch (e) { v1minErr = e; }
assert(!v1minErr, 'v1: 아티클 0·study 없음에도 렌더');

// ── 렌더 가드 ──
console.log('\n[prepareDailyEmail — 발송 전 렌더 가드]');

// 경로 1: v2 정상
{
  const calls = [];
  const g = prepareDailyEmail(params, { v2Enabled: true, onDegraded: (w, n) => calls.push([w, n]), log: quiet });
  assert(g.version === 'v2', '경로 1: v2 정상 → v2');
  assert(g.subject === renderDailyEmailParts({ ...params, unsubscribeUrl: 'x' }).subject && g.subject.startsWith('Thinker\'s Diary · 12/5(토) — '),
    `경로 1: 발송 제목 = v2 subject (${g.subject})`);
  const h = g.renderHtml('https://www.prisincera.com/api/unsubscribe?email=s%40x.y&token=zz');
  assert(h.includes('오늘의 추천</p>') && h.includes('token=zz') && !h.includes('probe=1'), '경로 1: 구독자별 HTML 에 개인화 해지 URL(점검용 URL 아님)');
  assert(h.includes('Tech Track · AI/LLM') && h.includes('add=track%3Acard-2026-12-05-j-01'), '경로 1: Tech Track 카드 = cards[0]');
  assert(calls.length === 0, '경로 1: degraded 보고 없음');
}

// 경로 2: v2 실패 → v1
for (const [label, badV2] of [
  ['예외', () => { throw new Error('boom'); }],
  ['빈 html', (p) => ({ subject: 's', preheader: '', html: '' })],
  ['빈 subject', (p) => ({ subject: '  ', preheader: '', html: '<html></html>' })],
  ['undefined 반환', () => undefined],
]) {
  const calls = [];
  const g = prepareDailyEmail(params, { v2Enabled: true, renderV2: badV2, onDegraded: (w, n) => calls.push([w, n]), log: quiet });
  assert(g.version === 'v1' && g.subject === fallbackSubject('2026-12-05'), `경로 2(${label}): v1 폴백, 제목 = ${g.subject}`);
  assert(calls.length === 1 && calls[0][0] === DEGRADED_V2_FALLBACK, `경로 2(${label}): degraded(${DEGRADED_V2_FALLBACK}) 1회`);
}
{
  const g = prepareDailyEmail(params, { v2Enabled: true, renderV2: () => { throw new Error('boom'); }, log: quiet });
  const h = g.renderHtml('https://www.prisincera.com/api/unsubscribe?email=s%40x.y&token=v1tok');
  assert(h.includes('<!DOCTYPE html>') && h.includes('token=v1tok') && h.includes(TODAY_URL), '경로 2: 구독자별 v1 HTML(해지 URL·/thinkers-diary/today)');
  assert(g.errors.length === 1 && g.errors[0].includes('boom'), '경로 2: v2 오류 메시지 보존');
  assert(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(g.subject), '경로 2: 폴백 제목 이모지 0');
}

// 경로 3: v2·v1 모두 실패 → 발송 중단 + degraded
{
  const calls = [];
  const g = prepareDailyEmail(params, { v2Enabled: true,
    renderV2: () => { throw new Error('v2 boom'); },
    renderV1: () => { throw new Error('v1 boom'); },
    onDegraded: (w, n) => calls.push([w, n]),
    log: quiet,
  });
  assert(g.version === null && g.subject === null && g.renderHtml === null, '경로 3: version null (MailService 는 이때 락·발송 전에 반환)');
  assert(calls.map((c) => c[0]).join(',') === `${DEGRADED_V2_FALLBACK},${DEGRADED_RENDER_ABORT}`, `경로 3: degraded 보고 (${calls.map((c) => c[0]).join(', ')})`);
  assert(g.errors.length === 2 && g.errors[1].includes('v1 boom'), '경로 3: 두 오류 메시지 보존');
  const g2 = prepareDailyEmail(params, { v2Enabled: true, renderV2: () => { throw new Error('x'); }, renderV1: () => '', onDegraded: () => {}, log: quiet });
  assert(g2.version === null, '경로 3: v1 이 빈 html 이어도 중단');
}

// ── prompt_title 정리 ──
console.log('\n[normalizePromptTitle]');
assert(normalizePromptTitle('  회의록에서 액션 아이템 뽑기  ') === '회의록에서 액션 아이템 뽑기', '앞뒤 공백 제거');
assert(normalizePromptTitle('"코드 리뷰 자동화."') === '코드 리뷰 자동화', '감싼 따옴표·끝 마침표 제거');
assert(normalizePromptTitle('줄\n바꿈') === '줄 바꿈', '줄바꿈 → 공백');
assert(normalizePromptTitle(undefined) === '' && normalizePromptTitle(null) === '' && normalizePromptTitle(42) === '' && normalizePromptTitle('  ') === '',
  '없음·문자열 아님·빈 값 → "" (호출부가 null 저장, 카드는 explanation 사용)');
const long = normalizePromptTitle('가'.repeat(50));
assert([...long].length === PROMPT_TITLE_MAX && long.endsWith('…'), `상한 ${PROMPT_TITLE_MAX}자 + 말줄임`);
{
  const withTitle = renderDailyEmailParts({ date: '2026-12-05', unsubscribeUrl: 'u', studyData: { ...studyData, prompt_title: normalizePromptTitle('코드 리뷰 고밀도 프롬프트') } }).html;
  const withNull = renderDailyEmailParts({ date: '2026-12-05', unsubscribeUrl: 'u', studyData: { ...studyData, prompt_title: null } }).html;
  assert(withTitle.includes('>코드 리뷰 고밀도 프롬프트<'), '메일: prompt_title 이 있으면 제목으로');
  assert(withNull.includes('주어진 코드의 성능, 보안, 가독성을'), '메일: prompt_title null(옛 문서) → explanation 이 제목');
}

// ── 발송 플래그 MAIL_V2_ENABLED (PD 결정: 코드 상수. 2026-12-05 오너 [TEST] 확인 후 true) ──
console.log('\n[플래그] 구독자 발송 v2 스위치');
{
  assert(MAIL_V2_ENABLED === true, '현재값 true — 오너 [TEST] 확인 뒤 켬(되돌리기는 false 한 줄)');
  assert(legacySubject('2026-12-05') === '📬 ReLearn Daily - 12/5(토)', '기존 제목 형식 그대로 (12/5(토))');
  assert(legacySubject('2026-05-03') === '📬 ReLearn Daily - 5/3(일)', '기존 제목 형식 (한 자리 월)');
  const calls = []; let v2Called = 0;
  const off = prepareDailyEmail(params, { v2Enabled: false, renderV2: (p) => { v2Called++; return renderDailyEmailParts(p); }, onDegraded: (w) => calls.push(w), log: quiet });
  assert(off.version === 'v1' && v2Called === 0, '플래그 off: v2 를 시도하지 않고 v1 로');
  assert(off.subject === legacySubject(params.date), '플래그 off: 제목은 기존 형식');
  assert(calls.length === 0, '플래그 off 의 v1 은 정상 경로 — degraded 보고 없음');
  const html = off.renderHtml('https://example.invalid/u?t=1');
  assert(typeof html === 'string' && html.includes('<!DOCTYPE html>') && !/Builder's Log|빌더스 로그/i.test(html), '플래그 off HTML: Builder\'s Log 없음');
  const offAbort = prepareDailyEmail(params, { v2Enabled: false, renderV1: () => { throw new Error('v1 boom'); }, onDegraded: (w) => calls.push(w), log: quiet });
  assert(offAbort.version === null && calls.includes('mail_render_abort'), '플래그 off + v1 실패 → 중단 + degraded');
  const on = prepareDailyEmail(params, { v2Enabled: true, log: quiet });
  assert(on.version === 'v2' && !on.subject.startsWith('📬'), '플래그 on: v2 제목(이모지 없음)');
  const dflt = prepareDailyEmail(params, { log: quiet });
  assert(dflt.version === 'v2', '기본(플래그 상수) 경로: v2 로 발송');
}

console.log('\n[어드민 테스트 발송] 항상 v2 + [TEST]');
{
  const t = renderDailyEmailForTest(params, 'https://example.invalid/u');
  assert(t.subject.startsWith("[TEST] Thinker's Diary · "), `제목 앞 [TEST] (${t.subject.slice(0, 40)})`);
  assert(t.html.includes('오늘의 추천</p>'), '플래그와 무관하게 v2 HTML');
  let threw = false;
  try { renderDailyEmailForTest(params, 'u', { renderV2: () => ({ subject: '', html: '' }) }); } catch { threw = true; }
  assert(threw, 'v2 가 비면 폴백하지 않고 예외 — 테스트에서 v2 고장을 숨기지 않는다');
}

console.log('\n---------------------------');
console.log(`결과: ${passed} 통과 / ${failed} 실패`);
console.log('---------------------------\n');
if (failed > 0) process.exit(1);
