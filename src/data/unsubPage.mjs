/**
 * 메일 해지 링크(GET /api/unsubscribe) 결과 화면 — server.mjs 가 쓴다.
 *
 * 화면 문구는 아래 사전의 고정 문자열만 쓴다. 요청의 email·token 은 어떤 경우에도 화면에 다시 내보내지 않는다(반사 금지).
 * 실패 화면(400·403·500)에는 대체 해지 경로 두 가지를 안내한다 — ① 로그인 뒤 계정 메뉴 ② 문의 메일.
 * 문의 주소는 개인정보 처리방침의 보호책임자 문의처(sitePrivacy §8)와 같은 값이다 — ci/unsubPage.test.mjs 가 일치를 검사한다.
 * 메일 수신자가 en·ja 일 수 있어 국문 아래 영문 한 줄을 함께 둔다(SSR 다국어 전환 전까지의 결정, 2026-12-10).
 */
import { escapeHtml } from './inputGuards.mjs';
import { DIARY_NAME } from './diaryBrand.mjs';
import { DIARY_BASE } from '../../pipeline/src/lib/diaryPath.mjs';

export const CONTACT_EMAIL = 'matthew.shim@prisincera.com';

const TEXT = {
  ko: {
    title: `${DIARY_NAME} — 구독 해지`,
    bad_request: '잘못된 요청입니다.',
    invalid: '링크가 만료되었거나 올바르지 않습니다.',
    error: '처리 중 오류가 발생했습니다.',
    done: '구독이 성공적으로 해지되었습니다.',
    already: '이미 해지된 이메일이거나 존재하지 않는 이메일입니다.',
    helpLead: '다음 방법으로도 해지할 수 있습니다.',
    helpAccount: `${DIARY_NAME}에 로그인한 뒤 계정 메뉴에서 「해지」를 누릅니다.`,
    helpMailPre: '',
    helpMailPost: ' 로 메일을 보내 주시면 해지해 드립니다.',
    mailSubject: '구독 해지 요청',
    back: `← ${DIARY_NAME}로 돌아가기`,
  },
  en: {
    bad_request: 'Invalid request.',
    invalid: 'This link has expired or is invalid.',
    error: 'Something went wrong.',
    help: `To unsubscribe, sign in to ${DIARY_NAME} and choose “Unsubscribe” in the account menu, or email`,
  },
};

const FAIL = new Set(['bad_request', 'invalid', 'error']);
export const UNSUB_KINDS = ['bad_request', 'invalid', 'error', 'done', 'already'];

/**
 * 응답 헤더 — 이 화면의 URL 쿼리에는 이메일·토큰이 들어 있다.
 * Referrer 를 막아(링크 이동 시 전체 URL 이 같은 출처 Referer → GA page_referrer 로 가는 것 차단) 캐시·색인도 막는다.
 */
export const UNSUB_HEADERS = {
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
  'Content-Type': 'text/html; charset=utf-8',
};

/** 상태 코드·헤더·화면을 한 번에 — 서버 라우트는 이것만 쓴다 */
export function sendUnsubPage(res, status, kind) {
  for (const [k, v] of Object.entries(UNSUB_HEADERS)) res.setHeader(k, v);
  return res.status(status).send(renderUnsubPage(kind));
}

/** mailto — 제목만 넣는다(본문·이메일·토큰 없음) */
export function unsubMailto() {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(TEXT.ko.mailSubject)}`;
}

/**
 * @param {'bad_request'|'invalid'|'error'|'done'|'already'} kind 결과 종류 — 자유 문자열은 받지 않는다
 */
export function renderUnsubPage(kind) {
  if (!UNSUB_KINDS.includes(kind)) kind = 'error';
  const ko = TEXT.ko, en = TEXT.en, e = escapeHtml;
  const fail = FAIL.has(kind);
  const icon = fail ? '❌' : '✅';
  const color = fail ? '#EF4444' : '#22D3EE';
  const mailto = e(unsubMailto());
  const help = fail ? `
    <div class="help">
      <p>${e(ko.helpLead)}</p>
      <ol>
        <li>${e(ko.helpAccount)}</li>
        <li>${e(ko.helpMailPre)}<a href="${mailto}" class="link" rel="noreferrer">${e(CONTACT_EMAIL)}</a>${e(ko.helpMailPost)}</li>
      </ol>
      <p class="en" lang="en">${e(en[kind])} ${e(en.help)} <a href="${mailto}" class="link" rel="noreferrer">${e(CONTACT_EMAIL)}</a>.</p>
    </div>` : '';
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <meta name="referrer" content="no-referrer">
  <title>${e(ko.title)}</title>
  <style>
    body { margin:0; padding:0; background:#0A0714; display:flex; justify-content:center; align-items:center; min-height:100vh; font-family:'Noto Sans KR',-apple-system,sans-serif; }
    .card { background:#1A1035; border:1px solid rgba(196,181,253,0.08); border-radius:16px; padding:48px; text-align:center; max-width:400px; }
    .icon { font-size:48px; margin-bottom:16px; }
    .msg { color:#E9D5FF; font-size:16px; line-height:1.6; margin-bottom:24px; }
    .help { color:#C4B5FD; font-size:14px; line-height:1.6; text-align:left; margin:0 0 24px; }
    .help p { margin:0 0 8px; }
    .help ol { margin:0 0 12px; padding-left:20px; }
    .help .en { color:#A78BFA; font-size:13px; }
    .link { color:#C084FC; text-decoration:none; font-size:14px; }
    .link:hover { text-decoration:underline; }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">${icon}</div>
    <p class="msg" style="color:${color};">${e(ko[kind])}</p>${help}
    <a href="https://www.prisincera.com${DIARY_BASE}" class="link" rel="noreferrer">${e(ko.back)}</a>
  </div>
</body>
</html>`;
}
