#!/usr/bin/env node
/**
 * 단위 테스트: email-template.mjs (데일리 메일 v2 · 개편 6단계 · 4판 이름)
 *
 * 실행: node pipeline/src/tests/test-email-template.mjs
 * 시각 검증용 HTML 은 OS 임시 폴더에 쓴다(레포 파일을 건드리지 않음). EMAIL_TEST_OUT 로 경로 지정 가능.
 */
import {
  renderDailyEmail, renderDailyEmailParts, escapeHtml, formatDateKR, formatDateShort,
  addToRunUrl, CATEGORY_NAMES, PALETTE,
} from '../lib/email-template.mjs';
import { writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

let passed = 0;
let failed = 0;

function assert(condition, msg) {
  if (condition) {
    console.log(`  PASS ${msg}`);
    passed++;
  } else {
    console.error(`  FAIL ${msg}`);
    failed++;
  }
}

const count = (s, sub) => s.split(sub).length - 1;
// ci/design-check.mjs 의 발행물 게이트(articleEmojiGate)와 문서 게이트(docsEmojiGate) 정규식을 합친 것.
// © · → 같은 타이포그래피 기호는 대상이 아니다(design-check §6).
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{1F000}-\u{1F2FF}\u{2600}-\u{27BF}\u{FE0F}\u{1F1E6}-\u{1F1FF}]|\p{Emoji_Presentation}/u;
const PURPLES = ['#C084FC', '#7C3AED', '#A78BFA', '#F0ABFC', '#4A3D6E', '#8B5CF6', '#A855F7', '#9333EA', '#6D28D9'];
const hexesIn = (html) => [...new Set((html.match(/#[0-9A-Fa-f]{6}\b/g) || []).map((h) => h.toUpperCase()))];
/** 보라 계열: 색상각 250~320도, 채도 있음 */
function isPurple(h) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 0.08) return false;
  let hue;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue = (hue * 60 + 360) % 360;
  return hue >= 250 && hue <= 320;
}

console.log('\n=== email-template.mjs v2 단위 테스트 ===\n');

// ── Helper ──
console.log('[Helper]');
assert(escapeHtml('<script>') === '&lt;script&gt;', 'HTML 이스케이프: <script>');
assert(escapeHtml('"quotes"') === '&quot;quotes&quot;', 'HTML 이스케이프: quotes');
assert(escapeHtml('a&b') === 'a&amp;b', 'HTML 이스케이프: &');
assert(escapeHtml(null) === '', 'null → 빈 문자열');
assert(escapeHtml(undefined) === '', 'undefined → 빈 문자열');
assert(escapeHtml('') === '', '빈 문자열 → 빈 문자열');
assert(formatDateKR('2026-04-29') === '4월 29일 (수)', '날짜 포맷: 2026-04-29 → 4월 29일 (수)');
assert(formatDateKR('2026-05-01') === '5월 1일 (금)', '날짜 포맷: 2026-05-01 → 5월 1일 (금)');
assert(formatDateShort('2026-12-05') === '12/5(토)', '짧은 날짜: 12/5(토)');
assert(CATEGORY_NAMES.ai === 'AI' && CATEGORY_NAMES.product === 'Product', '카테고리 영어 레이블');
assert(Object.values(PALETTE).every((h) => /^#[0-9A-F]{6}$/.test(h)), '팔레트는 미리 계산한 hex');

// 담기 딥링크 키 형식 (웹 4단계와 고정 합의)
assert(addToRunUrl('track:card-2026-12-05-j-01') ===
  'https://www.prisincera.com/thinkers-diary/today?add=track%3Acard-2026-12-05-j-01&utm_source=daily_mail&utm_medium=email&utm_campaign=pick',
  '담기 URL: track 키 인코딩 + utm_source=daily_mail');
assert(new URL(addToRunUrl('track:a b&c')).searchParams.get('add') === 'track:a b&c', '담기 키 왕복 디코딩');
assert(addToRunUrl('signal').includes('?add=signal&utm_source=daily_mail'), '담기 URL: signal');

// ── 렌더링 (전체 데이터) ──
console.log('\n[렌더링 · 전체 데이터]');

const mockArticles = [
  { id: 'a1', title: 'AI Innovation Ahead', url: 'https://example.com/1', source: 'MIT Tech Review', category: 'ai', tier: 1,
    weightedScore: 18.5, isDmPick: true, editorComment: '주목할 만한 AI 트렌드를 분석한 기사입니다.',
    summary: 'RSS_EN_EXCERPT_1 AI technology is advancing rapidly.', summaryKr: 'AI 혁신의 미래를 짚는 분석' },
  { id: 'a2', title: 'Leadership and Culture', url: 'https://example.com/2', source: 'HBR', category: 'attitude', tier: 1,
    weightedScore: 17.0, isDmPick: true, editorComment: '조직 문화에 대한 깊은 통찰을 제공합니다.',
    summary: 'RSS_EN_EXCERPT_2 Leadership matters.', summaryKr: '리더십과 조직 문화의 관계' },
  { id: 'a3', title: 'Global Economic Outlook', url: 'https://example.com/3', source: 'The Economist', category: 'global', tier: 1,
    weightedScore: 16.0, isDmPick: true, editorComment: null,
    summary: 'RSS_EN_EXCERPT_3 Outlook uncertain.', summaryKr: '' }, // 빈 한국어 요약
  { id: 'a4', title: 'Roadmap Design', url: 'https://example.com/4', source: 'Lenny', category: 'product', tier: 2,
    weightedScore: 15.5, isDmPick: true, summary: 'RSS_EN_EXCERPT_4', summaryKr: '프로덕트 로드맵 설계법' },
  { id: 'a5', title: 'Fifth DM Pick', url: 'https://example.com/5', source: 'Stratechery', category: 'priority', tier: 1,
    weightedScore: 14.0, isDmPick: true, summary: 'RSS_EN_EXCERPT_5', summaryKr: '다섯 번째 DM 픽' },
  { id: 'a6', title: 'Not a pick', url: 'https://example.com/6', source: 'WIRED', category: 'global', tier: 2,
    weightedScore: 30.0, isDmPick: false, summary: 'RSS_EN_EXCERPT_6', summaryKr: '픽이 아닌 기사' },
];

const study = {
  prompt_snippet: 'Act as a senior product manager. Review the following PRD and list the three riskiest assumptions...',
  explanation: '실무 PM 프롬프트 한 줄 설명',
  sentence_jp: 'お世話(せわ)になっております。',
  sentence_kr: '신세를 지고 있습니다.',
  theme: '비즈니스 이메일',
};

const trackCard = {
  id: 'card-2026-04-29-j-01', track: 'junior', domain: 'ai_llm',
  title: '에이전트 토큰 오용 탐지', summary: '두 단계 파이프라인 구조를 학습합니다.',
};

const unsub = 'https://www.prisincera.com/api/unsubscribe?email=test%40example.com&token=abc123';

// MailService 가 오늘 넘기는 인자 그대로 + trackCard
const parts = renderDailyEmailParts({
  date: '2026-04-29',
  articles: mockArticles,
  totalCount: 16,
  dailyPageUrl: 'https://www.prisincera.com/relearn/daily/2026-04-29',
  unsubscribeUrl: unsub,
  studyData: study,
  paceNotes: [{ id: 'rec-1', title: { ko: 'PACE_NOTE_MARKER' }, category: 'Mindset' }],
  latestBuilderLog: { title: { ko: 'BUILDER_LOG_MARKER' }, commits: [{ type: 'feat', hash: 'x', message: 'no msg field' }] },
  trackCard,
});
const html = parts.html;

assert(html.startsWith('<!DOCTYPE html>') && html.includes('</html>'), 'DOCTYPE · 닫는 태그');
assert(html.includes('<meta charset="UTF-8">') && html.includes('color-scheme'), 'charset · color-scheme 메타');
assert(renderDailyEmail({ date: '2026-04-29', articles: mockArticles, totalCount: 16, unsubscribeUrl: unsub, studyData: study, trackCard }) === html,
  'renderDailyEmail(호환 진입점)은 parts.html 과 같은 문자열');

// 머리
assert(html.includes("Thinker's <span") && html.includes('Diary</span>'), '다이어리 이름 워드마크');
assert(html.includes('4월 29일 수요일'), '머리 날짜');
assert(html.includes('오늘의 배움 4가지'), '머리 한 줄(4가지)');
assert(!html.includes('전체 16건') && !html.includes('카테고리 5'), '통계 띠 삭제');

// 제목줄 · 미리보기
assert(parts.subject === 'Thinker\'s Diary · 4/29(수) — AI 혁신의 미래를 짚는 분석', '제목줄: DM 1순위 한국어 요약');
assert(!EMOJI.test(parts.subject), '제목줄 이모지 0');
assert(parts.preheader === '오늘의 추천: 에이전트 토큰 오용 탐지 외 3개 · DM Pick 3', '미리보기 문구');
assert(html.includes(`>${parts.preheader}&#8199;`.replace(/'/g, '\'')), '미리보기 문구가 숨김 div 에 들어감');

// 오늘의 추천 4장
assert(html.includes('오늘의 추천</p>'), '오늘의 추천 섹션');
assert(count(html, '+ 담기') === 4, '담기 버튼 4개');
assert(html.includes('Tech Track · AI/LLM'), 'Tech Track 배지');
assert(html.includes('add=track%3Acard-2026-04-29-j-01&amp;utm_source=daily_mail'), 'Tech Track 키 track:{cardId} (HTML 속성 이스케이프)');
assert(html.includes('add=signal&amp;utm_source=daily_mail'), 'IT Signal 키 signal');
assert(html.includes('add=prompt&amp;utm_source=daily_mail'), 'AI Prompt 키 prompt');
assert(html.includes('add=jp&amp;utm_source=daily_mail'), 'Business Japanese 키 jp');
assert(html.includes('Senior–Lead 버전 보기'), 'Senior–Lead 링크');
assert(html.includes('IT Signal · AI'), 'IT Signal 카드 배지');
assert(html.includes('실무 PM 프롬프트 한 줄 설명'), 'AI Prompt 제목(설명 문장)');
assert(html.includes('Act as a senior product manager. Review the followin…'), '프롬프트 머리 52자 + 말줄임');
assert(html.includes('lang="ja"') && html.includes('お世話になっております。'), '일본어 문장(후리가나 제거, lang=ja)');
assert(html.includes('신세를 지고 있습니다.'), '일본어 해석');
{
  // 후리가나 괄호 제거(표시 전용): 반각 ( ) · 전각 （ ） 둘 다, 읽기에 한자·기호가 섞여도 괄호째 뺀다
  const jpStudy = { sentence_jp: '今期(こんき)の事業計画（じぎょうけいかく）を達成(たっせい)する革新(かくしん)的(てき)な案（あん・An）です。', sentence_kr: '해석' };
  const jpHtml = renderDailyEmail({ date: '2026-04-29', articles: [], unsubscribeUrl: unsub, studyData: jpStudy });
  assert(jpHtml.includes('>今期の事業計画を達成する革新的な案です。<') && !/[(（]/.test(jpHtml.split('lang="ja"')[1].split('</p>')[0]),
    '후리가나 괄호 제거: 반각·전각 모두 (표시 문장에 괄호 0)');
  assert(jpStudy.sentence_jp.includes('(こんき)') && jpStudy.sentence_jp.includes('（じぎょうけいかく）'), '후리가나 제거는 표시만 — 입력 데이터는 그대로');
}

// IT Signal DM Pick 2~4순위
assert(html.includes('DM이 고른 3개 더'), 'DM Pick 2~4순위 3개');
assert(html.includes('리더십과 조직 문화의 관계'), '2순위: 한국어 요약이 제목');
assert(html.includes('Leadership and Culture'), '2순위: 원문 제목은 작게');
assert(html.includes('조직 문화에 대한 깊은 통찰'), '에디터 코멘트');
assert(html.includes('Global Economic Outlook'), '빈 요약(3순위): 제목만 실음');
assert(html.includes('프로덕트 로드맵 설계법'), '4순위 포함');
assert(!html.includes('다섯 번째 DM 픽'), '5순위는 메일에 없음');
assert(!html.includes('픽이 아닌 기사'), 'DM 픽이 아닌 기사는 점수가 높아도 없음');
assert(count(html, 'AI 혁신의 미래를 짚는 분석') === 2, '1순위는 카드에만(제목 태그 + 카드 1회), 목록 중복 없음');
assert(!/RSS_EN_EXCERPT/.test(html), '영어 RSS 원문(summary) 0건');
assert(html.includes('나머지 12개는 다이어리에서 보기 →'), '나머지 N개 = total 16 - 4');
assert(html.includes('/thinkers-diary/today?utm_source=daily_mail&amp;utm_medium=email&amp;utm_campaign=deepdive"'), '다이어리 링크: 해시 없이 첫 화면으로(4판에 #deep 대상 없음)');
assert(!html.includes('#deep') && !html.includes('Deep Dive'), '3판 이름·해시 0');
assert(count(html, '원문 읽기 →') === 3, '원문은 글자 링크 3개');

// 주요 버튼 1개
assert(count(html, '오늘의 다이어리 펼치기') === 1, '주요 버튼 1개');
assert(html.includes('href="https://www.prisincera.com/thinkers-diary/today?utm_source=daily_mail&amp;utm_medium=email&amp;utm_campaign=open"'), '주요 버튼 → /thinkers-diary/today');
assert(count(html, `background:${PALETTE.cy18o}`) === 1, '채운 버튼 배경은 1곳뿐');
assert(!html.includes('/relearn') && !html.includes('/daily/'), '옛 주소·데일리 포털 링크 없음');

// 삭제된 섹션 (M1 · M2)
assert(!html.includes('PACE_NOTE_MARKER') && !html.includes('Pace Note'), 'Pace Note 섹션 없음 (M1)');
assert(!html.includes('BUILDER_LOG_MARKER') && !html.includes('Git Shipments'), "Builder's Log 섹션 없음 (M2) — commits(c.msg) 크래시 경로 소멸");

// 디자인 게이트
assert(!EMOJI.test(html), '본문 이모지 0');
assert(PURPLES.every((p) => !html.toUpperCase().includes(p)), '옛 보라 hex 0');
assert(hexesIn(html).filter(isPurple).length === 0, `보라 계열 색 0 (사용 색 ${hexesIn(html).length}종)`);
assert(!/border-radius:\s*(9{2,}|[2-9]\d)px/.test(html) && !/border-radius:\s*50%/.test(html), '알약 버튼 없음(radius ≤ 12px)');
assert(!/color-mix\(|var\(--/.test(html), 'color-mix · CSS 변수 0');

// 꼬리
assert(html.includes('prisincera.com'), '사이트 링크');
assert(html.includes('구독 해지'), '구독 해지 텍스트');
assert(html.includes('href="https://www.prisincera.com/api/unsubscribe?email=test%40example.com&amp;token=abc123"'), '해지 URL 그대로(속성 이스케이프)');
assert(html.includes('© 2026 PriSincera'), '저작권 한 줄');
assert(!html.includes('AI 큐레이션 뉴스레터') && !html.includes('Daily Insights'), '옛 이름 없음');

// ── DM 1순위 에디터 코멘트 (IT Signal 카드) ──
console.log('\n[DM 1순위 에디터 코멘트]');
const sigCard = html.slice(html.indexOf('IT Signal · AI'), html.indexOf('add=signal'));
assert(sigCard.includes('에디터 코멘트') && sigCard.includes('주목할 만한 AI 트렌드를 분석한 기사입니다.'), 'IT Signal 카드에 1순위 코멘트');
assert(sigCard.includes(`border-left:2px solid ${PALETTE.g45}`), '코멘트 gold 좌측선');
assert(!sigCard.includes('기사입니다.…'), '짧은 코멘트는 말줄임 없음');
assert(count(html, '에디터 코멘트') === 3, '코멘트 블록: 카드 1 + 목록 2(3순위는 코멘트 없음)');
const longComment = '가'.repeat(69) + '나다라마바';
const longC = renderDailyEmail({ date: '2026-04-29', unsubscribeUrl: unsub,
  articles: [{ id: 'l1', title: 'T', url: 'https://e.com', source: 'S', category: 'ai', weightedScore: 9, isDmPick: true, summaryKr: '요약', editorComment: longComment }] });
assert(longC.includes('가'.repeat(69) + '나…') && !longC.includes('나다'), '긴 코멘트: 70자에서 자르고 말줄임');
const exact70 = renderDailyEmail({ date: '2026-04-29', unsubscribeUrl: unsub,
  articles: [{ id: 'l2', title: 'T', url: 'https://e.com', source: 'S', category: 'ai', weightedScore: 9, isDmPick: true, summaryKr: '요약', editorComment: '다'.repeat(70) }] });
assert(exact70.includes('다'.repeat(70) + '</p>'), '딱 70자: 말줄임 없음');
const noC = renderDailyEmail({ date: '2026-04-29', unsubscribeUrl: unsub,
  articles: [{ id: 'n1', title: 'T', url: 'https://e.com', source: 'S', category: 'ai', weightedScore: 9, isDmPick: true, summaryKr: '요약', editorComment: '  ' }] });
assert(!noC.includes('에디터 코멘트'), '코멘트가 없으면 줄 생략');
const sigPart = (h) => h.slice(h.indexOf('IT Signal · '), h.indexOf('add=signal'));
const withC = renderDailyEmail({ date: '2026-04-29', unsubscribeUrl: unsub,
  articles: [{ id: 'w1', title: 'ENGLISH_ORIG_TITLE', url: 'https://e.com', source: 'SRC_NAME', category: 'ai', weightedScore: 9, isDmPick: true, summaryKr: '요약 제목', editorComment: '코멘트 있음' }] });
assert(!sigPart(withC).includes('ENGLISH_ORIG_TITLE') && !sigPart(withC).includes('SRC_NAME') && sigPart(withC).includes('코멘트 있음'),
  '코멘트가 있으면 IT Signal 카드의 원문 제목 줄 생략');
const withoutC = renderDailyEmail({ date: '2026-04-29', unsubscribeUrl: unsub,
  articles: [{ id: 'w2', title: 'ENGLISH_ORIG_TITLE', url: 'https://e.com', source: 'SRC_NAME', category: 'ai', weightedScore: 9, isDmPick: true, summaryKr: '요약 제목', editorComment: '' }] });
assert(sigPart(withoutC).includes('ENGLISH_ORIG_TITLE · SRC_NAME') && !sigPart(withoutC).includes('에디터 코멘트'),
  '코멘트가 없으면 원문 제목 줄 유지');

// ── 줄바꿈 규칙: keep-all 은 한국어에만 ──
console.log('\n[줄바꿈 규칙]');
const jaP = html.match(/<p lang="ja"[^>]*>/)[0];
assert(/word-break:normal;line-break:strict;/.test(jaP) && !jaP.includes('keep-all'), '일본어 문장: word-break:normal 명시, keep-all 없음');
const ps = [...html.matchAll(/<p[^>]*style="([^"]*)"[^>]*>([^<]*)/g)];
const latinKeepAll = ps.filter(([, st, txt]) => st.includes('keep-all') && /^[\x20-\x7E]+$/.test(txt.trim()) && txt.trim());
assert(latinKeepAll.length === 0, '영문 전용 문단에 keep-all 없음');
assert(html.includes('Leadership and Culture') && /word-break:normal;overflow-wrap:anywhere;">Leadership and Culture/.test(html), '원문 영어 제목은 normal + overflow-wrap');

// ── 동점 정렬 (결정적) ──
console.log('\n[동점 정렬]');
const tie = (arr) => renderDailyEmailParts({ date: '2026-04-29', unsubscribeUrl: unsub, articles: arr }).subject.split(' — ')[1];
const A = { id: 't1', title: 'Beta', isDmPick: true, weightedScore: 40.5, publishedAt: 'Fri, 04 Dec 2026 18:00:00 +0000' };
const B = { id: 't2', title: 'Alpha', isDmPick: true, weightedScore: 40.5, publishedAt: 'Fri, 04 Dec 2026 18:00:00 +0000' };
const C = { id: 't3', title: 'Newer', isDmPick: true, weightedScore: 40.5, publishedAt: '2026-12-05T01:00:00Z' };
const D = { id: 't4', title: 'Higher', isDmPick: true, weightedScore: 41, publishedAt: 'Mon, 01 Dec 2026' };
assert(tie([A, B]) === 'Alpha' && tie([B, A]) === 'Alpha', '점수·시각 같으면 title 사전순(입력 순서 무관)');
assert(tie([A, B, C]) === 'Newer' && tie([C, B, A]) === 'Newer', '점수 같으면 publishedAt 최신순');
assert(tie([A, C, D]) === 'Higher', '점수가 먼저');
assert(tie([{ ...A, publishedAt: undefined }, { ...B, publishedAt: 'garbage' }, { ...A, id: 'x', title: 'Zed', publishedAt: 'Fri, 04 Dec 2026' }]) === 'Zed',
  'publishedAt 없음·못 읽음은 가장 오래된 것으로');
assert(tie([{ ...A, publishedAt: undefined }, { ...B, publishedAt: undefined }]) === 'Alpha', 'publishedAt 둘 다 없으면 title');
assert(tie([{ id: 'u', title: 'NoScore', isDmPick: true }, { id: 'v', title: 'Str', isDmPick: true, weightedScore: '5' }]) === 'Str', 'weightedScore 없음=0, 문자열 숫자 허용');

// ── 트랙 없음 (현행 composer 는 trackCard 를 넘기지 않는다) ──
console.log('\n[트랙 없음 · 현행 composer 인자]');
const noTrack = renderDailyEmailParts({
  date: '2026-04-29', articles: mockArticles, totalCount: 16,
  dailyPageUrl: 'https://www.prisincera.com/relearn/daily/2026-04-29',
  unsubscribeUrl: unsub, studyData: study, paceNotes: [], latestBuilderLog: null,
});
assert(!noTrack.html.includes('Tech Track') && !noTrack.html.includes('Senior–Lead'), 'Tech Track 카드 생략');
assert(count(noTrack.html, '+ 담기') === 3, '담기 3개');
assert(noTrack.html.includes('오늘의 배움 3가지'), '머리 문구가 장수에 맞춤');
assert(noTrack.preheader === '오늘의 추천: AI 혁신의 미래를 짚는 분석 외 2개 · DM Pick 3', '미리보기: 첫 카드 기준');

// ── 빈 한국어 요약 (1순위) ──
console.log('\n[빈 한국어 요약]');
const emptyKr = renderDailyEmailParts({
  date: '2026-04-29', unsubscribeUrl: unsub,
  articles: [
    { id: 'e1', title: 'English Only Title', url: 'https://example.com/e1', source: 'Src', category: 'ai',
      weightedScore: 20, isDmPick: true, summary: 'RSS_EN_EXCERPT_E1 long english body', summaryKr: '   ' },
    { id: 'e2', title: 'Second Title', url: 'https://example.com/e2', source: 'Src2', category: 'product',
      weightedScore: 19, isDmPick: true, summary: 'RSS_EN_EXCERPT_E2' },
  ],
});
assert(emptyKr.subject === 'Thinker\'s Diary · 4/29(수) — English Only Title', '제목줄: 요약이 비면 원문 제목');
assert(!/RSS_EN_EXCERPT/.test(emptyKr.html), '요약이 비어도 RSS 원문 0건');
assert(emptyKr.html.includes('English Only Title') && emptyKr.html.includes('Second Title'), '제목만 실림');
assert(count(emptyKr.html, 'English Only Title') === 3, '요약 없는 카드에 제목이 반복되지 않음(<title> · 미리보기 · 카드 각 1회)');
assert(emptyKr.html.includes('나머지 0개') === false && emptyKr.html.includes('다이어리에서 전체 보기'), '나머지 0개일 때 문구');

// ── 최소 데이터 / 누락 데이터에도 예외 없음 ──
console.log('\n[최소 데이터]');
let minimal = '';
let threw = null;
try {
  minimal = renderDailyEmail({ date: '2026-04-29', articles: [], unsubscribeUrl: unsub });
  renderDailyEmail({ date: '2026-04-29', articles: undefined, unsubscribeUrl: unsub, studyData: null, trackCard: null });
  renderDailyEmail({ date: '2026-04-29', articles: [null, { id: 'x' }], unsubscribeUrl: unsub, studyData: {}, trackCard: {} });
} catch (e) { threw = e; }
assert(threw === null, `빈·누락 데이터에도 예외 없음${threw ? ': ' + threw.message : ''}`);
assert(minimal.includes('오늘의 다이어리 펼치기') && minimal.includes('token=abc123'), '빈 데이터: 주요 버튼 · 해지 링크 유지');
assert(!minimal.includes('오늘의 추천</p>') && !minimal.includes('DM이 고른 0개'), '빈 데이터: 빈 섹션 생략');

// ── XSS ──
console.log('\n[XSS 방지]');
const xss = renderDailyEmailParts({
  date: '2026-04-29', totalCount: 2,
  unsubscribeUrl: 'https://www.prisincera.com/api/unsubscribe?email=x&token=y"><script>u()</script>',
  articles: [
    { id: 'x1', title: '<script>alert("XSS")</script>', url: 'javascript:alert(1)', source: '<img onerror="hack">',
      category: '<b>cat</b>', weightedScore: 20, isDmPick: true, editorComment: '<a href="evil">click</a>', summaryKr: '' },
    { id: 'x2', title: 'T2', url: 'javascript:void(0)', source: 'S', category: 'ai', weightedScore: 19, isDmPick: true,
      summaryKr: '<iframe src=x>', editorComment: '"><svg onload=1>' },
  ],
  studyData: { prompt_snippet: '<script>p()</script>', explanation: '<b>e</b>', sentence_jp: '<i>jp</i>', sentence_kr: '"kr"' },
  trackCard: { id: 'id"><script>t()</script>', title: '<img src=x onerror=t()>', summary: '<u>s</u>', domain: '<x>' },
});
const xh = xss.html;
assert(!/<script/i.test(xh), 'script 태그 0');
assert(!/<img /i.test(xh) && !/<iframe/i.test(xh) && !/<svg/i.test(xh), 'img · iframe · svg 태그 직접 삽입 0');
assert(!/<b>|<i>|<u>|<x>/.test(xh), '임의 태그 0');
assert(!/href="javascript:/i.test(xh), 'javascript: 링크 0 (원문 링크 생략)');
assert(xh.includes('&lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;'), '제목은 이스케이프되어 보임');
assert(xh.includes('add=track%3Aid%22%3E%3Cscript%3Et()%3C%2Fscript%3E'), 'track 키는 URL 인코딩');
assert(!xh.includes('token=y">'), '해지 URL 속성 탈출 차단');
assert(xh.includes("<title>Thinker's Diary · 4/29(수) — &lt;script&gt;"), '<title> 이스케이프');

// 시각 검증용 출력 (레포 밖)
const outPath = process.env.EMAIL_TEST_OUT || join(tmpdir(), 'relearn-email-v2-test-output.html');
writeFileSync(outPath, html, 'utf-8');
console.log(`\n시각 검증용 HTML: ${outPath}`);

console.log('\n---------------------------');
console.log(`결과: ${passed} 통과 / ${failed} 실패`);
console.log('---------------------------\n');

if (failed > 0) process.exit(1);
