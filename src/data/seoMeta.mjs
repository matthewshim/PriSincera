/**
 * seoMeta — 페이지 타이틀·메타 단일 소스(SSOT)
 *
 * 서버 SSR(`server.mjs`)과 클라이언트 CSR(`useSEO.js`)이 동일한 값을 사용해
 * 크롤러 뷰와 브라우저 탭의 타이틀/메타가 어긋나지 않도록 한다.
 *
 * 표준 포맷: `{키워드형 페이지명 — 짧은 태그라인} | PriSincera` (홈만 예외)
 * ※ 컨테이너 런타임에는 src/data/ 만 COPY 되므로(Dockerfile) 본 모듈은 src/data 에 둔다.
 */
import { DIARY_NAME } from './diaryBrand.mjs';
import { DIARY_BASE, DIARY_TODAY, isUnder } from '../../pipeline/src/lib/diaryPath.mjs';

export const SITE = 'PriSincera';
export const BASE_URL = 'https://www.prisincera.com';
export const HOME_TITLE = 'PriSincera — Sincerity, Prioritized.';
export const DEFAULT_OG_IMAGE = `${BASE_URL}/og-image.png`;
export const DEFAULT_KEYWORDS = "PriSincera, 프리싱케라, Daily Digest, Pace Note, Builder's Log, Planner's View, Sylphio";

