import { useEffect, useState } from 'react';

/**
 * 목차 스크롤스파이 — 뷰포트 상단 15~25% 띠에 걸린 섹션 id 를 돌려준다.
 * SylphioDocShell 에 있던 로직을 그대로 옮겼다(rootMargin·정렬 동일). PV/BL 상세도 같은 규칙.
 *
 * [마지막 조항 — 2026-12-08 오너 발견] 마지막 조항이 짧으면 문서 끝까지 내려도 띠에 닿지 못해
 * 끝 항목이 켜지는 경우가 없었다(1920×1200·2560×1440 실측, 1440×900 은 푸터 높이 덕에 우연히 닿음).
 *   · 문서 끝(innerHeight + scrollY ≥ scrollHeight − 2)이면 마지막 id 를 active — scroll(passive) 을 rAF 로 묶는다.
 *   · 목차 링크 클릭은 그 id 를 우선(pin) — smooth 스크롤 도중 띠를 지나는 다른 조항이 덮어쓰지 않게.
 *     사용자가 직접 스크롤(휠·터치·키)하면 pin 을 푼다.
 * 띠 판정(IntersectionObserver) 자체는 그대로다.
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
    const lastId = els[els.length - 1].id;
    let pinned = null;
    let raf = 0;

    const atEnd = () => {
      const doc = document.documentElement;
      return doc.scrollHeight > window.innerHeight + 2
        && window.innerHeight + window.scrollY >= doc.scrollHeight - 2;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (pinned) return;
        if (atEnd()) { setActiveId(lastId); return; }
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) setActiveId(visible[0].target.id);
      },
      { rootMargin: '-15% 0px -75% 0px', threshold: 0 }
    );
    els.forEach((el) => observer.observe(el));

    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!pinned && atEnd()) setActiveId(lastId);
      });
    };
    const onClick = (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!a) return;
      const id = decodeURIComponent(a.getAttribute('href').slice(1));
      if (!ids.includes(id)) return;
      pinned = id;
      setActiveId(id);
    };
    const unpin = () => { pinned = null; };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('click', onClick);
    ['wheel', 'touchstart', 'keydown'].forEach((t) => window.addEventListener(t, unpin, { passive: true }));

    return () => {
      observer.disconnect();
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('click', onClick);
      ['wheel', 'touchstart', 'keydown'].forEach((t) => window.removeEventListener(t, unpin));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, resetKey]);

  return activeId;
}
