/**
 * 데일리 메일 템플릿 v2 (ReLearn 개편 6단계 · 다이어리 4판에서 이름을 바꿈)
 *
 * 구성: 머리 → 오늘의 추천 4장(Tech Track · IT Signal · AI Prompt · Business Japanese)
 *       → IT Signal DM Pick 2~4순위 → 주요 버튼 1개(오늘의 다이어리 펼치기) → 꼬리.
 * 정본 시안: docs/relearn/ux_overhaul_mail_mockup.html, 결정: ux_overhaul_plan.html 6단계 · M1~M4.
 *
 * 규칙
 * - 표 레이아웃 + 인라인 스타일. 메일 프로그램은 color-mix()·CSS 변수를 지원하지 않으므로
 *   색은 모듈 로드 시 hex 로 미리 계산해 넣는다(PALETTE).
 * - 이모지 0, 보라 0, 사각 버튼(radius 6px), 채운 버튼은 주요 버튼 1개뿐.
 * - 시그널 본문은 summaryKr 만 쓴다. 비어 있으면 제목만 싣고 RSS 원문(summary)은 싣지 않는다(M4).
 * - Pace Note(M1)·Builder's Log(M2) 섹션은 없다. 해당 인자는 받아도 무시한다.
 * - 이 함수의 예외는 구독자 전원 발송 실패로 번지므로 모든 입력을 null 안전하게 다룬다.
 *
 * 사용 (현행 composer/MailService 호환):
 *   import { renderDailyEmail } from './email-template.mjs';
 *   const html = renderDailyEmail({ date, articles, totalCount, unsubscribeUrl, studyData, trackCard });
 *
 * 제목줄·미리보기 문구까지 필요하면:
 *   const { subject, preheader, html } = renderDailyEmailParts({ ...같은 인자 });
 */
import { DIARY_TODAY } from './diaryPath.mjs';

// ─── 색 (미리 계산) ──────────────────────────────

const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (fg, bg, a) => {
  const f = rgb(fg);
  const b = rgb(bg);
  return hex(...f.map((v, i) => b[i] + (v - b[i]) * a));
};

const VOID = '#020205';
const SURF = '#0E0E1A';
const T1 = '#FAFAFA';
const T2 = '#E2E8F0';
const MU = '#94A3B8';
const FAINT = '#64748B';
const CY = '#22D3EE';
const CYL = '#67E8F9';
const GOLD = '#E5B25D';

const PALETTE = Object.freeze({
  line: mix('#FFFFFF', SURF, 0.08),
  lineOut: mix('#FFFFFF', VOID, 0.08),
  cy6: mix(CY, SURF, 0.06),
  cy16: mix(CY, SURF, 0.16),
  cy18o: mix(CY, VOID, 0.18),
  cy45o: mix(CY, VOID, 0.45),
  g6: mix(GOLD, SURF, 0.06),
  g16: mix(GOLD, SURF, 0.16),
  g45: mix(GOLD, SURF, 0.45),
  g45bg: mix(GOLD, SURF, 0.045),
});
const P = PALETTE;

const FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic',-apple-system,'Segoe UI',sans-serif";
const MONO = "'JetBrains Mono',SFMono-Regular,Menlo,Consolas,monospace";

// ─── 이름표 ──────────────────────────────────────

const CATEGORY_NAMES = {
  product: 'Product',
  attitude: 'Attitude',
  priority: 'Priority',
  ai: 'AI',
  global: 'Global',
};

const DOMAIN_NAMES = {
  ai_llm: 'AI/LLM',
  system_design: 'System Design',
  devops: 'DevOps',
  tech_lead: 'Tech Lead',
};

const SITE = 'https://www.prisincera.com';
const TODAY_URL = `${SITE}${DIARY_TODAY}`;

/* 서비스 이름. 정본은 src/data/diaryBrand.mjs 의 DIARY_NAME 이다. 여기서 import 하지 않는 이유:
   파이프라인 잡(Cloud Run Job) 이미지는 pipeline/ 만 담는다. 두 값이 같은지는 ci/relearnDiary.test.mjs 가 본다. */
