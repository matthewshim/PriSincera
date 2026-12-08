/**
 * Builder's Log 본문 .md 는 첫 줄이 `# 제목` 이다. 상세 지면은 히어로(h1.detail-title)가 이미 제목을 그리므로
 * 본문을 렌더할 때만 그 첫 h1 을 건너뛴다(QC-1207-04). .md 원문은 그대로 둔다 — `.md` 대체 링크가 원문을 내보낸다.
 *
 * 화면(BuildersLogDetail.jsx)과 빌드 조각(ci/prerender-articles.mjs)이 **같은 함수**를 쓴다:
 * 크롤러가 받는 첫 HTML 과 사람이 보는 화면이 같아야 한다(B1 클로킹 점검 원칙).
 *
 * 규칙: 맨 앞(BOM·빈 줄 무시)의 ATX h1 한 줄과 그 뒤 빈 줄만 뺀다. 중간의 h1·`##` 이하·setext 는 건드리지 않는다.
 */
export function stripLeadingTitle(md) {
  const s = String(md ?? '').replace(/^\uFEFF/, '');
  const m = /^(?:[ \t]*\r?\n)*# [^\r\n]*(?:\r?\n|$)(?:[ \t]*\r?\n)*/.exec(s);
  return m ? s.slice(m[0].length) : s;
}
