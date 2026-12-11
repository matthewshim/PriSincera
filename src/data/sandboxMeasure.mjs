/**
 * 문서 뷰어(SandboxDoc) iframe 높이 측정 — 문서 높이 = iframe 안쪽 높이. DOM 만 쓰는 순수 모듈(헤드리스 실측 테스트가 같은 파일을 그대로 싣는다).
 *
 * - 커질 때는 허용 오차 없이 바로 늘린다(1px 모자라도 안쪽 스크롤). 줄 때만 2px 미만 차이를 무시한다.
 * - 높이 = ceil(max(html 상자, html scrollHeight, body scrollHeight)). 줄일 때는 html scrollHeight 를 뺀다(iframe 뷰포트보다 작아지지 않는 값).
 * - 비교·지정 기준은 iframe 안쪽 높이(clientHeight). 전역 border-box 라 style.height 에 테두리만큼 더한다.
 * - 수렴 보장(SEC-1211-08 Low 어드민 문서 뷰어): 문서 높이가 iframe 높이에 묶이면(vh 단위) 늘릴수록 문서도 커져 끝나지 않는다.
 *   ① 높이 상한 FRAME_MAX_H ② 한 번의 로드·창 크기 변경 사이에 높이를 바꾸는 횟수 상한 FRAME_CHANGE_LIMIT.
 *   상한에 닿으면 높이를 그대로 두고, 남는 넘침은 withCsp 의 overflow:hidden 이 가린다(안쪽 스크롤 없음).
 */
// 근거: 보고서 상한 1,000,000B ≈ 19만px(운영 체계 75KB→14,155px 비율)의 5배 — 1MB 문서도 자르지 않고, Chrome 레이아웃 한도(약 3,355만px)보다 충분히 작다.
//       수렴은 변경 횟수 상한(FRAME_CHANGE_LIMIT)이 보장한다
export const FRAME_MAX_H = 1000000;
// 근거: 줄어드는 쪽 폭주(높이가 vh 반 이하인 문서)가 0 으로 접히지 않게 — 기본 자리(600px)의 1/5
export const FRAME_MIN_H = 120;
// 근거: 정상 문서는 로드·글꼴·본문 재배치로 1~3회면 끝난다(실측) — 넉넉히 4배
export const FRAME_CHANGE_LIMIT = 12;

/** getFrame() → iframe. measure(): 높이를 바꿨으면 true. reset(): 새 문서 로드·창 크기 변경 때 횟수 초기화 */
export function createFrameSizer(getFrame) {
  let changes = 0;
  const clamp = (h) => Math.min(FRAME_MAX_H, Math.max(FRAME_MIN_H, h));
  const measure = () => {
    const el = getFrame();
    const d = el && el.contentDocument;
    if (!d || !d.documentElement) return false;
    const de = d.documentElement;
    const box = de.getBoundingClientRect().height;
    const body = d.body ? d.body.scrollHeight : 0;
    const need = Math.ceil(Math.max(box, de.scrollHeight, body));
    if (!need) return false;
    const cur = el.clientHeight;
    let target = null;
    if (need > cur) target = clamp(need);
    else {
      const fit = Math.ceil(Math.max(box, body));
      if (cur - fit > 2) target = clamp(fit);
    }
    if (target == null || target === cur || changes >= FRAME_CHANGE_LIMIT) return false;
    changes += 1;
    const edge = getComputedStyle(el).boxSizing === 'border-box' ? el.offsetHeight - el.clientHeight : 0;
    el.style.height = `${target + edge}px`;
    // 줄인 뒤 내용이 넘치면(html 상자 밖 내용) 같은 측정 안에서 다시 늘린다 — 화면이 흔들리지 않는다
    if (target < cur) {
      const over = clamp(Math.ceil(de.scrollHeight));
      if (over > target) el.style.height = `${over + edge}px`;
    }
    return true;
  };
  return { measure, reset: () => { changes = 0; } };
}
