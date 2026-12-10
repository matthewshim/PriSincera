// 운영 체계 문서(srcdoc iframe) 안 링크 처리 — 순수 판단만 둔다(OpModel.jsx 가 쓰고 ci/opmodel.test.mjs 가 검사).
// iframe 안 내비게이션은 언제나 막고, 무엇을 할지만 여기서 정한다.
//  #링크 → { kind: 'anchor', id }  (빈 # 는 id '' = 문서 맨 위)
//  http/https 를 왼쪽 클릭 → { kind: 'open', url }  (새 탭, noopener·noreferrer)
//  그 밖(가운데 클릭 포함) → { kind: 'none' }
export function linkAction(href, eventType) {
  const h = typeof href === 'string' ? href.trim() : '';
  if (h.startsWith('#')) {
    if (eventType !== 'click') return { kind: 'none' };
    let id = h.slice(1);
    try { id = decodeURIComponent(id); } catch { /* 그대로 */ }
    return { kind: 'anchor', id };
  }
  if (eventType === 'click' && /^https?:\/\//i.test(h)) return { kind: 'open', url: h };
  return { kind: 'none' };
}

// 대상 위치로 창을 옮길 scrollTop — 고정 헤더 높이 + 여백만큼 위를 띄운다.
export const ANCHOR_GAP = 12;
export function anchorScrollTop({ frameTop, targetTop, scrollY, headerHeight }) {
  const y = frameTop + targetTop + scrollY - (headerHeight || 0) - ANCHOR_GAP;
  return Math.max(0, Math.round(y));
}

// iframe 이 srcdoc 를 벗어났으면 문서를 다시 넣을지 — 무한 반복을 막으려 횟수를 둔다.
export const MAX_RESTORES = 3;
export function shouldRestore(url, restores) {
  return url !== 'about:srcdoc' && restores < MAX_RESTORES;
}
