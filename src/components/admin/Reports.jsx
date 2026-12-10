import { useEffect, useMemo, useState } from 'react';
import './Reports.css';
import { REPORT_DOC_URL_RE, REPORT_ID_RE, todayKST } from '../../data/worklogModel.mjs';
import ReportViewer from './ReportViewer';
import { collectReports, filterReports, recentMonths, REPORT_KIND_LABEL, REPORT_KIND_ORDER, REPORT_MONTHS } from './reportsModel.mjs';

/**
 * 보고서 — 작업 일지 '보고 문서' 칸에 연결된 문서를 최신순으로 모은다 (WL:sB12oSiowiADQHEIOo7j, 시안 v1 오너 승인)
 *
 * 데이터: 기존 GET /admin/api/worklog?month=YYYY-MM 를 최근 REPORT_MONTHS(3)개월 달마다 한 번 부른다. 새 API·저장소 없음.
 *   열람 권한은 메뉴(canViewOpmodel)와 서버(requireAdmin — 작업 일지 GET 과 같음)가 건다.
 * 열기: 내부 보고서(id)는 어드민 안 뷰어(ReportViewer — 공용 SandboxDoc)로 연다. 새 창 없음(WL:iKmUh9WYZZ2IeKlZOvfH, R7).
 *   이관 전 claude.ai 칸만 예전처럼 같은 정규식으로 다시 검사해 맞는 것만 새 창(noopener noreferrer) — 이관 뒤 정리 커밋에서 지운다.
 *   아티팩트 주소 요청 없음. 모든 값은 React 텍스트 노드로만 그린다.
 */
const isReportDoc = (u) => typeof u === 'string' && REPORT_DOC_URL_RE.test(u);
const PRODUCT = { relearn: 'ReLearn', waymark: 'Waymark', sylphio: 'Sylphio', pv: "Planner's View", bl: "Builder's Log", site: '사이트', admin: '어드민', pipeline: '파이프라인' };

function ReportRow({ r, onOpen }) {
  const body = (
    <>
      <span className="rp-kd">{REPORT_KIND_LABEL[r.kind]}</span>
      <span className="rp-main">
        <span className="rp-tt">{r.label}</span>
        <span className="rp-wi">작업: {r.itemTitle} <span className="adm-mono">· {r.itemId.slice(0, 8)}</span></span>
      </span>
      <span className="rp-pr">{PRODUCT[r.product] || r.product}</span>
    </>
  );
  if (REPORT_ID_RE.test(r.reportId)) return <button type="button" className="rp-row is-in" onClick={() => onOpen(r.reportId)}>{body}</button>;
  return isReportDoc(r.url)
    ? <a className="rp-row" href={r.url} target="_blank" rel="noopener noreferrer">{body}</a>
    : <div className="rp-row is-text">{body}<span className="rp-bad">{r.url}</span></div>;
}

export default function Reports({ fetchImpl, initialId }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [product, setProduct] = useState('');
  const [kind, setKind] = useState('');
  const [openId, setOpenId] = useState(initialId || '');

  useEffect(() => {
    let alive = true;
    const get = async (ym) => {
      const r = await doFetch(`/admin/api/worklog?month=${ym}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('admin_token')}` } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      return j;
    };
    (async () => {
      try {
        // 첫 달 응답의 today(KST, 서버 기준)로 범위를 정한다 — 기기 시계가 틀려도 범위가 맞다
        const first = await get(todayKST().slice(0, 7));
        const months = recentMonths(first.today || todayKST());
        const rest = await Promise.all(months.filter((ym) => ym !== first.month).map(get));
        if (alive) setItems([first, ...rest].flatMap((j) => j.items || []));
      } catch (e) { if (alive) setErr(`보고서를 불러오지 못했습니다: ${e.message}`); }
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => collectReports(items), [items]);
  const products = useMemo(() => [...new Set(rows.map((r) => r.product))], [rows]);
  const shown = useMemo(() => filterReports(rows, { q, product, kind }), [rows, q, product, kind]);
  const countOf = (k) => rows.filter((r) => !k || r.kind === k).length;

  if (openId) return <ReportViewer id={openId} onClose={() => setOpenId('')} fetchImpl={fetchImpl} />;
  if (!items) return <div className="admin-empty">{err || '보고서 불러오는 중…'}</div>;

  let last = '';
  return (
    <div className="rp">
      <p className="rp-sub">작업 일지 '보고 문서' 칸에 연결된 문서를 최신순으로 모읍니다(최근 {REPORT_MONTHS}개월). 누르면 이 화면 안에서 열립니다.</p>
      <div className="rp-bar">
        <input type="search" className="rp-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="보고서·작업 이름 검색" aria-label="검색" maxLength={100} />
        <select className="rp-sel" value={product} onChange={(e) => setProduct(e.target.value)} aria-label="제품">
          <option value="">전체 제품</option>
          {products.map((p) => <option key={p} value={p}>{PRODUCT[p] || p}</option>)}
        </select>
        <span className="rp-cnt">{shown.length}건</span>
      </div>
      <div className="rp-chips" role="group" aria-label="종류">
        {[['', '전체'], ...REPORT_KIND_ORDER.map((k) => [k, REPORT_KIND_LABEL[k]])].map(([k, l]) => (
          <button key={k || 'all'} type="button" className={`rp-chip${kind === k ? ' is-on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
            {l}<small>{countOf(k)}</small>
          </button>
        ))}
      </div>
      {shown.length === 0
        ? <p className="admin-empty">조건에 맞는 보고서가 없습니다.</p>
        : (
          <div className="rp-list">
            {shown.map((r) => {
              const head = r.date !== last ? <div className="rp-day">{r.date}</div> : null;
              last = r.date;
              return <div key={r.key}>{head}<ReportRow r={r} onOpen={setOpenId} /></div>;
            })}
          </div>
        )}
    </div>
  );
}