// pageTitle = 브랜드 접미어를 제외한 키워드형 페이지명 (홈은 null → 루트 브랜드 타이틀)
// pageTitle·description 은 문자열 하나이거나 { ko, en, ja } 다. 언어별 값은 resolveMeta({ locale }) 또는
// 화면의 localize() 로 읽는다. 값이 없는 언어는 ko 로 떨어진다.
export const PAGE_META = {
  '/': {
    pageTitle: null,
    description: "20년 가까이 웹서비스를 만들어 온 Matthew Shim이 AI와 함께 직접 설계하고 만드는 기록. Planner's View · Builder's Log · Thinker's Diary · Waymark · Sylphio.",
    keywords: "PriSincera, 프리싱케라, Matthew Shim, 서비스 기획, 프로덕트 리더, 바이브 코딩, AI 서비스, Planner's View, Builder's Log, Thinker's Diary, ReLearn, Waymark, Sylphio",
  },
  /* 다이어리 — 개편 3단계(추진계획서 v1.7.1): DIARY_BASE(/thinkers-diary)는 소개 랜딩(정본 주소·사이트맵 0.9 유지),
     DIARY_TODAY 는 오늘의 세션 앱(noindex — 매일 바뀌는 중복 지면). 날짜 아카이브
     DIARY_BASE/daily/:date 는 server.mjs 가 날짜 메타를 따로 만든다(키워드만 DIARY_BASE 것을 쓴다).
     날짜 아카이브도 noindex·사이트맵 제외(WL:K5KxHnCD1YJOVJORGXTN, 2026-12-23).
     옛 주소 /relearn 은 서버 301(WL:hBOB7D93kV4rYUY1Unv1). */
  [DIARY_BASE]: {
    ogImage: `${BASE_URL}/og-diary.png`,
    pageTitle: `${DIARY_NAME} — 매일 다시 배우는 성장 루프`,
    description: "매일 아침 발행되는 Tech Track·IT Signal·AI Prompt·Business Japanese 가운데 하나를 골라 오늘 할 일에 담고, 끝낸 뒤 오늘 기록에 한 줄을 적습니다. 담고 끝낸 분야가 내일의 추천을 바꾸는 배움 다이어리입니다.",
    keywords: "PriSincera, Thinker's Diary, ReLearn, 리런, 배움 다이어리, 성장 루프, 데일리 다이제스트, 테크 트랙, IT 시그널, AI 프롬프트, 비즈니스 일본어, 배움, 실행, 회고",
  },
  [DIARY_TODAY]: {
    ogImage: `${BASE_URL}/og-diary.png`,
    pageTitle: `${DIARY_NAME} — 오늘의 세션`,
    description: "오늘 발행된 Tech Track·IT Signal·AI Prompt·Business Japanese와 오늘 할 일. 로그인하면 고른 배움이 할 일과 오늘 기록으로 이어집니다.",
    keywords: "PriSincera, Thinker's Diary, ReLearn, 리런, 오늘의 배움",
    noindex: true,
  },
  '/planners-view': {
    ogImage: `${BASE_URL}/og-plannersview-v2.png`, // -v2: 골드판(색 = 종류, 2026-12-06) — 파일명을 바꿔 CDN·SNS 캐시 키를 새로
    pageTitle: {
      ko: "Planner's View — 기획자의 시선",
      en: "Planner's View — Product Planning in the AI Era",
      ja: "Planner's View — AI時代のプロダクト企画",
    },
    description: {
      ko: 'AI가 실행의 비용을 무너뜨려 만드는 일이 쉬워진 시대에, 무엇이 어려워졌는가. 무엇을·누구를 위해·왜 지금 만들 것인가, 그리고 출시 이후 무엇을 볼 것인가. 서비스를 만들고 운영하며 얻은 판단의 기준을 기획자의 시선으로 기록합니다.',
      en: 'AI made building easier. What got harder? Essays on deciding what to build, for whom and why now, and on what to watch once a product has launched.',
      ja: 'AIによって、作ることは易しくなりました。では、何が難しくなったのでしょうか。何を、誰のために、なぜ今作るのか。そして公開したあとに何を見るのか。サービスを作り、運営するなかで得た判断の基準を、AIとの働き方や失敗からの学び方、リリース後の運営も交えて、企画者の視点から書き留めています。',
    },
    keywords: '기획자, 프로덕트 기획, 기술 리더십, CPO, 라이브 서비스, 프로덕트 운영, 조직문화, PriSincera',
  },
  '/builders-log': {
    ogImage: `${BASE_URL}/og-builderslog-v2.png`,
    pageTitle: {
      ko: "Builder's Log — 서비스 구축의 기록",
      en: "Builder's Log — Product Engineering Notes",
      ja: "Builder's Log — プロダクト開発の記録",
    },
    description: {
      ko: 'PriSincera 프로덕트가 만들어지는 과정과 디자인, 기술적 의사결정을 날것 그대로 기록하는 빌더스 로그입니다.',
      en: 'How PriSincera is built, and why. Notes on design and engineering decisions: login, search visibility, AI API costs, email and the design system.',
      ja: 'PriSinceraのプロダクトをどのように作り、なぜそう決めたのかを書き留める開発記録です。ログインの分離、検索エンジンへの対応、AI APIの費用、メールの表示、デザインシステムなど、実際に直した問題とそのときの判断を、うまくいかなかった点も含めて、コードや図とともに紹介しています。',
    },
    keywords: 'PriSincera, 빌더스 로그, 개발 일지, 프로덕트, 기술 블로그, 아키텍처',
  },
  '/sylphio': {
    ogImage: `${BASE_URL}/og-sylphio.png`,
    pageTitle: 'Sylphio — macOS 실시간 AI 통역·회의록',
    description: 'macOS 실시간 AI 동시통역·회의록 앱. Apple 음성 인식·온디바이스 번역, 에어팟 실명 락온, 마이크/에어팟/시스템 사운드 3소스 캡처. 녹음을 내 Mac에서 다시 분석하는 무료 로컬 정밀 회의록, Gemini 2.5 고품질 회의록(BYOK)과 마크다운(.md) 정리까지.',
    keywords: '실피오, Sylphio, macOS 동시통역, 실시간 자막, 에어팟 번역, AI 회의록, 정밀 회의록, 로컬 전사',
  },
  '/sylphio/guide': {
    ogImage: `${BASE_URL}/og-sylphio.png`,
    pageTitle: 'Sylphio API Key 연동 가이드',
    description: '개인용 AI API Key(Google Gemini·OpenAI)를 Sylphio에 연동해 월 구독료 없이 AI 회의록 요약과 정밀 회의록 기능을 누리는 방법을 안내합니다.',
    keywords: 'Sylphio API Key, Gemini API, OpenAI API, BYOK, 실피오 연동 가이드',
  },
  '/privacy': {
    pageTitle: '개인정보 처리방침',
    description: "PriSincera 사이트(Thinker's Diary·데일리 메일)가 처리하는 개인정보의 항목과 목적, 보유 기간과 파기, 처리위탁·국외 이전, 방문 통계, 이용자의 권리와 문의처를 안내합니다.",
    keywords: "PriSincera 개인정보 처리방침, Thinker's Diary 개인정보, ReLearn 개인정보, 데일리 메일, 프라이버시",
  },
  /* 약관 및 정책 센터 — /legal 은 /privacy 와 같은 화면, /legal/sylphio 는 Sylphio 처리방침의 정본(자기참조 canonical) —
     구 주소 /sylphio/privacy 는 server.mjs 가 301 로 넘긴다. canonicalPath 로 정본 주소를 가리킨다. */
  '/legal': {
    pageTitle: '약관 및 정책',
    description: 'PriSincera 사이트·Waymark·Sylphio의 개인정보 처리방침과 이용약관을 서비스별로 한곳에서 안내합니다.',
    keywords: '약관 및 정책, 개인정보 처리방침, 이용약관, PriSincera, Waymark, Sylphio',
    canonicalPath: '/privacy',
  },
  '/legal/sylphio': {
    ogImage: `${BASE_URL}/og-sylphio.png`,
    pageTitle: 'Sylphio 개인정보 처리방침',
    description: '개발사 서버 없이 기기 중심으로 동작하는 Sylphio의 개인정보 처리방침. 로컬 녹음 저장·삭제, 선택 기능(Google 웹 번역, BYOK)에 따른 외부 전송, Apple 음성 인식, 로컬 모델 다운로드를 투명하게 고지합니다.',
    keywords: 'Sylphio 개인정보, 프라이버시, 로컬 녹음, BYOK, 온디바이스 번역',
  },
  '/waymark': {
    ogImage: `${BASE_URL}/og-waymark.png`,
    pageTitle: 'Waymark — 결정의 갈림길에서 곁을 지키는 AI 동반자',
    description: '큰 결정일수록 답을 말해줄 사람보다 곁에 있어 줄 사람이 필요합니다. Waymark은 당신의 결정을 기억하고, 흔들리는 순간 먼저 찾아오는 AI 동반자입니다.',
    keywords: 'Waymark, 웨이마크, 의사결정, 결정 저널, AI 동반자, 리더, 기획자, PriSincera',
  },
  '/waymark/guide': {
    pageTitle: 'Waymark API Key 연동 가이드',
    description: '내 API Key(Google Gemini·Anthropic Claude)를 Waymark에 연결해 체험 이후에도 동반자 대화를 이어가는 방법을 안내합니다. 키는 브라우저에만 저장됩니다(BYOK).',
    keywords: 'Waymark API Key, Gemini API, Anthropic API, Claude, BYOK, 웨이마크 가이드',
  },
  '/waymark/terms': {
    ogImage: `${BASE_URL}/og-waymark.png`,
    pageTitle: 'Waymark 이용약관',
    description: 'Waymark 초대제 무상 베타의 이용약관. 베타의 성격, AI 기능의 한계, 콘텐츠·해지·면책을 안내합니다.',
    keywords: 'Waymark 이용약관, 베타, 약관, PriSincera',
  },
  '/waymark/privacy': {
    ogImage: `${BASE_URL}/og-waymark.png`,
    pageTitle: 'Waymark 개인정보 처리방침',
    description: 'Waymark가 수집하는 항목, 이용 목적, 보유·파기, 처리위탁·국외이전(Groq·Google), 이용자의 권리를 투명하게 고지합니다. BYOK 키는 기기에만 저장됩니다.',
    keywords: 'Waymark 개인정보, 처리방침, 프라이버시, BYOK, 국외이전, PriSincera',
  },
  '/guide/api-key': {
    pageTitle: 'API Key 발급 가이드',
    description: 'Google Gemini·OpenAI·Anthropic API Key를 발급해 Sylphio·Waymark에 BYOK로 연결하는 방법. 키는 사용자 기기에만 저장됩니다.',
    keywords: 'API Key 발급, BYOK, Gemini API, OpenAI API, Anthropic API, Sylphio, Waymark',
  },
};

