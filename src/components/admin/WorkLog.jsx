import { useEffect, useMemo, useState, useCallback } from 'react';
import './WorkLog.css';

/**
 * 작업 일지 — 월간 캘린더 + 일자 패널 (시안 v2, 오너 승인 2026-12-07)
 *
 * 데이터: GET /admin/api/worklog?month=YYYY-MM (어드민 전용 Firestore — worklog-api.mjs)
 * 등록·상태 갱신은 MVP 에서 CLI(ci/worklog.mjs)로 한다. 이 화면은 보기 + 오너 QA 버튼.
 *
 * 표시 분류(날짜 칸 배지·점 색)는 저장 상태를 넷으로 묶는다 — 색마다 뜻 하나:
 *   예정(테두리) planned·in_progress·on_hold / 완료(초록) deployed·owner_confirmed
 *   QA 대기(주황) qc_passed + 오너 미확인 / 이슈(빨강) 오너 이슈·rolled_back
 */
const CAT_LABEL = { plan: '예정', done: '완료', qa: 'QA 대기', bad: '이슈' };
const FILTERS = [
  ['all', '전체'], ['plan', '예정'], ['done', '완료'], ['qa', '육안 QA 대기'], ['bad', '이슈·롤백'],
];
const KIND = { bug: '버그', feature: '기능', content: '글', deps: '의존성', security: '보안', ops: '운영' };
const PRODUCT = { relearn: 'ReLearn', waymark: 'Waymark', sylphio: 'Sylphio', pv: "Planner's View", bl: "Builder's Log", site: '사이트', admin: '어드민', pipeline: '파이프라인' };
// 항목 상태 표시 — 시안 v2 문구(완료·육안 QA 대기·예정·이슈)를 따르고, 시안에 없던 진행·보류·롤백만 제 이름을 쓴다.
// 배포와 오너 확인의 차이는 펼친 상세의 단계 흐름이 보여 준다.
const STATUS = { planned: '예정', in_progress: '진행', deployed: '완료', qc_passed: '육안 QA 대기', owner_confirmed: '완료', on_hold: '보류', rolled_back: '롤백' };
const STEPS = [['planned', '예정 등록'], ['in_progress', '진행'], ['deployed', '배포 · 리비전'], ['qc_passed', 'QC 통과'], ['owner_confirmed', '오너 확인']];
const WD = ['일', '월', '화', '수', '목', '금', '토'];

export function categoryOf(x) {
  if (x.status === 'rolled_back' || (x.ownerQa && x.ownerQa.state === 'issue')) return 'bad';
  if (x.status === 'qc_passed') return 'qa';
  if (x.status === 'deployed' || x.status === 'owner_confirmed') return 'done';
  return 'plan';
}

