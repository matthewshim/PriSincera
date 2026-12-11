/**
 * 샌드박스 문서 뷰어 — 운영 체계(OpModel)와 내부 보고서(ReportViewer)가 같이 쓴다(관문 A R6, 복사 금지).
 *
 * 렌더: <iframe sandbox="allow-same-origin" srcdoc> — allow-scripts·forms·popups·top-navigation 없음(문서 안 스크립트는 실행되지 않는다).
 * allow-same-origin 은 부모가 contentDocument 높이를 읽고 링크 클릭을 가로채기 위해서만 둔다. 스크립트가 없으니 이 조합이 위험해지지 않는다.
 * 높이: 로드 뒤 문서 높이를 읽어 iframe 높이로 — 창 크기·글꼴 로드로 본문이 다시 흐르면 다시 잰다.
 * 목차(#앵커): srcdoc 문서의 기준 주소는 부모 페이지라 href="#x" 가 '/admin#x' 로 풀려 iframe 이 어드민 페이지로
 *   이동해 버린다(문서가 사라짐). 그래서 부모가 iframe 문서의 #링크 클릭을 가로채(기본 동작 취소) 창을 그 위치로 스크롤한다.
 *   iframe 은 문서 높이만큼 늘어나 자체 스크롤이 없으므로 움직일 것은 창이고, 고정 헤더 높이만큼 위를 띄운다.
 *   #가 아닌 링크도 iframe 안에서는 열지 않는다(http/https 만 새 탭, noopener). 그래도 가로채지 못한 경로로
 *   iframe 이 about:srcdoc 를 벗어나면 load 때 알아채 문서를 다시 넣는다(문서가 사라지지 않게).
 * CSP: 넣는 문서마다 doctype 바로 뒤에 CSP meta(default-src 'none' · 이미지·글꼴은 data: · 인라인 style 만)를 붙인다(withCsp).
 *   저장 전 검사를 빠져나간 외부 로드가 있어도 브라우저가 막는다(SEC-1211-01 심층 방어). 다시 넣을 때도 같은 문자열.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import './OpModel.css';
import { linkAction, anchorScrollTop, shouldRestore } from '../../data/opmodelNav.mjs';
import { withCsp } from '../../data/sandboxCsp.mjs';

export default function SandboxDoc({ html, title }) {
  const frame = useRef(null);
  const doc = useMemo(() => (html == null ? null : withCsp(html)), [html]);

  // 문서 높이 = iframe 높이. 2px 미만 차이는 무시해 되먹임 진동을 막는다.
  const measure = useCallback(() => {
    const d = frame.current && frame.current.contentDocument;
    if (!d || !d.documentElement) return;
    // scrollHeight 는 iframe 뷰포트보다 작아지지 않아(문서가 짧으면 줄지 않는다) html 상자 높이를 쓴다
    const h = Math.ceil(d.documentElement.getBoundingClientRect().height);
    if (!h) return;
    const el = frame.current;
    const cur = parseFloat(el.style.height) || 0;
    if (Math.abs(cur - h) > 2) el.style.height = `${h}px`;   // JSX 인라인 style 대신 ref 로(pattern-budget inline-style-jsx)
  }, []);

  // 문서 안 링크 클릭 — iframe 안 내비게이션은 언제나 막는다.
  //  #링크 → 창 스크롤(대상이 없으면 그대로), http/https → 새 탭(noopener·noreferrer), 그 밖 → 아무것도 안 함.
  const onDocClick = useCallback((e) => {
    const a = e.target && typeof e.target.closest === 'function' ? e.target.closest('a[href]') : null;
    if (!a) return;
    e.preventDefault();
    const act = linkAction(a.getAttribute('href'), e.type);
    if (act.kind === 'open') { window.open(act.url, '_blank', 'noopener,noreferrer'); return; }
    if (act.kind !== 'anchor') return;
    const el = frame.current;
    const d = el && el.contentDocument;
    if (!d) return;
    const t = act.id ? (d.getElementById(act.id) || d.getElementsByName(act.id)[0]) : d.documentElement;
    if (!t) return;
    const hdr = document.querySelector('.admin-header');
    const top = anchorScrollTop({ frameTop: el.getBoundingClientRect().top, targetTop: t.getBoundingClientRect().top,
      scrollY: window.scrollY, headerHeight: hdr ? hdr.getBoundingClientRect().height : 0 });
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    if (doc == null) return undefined;
    const el = frame.current;
    let ro = null;
    let attached = null;   // 클릭 리스너를 붙인 iframe 문서 — 바깥 doc(넣을 HTML)과 이름이 겹치면 안 된다(아래 guard 가 TDZ 로 죽는다)
    let restores = 0;
    const detach = () => { if (attached) { attached.removeEventListener('click', onDocClick); attached.removeEventListener('auxclick', onDocClick); } attached = null; };
    const onLoad = () => {
      const d = el.contentDocument;
      // 가로채지 못한 경로로 iframe 이 다른 주소로 갔다면 문서를 다시 넣는다(무한 반복 방지 3회)
      if (d && shouldRestore(d.URL, restores)) { restores += 1; detach(); el.setAttribute('srcdoc', doc); return; }
      measure();
      if (attached !== d) { detach(); attached = d; if (d) { d.addEventListener('click', onDocClick); d.addEventListener('auxclick', onDocClick); } }
      if (d && d.body && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(measure); ro.observe(d.body); }
      if (d && d.fonts && d.fonts.ready) d.fonts.ready.then(measure).catch(() => {});
    };
    el.addEventListener('load', onLoad);
    // srcdoc 가 리스너보다 먼저 로드됐을 수 있다 — 이미 about:srcdoc 이면 바로 잰다
    if (el.contentDocument && el.contentDocument.URL === 'about:srcdoc' && el.contentDocument.readyState === 'complete') onLoad();
    window.addEventListener('resize', measure);
    return () => {
      el.removeEventListener('load', onLoad); window.removeEventListener('resize', measure); if (ro) ro.disconnect();
      detach();
    };
  }, [doc, measure, onDocClick]);

  return (
    <iframe
      ref={frame}
      className="opm-frame"
      title={title}
      sandbox="allow-same-origin"
      srcDoc={doc}
    />
  );
}
