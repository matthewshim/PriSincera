/**
 * prompt-title — AI Prompt 1-Pick 의 짧은 제목(prompt_title) 정리 (ReLearn 개편 6단계)
 *
 * study-composer 가 Gemini 응답의 prompt_title 을 저장하기 전에 거친다. 메일 v2·웹의
 * AI Prompt 카드는 prompt_title 이 있으면 제목으로 쓰고, 없으면 explanation 으로 대신한다.
 * 쓸 수 없는 값(문자열 아님·빈 값)은 빈 문자열로 버리고, 긴 값은 상한에서 말줄임한다. 호출부는 빈 값이면 필드를
 * null 로 저장한다(옛 문서의 "필드 없음"과 같이 읽힌다 — 메일·웹 모두 문자열만 제목으로 쓴다).
 */

/** 생성 지시(프롬프트 스키마)에 적는 목표 길이 */
export const PROMPT_TITLE_TARGET = 24;
/** 코드에서 강제하는 상한 — 넘으면 말줄임 */
export const PROMPT_TITLE_MAX = 32;

/**
 * @param {unknown} raw  모델이 준 prompt_title
 * @returns {string}  정리된 제목, 쓸 수 없으면 ''
 */
export function normalizePromptTitle(raw) {
  if (typeof raw !== 'string') return '';
  let t = raw.replace(/\s+/g, ' ').trim();
  t = t.replace(/^["'“”‘’「『]+|["'“”‘’」』]+$/g, '').trim(); // 감싼 따옴표
  t = t.replace(/[.。]+$/, '').trim();                          // 끝 마침표
  if (!t) return '';
  const chars = [...t];
  return chars.length > PROMPT_TITLE_MAX ? chars.slice(0, PROMPT_TITLE_MAX - 1).join('').trimEnd() + '…' : t;
}
