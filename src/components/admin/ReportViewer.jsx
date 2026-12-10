import { useEffect, useState } from 'react';
import SandboxDoc from './SandboxDoc';
import './Reports.css';
import { REPORT_ID_RE } from '../../data/worklogModel.mjs';
import { REPORT_KIND_LABEL } from './reportsModel.mjs';

/**
 * 내부 보고서 뷰어 — 어드민 안에서 연다(새 창 없음). (WL:iKmUh9WYZZ2IeKlZOvfH, 관문 A R6·R7)
 * 데이터: GET /admin/api/reports/<id> (단건, no-store, 서버가 canViewOpmodel 검사). id 는 형식을 다시 본 뒤에만 요청한다.
 * 렌더: 운영 체계와 같은 공용 SandboxDoc(sandbox="allow-same-origin" srcdoc, 스크립트 없음).
 */
export default function ReportViewer({ id, onClose, fetchImpl }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState('');
  const ok = typeof id === 'string' && REPORT_ID_RE.test(id);

  useEffect(() => {
    if (!ok) return undefined;
    let alive = true;
    setDoc(null); setErr('');
    (async () => {
      try {
        const r = await doFetch(`/admin/api/reports/${id}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('admin_token')}` } });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        if (alive) setDoc(j);
      } catch (e) { if (alive) setErr(`보고서를 불러오지 못했습니다: ${e.message}`); }
    })();
    return () => { alive = false; };
  }, [id, ok]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="rp-view">
      <div className="rp-view-bar">
        <button type="button" className="rp-back" onClick={onClose}>← 목록으로</button>
        {doc && <span className="rp-view-meta"><span className="rp-kd">{REPORT_KIND_LABEL[doc.kind] || REPORT_KIND_LABEL.other}</span><span className="rp-tt">{doc.title}</span><span className="adm-mono">{String(doc.createdAt || '').slice(0, 10)}</span></span>}
      </div>
      {!ok ? <p className="admin-empty">보고서 id 형식이 아닙니다.</p>
        : err ? <div className="admin-send-status error">{err}</div>
          : !doc ? <div className="admin-empty">보고서 불러오는 중…</div>
            : <SandboxDoc html={doc.html} title={`보고서 — ${doc.title}`} />}
    </div>
  );
}
