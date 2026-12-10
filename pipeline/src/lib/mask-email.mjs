/**
 * 로그용 이메일 마스킹 — 첫 글자 + *** + @도메인 (예: a***@example.com).
 * 로그에 이메일 원문을 남기지 않는다(SEC-1210-18). 영숫자가 아닌 첫 글자·도메인의 허용 밖 문자는 지워
 * 로그 줄 주입(개행·제어 문자)도 막는다. 이메일 모양이 아니면 '***'.
 * 의존성 없음 — 파이프라인 이미지와 웹 서버 양쪽에서 import 한다.
 */
export function maskEmail(value) {
  const s = String(value ?? '').trim();
  const at = s.lastIndexOf('@');
  if (at < 1 || at === s.length - 1) return '***';
  const first = /^[A-Za-z0-9]$/.test(s[0]) ? s[0] : '*';
  const domain = s.slice(at + 1).toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 253);
  return `${first}***@${domain || '***'}`;
}
