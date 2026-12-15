/**
 * 읽는 화면 목차 — 운영 체계·보고서(SandboxDoc)와 서비스 문서가 같이 쓴다(WL:FJ3oejE9jOGjYmNpkgsc, design_system §10-5 `.adm-toc`).
 *
 * 창 폭 1,864 이상: 1,096 본문 칸 오른쪽 여백에 옆 목차(.adm-toc-rail). 그보다 좁으면 본문 위 목차 막대(.adm-toc-bar).
 * 제목: collect() 가 돌려준 h2·h3 요소. 운영 체계·보고서는 같은 출처 iframe 안 문서를 **읽기만** 한다
 *   (문서를 고치지 않고, 새 요청·저장소 쓰기 없음). 위치는 스크롤할 때마다 다시 읽는다(문서 틀 높이가 바뀌어도 맞게).
 * 현재 위치: 창 위쪽 25% 선을 지난 마지막 제목. 목차를 누르면 그 항목을 고정하고, 사용자가 직접 굴리면 풀린다.
 * 폭·머리줄 높이는 가장 가까운 읽는 칸(.admin-read / .admin-worklog)에 CSS 변수(--toc-w, --adm-hdr)로 얹는다.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import './ReadToc.css';
import { SIDE_QUERY, STICK, BAR_H, railWidth, tocItems, spyLine, currentIndex, visibleItem, cleanText, lockStep } from '../../data/readToc.mjs';

const headerH = () => { const h = document.querySelector('.admin-header'); return h ? h.getBoundingClientRect().height : 0; };
const sideNow = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(SIDE_QUERY).matches;
// 제목 옆 상태 꼬리표(.status — 예: 오너 지시 날짜)는 뺀다. 원본은 건드리지 않게 복제본에서 지운다.
const headingText = (h) => { const c = h.cloneNode(true); c.querySelectorAll('.status').forEach((s) => s.remove()); return cleanText(c.textContent); };

export default function ReadToc({ collect, rev }) {
  const id = useId();
  const box = useRef(null);
  const nav = useRef(null);
  const btn = useRef(null);
  const src = useRef({ frame: null, els: [] });
  const lock = useRef(-1);                // 목차로 옮긴 항목 — 사용자가 직접 굴리면 -1
  const trip = useRef(null);              // 목차 이동의 목표·도착 자리(lockStep) — iframe 위 휠도 스크롤로 알아챈다
  const [items, setItems] = useState([]);
  const [side, setSide] = useState(sideNow);
  const [cur, setCur] = useState(0);
  const [open, setOpen] = useState(false);

  // 제목 모으기 — 문서가 (다시) 그려질 때마다
  useEffect(() => {
    const r = collect && collect();
    const els = r && Array.isArray(r.els) ? r.els : [];
    const list = tocItems(els.map((h) => ({ lv: h.tagName === 'H2' ? 2 : 3, text: headingText(h) })));
    src.current = list.length ? { frame: r.frame || null, els } : { frame: null, els: [] };
    lock.current = -1; trip.current = null;
    setItems(list); setCur(0); setOpen(false);
  }, [collect, rev]);

  // 옆 목차/막대 전환
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(SIDE_QUERY);
    const on = () => setSide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // 폭과 머리줄 높이를 읽는 칸에 얹는다(서비스 문서의 문서 목록도 같은 폭을 쓴다)
  useLayoutEffect(() => {
    const R = box.current && box.current.closest('.admin-read, .admin-worklog');
    if (!R || !items.length) return undefined;
    const fit = () => {
      R.style.setProperty('--adm-hdr', `${headerH()}px`);
      const P = R.parentElement;
      if (!P) return;
      const cs = getComputedStyle(P);
      const inner = P.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      R.style.setProperty('--toc-w', `${railWidth((inner - R.getBoundingClientRect().width) / 2)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => { window.removeEventListener('resize', fit); R.style.removeProperty('--toc-w'); R.style.removeProperty('--adm-hdr'); };
  }, [items, side]);

  const tops = useCallback(() => {
    const { frame, els } = src.current;
    const ft = frame ? frame.getBoundingClientRect().top : 0;
    return els.map((el) => ft + el.getBoundingClientRect().top);
  }, []);

  // 스크롤 따라 현재 위치
  useEffect(() => {
    if (!items.length) return undefined;
    let raf = 0;
    const paint = () => {
      raf = 0;
      if (lock.current >= 0) { setCur(lock.current); return; }
      const vh = window.innerHeight;
      const atEnd = window.scrollY + vh >= document.documentElement.scrollHeight - 2;
      setCur(currentIndex(tops(), spyLine(headerH(), vh, !side), atEnd, vh));
    };
    const step = (ended) => {
      if (lock.current < 0) return;
      const r = lockStep(trip.current, window.scrollY, ended);
      trip.current = r.trip;
      if (r.unlock) lock.current = -1;
    };
    const onScroll = () => { step(false); if (!raf) raf = requestAnimationFrame(paint); };
    const onEnd = () => step(true);
    const unlock = () => { lock.current = -1; trip.current = null; };
    const kinds = ['wheel', 'touchmove', 'keydown', 'mousedown'];
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scrollend', onEnd);
    window.addEventListener('resize', onScroll);
    kinds.forEach((k) => window.addEventListener(k, unlock, { passive: true, capture: true }));
    paint();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll); window.removeEventListener('scrollend', onEnd); window.removeEventListener('resize', onScroll);
      kinds.forEach((k) => window.removeEventListener(k, unlock, { capture: true }));
    };
  }, [items, side, tops]);

  // 옆 목차: 현재 항목이 목차 상자 밖이면 목차만 굴린다(창은 그대로)
  useEffect(() => {
    if (!side || !nav.current) return;
    const a = nav.current.querySelector('[aria-current]');
    if (!a) return;
    const r = a.getBoundingClientRect(); const n = nav.current.getBoundingClientRect();
    if (r.top < n.top + 28 || r.bottom > n.bottom) nav.current.scrollTop += r.top - n.top - n.height / 3;
  }, [cur, side, items]);

  // 막대 목록: 바깥을 누르면 닫는다
  useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, [open]);

  const go = (i) => {
    const t = tops()[i];
    if (t == null) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const line = headerH() + STICK + (side ? 0 : BAR_H);
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const target = Math.min(maxY, Math.max(0, Math.round(window.scrollY + t - line)));
    lock.current = i; setCur(i);
    trip.current = { target, rest: Math.abs(window.scrollY - target) <= 1 ? window.scrollY : null };
    window.scrollTo({ top: target, behavior: reduce ? 'auto' : 'smooth' });
    if (!side) { setOpen(false); if (btn.current) btn.current.focus({ preventScroll: true }); }
  };

  // 키보드: 위·아래 화살표로 항목 이동, Home·End, 막대 목록은 Esc 로 닫는다
  const onEsc = (e) => {
    if (e.key === 'Escape' && open) { e.preventDefault(); setOpen(false); if (btn.current) btn.current.focus(); }
  };
  const onKey = (e) => {
    if (!nav.current || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const links = [...nav.current.querySelectorAll('a')];
    if (!links.length) return;
    const at = links.indexOf(document.activeElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? links.length - 1
      : e.key === 'ArrowDown' ? Math.min(links.length - 1, at + 1) : Math.max(0, at < 0 ? 0 : at - 1);
    e.preventDefault();
    links[next].focus();
  };

  if (!items.length) return <span ref={box} hidden />;

  const list = (
    <nav className="adm-toc" aria-label="이 문서의 목차" id={id} ref={nav} onKeyDown={onKey}>
      {side && <p className="adm-toc-h">이 문서</p>}
      <ul>
        {items.map((it, i) => (visibleItem(items, i, cur) ? (
          <li key={i}>
            <a href="#" className={`adm-toc-a${it.lv === 3 ? ' is-sub' : ''}${i === cur ? ' is-on' : ''}`}
              aria-current={i === cur ? 'location' : undefined} title={it.text}
              onClick={(e) => { e.preventDefault(); go(i); }}>
              <span>{it.text}</span>
            </a>
          </li>
        ) : null))}
      </ul>
    </nav>
  );

  if (side) return <div className="adm-toc-rail" ref={box}>{list}</div>;
  return (
    <div className="adm-toc-bar" ref={box} onKeyDown={onEsc}>
      <button type="button" className="adm-toc-btn" ref={btn} aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)}>
        <b>목차</b><span>{items[cur] ? items[cur].text : ''}</span><i aria-hidden="true">▾</i>
      </button>
      {open && <div className="adm-toc-drop">{list}</div>}
    </div>
  );
}
