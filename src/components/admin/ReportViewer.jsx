import { useCallback, useEffect, useRef, useState } from 'react';
import SandboxDoc from './SandboxDoc';
import './Reports.css';
import { REPORT_ID_RE } from '../../data/worklogModel.mjs';
import { STATUS_LABEL, categoryLabel, kindLabel, latestOf, statusParts, timeText, createLatest, loadReport } from './reportsModel.mjs';

/**
 * 보고서 문서 화면 — 어드민 안에서 연다(새 창 없음). 보고서 메뉴와 작업 일지가 같이 쓴다.
 * (WL:iKmUh9WYZZ2IeKlZOvfH 관문 A R6·R7 / WL:rZZU8Ofq0NLrsMBfYUrV 확정 시안 a0c3defc)
 * 데이터: GET /admin/api/reports/<id> (판 하나, no-store, 서버가 canViewOpmodel 검사). id 는 형식을 다시 본 뒤에만 요청한다.
 * 판을 바꾸면 앞 본문을 바로 지운다. 바뀐 것·옛 판 띠·본문은 모두 방금 온 응답 하나에서 꺼내고, 늦게 온 앞 답은 버린다.
 * 렌더: 운영 체계와 같은 공용 SandboxDoc(sandbox="allow-same-origin" srcdoc, 스크립트 없음).
 */
export function StatusMark({ status }) {
  // 모양(• ✓)은 Reports.css 가 그린다 — 글자가 아니라 장식이고, 옆에 늘 상태 글자가 있다
  if (status === 'pending') return <i className="rp-mk is-wait" aria-hidden="true" />;
  if (status === 'approved') return <i className="rp-mk is-ok" aria-hidden="true" />;
  return null;
}

export function LoadError({ text, onRetry }) {
  return (
    <div className="rp-msg" role="alert">
      <span><i className="rp-mk is-err" aria-hidden="true">!</i>{text}</span>
      <button type="button" className="rp-btn" onClick={onRetry}>다시 시도</button>
    </div>
  );
}

export default function ReportViewer({ id, onClose, fetchImpl }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const [cur, setCur] = useState(id);               // 고른 판
  const [res, setRes] = useState(null);             // 그 판의 결과. null = 불러오는 중
  const [group, setGroup] = useState(null);         // 제목과 판 단추 — 본문을 불러오는 동안에도 누를 수 있게 남긴다
  const latest = useRef(null);
  if (!latest.current) latest.current = createLatest();

  const open = useCallback(async (next) => {
    const req = latest.current.start();
    setCur(next); setRes(null);
    if (typeof next !== 'string' || !REPORT_ID_RE.test(next)) { setGroup(null); setRes({ state: 'bad' }); return; }
    const r = await loadReport(doFetch, next, req, { Authorization: `Bearer ${sessionStorage.getItem('admin_token')}` });
    if (!r) return;
    if (r.state === 'ready') setGroup(r.doc.group);
    if (r.state === 'removed') setGroup(null);
    setRes(r);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { open(id); return () => latest.current.cancel(); }, [id, open]);

  const picked = group && group.versions.find((v) => v.id === cur);
  const name = picked && group.versions.length > 1 ? `${picked.ver}판을` : '보고서를';
  const doc = res && res.state === 'ready' ? res.doc : null;
  const many = !!group && group.versions.length > 1;
  const newest = group && latestOf(group);

  return (
    <div className="rp-view">
      <div className="rp-view-bar">
        <button type="button" className="rp-btn rp-back" onClick={onClose}>목록으로</button>
        {group && (
          <div className="rp-view-tt">
            <h2>{group.title}</h2>
            <p>
              {categoryLabel(group.category)} · {kindLabel(group.kind)}
              {STATUS_LABEL[group.status] && <> · <StatusMark status={group.status} />{STATUS_LABEL[group.status]}</>}
              {statusParts(group).map((t) => ` · ${t}`)}
            </p>
          </div>
        )}
      </div>
      {many && (
        <div className="rp-vers" role="group" aria-label="판 고르기">
          {[...group.versions].reverse().map((v) => (
            <button key={v.id} type="button" className={`rp-ver${v.id === cur ? ' is-on' : ''}`} aria-pressed={v.id === cur} onClick={() => { if (v.id !== cur) open(v.id); }}>
              <b>{v.ver}판</b><small>{v.id === newest.id ? '최신 · ' : ''}<span className="rp-nw">{timeText(v.createdAt)}</span></small>
            </button>
          ))}
        </div>
      )}
      {doc && many && <p className="rp-change"><b>이 판에서 바뀐 것</b> {doc.note || '적어 둔 내용이 없습니다.'}</p>}
      {doc && many && doc.id !== newest.id && (
        <div className="rp-old" role="status">
          <span><i className="rp-mk is-warn" aria-hidden="true">!</i><b>옛 판을 보고 있습니다.</b> {doc.ver}판이며, 최신은 {newest.ver}판입니다.</span>
          <button type="button" onClick={() => open(newest.id)}>최신 판 보기</button>
        </div>
      )}
      {!res ? <p className="rp-note" role="status">{name} 불러오는 중입니다.</p>
        : res.state === 'bad' ? <p className="rp-note">보고서 id 형식이 아닙니다.</p>
          : res.state === 'removed' ? (
            <div className="rp-msg" role="status">
              <span>볼 수 없는 판입니다.</span>
              {REPORT_ID_RE.test(res.latestId)
                ? <button type="button" className="rp-btn" onClick={() => open(res.latestId)}>최신 판 보기</button>
                : <button type="button" className="rp-btn" onClick={onClose}>목록으로</button>}
            </div>
          )
            : res.state === 'error' ? <LoadError text={`${name} 불러오지 못했습니다.`} onRetry={() => open(cur)} />
              : <SandboxDoc key={doc.id} html={doc.html} title={`보고서 — ${group.title}`} />}
    </div>
  );
}