export const DIARY_NAME = "Thinker's Diary";
/* 워드마크: 마지막 낱말만 강조색(옛 "ReLearn <Daily>"와 같은 꼴). */
const WORDMARK_HEAD = DIARY_NAME.slice(0, DIARY_NAME.lastIndexOf(' '));
const WORDMARK_TAIL = DIARY_NAME.slice(DIARY_NAME.lastIndexOf(' ') + 1);
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

/* 다시 묻기 상자 문구 — 한 곳에만 둔다. 정본: cm/20261216_diary_copy/b3_mail_reask_box.md(CM 12/17, PD 확정).
   자리·모양 정본: design/2026-12-17_mail_revisit_box/structure_v1.md(디자이너 판정, PD 확정). 메일은 ko 한 벌.
   총수 표현("모두"·"n건 제외")을 쓰지 않는다 — 위기로 뺀 결정이 있다는 흔적을 남기지 않는다(ISO 12/17 (a)). */
export const REVISIT_COPY = Object.freeze({
  head: '다시 볼 날이 온 결정',
  sub: '지금은 어떤가요?',
  tail: (date) => `— ${date}에 정한 것`,
  line: (text, date) => `“${text}” — ${date}에 정한 것`,
  button: '다이어리에서 답하기 →',
  buttonMore: (n) => `나머지 ${n}개와 함께 다이어리에서 답하기 →`,
  off: '메일로 묻지 않게 하려면 다이어리 계정 메뉴에서 "메일로 다시 묻지 않기"를 체크해 주세요.',
});
export const REVISIT_TEXT_MAX = 40;   // 코드포인트 기준(서로게이트 쌍을 가르지 않는다). 처리방침 4항 "40자가 넘으면 줄여서"에 맞춤 — 디자이너 판정 36을 대신함(PD 12/17)

// ─── Helper ─────────────────────────────────────

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
const esc = escapeHtml;

function parseDate(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  return { y, m, d, dow: DAYS[new Date(y, m - 1, d).getDay()] };
}

/** "2026-04-29" → "4월 29일 (수)" (기존 export 유지) */
function formatDateKR(dateStr) {
  const { m, d, dow } = parseDate(dateStr);
  return `${m}월 ${d}일 (${dow})`;
}

/** "2026-12-05" → "12/5(토)" — 제목줄용 */
function formatDateShort(dateStr) {
  const { m, d, dow } = parseDate(dateStr);
  return `${m}/${d}(${dow})`;
}

/** "2026-12-05" → "12월 5일 토요일" — 머리용 */
function formatDateLong(dateStr) {
  const { m, d, dow } = parseDate(dateStr);
  return `${m}월 ${d}일 ${dow}요일`;
}

/** 쿼리는 해시 앞에 붙인다(해시 뒤에 붙이면 프래그먼트가 되어 서버·GA가 못 읽는다). 4판부터 메일 링크에 해시는 없다. */
function withUtm(url, campaign) {
  const [base, hash] = String(url).split('#');
  const q = `utm_source=daily_mail&utm_medium=email&utm_campaign=${encodeURIComponent(campaign)}`;
  return base + (base.includes('?') ? '&' : '?') + q + (hash !== undefined ? '#' + hash : '');
}

/**
 * 담기 딥링크. 키 형식은 웹(4단계)과 고정 합의: track:{cardId} · signal · prompt · jp
 * → https://www.prisincera.com/thinkers-diary/today?add={key}&utm_source=daily_mail&...
 */
function addToRunUrl(key) {
  return `${TODAY_URL}?add=${encodeURIComponent(key)}&utm_source=daily_mail&utm_medium=email&utm_campaign=pick`;
}

