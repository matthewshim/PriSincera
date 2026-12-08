import { useEffect, useState } from 'react';

/**
 * 목차 스크롤스파이 — 뷰포트 상단 15~25% 띠에 걸린 섹션 id 를 돌려준다.
 * SylphioDocShell 에 있던 로직을 그대로 옮겼다(rootMargin·정렬 동일). PV/BL 상세도 같은 규칙.
 *
 * @param {string[]} ids       관찰할 섹션 id (DOM 렌더 뒤 찾는다)
 * @param {string}   [resetKey] 같은 id 라도 문서가 바뀌면(약관 센터의 서비스·문서 탭) 다시 관찰하고 active 를 비운다
 */
export default function useScrollSpy(ids, resetKey = '') {
  const [activeId, setActiveId] = useState('');
  const key = ids.join('|');

  useEffect(() => {
    setActiveId('');
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (els.length === 0) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) setActiveId(visible[0].target.id);
      },
      { rootMargin: '-15% 0px -75% 0px', threshold: 0 }
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, resetKey]);

  return activeId;
}
