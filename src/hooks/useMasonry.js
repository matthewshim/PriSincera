import { useLayoutEffect, useRef } from 'react';

// 2열 지그재그(Pinterest식) 배치 — DOM 은 읽는 순서대로 한 줄, 화면 위치만 JS 로 정한다(QC-1207-06 · QC-1208-04).
// 예전엔 idx % 2 로 두 열 DOM 을 따로 그려 Tab 순서가 왼쪽 열을 끝까지 간 뒤 오른쪽으로 넘어갔다.
// 열 배정·간격은 예전과 같다: n번째 카드는 n % 2 열, 열 안에서 카드 높이 + margin-bottom + 열 간격(gap)만큼 내려간다.
// 열 폭·left 는 CSS(.is-masonry > :nth-child), 여기서는 top 과 컨테이너 높이만 쓴다. 미디어 쿼리 밖이면 전부 지운다.
export default function useMasonry(query) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const items = () => Array.from(box.children);
    const clear = () => {
      box.classList.remove('is-masonry');
      box.style.height = '';
      items().forEach((el) => { el.style.top = ''; });
    };
    const layout = () => {
      if (!mq.matches) { clear(); return; }
      box.classList.add('is-masonry');
      const gap = parseFloat(getComputedStyle(box).rowGap) || 0;
      const cols = [0, 0];
      items().forEach((el, i) => {
        const c = i % 2;
        const mb = parseFloat(getComputedStyle(el).marginBottom) || 0;
        el.style.top = `${cols[c]}px`;
        cols[c] += el.getBoundingClientRect().height + mb + gap; // translateY(리빌)는 높이에 영향 없음
      });
      box.style.height = `${Math.max(0, Math.max(...cols) - gap)}px`;
    };
    layout();
    // 다시 배치하는 때: 카드·컨테이너 크기 변화(창 크기, 글꼴·이미지 로드, 언어 전환으로 바뀐 글 길이) — ResizeObserver,
    // 카드가 바뀌면 새 카드도 관찰 — MutationObserver, 글꼴 로드 끝 — fonts.ready, 1025 경계 — matchMedia(밖으로 나가면 top 을 지움).
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(layout) : null;
    const watch = () => { if (!ro) return; ro.disconnect(); ro.observe(box); items().forEach((el) => ro.observe(el)); };
    watch();
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(() => { watch(); layout(); }) : null;
    mo?.observe(box, { childList: true });
    let alive = true;
    document.fonts?.ready?.then(() => { if (alive) layout(); });
    mq.addEventListener?.('change', layout);
    return () => { alive = false; ro?.disconnect(); mo?.disconnect(); mq.removeEventListener?.('change', layout); clear(); };
  }, [query]);
  return ref;
}
