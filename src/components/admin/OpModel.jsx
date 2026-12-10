/**
 * 운영 체계 — PD 가 쓴 단일 HTML 문서를 어드민에서 열람한다.
 * 본문은 Firestore(admin_pages/operating_model)에만 있고 레포에는 없다. 갱신은 CLI(ci/opmodel.mjs, www-76).
 * 렌더·높이·링크 가로채기·이탈 복원은 공용 SandboxDoc(보고서 뷰어와 같은 코드)이 맡는다.
 */
import { useEffect, useState } from 'react';
import './OpModel.css';
import SandboxDoc from './SandboxDoc';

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
      <SandboxDoc html={page.html} title="운영 체계 문서" />
    </div>
  );
}
