/**
 * redact — 오류 글에서 남기면 안 되는 것을 가린다. 저장할 때(job-run.mjs)와 어드민 응답에 실을 때(admin-api)가 같이 쓴다.
 *
 * 순서가 중요하다: **가린 뒤에 자른다.** 먼저 자르면 자른 자리에 걸린 토큰이나 주소가 모양을 잃어 규칙을 빠져나간다.
 * 다른 모듈을 import 하지 않는다 — 파이프라인 잡과 웹 서버 양쪽에서 부른다.
 */

/* 정본은 src/data/secretPatterns.mjs 다. 여기서 import 하지 않는 이유: 파이프라인 잡(Cloud Run Job)은
   src/ 를 번들하지 않는다. **모양이 열린 토큰**(UUID·긴 불투명 문자열)까지 포함해 정본보다 넓게 잡는다 —
   가려서 잃는 것은 진단 정보 일부이고, 안 가려서 잃는 것은 시크릿이다. */
const SECRET_PATTERNS_LITE = [
  /(?<=[?&](?:key|api[_-]?key|access[_-]?token|token|secret|sig|signature)=)[^&\s"'<>]+/gi,
  /(?<=\b(?:Bearer|Basic)\s)[A-Za-z0-9._~+/=-]{8,}/g,
  /AIza[0-9A-Za-z\-_]{35}/g,
  /gh[pousr]_[A-Za-z0-9]{36}/g,
  /github_pat_[A-Za-z0-9_]{50,}/g,
  /xox[baprs]-[A-Za-z0-9-]{10,48}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bgsk_[A-Za-z0-9]{20,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /* UUID — Groq 등이 토큰으로 쓴다 */
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
  /* 24자 이상 불투명 문자열(공백·구분자 없는 영숫자) */
  /\b[A-Za-z0-9_\-]{32,}\b/g,
];
/* 이메일 모양 — '@' 뒤가 잘렸거나(kim@exam) 비어도(kim@) 가린다. 옛 기록은 이미 잘린 채 저장돼 있다 */
const EMAIL = /[^\s<>()"',;:@]+@[^\s<>()"',;:]*/g;
/* 내부 경로 모양 — 서버 파일, 버킷, GCP 자원 이름 */
const PATHS = [
  /\b(?:file|gs):\/\/[^\s"'<>)]+/g,
  /(?<![\w/:.])\/(?:[\w.-]+\/)+[\w.-]*/g,
  /\bprojects\/[^\s"'<>]+/g,
];

/** 비밀값 → 이메일 → 내부 경로 순서로 가린다. 자르지 않는다 */
export function maskText(input) {
  let s = String(input == null ? '' : input).replace(/[\r\n]+/g, ' ');
  for (const re of [...SECRET_PATTERNS_LITE, EMAIL, ...PATHS]) s = s.replace(re, '[가림]');
  return s;
}

/**
 * 저장용 — 모양을 남기고 값만 지운다. `Headers.append: "Token [가림]" is an invalid header value`
 * 처럼 **무엇이 왜 깨졌는지는 읽히되 값은 못 읽게** 한다.
 */
export const redact = (input) => maskText(input).slice(0, 300);

export const SUMMARY_CHARS = 40;
/**
 * 화면용 한 줄 — 4xx·5xx 번호가 있으면 번호만, 없으면 가린 글의 앞 40자. 글이 없으면 null.
 * 번호는 단독 세 자리만 본다(모델명 gemini-2.5-flash, 토큰 수를 번호로 읽지 않게).
 */
export function errorSummary(input) {
  const s = maskText(input).trim();
  if (!s) return null;
  const code = s.match(/(?<![\w.-])([45]\d{2})(?![\w.-])/);
  if (code) return `오류 ${code[1]}`;
  const chars = [...s];
  return chars.length > SUMMARY_CHARS ? `${chars.slice(0, SUMMARY_CHARS).join('')}…` : s;
}

/** 서버 기록(로그)용 — 원래 오류 글도 가린 뒤에 적는다. 화면보다 길게(300자) 남긴다 */
export const logText = (err) => redact(err && err.message ? err.message : err);
