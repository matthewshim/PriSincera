/**
 * 샌드박스 문서 CSP — SandboxDoc(운영 체계·내부 보고서 공용 뷰어)이 srcdoc 문서 맨 앞에 넣는다 (SEC-1211-01, 관문 B F1)
 *
 * 저장 전 검사(reportHtml.mjs)를 빠져나간 외부 로드가 있어도 브라우저가 막게 하는 심층 방어다.
 * 위치: doctype(과 그 앞 공백·주석) 바로 뒤, 문서 내용보다 앞. doctype 앞에 넣으면 quirks 모드가 되므로 넣지 않는다.
 *   doctype 이 없으면 맨 앞. <head> 가 없어도 파서가 meta 를 head 로 옮기므로 그대로 동작한다.
 * 원문에 같은 meta 가 이미 있어도 CSP 는 겹칠수록 좁아지기만 하므로 그대로 둔다.
 * 스크롤 차단: meta 바로 뒤에 html·body overflow:hidden 을 넣는다. iframe 은 문서 높이만큼 늘어나므로(SandboxDoc 측정)
 *   안쪽 스크롤은 생길 이유가 없다 — 측정이 1px 모자라도 이중 스크롤이 생기지 않게 막는다(WL:nty3y4vmrhpNmDxyPGLO).
 *   CSP 의 style-src 'unsafe-inline' 이 이 인라인 style 을 허용한다. !important 라 문서 쪽 overflow 지정보다 이긴다.
 */
export const SANDBOX_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";
export const SANDBOX_CSP_META = `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">`;
export const SANDBOX_NOSCROLL_STYLE = '<style>html,body{overflow:hidden!important}</style>';
/** 문서에 넣는 머리 조각 — CSP meta 다음 스크롤 차단 style */
export const SANDBOX_HEAD = SANDBOX_CSP_META + SANDBOX_NOSCROLL_STYLE;

// 공백·주석(규격의 축약 주석 포함)에 이어지는 doctype — 길이를 묶지 않아도 선형(주석은 indexOf 로 끝을 찾는다)
function doctypeEnd(html) {
  let i = 0;
  const n = html.length;
  for (;;) {
    while (i < n && /\s/.test(html[i])) i++;
    if (html.startsWith('<!--', i)) {
      if (html[i + 4] === '>') { i += 5; continue; }
      if (html[i + 4] === '-' && html[i + 5] === '>') { i += 6; continue; }
      const a = html.indexOf('-->', i + 4);
      const b = html.indexOf('--!>', i + 4);
      if (a < 0 && b < 0) return -1;
      i = (b < 0 || (a >= 0 && a < b)) ? a + 3 : b + 4;
      continue;
    }
    break;
  }
  if (html.slice(i, i + 9).toLowerCase() !== '<!doctype') return -1;
  const e = html.indexOf('>', i);
  return e < 0 ? -1 : e + 1;
}

/** html 에 CSP meta + 스크롤 차단 style 을 넣은 문자열 — doctype 뒤, 없으면 맨 앞 */
export function withCsp(html) {
  // F1b: srcdoc 안의 맨 앞 U+FEFF 는 BOM 이 아니라 글자로 읽혀 body 가 먼저 열리고 meta 가 body 안에 놓인다(CSP 무효). 지우고 시작한다.
  const s = String(html ?? '').replace(/^\uFEFF/, '');
  const e = doctypeEnd(s);
  return e < 0 ? SANDBOX_HEAD + s : s.slice(0, e) + SANDBOX_HEAD + s.slice(e);
}
