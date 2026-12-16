/**
 * picks — 오늘의 픽·담기 키·할 일 제목 (개편 4단계, 추진계획서 v1.7.1 §앱 화면 B·§메일)
 *
 * 데이터는 기존 공개 API만 쓴다: /api/daily/{date} · /api/daily/{date}/track/{junior|senior}.
 * 담기 키(?add= 딥링크와 같은 형식 — 6단계 메일이 그대로 쓴다. 형식 고정):
 *   track:{cardId} · signal · prompt · jp
 * 앱 안에서만 쓰는 키: sig:{articleId}(시그널 탭의 개별 기사) — 딥링크로는 받지 않는다.
 */

export const ADD_MAX = 100;                 // pacenote-api /add 제한과 동일
export const PENDING_ADD = 'rl.pendingAdd'; // 비로그인 담기 → 로그인 후 이어서 (sessionStorage)
export const DEEP_LINK_RE = /^(?:track:[A-Za-z0-9_.-]{1,120}|signal|prompt|jp)$/;
// 로그인 뒤 이어 담기는 앱 안의 시그널 개별 기사(sig:)도 받는다
const PENDING_RE = /^(?:track:[A-Za-z0-9_.-]{1,120}|sig:[A-Za-z0-9_.-]{1,120}|signal|prompt|jp)$/;

import { orbitText } from '../../data/inputGuards.mjs';

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** /add 100자 제한(서버는 UTF-16 length 로 검사) — 넘치면 코드포인트 단위로 잘라 말줄임표.
 *  서로게이트 쌍(이모지)을 가르지 않고, 결과 length ≤ ADD_MAX 를 보장한다. */
export const clipTitle = (s) => {
  const v = str(s).replace(/\s+/g, ' ');
  if (v.length <= ADD_MAX) return v;
  let out = '';
  for (const ch of Array.from(v)) {
    if (out.length + ch.length + 1 > ADD_MAX) break; // +1 = '…'
    out += ch;
  }
  return `${out}…`;
};

/** 일본어 문장의 읽기 괄호 "今期(こんき)" → "今期" (반각·전각 괄호 모두) */
export const plainJp = (s) => String(s || '').replace(/[(（][^)）]*[)）]/g, '');

/** 후리가나 줄 "円滑(えんかつ)な 連携(れんけい)を" → 가나만 "えんかつな れんけいを"(한자 덩어리를 괄호 읽기로 바꾼다) */
export const kanaLine = (s) => String(s || '').replace(/[\u3400-\u9FFF\uF900-\uFAFF々〆ヵヶ]+[(（]([^)）]*)[)）]/g, '$1').trim();

/** 음성 합성용 일본어 — 읽기 괄호를 걷고 공백을 정리한다. 한자와 괄호 읽기를 둘 다 읽어 두 번 들리던 문제(2026-12-05 오너 피드백) */
export const speakableJp = (s) => plainJp(s).replace(/\s+/g, ' ').trim();

/** 시그널 정렬 — 결정적 순서(PD 결정 2026-12-05: 메일 1위와 웹 1위가 같아야 한다).
 *  ⓪ DM Pick 우선(픽 = DM 1순위, 계획서 §앱 화면 B) ① weightedScore 내림차순
 *  ② 같으면 publishedAt 최신순(RFC 2822 문자열 — Date.parse) ③ 그래도 같으면 title 사전순(localeCompare) */
// 시각 없는 날짜("Fri, 04 Dec 2026")는 Date.parse가 **로컬 자정**으로 읽어 브라우저 시간대마다 순서가 달라진다 — UTC 자정으로 고정
const ts = (v) => {
  const raw = String(v || '').trim();
  const n = Date.parse(raw && !raw.includes(':') ? `${raw} 00:00:00 GMT` : raw);
  return Number.isFinite(n) ? n : 0;
};
export const compareSignal = (a, b) => {
  if (!!a.isDmPick !== !!b.isDmPick) return a.isDmPick ? -1 : 1;
  const ds = (Number(b.weightedScore) || 0) - (Number(a.weightedScore) || 0);
  if (ds) return ds;
  const dt = ts(b.publishedAt) - ts(a.publishedAt);
  if (dt) return dt;
  return String(a.title || '').localeCompare(String(b.title || ''), 'ko'); // 메일과 같은 로케일 고정
};
export const sortSignal = (articles) => [...(articles || [])].sort(compareSignal);

/** 시그널 한국어 요약 — 채점 실패 폴백은 summaryKr에 제목을 넣으므로 같으면 버린다 */
export const signalSummary = (a) => {
  const kr = str(a?.summaryKr);
  return kr && kr !== str(a?.title) ? kr : '';
};

/** 관심 도메인 점수 순(같으면 피드 순서 유지 — sort는 안정 정렬) */
const byAffinity = (cards, affinity) => {
  const score = (d) => (affinity && affinity[d]) || 0;
  return [...(cards || [])].sort((a, b) => score(b.domain) - score(a.domain));
};

/** 트랙 픽 — 관심 도메인 점수 1위 카드, 관심 도메인이 없으면 첫 카드 */
export function topTrackCard(feed, affinity) {
  return byAffinity(feed?.cards, affinity)[0] || null;
}

export const TRACK_LIST_MAX = 3;  // 익히기 목록 — 추천 1 + 3건(인계 v4b 11장)
export const READ_LIST_MAX = 4;   // 읽기 목록 — 2~5위
export const READ_MORE_STEP = 10; // 읽기 더 보기 단위(라이브 SIGNAL_LIMIT 과 같음, 인계 4-6)