/** http(s) 만 링크로 쓴다. javascript: 등은 버린다. */
function safeHttpUrl(url) {
  const s = String(url || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

/**
 * 후리가나 괄호 표기 제거(표시 전용, 데이터는 그대로): 日本語(にほんご) → 日本語, 革新（かくしん）的 → 革新的.
 * 반각·전각 괄호와 그 안의 읽기를 통째로 뺀다 — 웹 picks.js 의 plainJp 와 같은 정규식(웹 코드는 import 할 수 없어 복제).
 */
const plainJp = (s) => String(s || '').replace(/[(（][^)）]*[)）]/g, '');

const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
function clip(s, n) {
  const t = oneLine(s);
  return t.length > n ? t.slice(0, n) + '…' : t;
}

const nonEmpty = (s) => typeof s === 'string' && s.trim() !== '';

/** 코드포인트 기준 말줄임 — 이모지·서로게이트 쌍을 반으로 가르지 않는다 */
export function clipCodePoints(s, n = REVISIT_TEXT_MAX) {
  const cps = Array.from(oneLine(s));
  return cps.length > n ? cps.slice(0, n).join('') + '…' : cps.join('');
}

/** 다시 묻기 상자. 줄이 없으면 빈 문자열 — 줄 없는 수신자의 메일은 이 기능 전과 바이트 단위로 같다.
 *  위기에 걸린 결정은 수집 단계(diary-revisit isMailable)에서 이미 빠진다. 걸린 결정만 있는 사람은 items 가 비어 상자가 없다(PD 12/17).
 *  링크는 상자 하나에 단추 하나, 목적지 DIARY_TODAY(결정 id·토큰·uid·이메일 0). */
function revisitSection(revisit) {
  const items = Array.isArray(revisit?.items) ? revisit.items.filter((x) => x && nonEmpty(x.text)) : [];
  if (!items.length) return '';
  /* 쪽지 머리와 같은 날짜 꼴(Intl month:'long', day:'numeric', ko) — "12월 16일" */
  const longDate = (d) => { const [, m, day] = String(d || '').split('-'); return m && day ? `${Number(m)}월 ${Number(day)}일` : ''; };
  const wrap = 'word-break:keep-all;overflow-wrap:anywhere;';
  const rows = items.map((x) => {
    const date = longDate(x.createdDate);
    const text = clipCodePoints(x.text);
    /* 날짜 꼬리는 nowrap 한 덩어리로 통째 다음 줄에 넘긴다 — "정한 / 것"·"12월 / 3일" 갈림 방지. 13 MU 로 결정 글(15 T1)과
       위계를 나눈다(디자이너 실측 1차 필수 1·권장, PD 12/17 채택). 꼬리 앞 빈칸은 span 밖이라 거기서 줄이 바뀐다 */
    const tail = date ? ` <span style="white-space:nowrap;font-size:13px;color:${MU};">${esc(REVISIT_COPY.tail(date))}</span>` : '';
    return `<p style="margin:0 0 8px;font-family:${FONT};font-size:15px;line-height:22px;font-weight:400;color:${T1};${wrap}">${esc(`“${text}”`)}${tail}</p>`;
  }).join('');
  const more = Number(revisit.more) > 0 ? Number(revisit.more) : 0;
  const label = more ? REVISIT_COPY.buttonMore(more) : REVISIT_COPY.button;
  const url = withUtm(TODAY_URL, 'revisit');
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;border:1px solid ${P.lineOut};border-radius:12px;"><tr><td style="padding:16px 18px;">
    <p style="margin:0;font-family:${FONT};font-size:13px;line-height:20px;color:${MU};">${esc(REVISIT_COPY.head)}</p>
    <p style="margin:0 0 10px;font-family:${FONT};font-size:15px;line-height:22px;color:${T2};">${esc(REVISIT_COPY.sub)}</p>
    ${rows}<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;"><tr><td style="background:${P.cy6};border:1px solid ${P.cy16};border-radius:6px;padding:12px 18px;"><a href="${esc(url)}" target="_blank" style="font-family:${FONT};font-size:14px;line-height:20px;font-weight:600;color:${CYL};text-decoration:none;">${esc(label)}</a></td></tr></table>
    <p style="margin:12px 0 0;font-family:${FONT};font-size:12px;line-height:18px;color:${MU};word-break:keep-all;">${esc(REVISIT_COPY.off)}</p>
  </td></tr></table>`;
}

// ─── 데이터 정리 ─────────────────────────────────

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
/** publishedAt 은 RSS 문자열("Fri, 04 Dec 2026 18:00:00 +0000" · "Fri, 04 Dec 2026") 또는 ISO. 못 읽으면 가장 오래된 것으로. */
// 시각 없는 날짜는 Date.parse 가 실행 환경의 로컬 자정으로 읽는다 — 웹(picks.js)과 같이 UTC 자정으로 고정
function publishedMs(a) {
  const raw = String((a && a.publishedAt) || '').trim();
  const t = Date.parse(raw && !raw.includes(':') ? `${raw} 00:00:00 GMT` : raw);
  return Number.isFinite(t) ? t : -Infinity;
}

/**
 * 결정적 순위: ① weightedScore 내림차순 ② publishedAt 최신순 ③ title 사전순(localeCompare, 'ko' 고정).
 * 입력 배열 순서에 기대지 않는다.
 */
function compareSignals(a, b) {
  const ds = num(b.weightedScore) - num(a.weightedScore);
  if (ds) return ds;
  const pa = publishedMs(a);
  const pb = publishedMs(b);
  if (pa !== pb) return pb > pa ? 1 : -1;
  return String(a.title || '').localeCompare(String(b.title || ''), 'ko');
}

/** DM 픽을 순위대로. DM 픽이 하나도 없으면 전체 아티클을 같은 기준으로 대체. */
function rankSignals(articles) {
  const list = Array.isArray(articles) ? articles.filter(Boolean) : [];
  const dm = list.filter((a) => a.isDmPick).sort(compareSignals);
  return dm.length ? dm : [...list].sort(compareSignals);
}

const signalHeadline = (a) => (nonEmpty(a.summaryKr) ? a.summaryKr : a.title || '');

// ─── 조각 ────────────────────────────────────────

const badge = (txt, gold) =>
  `<span style="display:inline-block;font-family:${FONT};font-size:12px;line-height:18px;font-weight:600;color:${gold ? GOLD : MU};background:${gold ? P.g6 : SURF};border:1px solid ${gold ? P.g16 : P.line};border-radius:4px;padding:1px 8px;">${txt}</span>`;

const addBtn = (key) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border:1px solid ${P.cy16};background:${P.cy6};border-radius:6px;">
  <a href="${esc(addToRunUrl(key))}" target="_blank" style="display:inline-block;padding:8px 14px;font-family:${FONT};font-size:14px;line-height:18px;font-weight:600;color:${CYL};text-decoration:none;">+ 담기</a></td></tr></table>`;

/** 줄바꿈 규칙: keep-all 은 한국어에만. 일본어는 normal(+strict 금칙), 영문·코드는 normal + 긴 토큰 끊기. */
const WRAP = {
  ko: 'word-break:keep-all;',
  ja: 'word-break:normal;line-break:strict;',
  en: 'word-break:normal;overflow-wrap:anywhere;',
};

/** DM 1순위 카드의 에디터 코멘트 한 줄(2줄 분량). 서버에서 약 70자로 자르고, 실제로 잘렸을 때만 말줄임. */
const COMMENT_CLIP = 70;
const pickComment = (text) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 12px;"><tr><td style="border-left:2px solid ${P.g45};background:${P.g45bg};padding:8px 12px;">
        <p style="margin:0;font-family:${FONT};font-size:13px;line-height:20px;color:${T2};${WRAP.ko}"><span style="font-weight:600;color:${GOLD};">에디터 코멘트</span>&nbsp; ${esc(clip(text, COMMENT_CLIP))}</p></td></tr></table>`;

function pickCard({ badgeTxt, title, sub, key, extra = '', lang, titleLang = 'ko', subLang = 'ko', comment = '' }) {
  const wb = WRAP[lang === 'ja' ? 'ja' : titleLang] || WRAP.ko;
  return `<tr><td style="padding:0 0 10px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${SURF};border:1px solid ${P.line};border-radius:12px;">
    <tr><td style="padding:16px 18px;">
      ${badge(badgeTxt)}
      <p${lang ? ` lang="${lang}"` : ''} style="margin:10px 0 4px;font-family:${FONT};font-size:16px;line-height:24px;font-weight:700;color:${T1};${wb}">${title}</p>
      ${sub ? `<p style="margin:0 0 12px;font-family:${FONT};font-size:14px;line-height:21px;color:${MU};${WRAP[subLang] || WRAP.ko}">${sub}</p>` : nonEmpty(comment) ? '' : '<p style="margin:0 0 12px;font-size:0;line-height:0;">&nbsp;</p>'}
      ${nonEmpty(comment) ? pickComment(comment) : ''}
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td>${addBtn(key)}</td>${extra ? `<td style="padding-left:14px;">${extra}</td>` : ''}</tr></table>
    </td></tr>
  </table></td></tr>`;
}

function signalItem(a, i, last) {
  const ko = nonEmpty(a.summaryKr) ? a.summaryKr : '';
  const cat = CATEGORY_NAMES[a.category] || a.category || '';
  const url = safeHttpUrl(a.url);
  return `<tr><td style="padding:${i ? 16 : 0}px 0 16px;${last ? '' : `border-bottom:1px solid ${P.lineOut};`}">
    ${badge('DM Pick' + (cat ? ' · ' + esc(cat) : ''), true)}${a.source ? `<span style="font-family:${FONT};font-size:12px;color:${MU};padding-left:8px;">${esc(a.source)}</span>` : ''}
    <p style="margin:10px 0 4px;font-family:${FONT};font-size:16px;line-height:24px;font-weight:700;color:${T1};${ko ? WRAP.ko : WRAP.en}">${esc(ko || a.title)}</p>
    ${ko && a.title ? `<p style="margin:0 0 10px;font-family:${FONT};font-size:13px;line-height:20px;color:${MU};${WRAP.en}">${esc(a.title)}</p>` : ''}
    ${nonEmpty(a.editorComment) ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 10px;"><tr><td style="border-left:2px solid ${P.g45};background:${P.g45bg};padding:10px 14px;">
      <p style="margin:0 0 2px;font-family:${FONT};font-size:12px;font-weight:600;color:${GOLD};">에디터 코멘트</p>
      <p style="margin:0;font-family:${FONT};font-size:14px;line-height:22px;color:${T2};word-break:keep-all;">${esc(a.editorComment)}</p></td></tr></table>` : ''}
    ${url ? `<a href="${esc(url)}" target="_blank" style="font-family:${FONT};font-size:13px;color:${CYL};text-decoration:none;">원문 읽기 →</a>` : ''}
  </td></tr>`;
}

// ─── 오늘의 추천 카드 4장 ──────────────────────

function buildPicks({ date, trackCard, sig1, study }) {
  const picks = []; // { title(plain), html }

  if (trackCard && nonEmpty(trackCard.title) && trackCard.id) {
    const dom = DOMAIN_NAMES[trackCard.domain] || trackCard.domain || '';
    picks.push({
      title: trackCard.title,
      html: pickCard({
        badgeTxt: 'Tech Track' + (dom ? ' · ' + esc(dom) : ''),
        title: esc(trackCard.title),
        sub: esc(trackCard.summary || ''),
        key: 'track:' + trackCard.id,
        extra: `<a href="${esc(withUtm(`${TODAY_URL}?level=senior`, 'senior'))}" target="_blank" style="font-family:${FONT};font-size:13px;color:${MU};text-decoration:underline;">Senior–Lead 버전 보기</a>`,
      }),
    });
  }

  if (sig1) {
    const cat = CATEGORY_NAMES[sig1.category] || sig1.category || '';
    const head = signalHeadline(sig1);
    // 한국어 요약이 제목 자리에 오면 원문 제목은 작게. 요약이 없으면 제목만 싣고 출처만 붙인다.
    // 코멘트가 실리면 원문 제목 줄(부제)을 통째로 뺀다(높이 예산, PD 결정 b). 코멘트가 없으면 그대로.
    const hasComment = nonEmpty(sig1.editorComment);
    const subParts = hasComment ? [] : nonEmpty(sig1.summaryKr) && sig1.title ? [sig1.title, sig1.source] : [sig1.source];
    picks.push({
      title: head,
      html: pickCard({
        badgeTxt: 'IT Signal' + (cat ? ' · ' + esc(cat) : ''),
        title: esc(head),
        titleLang: nonEmpty(sig1.summaryKr) ? 'ko' : 'en',
        sub: subParts.filter(Boolean).map(esc).join(' · '),
        subLang: 'en',
        key: 'signal',
        comment: sig1.editorComment,
      }),
    });
  }

  const s = study || {};
  const promptTitle = nonEmpty(s.prompt_title) ? s.prompt_title : s.explanation;
  if (nonEmpty(promptTitle) || nonEmpty(s.prompt_snippet)) {
    const snippet = clip(s.prompt_snippet, 52);
    picks.push({
      title: nonEmpty(promptTitle) ? promptTitle : snippet,
      html: pickCard({
        badgeTxt: 'AI Prompt',
        title: esc(nonEmpty(promptTitle) ? promptTitle : snippet),
        sub: nonEmpty(promptTitle) && snippet ? `<span style="font-family:${MONO};font-size:12px;line-height:19px;color:${MU};">${esc(snippet)}</span>` : '',
        subLang: 'en',
        key: 'prompt',
      }),
    });
  }

  if (nonEmpty(s.sentence_jp)) {
    const jp = plainJp(s.sentence_jp);
    picks.push({
      title: jp,
      html: pickCard({ badgeTxt: 'Business Japanese', title: esc(jp), sub: esc(s.sentence_kr || ''), key: 'jp', lang: 'ja' }),
    });
  }

  return picks;
}

// ─── Main Render ─────────────────────────────────

/**
 * 제목줄 · 미리보기 문구 · HTML 을 함께 만든다.
 *
 * @param {Object} params
 * @param {string} params.date - "2026-12-05"
 * @param {Array}  params.articles - 시그널 아티클 (isDmPick · weightedScore · summaryKr · editorComment)
 * @param {number} [params.totalCount] - 전체 아티클 수(없으면 articles.length)
 * @param {string} params.unsubscribeUrl - 구독 해지 URL (구독자별)
 * @param {Object} [params.studyData] - study_content 문서 (prompt_snippet · explanation · [prompt_title] · sentence_jp · sentence_kr)
 * @param {Object} [params.trackCard] - Tech Track 주니어-미드 1위 카드 (id · title · summary · domain). 없으면 카드 생략
 * @param {string} [params.dailyPageUrl] - 무시(주요 버튼은 DIARY_TODAY 고정). 하위 호환용
 * @param {Array}  [params.paceNotes] - 무시(M1)
 * @param {Object} [params.latestBuilderLog] - 무시(M2)
 * @returns {{subject: string, preheader: string, html: string}}
 */
export function renderDailyEmailParts({ date, articles, totalCount, unsubscribeUrl, studyData, trackCard, revisit = null } = {}) {
  const all = Array.isArray(articles) ? articles.filter(Boolean) : [];
  const ranked = rankSignals(all);
  const sig1 = ranked[0] || null;
  const more = ranked.slice(1, 4); // DM Pick 2~4순위 (1순위는 오늘의 추천 카드)
  const total = Number.isFinite(totalCount) ? totalCount : all.length;
  const rest = Math.max(0, total - more.length - (sig1 ? 1 : 0));

  const picks = buildPicks({ date, trackCard, sig1, study: studyData });

  const subject = `${DIARY_NAME} · ${formatDateShort(date)}` + (sig1 ? ` — ${oneLine(signalHeadline(sig1))}` : '');
  const preheader = picks.length
    ? `오늘의 추천: ${oneLine(picks[0].title)}${picks.length > 1 ? ` 외 ${picks.length - 1}개` : ''}` + (more.length ? ` · DM Pick ${more.length}` : '')
    : DIARY_NAME;

  const intro = picks.length
    ? `오늘의 배움 ${picks.length}가지와 DM이 고른 시그널입니다. 하나만 골라 오늘 할 일에 담아 보세요.`
    : 'DM이 고른 오늘의 시그널입니다. 하나만 골라 오늘 할 일에 담아 보세요.';

  const picksSection = picks.length
    ? `<tr><td class="px" style="padding:28px 24px 0;">
  <p style="margin:0;font-family:${FONT};font-size:20px;line-height:28px;font-weight:700;color:${T1};">오늘의 추천</p>
  <p style="margin:2px 0 14px;font-family:${FONT};font-size:13px;color:${MU};">담기를 누르면 다이어리의 오늘 할 일에 더해집니다(로그인 필요)</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${picks.map((p) => p.html).join('')}</table>
</td></tr>`
    : '';

  const deepLabel = rest > 0 ? `나머지 ${rest}개는 다이어리에서 보기 →` : '다이어리에서 전체 보기 →';
  const signalSection = more.length
    ? `<tr><td class="px" style="padding:28px 24px 0;">
  <p style="margin:0;font-family:${FONT};font-size:20px;line-height:28px;font-weight:700;color:${T1};">IT Signal</p>
  <p style="margin:2px 0 16px;font-family:${FONT};font-size:13px;color:${MU};">DM이 고른 ${more.length}개 더 · 에디터 코멘트와 함께</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${more.map((a, i) => signalItem(a, i, i === more.length - 1)).join('')}</table>
  <p style="margin:4px 0 0;"><a href="${esc(withUtm(TODAY_URL, 'deepdive'))}" target="_blank" style="font-family:${FONT};font-size:14px;color:${CYL};text-decoration:none;">${deepLabel}</a></p>
</td></tr>`
    : '';

  const year = parseDate(date).y || new Date().getFullYear();

  const html = `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(subject)}</title>
<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}table,td{mso-table-lspace:0;mso-table-rspace:0}a{color:${CYL}}
@media (max-width:480px){.px{padding-left:16px!important;padding-right:16px!important}.h1{font-size:24px!important}}</style></head>
<body style="margin:0;padding:0;background:${VOID};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${VOID};">${esc(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${VOID};"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">

<tr><td class="px" style="padding:32px 24px 4px;">
  <p style="margin:0;font-family:${FONT};font-size:13px;color:${MU};">${esc(formatDateLong(date))}</p>
  <p class="h1" style="margin:6px 0 0;font-family:${FONT};font-size:28px;line-height:36px;font-weight:700;color:${T1};letter-spacing:-0.01em;">${esc(WORDMARK_HEAD)} <span style="color:${CYL};">${esc(WORDMARK_TAIL)}</span></p>${revisitSection(revisit)}
  <p style="margin:10px 0 0;font-family:${FONT};font-size:15px;line-height:24px;color:${T2};word-break:keep-all;">${intro}</p>
</td></tr>

${picksSection}

${signalSection}

<tr><td class="px" style="padding:28px 24px 0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${P.lineOut};border-radius:12px;"><tr><td align="center" style="padding:24px 20px;">
    <p style="margin:0 0 4px;font-family:${FONT};font-size:16px;line-height:24px;font-weight:700;color:${T1};word-break:keep-all;">하나를 끝내고, 한 줄을 남겨 보세요</p>
    <p style="margin:0 0 16px;font-family:${FONT};font-size:13px;line-height:20px;color:${MU};word-break:keep-all;">알게 된 것을 오늘 기록에 적어 두면 다이어리에 쌓입니다</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${P.cy18o};border:1px solid ${P.cy45o};border-radius:6px;">
      <a href="${esc(withUtm(TODAY_URL, 'open'))}" target="_blank" style="display:inline-block;padding:12px 28px;font-family:${FONT};font-size:15px;line-height:20px;font-weight:700;color:${T1};text-decoration:none;">오늘의 다이어리 펼치기</a>
    </td></tr></table>
  </td></tr></table>
</td></tr>

<tr><td class="px" align="center" style="padding:24px 24px 32px;">
  <p style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:18px;color:${MU};"><a href="${esc(withUtm(TODAY_URL, 'footer'))}" target="_blank" style="color:${MU};text-decoration:none;">${esc(DIARY_NAME)}</a> · <a href="${esc(withUtm(SITE, 'footer'))}" target="_blank" style="color:${MU};text-decoration:none;">prisincera.com</a></p>
  <p style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:18px;color:${FAINT};">매일 아침 발송됩니다 · <a href="${esc(unsubscribeUrl)}" target="_blank" style="color:${FAINT};text-decoration:underline;">구독 해지</a></p>
  <p style="margin:0;font-family:${FONT};font-size:11px;line-height:16px;color:${FAINT};">© ${year} PriSincera</p>
</td></tr>

</table></td></tr></table></body></html>`;

  return { subject, preheader, html };
}

/**
 * 현행 MailService 호환 진입점 — HTML 문자열만 반환한다.
 * 인자는 renderDailyEmailParts 와 같다.
 * @returns {string}
 */
export function renderDailyEmail(params) {
  return renderDailyEmailParts(params).html;
}

export {
  CATEGORY_NAMES,
  DOMAIN_NAMES,
  PALETTE,
  escapeHtml,
  formatDateKR,
  formatDateShort,
  addToRunUrl,
};
