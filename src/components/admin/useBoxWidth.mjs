import { useLayoutEffect, useState } from 'react';

/** 상자의 실제 px 폭 — 콜백 ref 라서 상자가 늦게 생겨도 붙는 순간부터 잰다. [폭, ref] */
export default function useBoxWidth() {
  const [width, setWidth] = useState(0);
  const [box, boxRef] = useState(null);
  useLayoutEffect(() => {
    if (!box) return undefined;
    const measure = () => setWidth(Math.round(box.clientWidth));
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(box);
    return () => ro?.disconnect();
  }, [box]);
  return [width, boxRef];
}