/** 익히기 패널(다이어리 4판, WL:XnnsfVhm5demZxzhlzXM) — 추천과 목록이 **같은 피드**(고른 수준)를 본다.
 *  결함 27(추천 카드가 목록에 또 나옴)·Senior 수준에서 추천만 Junior 이던 결함을 함께 막는다. */
export function trackPanel(feed, affinity) {
  const [pick = null, ...rest] = byAffinity(feed?.cards, affinity);
  return { pick, list: rest.slice(0, TRACK_LIST_MAX) };
}

/** 읽기 패널 — 추천 = sortSignal 1위, 목록 = 2~5위, 나머지는 "다른 기사 n개 보기"로 */
export function readPanel(articles) {
  const [pick = null, ...rest] = sortSignal(articles);
  return { pick, list: rest.slice(0, READ_LIST_MAX), more: rest.slice(READ_LIST_MAX) };
}

/** 프롬프트 제목 — prompt_title(6단계 신설 예정)이 오면 그것, 아직은 설명 문장(계획서 §메일) */
export const promptTitle = (study) => str(study?.prompt_title) || str(study?.explanation);

/** 채널 키 → 담길 할 일 제목(콘텐츠와 연결). 트랙은 서버가 실습 단계로 펼치므로 제목이 없다 */
export function taskTitleFor(key, daily, t, article) {
  if (key === 'signal' || key.startsWith('sig:')) {
    const a = article || sortSignal(daily?.signal?.articles)[0];
    return a ? clipTitle(t('relearn.app.task.read', { title: str(a.title) })) : '';
  }
  if (key === 'prompt') {
    const p = promptTitle(daily?.study);
    return p ? clipTitle(t('relearn.app.task.prompt', { title: p })) : '';
  }
  if (key === 'jp') {
    const s = plainJp(daily?.study?.sentence_jp);
    return s ? clipTitle(t('relearn.app.task.jp', { sentence: s })) : '';
  }
  return '';
}

/** 트랙 담기 — 실습 단계마다 "익히기: " 머리말을 붙여 add-orbit 에 보낸다(WL:eNNSkssuZsahc4vG6As9, 구조안 v2 5장).
 *  머리말을 포함해 100자(서버 ORBIT_TEXT_MAX·ADD_MAX)로 자른다. id 는 그대로라 담김 판정(orbit-{id}-{n})은 바뀌지 않는다.
 *  이미 저장된 할 일은 옛 꼴 그대로 둔다(이관 없음). */
export function trackChallengeFor(ac, t) {
  const tasks = (Array.isArray(ac?.tasks) ? ac.tasks : [])
    .map((x) => orbitText(x))
    .filter(Boolean)
    .map((step) => clipTitle(t('relearn.app.task.track', { step })));
  return { ...ac, tasks };
}

/** 그날 데이터에서 채널별 대표 1개씩 — 트랙은 **고른 수준의 피드**(trackFeed)에서 고른다 */
export function buildPicks(daily, trackFeed, affinity) {
  const picks = [];
  const card = topTrackCard(trackFeed, affinity);
  if (card) picks.push({ ch: 'track', key: `track:${card.id}`, card, title: card.title, sub: card.action_challenge?.title || card.summary, domain: card.domain });
  const top = sortSignal(daily?.signal?.articles)[0];
  if (top) picks.push({ ch: 'signal', key: 'signal', article: top, title: top.title, sub: signalSummary(top) || str(top.editorComment), category: top.category });
  const study = daily?.study;
  if (study?.prompt_snippet) picks.push({ ch: 'prompt', key: 'prompt', title: promptTitle(study) });
  if (study?.sentence_jp) picks.push({ ch: 'jp', key: 'jp', title: plainJp(study.sentence_jp), sub: str(study.sentence_kr), lang: 'ja' });
  return picks;
}

/** 트랙 카드가 이미 담겼는지 — add-orbit은 할 일 id를 `orbit-{action_challenge.id}-{n}`으로 만든다 */
export const trackBaseId = (card) => (card?.action_challenge?.id ? `orbit-${card.action_challenge.id}` : null);

/** 시그널 카테고리 표기 — 'ai' → AI, 나머지는 첫 글자 대문자 */
export const catLabel = (c) => {
  const v = str(c);
  if (!v) return '';
  return v.toLowerCase() === 'ai' ? 'AI' : v.charAt(0).toUpperCase() + v.slice(1);
};

export const TRACK_DOMAIN_LABEL = { ai_llm: 'AI/LLM', system_design: 'System Design', devops: 'DevOps', tech_lead: 'Tech Lead' };

/** 'YYYY-MM-DD' → 로케일 날짜 "12월 5일 (토)" · "Sat, December 5" · "12月5日(土)" (하드코딩 없이 Intl) */
export function formatDay(iso, locale) {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return iso;
  try {
    return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, d)));
  } catch {
    return iso;
  }
}

export function readPending() {
  try { const v = window.sessionStorage.getItem(PENDING_ADD); return v && PENDING_RE.test(v) ? v : null; } catch { return null; }
}
export function writePending(key) {
  try { window.sessionStorage.setItem(PENDING_ADD, key); } catch { /* 저장 불가 — 로그인 후 이어 담기만 생략 */ }
}
export function clearPending() {
  try { window.sessionStorage.removeItem(PENDING_ADD); } catch { /* 무시 */ }
}
