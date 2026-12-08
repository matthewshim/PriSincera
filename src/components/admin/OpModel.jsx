/**
 * 운영 체계 — PD 가 쓴 단일 HTML 문서를 어드민에서 열람한다.
 * 본문은 Firestore(admin_pages/operating_model)에만 있고 레포에는 없다. 갱신은 CLI(ci/opmodel.mjs, www-76).
 *
 * 렌더: <iframe sandbox="allow-same-origin" srcdoc> — allow-scripts 없음(문서 안 스크립트는 실행되지 않는다).
 * allow-same-origin 은 부모가 contentDocument 높이를 읽기 위해서만 둔다. 스크립트가 없으니 이 조합이 위험해지지 않는다.
 * 높이: 로드 뒤 문서 높이를 읽어 iframe 높이로 — 창 크기·글꼴 로드로 본문이 다시 흐르면 다시 잰다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import './OpModel.css';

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

  useEffect(() => {
    if (!page) return undefined;
    const el = frame.current;
    let ro = null;
    const onLoad = () => {
      measure();
      const d = el.contentDocument;
      if (d && d.body && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(measure); ro.observe(d.body); }
      if (d && d.fonts && d.fonts.ready) d.fonts.ready.then(measure).catch(() => {});
    };
    el.addEventListener('load', onLoad);
    // srcdoc 가 리스너보다 먼저 로드됐을 수 있다 — 이미 about:srcdoc 이면 바로 잰다
    if (el.contentDocument && el.contentDocument.URL === 'about:srcdoc' && el.contentDocument.readyState === 'complete') onLoad();
    window.addEventListener('resize', measure);
    return () => { el.removeEventListener('load', onLoad); window.removeEventListener('resize', measure); if (ro) ro.disconnect(); };
  }, [page, measure]);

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
