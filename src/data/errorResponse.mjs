/**
 * 오류 응답 규약 (WL:ztxx7howx4upx1LdbRx9 — R-7, SEC-1211-07)
 *
 * 응답에는 고정 문구만 싣는다. 원인(err.message·스택·외부 API 문구)은 서버 로그에만 남긴다.
 * - finalErrorHandler: 모든 라우터 뒤에 두는 Express 마지막 오류 처리기. NODE_ENV 와 무관하게 JSON 고정 문구.
 *   Express 기본 처리기는 NODE_ENV 가 production 이 아니면 스택과 서버 경로를 HTML 로 응답한다.
 * - redactSecrets: 로그·저장용 문구에서 키 형태를 지운다(외부 API 오류에 요청 URL 이 섞일 수 있다).
 */

export const ERROR_TEXT = Object.freeze({
  badJson: '요청 본문을 해석할 수 없습니다.', // i18n-ok: API 오류 응답 고정 문구 — 서버 응답은 ko 단일 운영(기존 라우터 응답 문구와 같은 정책)
  tooLarge: '요청 본문이 너무 큽니다.', // i18n-ok: API 오류 응답 고정 문구 — 서버 응답은 ko 단일 운영(기존 라우터 응답 문구와 같은 정책)
  unsupported: '지원하지 않는 요청 형식입니다.', // i18n-ok: API 오류 응답 고정 문구 — 서버 응답은 ko 단일 운영(기존 라우터 응답 문구와 같은 정책)
  badRequest: '잘못된 요청입니다.', // i18n-ok: API 오류 응답 고정 문구 — 서버 응답은 ko 단일 운영(기존 라우터 응답 문구와 같은 정책)
  internal: '서버 오류가 발생했습니다.', // i18n-ok: API 오류 응답 고정 문구 — 서버 응답은 ko 단일 운영(기존 라우터 응답 문구와 같은 정책)
});

/** 오류 → [상태 코드, 고정 문구]. body-parser 오류는 그 4xx, 그 밖의 4xx 도 문구는 고정, 나머지는 500. */
export function errorStatus(err) {
  const type = err && typeof err.type === 'string' ? err.type : '';
  const raw = Number(err && (err.status ?? err.statusCode));
  const status = Number.isInteger(raw) && raw >= 400 && raw < 500 ? raw : 500;
  if (type === 'entity.parse.failed') return [400, ERROR_TEXT.badJson];
  if (type === 'entity.too.large') return [413, ERROR_TEXT.tooLarge];
  if (status === 415) return [415, ERROR_TEXT.unsupported];
  if (status !== 500) return [status, ERROR_TEXT.badRequest];
  return [500, ERROR_TEXT.internal];
}

/** 로그·저장 문구의 키 형태 제거 — URL 쿼리 key=·token= 류, Bearer, Google API 키, Anthropic·Groq·OpenAI 형식 키 */
export function redactSecrets(text) {
  return String(text ?? '')
    .replace(/([?&](?:key|api[_-]?key|access[_-]?token|token|secret|sig|signature)=)[^&\s"'<>]+/gi, '$1[redacted]')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/g, '$1 [redacted]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}/g, '[redacted]')
    .replace(/\b(?:sk-ant-|sk-|gsk_)[A-Za-z0-9_-]{16,}/g, '[redacted]');
}

/** Express 마지막 오류 처리기 — 인자 4개여야 Express 가 오류 처리기로 인식한다. */
// eslint-disable-next-line no-unused-vars
export function finalErrorHandler(err, req, res, next) {
  const [status, text] = errorStatus(err);
  const where = `${req.method} ${req.path}`;   // 쿼리(토큰 등)는 남기지 않는다
  if (status >= 500) console.error('[error]', where, status, redactSecrets(err && err.stack ? err.stack : err));
  else console.warn('[error]', where, status, (err && (err.type || err.name)) || 'error');
  if (res.headersSent) { res.end(); return; }
  res.status(status).type('application/json').send(JSON.stringify({ error: text }));
}
