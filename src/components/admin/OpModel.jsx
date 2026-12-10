/**
 * 운영 체계 — PD 가 쓴 단일 HTML 문서를 어드민에서 열람한다.
 * 본문은 Firestore(admin_pages/operating_model)에만 있고 레포에는 없다. 갱신은 CLI(ci/opmodel.mjs, www-76).
 *
 * 렌더: <iframe sandbox="allow-same-origin" srcdoc> — allow-scripts 없음(문서 안 스크립트는 실행되지 않는다).
 * allow-same-origin 은 부모가 contentDocument 높이를 읽기 위해서만 둔다. 스크립트가 없으니 이 조합이 위험해지지 않는다.
 * 높이: 로드 뒤 문서 높이를 읽어 iframe 높이로 — 창 크기·글꼴 로드로 본문이 다시 흐르면 다시 잰다.
 * 목차(#앵커): srcdoc 문서의 기준 주소는 부모 페이지라 href="#x" 가 '/admin#x' 로 풀려 iframe 이 어드민 페이지로
 *   이동해 버린다(문서가 사라짐). 그래서 부모가 iframe 문서의 #링크 클릭을 가로채(기본 동작 취소) 창을 그 위치로 스크롤한다.
 *   iframe 은 문서 높이만큼 늘어나 자체 스크롤이 없으므로 움직일 것은 창이고, 고정 헤더 높이만큼 위를 띄운다.
 *   #가 아닌 링크도 iframe 안에서는 열지 않는다(http/https 만 새 탭, noopener). 그래도 가로채지 못한 경로로
 *   iframe 이 about:srcdoc 를 벗어나면 load 때 알아채 문서를 다시 넣는다(운영 문서가 사라지지 않게).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import './OpModel.css';
import { linkAction, anchorScrollTop, shouldRestore } from '../../data/opmodelNav.mjs';

const fmt = (iso) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 9 * 3600e3);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} KST`;
};

export default function OpModel({ fetchImpl }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const [page, setPage] = useState(null);
  const [err, setErr] = useState('');
  const [empty, setEmpty] = useState(false);
  const frame = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await doFetch('/admin/api/opmodel', { headers: { Authorization: `Bearer ${sessionStorage.getItem('admin_token')}` } });
        const j = await r.json();
        if (!alive) return;
        if (r.status === 404) { setEmpty(true); return; }
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        setPage(j);
      } catch (e) { if (alive) setErr(`운영 체계를 불러오지 못했습니다: ${e.message}`); }
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (!page) return undefined;
    const el = frame.current;
    let ro = null;
    let doc = null;
    let restores = 0;
    const detach = () => { if (doc) { doc.removeEventListener('click', onDocClick); doc.removeEventListener('auxclick', onDocClick); } doc = null; };
    const onLoad = () => {
      const d = el.contentDocument;
      // 가로채지 못한 경로로 iframe 이 다른 주소로 갔다면 문서를 다시 넣는다(무한 반복 방지 3회)
      if (d && shouldRestore(d.URL, restores)) { restores += 1; detach(); el.setAttribute('srcdoc', page.html); return; }
      measure();
      if (doc !== d) { detach(); doc = d; if (d) { d.addEventListener('click', onDocClick); d.addEventListener('auxclick', onDocClick); } }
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
  }, [page, measure, onDocClick]);

  if (err) return <div className="admin-send-status error">{err}</div>;
  if (empty) return <div className="admin-empty">아직 등록된 운영 체계 문서가 없습니다. 운영 세션이 CLI(ci/opmodel.mjs put)로 올립니다.</div>;
  if (!page) return <div className="admin-empty">운영 체계 불러오는 중…</div>;

  return (
    <div className="opm">
      <p className="opm-meta">
        <span>v{page.version}</span>
        <span>{fmt(page.updatedAt)}</span>
        <span className="adm-mono">{page.updatedBy}</span>
      </p>
      <iframe
        ref={frame}
        className="opm-frame"
        title="운영 체계 문서"
        sandbox="allow-same-origin"
        srcDoc={page.html}
      />
    </div>
  );
}
