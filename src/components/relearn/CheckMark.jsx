/**
 * CheckMark — 체크 획 하나(다이어리 4판, WL:XnnsfVhm5demZxzhlzXM).
 * 체크 글자(U+2713) 대신 그린다 — 글꼴마다 모양·굵기가 달라지고, 이모지 예산(pattern-budget emoji-jsx)에 걸린다.
 * 색은 글자색(currentColor)을 따른다. 읽기 프로그램에는 숨긴다 — 뜻은 옆 글자가 말한다.
 */
export default function CheckMark() {
  return (
    <svg className="dy-ck" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d="M2 6.5 4.6 9 10 3.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