const pad = (n) => String(n).padStart(2, '0');
const ymOf = (d) => d.slice(0, 7);
const shiftMonth = (ym, k) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + k, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};
/** 일요일 시작 격자(5~6주) */
function gridOf(ym) {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const start = new Date(first); start.setUTCDate(1 - first.getUTCDay());
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const weeks = Math.ceil((first.getUTCDay() + last) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(start); d.setUTCDate(start.getUTCDate() + i);
    return { key: d.toISOString().slice(0, 10), day: d.getUTCDate(), dow: d.getUTCDay(), inMonth: d.getUTCMonth() === m - 1 };
  });
}
const labelOf = (key) => { const d = new Date(`${key}T00:00:00Z`); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} (${WD[d.getUTCDay()]})`; };
const countOf = (list) => list.reduce((c, x) => { c[categoryOf(x)]++; return c; }, { plan: 0, done: 0, qa: 0, bad: 0 });

function Badges({ c }) {
  return ['done', 'plan', 'qa', 'bad'].filter((k) => c[k]).map((k) => (
    <span key={k} className={`wl-badge is-${k}`}>{CAT_LABEL[k]} {c[k]}</span>
  ));
}

function Item({ x, open, onToggle, canQa, onQa, busy }) {
  const cat = categoryOf(x);
  // 건너뛴 단계(예: 진행 없이 바로 배포)도 지나온 것으로 칠한다 — 현재 단계까지 완료.
  // 보류·롤백은 단계 밖이라 이력에서 가장 멀리 간 단계를 쓴다(롤백 후 재예정이면 현재 단계가 기준).
  const idx = (k) => STEPS.findIndex(([s]) => s === k);
  const far = idx(x.status) >= 0 ? idx(x.status) : Math.max(0, ...(x.history || []).map((h) => idx(h.to)));
  const reached = new Set(STEPS.slice(0, far + 1).map(([k]) => k));
  const nowStep = x.status === 'qc_passed' ? 'owner_confirmed' : null;
  const ref = (x.links && (x.links.mergeSha || x.links.branch)) || '';
  const qaOn = x.status === 'qc_passed' && canQa;
  const hint = x.status === 'owner_confirmed' ? '오너 확인 완료'
    : x.ownerQa && x.ownerQa.state === 'issue' ? `오너 이슈${x.ownerQa.note ? ` — ${x.ownerQa.note}` : ''}`
      : x.status === 'qc_passed' ? (canQa ? 'QC 검증을 통과했습니다. 화면을 열어 보고 눌러 주세요.' : '오너만 누를 수 있습니다.')
        : '배포 후 QC 검증이 끝나면 버튼이 켜집니다.';
  return (
    <div className={`wl-item${open ? ' is-open' : ''}`}>
      <button type="button" className="wl-item-head" onClick={onToggle} aria-expanded={open}>
        <span className="wl-r1">
          <span className={`wl-grade is-${x.grade.toLowerCase()}`}>{x.grade}</span>
          <span className={`wl-kind is-${x.kind}`}>{KIND[x.kind] || x.kind}</span>
          <span className="wl-prod">{PRODUCT[x.product] || x.product}</span>
          <span className={`wl-st is-${cat}`}><i aria-hidden="true" />{cat === 'bad' && x.status !== 'rolled_back' ? '이슈' : (STATUS[x.status] || x.status)}</span>
        </span>
        <span className="wl-t">{x.title}</span>
        <span className="wl-s">{x.slot ? `${x.slot} · ` : ''}{x.owner}{ref ? <> · <span className="adm-mono">{ref}</span></> : null}</span>
      </button>
      {open && (
        <div className="wl-det">
          <dl className="wl-kv">
            <dt>담당</dt><dd>{x.owner}</dd>
            <dt>근거</dt><dd className="adm-mono">{ref || '—'}</dd>
            <dt>리비전</dt><dd className="adm-mono">{(x.links && x.links.revision) || '—'}</dd>
            <dt>확인 화면</dt>
            <dd>{(x.screens || []).length ? x.screens.map((s) => (
              <a key={s.url} className="wl-link" href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a>
            )) : '—'}</dd>
          </dl>
          <ol className="wl-flow">
            {STEPS.map(([k, label]) => (
              <li key={k} className={reached.has(k) ? 'is-done' : nowStep === k ? 'is-now' : ''}>{label}</li>
            ))}
            {x.status === 'on_hold' && <li className="is-now">보류</li>}
            {x.status === 'rolled_back' && <li className="is-bad">롤백</li>}
          </ol>
          <div className="wl-qa">
            <button type="button" className={`wl-qa-ok${x.status === 'owner_confirmed' ? ' is-on' : ''}`} disabled={!qaOn || busy} onClick={() => onQa(x, 'pass')}>통과</button>
            <button type="button" className="wl-qa-ng" disabled={!qaOn || busy} onClick={() => onQa(x, 'issue')}>이슈</button>
          </div>
          <p className="wl-hint">{hint}</p>
        </div>
      )}
    </div>
  );
}

export default function WorkLog({ isSuperAdmin = false, fetchImpl }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const [data, setData] = useState(null);
  const [month, setMonth] = useState(null);
  const [sel, setSel] = useState(null);
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const token = () => sessionStorage.getItem('admin_token');

  const load = useCallback(async (ym) => {
    setErr('');
    try {
      const q = ym ? `?month=${ym}` : `?month=${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7)}`;
      const r = await doFetch(`/admin/api/worklog${q}`, { headers: { Authorization: `Bearer ${token()}` } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setData(j);
      setMonth(j.month);
      setSel((s) => (s && ymOf(s) === j.month ? s : (ymOf(j.today) === j.month ? j.today : `${j.month}-01`)));
    } catch (e) { setErr(`작업 일지를 불러오지 못했습니다: ${e.message}`); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(null); }, [load]);

  const byDate = useMemo(() => {
    const m = {};
    for (const x of (data && data.items) || []) (m[x.date] ||= []).push(x);
    return m;
  }, [data]);

  const onQa = async (x, state) => {
    let note = '';
    if (state === 'issue') {
      note = window.prompt('어떤 문제가 있나요? (PD 에게 전달됩니다)', '') ?? null;
      if (note === null) return;
    }
    setBusy(true);
    try {
      const r = await doFetch(`/admin/api/worklog/${encodeURIComponent(x.id)}/owner-qa`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ state, note }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      await load(month);
    } catch (e) { setErr(`처리하지 못했습니다: ${e.message}`); }
    finally { setBusy(false); }
  };

  if (!data) return <div className="admin-empty">{err || '작업 일지 불러오는 중…'}</div>;

  const cells = gridOf(month);
  const pass = (x) => filter === 'all' || categoryOf(x) === filter;
  const dayList = (byDate[sel] || []).filter(pass);
  const qaCount = (data.qaPending || []).filter((x) => categoryOf(x) === 'qa').length;

  return (
    <div className="wl">
      {err && <div className="admin-send-status error">{err}</div>}
      <div className="wl-top">
        <div className="wl-mnav">
          <button type="button" className="wl-ib" aria-label="이전 달" onClick={() => load(shiftMonth(month, -1))}>‹</button>
          <h3 className="wl-month">{Number(month.slice(0, 4))}년 {Number(month.slice(5))}월</h3>
          <button type="button" className="wl-ib" aria-label="다음 달" onClick={() => load(shiftMonth(month, 1))}>›</button>
          <button type="button" className="wl-today" onClick={() => { setSel(data.today); if (ymOf(data.today) !== month) load(ymOf(data.today)); }}>오늘</button>
        </div>
        <div className="wl-filters" role="group" aria-label="보기">
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" className={`wl-f${filter === k ? ' is-on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {k !== 'all' && <i className={`is-${k}`} aria-hidden="true" />}{label}{k === 'qa' && qaCount ? ` ${qaCount}` : ''}
            </button>
          ))}
        </div>
      </div>

      <div className="wl-split">
        <div className="wl-cal" role="grid" aria-label={`${month} 달력`}>
          {WD.map((w, i) => <div key={w} className={`wl-dow${i === 0 ? ' is-sun' : i === 6 ? ' is-sat' : ''}`}>{w}</div>)}
          {cells.map((c) => {
            const all = byDate[c.key] || [];
            const list = all.filter(pass);
            const cnt = countOf(all);
            const dim = filter !== 'all' && !list.length;
            return (
              <button key={c.key} type="button" role="gridcell"
                className={`wl-cell${c.inMonth ? '' : ' is-out'}${c.key === sel ? ' is-sel' : ''}${c.key === data.today ? ' is-now' : ''}${dim ? ' is-dim' : ''}`}
                aria-selected={c.key === sel} aria-label={`${labelOf(c.key)} ${all.length}건`}
                onClick={() => { setSel(c.key); setOpen(null); }}>
                <span className="wl-dn"><b>{c.day}</b></span>
                <span className="wl-cnt">{!dim && <Badges c={cnt} />}</span>
                {!dim && list.slice(0, 2).map((x) => <span key={x.id} className={`wl-ti is-${categoryOf(x)}`}>{x.title}</span>)}
                {!dim && list.length > 2 && <span className="wl-more">+ {list.length - 2}건 더</span>}
                <span className="wl-dots" aria-hidden="true">
                  {['done', 'plan', 'qa', 'bad'].filter((k) => cnt[k]).map((k) => <i key={k} className={`is-${k}`} />)}
                </span>
              </button>
            );
          })}
        </div>

        <section className="wl-panel" aria-label="선택한 날짜의 작업">
          <div className="wl-ph">
            <h3>{labelOf(sel)}</h3>
            <span>{sel === data.today ? '오늘' : sel === data.tomorrow ? '내일' : ''}</span>
          </div>
          <div className="wl-sum"><Badges c={countOf(byDate[sel] || [])} /></div>
          <div className="wl-items">
            {dayList.length ? dayList.map((x) => (
              <Item key={x.id} x={x} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)}
                canQa={isSuperAdmin} onQa={onQa} busy={busy} />
            )) : <div className="wl-empty">이 날짜에 기록된 작업이 없습니다.</div>}
          </div>
        </section>
      </div>
    </div>
  );
}
