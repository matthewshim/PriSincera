import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './Reports.css';
import ReportViewer, { StatusMark, LoadError } from './ReportViewer';
import {
  CATEGORIES, CATEGORY_LABEL, STATUS_LABEL, categoryLabel, kindLabel, latestOf, countByCategory, listView, dayText, dueText, createLatest,
} from './reportsModel.mjs';

/**
 * 보고서 — 문서마다 한 줄. 승인할 것을 맨 위에 모으고, 옛 판은 문서 안에서 고른다 (WL:rZZU8Ofq0NLrsMBfYUrV, 확정 시안 a0c3defc)
 *
 * 데이터: GET /admin/api/reports (묶음 목록 — 본문 없음). 검색·분류·상태는 화면 안에서만 거른다.
 * 불러오지 못했을 때는 '승인할 것이 없습니다'를 절대 함께 보이지 않는다 — 없는 것과 모르는 것은 다르다.
 * 승인은 대화로 한다. 이 화면에는 쓰는 단추가 없다.
 */
const LISTS = [['', '전체'], ['approved', '승인한 것'], ['ref', '참고할 것']];

function Row({ g, onOpen }) {
  const n = g.versions.length;
  return (
    <button type="button" className="rp-row" onClick={() => onOpen(latestOf(g).id)}>
      <span className="rp-main">
        <span className="rp-tt">{g.title}</span>
        <span className="rp-ct">{categoryLabel(g.category)} · {kindLabel(g.kind)}</span>
      </span>
      <span className="rp-vn">{n > 1 ? `판 ${n}개` : ''}</span>
      <span className="rp-st"><StatusMark status={g.status} />{STATUS_LABEL[g.status] || ''}</span>
      <span className={`rp-dy${g.status === 'pending' ? ' is-due' : ''}`}>{g.status === 'pending' ? dueText(g.due) : dayText(latestOf(g).createdAt)}</span>
    </button>
  );
}

export default function Reports({ fetchImpl, initialId }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState(initialId || '');
  const latest = useRef(null);
  if (!latest.current) latest.current = createLatest();
  const listTop = useRef(0);

  const load = useCallback(async () => {
    const req = latest.current.start();
    setData(null); setFailed(false);
    try {
      const r = await doFetch('/admin/api/reports', { headers: { Authorization: `Bearer ${sessionStorage.getItem('admin_token')}` }, signal: req.signal });
      const j = await r.json();
      if (!req.isCurrent()) return;
      if (!r.ok || !Array.isArray(j.groups)) setFailed(true); else setData(j);
    } catch { if (req.isCurrent()) setFailed(true); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); return () => latest.current.cancel(); }, [load]);

  const open = (id) => { listTop.current = window.scrollY; setOpenId(id); window.scrollTo(0, 0); };
  // 목록으로 돌아오면 보던 자리로
  useEffect(() => { if (!openId && listTop.current) window.scrollTo(0, listTop.current); }, [openId]);

  const groups = data ? data.groups : null;
  const counts = useMemo(() => (groups ? countByCategory(groups) : null), [groups]);
  const v = useMemo(() => (groups ? listView(groups, { q, category, status, all }) : null), [groups, q, category, status, all]);

  if (openId) return <ReportViewer id={openId} onClose={() => setOpenId('')} fetchImpl={fetchImpl} />;

  return (
    <div className="rp">
      <input type="search" className="rp-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="보고서 이름 검색" aria-label="보고서 이름 검색" maxLength={100} />
      <div className="rp-chips" role="group" aria-label="분류">
        {['', ...CATEGORIES].map((c) => (
          <button key={c || 'all'} type="button" className={`rp-chip${category === c ? ' is-on' : ''}`} aria-pressed={category === c} onClick={() => setCategory(c)}>
            {c ? CATEGORY_LABEL[c] : '전체'}{counts && <small>{counts[c]}</small>}
          </button>
        ))}
      </div>
      {failed ? <LoadError text="보고서 목록을 불러오지 못했습니다." onRetry={load} />
        : !v ? <p className="rp-note" role="status">보고서를 불러오는 중입니다.</p>
          : (
            <>
              <section aria-label="승인할 것">
                <div className="rp-hd">
                  <h2>승인할 것</h2><span className="rp-n">{v.pending.length}</span>
                  {v.pending.length > 0 && <span className="rp-hint">기한이 가까운 것부터</span>}
                </div>
                <div className="rp-list">
                  {v.pendingEmpty ? <p className="rp-none">{v.pendingEmpty}</p> : v.pending.map((g) => <Row key={g.id} g={g} onOpen={open} />)}
                </div>
              </section>
              <section aria-label="그 밖의 보고서">
                <div className="rp-hd">
                  <h2>그 밖의 보고서</h2>
                  <span className="rp-seg" role="group" aria-label="상태">
                    {LISTS.map(([s, l]) => <button key={s || 'all'} type="button" className={status === s ? 'is-on' : ''} aria-pressed={status === s} onClick={() => setStatus(s)}>{l}</button>)}
                  </span>
                </div>
                <div className="rp-list">
                  {v.restEmpty ? <p className="rp-none">{v.restEmpty}</p> : v.rest.map((g) => <Row key={g.id} g={g} onOpen={open} />)}
                </div>
                {v.more > 0 && <button type="button" className="rp-more" onClick={() => setAll(true)}>{v.more}건 더 보기</button>}
              </section>
              {data.truncated && <p className="rp-note">최근 500개 문서만 보입니다.</p>}
            </>
          )}
    </div>
  );
}