/** 브랜드 접미어 적용: 홈(null)은 루트 타이틀, 그 외 `{pageTitle} | PriSincera` */
export function brandTitle(pageTitle) {
  return pageTitle ? `${pageTitle} | ${SITE}` : HOME_TITLE;
}

/** 정적 경로 매칭: 정확 일치 우선, 없으면 최장 접두 일치(홈 폴백) */
export function matchStaticPath(pathname) {
  const path = (pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  if (PAGE_META[path]) return path;
  const prefixes = Object.keys(PAGE_META)
    .filter((p) => p !== '/' && isUnder(path, p))   // 낱말 경계까지 — /thinkers-diary-x 는 /thinkers-diary 가 아니다
    .sort((a, b) => b.length - a.length);
  return prefixes[0] || '/';
}

/** 문자열이면 그대로, { ko, en, ja } 면 해당 언어(없으면 ko). 화면의 localize() 와 같은 규칙. */
export function pickLocale(value, locale = 'ko') {
  if (value && typeof value === 'object') return value[locale] || value.ko || '';
  return value;
}

/**
 * SSOT 메타 리졸버.
 * @param {string} pathname URL 경로(쿼리 포함 가능)
 * @param {object} [opts]
 * @param {object} [opts.override] 동적 페이지(글 상세/날짜)용 { pageTitle, description, keywords?, ogImage? }
 * @param {string} [opts.locale] 'ko'(기본) · 'en' · 'ja' — 언어별 값이 있는 항목에만 쓰인다
 * @param {string} [opts.canonical] 명시 canonical(없으면 경로 기반 자기참조, 쿼리 제거)
 * @returns {{title,description,keywords,ogImage,canonical,noindex}}
 */
export function resolveMeta(pathname, opts = {}) {
  const cleanPath = (pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const base = opts.override || PAGE_META[matchStaticPath(pathname)] || PAGE_META['/'];
  return {
    title: brandTitle(pickLocale(base.pageTitle, opts.locale)),
    description: pickLocale(base.description, opts.locale),
    keywords: base.keywords || DEFAULT_KEYWORDS,
    ogImage: base.ogImage || DEFAULT_OG_IMAGE,
    // canonicalPath: 같은 원문을 다른 주소로도 여는 지면(/legal → /privacy 등)은 정본 주소를 가리킨다
    canonical: opts.canonical || (!opts.override && PAGE_META[matchStaticPath(pathname)]?.canonicalPath
      ? `${BASE_URL}${PAGE_META[matchStaticPath(pathname)].canonicalPath}`
      : `${BASE_URL}${cleanPath === '/' ? '/' : cleanPath}`),
    // 색인 제외 지면(예: DIARY_TODAY). 동적 override 는 정적 항목의 noindex 를 물려받지 않는다.
    noindex: !opts.override && !!PAGE_META[matchStaticPath(pathname)]?.noindex,
  };
}


// ── 다국어(i18n) SEO 신호 ──
export const LOCALES = ['ko', 'en', 'ja'];
export const DEFAULT_LOCALE = 'ko';
export const OG_LOCALE = { ko: 'ko_KR', en: 'en_US', ja: 'ja_JP' };

/**
 * hreflang 대체 링크 태그(SSR용).
 * @param canonical **쿼리 없는** 자기참조 URL 을 넘긴다(여기서 ?lang= 을 붙이므로).
 *
 * 기본 로케일(ko)은 `?lang=ko` 가 아니라 쿼리 없는 URL 을 가리킨다. 구글은
 * **hreflang 이 가리킨 URL 의 canonical 이 자기 자신일 때만** 주석을 인정하는데,
 * `?lang=ko` 는 쿼리 없는 URL 로 canonical 을 보내므로(= x-default 와 동일 문서)
 * 그 주석이 버려진다. ko 와 x-default 를 같은 URL 로 맞춰 자기참조를 성립시킨다.
 */
export function hreflangLinks(canonical) {
  const lines = LOCALES.map(
    (loc) => `<link rel="alternate" hreflang="${loc}" href="${loc === DEFAULT_LOCALE ? canonical : `${canonical}?lang=${loc}`}">`
  );
  lines.push(`<link rel="alternate" hreflang="x-default" href="${canonical}">`);
  return lines.join('\n    ');
}

/** og:locale + 대체 로케일 태그(SSR용). */
export function ogLocaleTags(current = DEFAULT_LOCALE) {
  const main = OG_LOCALE[current] || OG_LOCALE[DEFAULT_LOCALE];
  const alts = Object.entries(OG_LOCALE)
    .filter(([k]) => OG_LOCALE[k] !== main)
    .map(([, v]) => `<meta property="og:locale:alternate" content="${v}">`);
  return [`<meta property="og:locale" content="${main}">`, ...alts].join('\n    ');
}

/* meta description 컷 (B4, 2026-12-07) — 150자 하드 컷이 문장 중간을 끊고 "..."을 붙였다.
   ① 150자 안의 **마지막 문장 경계**(. ! ? 。 ！ ？ 뒤)에서 자른다 — 말줄임표 없음.
   ② 그 경계가 80자 미만이면(설명이 너무 짧아진다) 마지막 **단어 경계**(공백 또는 、 ，)에서 자르고 "…"를 붙인다.
      일본어는 영문 단어 사이 공백보다 뒤에 있는 、가 더 자연스러운 경계라 둘 중 뒤의 것을 쓴다.
   ③ 둘 다 없으면 150자에서 자르고 "…".
   150자 이하는 그대로 둔다(이전엔 일부 경로가 짧아도 "..."를 붙였다).
   JSON-LD description 은 이 함수를 거치지 않는다 — 전문 유지. */
export function cutDescription(text, max = 150, min = 80) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  /* 영문 . ! ? 는 뒤에 공백이 있어야 문장 끝이다("Node.js"·"v4.0"을 자르지 않는다). 전각 。！？는 그 자체로 끝.
     판정은 원문 t 에서 한다 — head 끝에 걸린 "Node." 도 다음 글자를 보고 거른다. */
  let end = -1;
  const re = /([.!?]|[。！？])["'”’」』）)]*/g;
  for (let m; (m = re.exec(head));) {
    const after = m.index + m[0].length;
    if (/[。！？]/.test(m[1]) || after >= t.length || /\s/.test(t[after])) end = after;
  }
  if (end >= min) return head.slice(0, end).trim();
  const word = Math.max(head.lastIndexOf(' '), head.lastIndexOf('、') + 1, head.lastIndexOf('，') + 1);
  if (word >= min) return head.slice(0, word).replace(/[\s,，、·:;–—-]+$/, '') + '…';
  return head + '…';
}
