import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import './WorkLog.css';
import { REPORT_DOC_URL_RE, REPORT_ID_RE, todayKST, isOverdue } from '../../data/worklogModel.mjs';
import ReportViewer from './ReportViewer';

/* 보고 문서 — 내부 보고서(id)는 어드민 안 뷰어(ReportViewer — 공용 SandboxDoc)로 연다(WL:iKmUh9WYZZ2IeKlZOvfH, R7).
   이관 전 claude.ai 칸은 저장 때 검증했어도 같은 정규식으로 다시 보고 새 탭으로만 — 맞지 않으면 텍스트만. 이관 뒤 정리 커밋에서 지운다. */
const isReportDoc = (u) => typeof u === 'string' && REPORT_DOC_URL_RE.test(u);

/**
 * 작업 일지 — 주간(기본)·월간 달력 + 아래 전체 폭 목록 (시안 v1 개편, 오너 승인 2026-12-09 "인증 완료. 시안대로 진행.")
 *
 * 데이터: GET /admin/api/worklog?month=YYYY-MM (어드민 전용 Firestore — worklog-api.mjs)
 *   - 주가 두 달에 걸치면(예: 12/28~1/3) 두 달을 모두 불러와 합친다. ‹ › · 오늘 · 보기 전환 때 보이는 달을 다시 받고,
 *     받는 동안은 이전에 받은 내용을 그대로 보여 준다(깜빡임 없음).
 *   - qaPending 은 서버가 월과 무관하게 전부 준다 → 「육안 QA 대기」 필터는 날짜와 상관없이 이것을 날짜별로 묶는다.
 * 등록·상태 갱신은 CLI(ci/worklog.mjs)로 한다. 이 화면은 보기 + 오너 QA 버튼.
 *
 * 표시 분류(날짜 칸 배지·점 색)는 저장 상태를 넷으로 묶는다 — 색마다 뜻 하나:
 *   예정(테두리) planned·in_progress·on_hold / 완료(초록) deployed·owner_confirmed
 *   QA 대기(주황) qc_passed + 오너 미확인 / 이슈(빨강) 오너 이슈·rolled_back
 * 지난 날짜 미완료: 날짜가 오늘(KST, 서버 today)보다 앞인데 예정·진행인 항목 — 화면에서 계산만 하고(isOverdue)
 *   새 색 없이 글자 표시(「지난 날짜」)로 보인다. 날짜 칸에는 「지남 N」, 목록 행에는 상태 옆에 붙는다.
 * 날짜 변경 이력: history 의 field:'date' 줄을 상세에 텍스트로만 보인다.
 */
const CAT_LABEL = { plan: '예정', done: '완료', qa: 'QA 대기', bad: '이슈' };
const FILTERS = [
  ['all', '전체'], ['plan', '예정'], ['done', '완료'], ['qa', '육안 QA 대기'], ['bad', '이슈·롤백'],
];
const KIND = { bug: '버그', feature: '기능', content: '글', deps: '의존성', security: '보안', ops: '운영' };
const PRODUCT = { relearn: 'ReLearn', waymark: 'Waymark', sylphio: 'Sylphio', pv: "Planner's View", bl: "Builder's Log", site: '사이트', admin: '어드민', pipeline: '파이프라인' };
// 항목 상태 표시 — 시안 문구(완료·육안 QA 대기·예정·이슈)를 따르고, 시안에 없던 진행·보류·롤백만 제 이름을 쓴다.
// 배포와 오너 확인의 차이는 펼친 상세의 단계 흐름이 보여 준다.
const STATUS = { planned: '예정', in_progress: '진행', deployed: '완료', qc_passed: '육안 QA 대기', owner_confirmed: '완료', on_hold: '보류', rolled_back: '롤백' };
const STEPS = [['planned', '예정 등록'], ['in_progress', '진행'], ['deployed', '배포 · 리비전'], ['qc_passed', 'QC 통과'], ['owner_confirmed', '오너 확인']];
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const VIEW_KEY = 'admin_wl_view';

export function categoryOf(x) {
  if (x.status === 'rolled_back' || (x.ownerQa && x.ownerQa.state === 'issue')) return 'bad';
  if (x.status === 'qc_passed') return 'qa';
  if (x.status === 'deployed' || x.status === 'owner_confirmed') return 'done';
  return 'plan';
}

const pad = (n) => String(n).padStart(2, '0');
const ymOf = (d) => d.slice(0, 7);
const toDate = (key) => new Date(`${key}T00:00:00Z`);
const keyOf = (d) => d.toISOString().slice(0, 10);
const addDays = (key, n) => { const d = toDate(key); d.setUTCDate(d.getUTCDate() + n); return keyOf(d); };
const weekStart = (key) => addDays(key, -toDate(key).getUTCDay());
const shiftMonth = (ym, k) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + k, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};

/** 보기에 필요한 달 — 주간은 주의 첫날·끝날이 속한 달(1~2개), 월간은 그 달 */
export function monthsFor(view, anchor) {
  if (view === 'month') return [ymOf(anchor)];
  const s = weekStart(anchor);
  return [...new Set([ymOf(s), ymOf(addDays(s, 6))])];
}

/** 달력 칸 — 주간 7칸, 월간은 일요일 시작 격자(5~6주) */
export function cellsFor(view, anchor) {
  if (view === 'week') {
    const s = weekStart(anchor);
    return Array.from({ length: 7 }, (_, i) => { const k = addDays(s, i); return { key: k, day: toDate(k).getUTCDate(), inMonth: true }; });
  }
  const ym = ymOf(anchor);
  const [y, m] = ym.split('-').map(Number);
  const first = `${ym}-01`;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const weeks = Math.ceil((toDate(first).getUTCDay() + last) / 7);
  const s = weekStart(first);
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const k = addDays(s, i);
    return { key: k, day: toDate(k).getUTCDate(), inMonth: ymOf(k) === ym };
  });
}

function titleOf(view, anchor) {
  if (view === 'month') return `${Number(anchor.slice(0, 4))}년 ${Number(anchor.slice(5, 7))}월`;
  const a = toDate(weekStart(anchor)); const b = toDate(addDays(weekStart(anchor), 6));
  const y = a.getUTCFullYear() !== b.getUTCFullYear() ? `${b.getUTCFullYear()}년 ` : '';
  const m = a.getUTCMonth() !== b.getUTCMonth() ? `${b.getUTCMonth() + 1}월 ` : '';
  return `${a.getUTCFullYear()}년 ${a.getUTCMonth() + 1}월 ${a.getUTCDate()}일 – ${y}${m}${b.getUTCDate()}일`;
}
const labelOf = (key) => { const d = toDate(key); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${WD[d.getUTCDay()]})`; };
const countOf = (list) => list.reduce((c, x) => { c[categoryOf(x)]++; return c; }, { plan: 0, done: 0, qa: 0, bad: 0 });

function Badges({ c }) {
  return ['done', 'qa', 'plan', 'bad'].filter((k) => c[k]).map((k) => (
    <span key={k} className={`wl-badge is-${k}`}>{CAT_LABEL[k]} {c[k]}</span>
  ));
}

function Row({ x, open, onToggle, canQa, onQa, busy, today, onOpenReport }) {
  const cat = categoryOf(x);
  const over = isOverdue(x, today);
  const moves = (x.history || []).filter((h) => h && h.field === 'date');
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
    <div className={`wl-row${open ? ' is-open' : ''}`}>
      <button type="button" className="wl-rh" onClick={onToggle} aria-expanded={open}>
        <span className={`wl-st is-${cat}`}><i aria-hidden="true" />{cat === 'bad' && x.status !== 'rolled_back' ? '이슈' : (STATUS[x.status] || x.status)}{over && <em className="wl-over">지난 날짜</em>}</span>
        <span className={`wl-grade is-${x.grade.toLowerCase()}`}>{x.grade}</span>
        <span className="wl-t">{x.title}<small>{KIND[x.kind] || x.kind} · {PRODUCT[x.product] || x.product}{(x.reportDocs || []).length > 0 && <em className="wl-docs">보고서 {x.reportDocs.length}</em>}</small></span>
        <span className="wl-ow">{x.owner}</span>
        <span className="wl-tm">{x.slot || '—'}</span>
        <span className="wl-chev" aria-hidden="true">›</span>
      </button>
      {open && (
        <div className="wl-det">
          <dl className="wl-kv">
            <dt>담당</dt><dd>{x.owner}</dd>
            {moves.length > 0 && <><dt>날짜 변경</dt><dd>{moves.map((h, i) => (
              <span key={i} className="wl-move">{String(h.prev || '-')}에서 {String(h.next || '')}로</span>
            ))}</dd></>}
            <dt>근거</dt><dd className="adm-mono">{ref || '—'}</dd>
            <dt>리비전</dt><dd className="adm-mono">{(x.links && x.links.revision) || '—'}</dd>
            <dt>확인 화면</dt>
            <dd>{(x.screens || []).length ? x.screens.map((s) => (
              <a key={s.url} className="wl-link" href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a>
            )) : '—'}</dd>
            <dt>보고 문서</dt>
            <dd>{(x.reportDocs || []).length ? x.reportDocs.map((d, i) => (d && REPORT_ID_RE.test(String(d.id || ''))
              ? <button key={d.id} type="button" className="wl-link wl-link-btn" onClick={() => onOpenReport(d.id)}>{d.label}</button>
              : isReportDoc(d && d.url)
              ? <a key={d.url} className="wl-link" href={d.url} target="_blank" rel="noopener noreferrer">{d.label}</a>
              : <span key={i} className="wl-link-text">{String((d && d.label) || '')} {String((d && d.url) || '')}</span>
            )) : '—'}</dd>
          </dl>
          <div>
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
        </div>
      )}
    </div>
  );
}

const readView = () => { try { return localStorage.getItem(VIEW_KEY) === 'month' ? 'month' : 'week'; } catch { return 'week'; } };

export default function WorkLog({ isSuperAdmin = false, fetchImpl }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const [view, setView] = useState(readView);
  const [anchor, setAnchor] = useState(todayKST);
  const [sel, setSel] = useState(todayKST);
  const [byMonth, setByMonth] = useState({});      // 'YYYY-MM' → items
  const [meta, setMeta] = useState(null);          // { today, tomorrow, qaPending }
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewId, setViewId] = useState('');      // 내부 보고서 뷰어(어드민 안) — 닫으면 목록·펼친 줄 그대로
  const [tick, setTick] = useState(0);             // ‹ › · 오늘 · 보기 전환마다 올려 보이는 달을 다시 받는다
  const first = useRef(true);
  const token = () => sessionStorage.getItem('admin_token');

  const fetchMonths = useCallback(async (yms) => {
    setErr('');
    try {
      const rs = await Promise.all(yms.map(async (ym) => {
        const r = await doFetch(`/admin/api/worklog?month=${ym}`, { headers: { Authorization: `Bearer ${token()}` } });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        return j;
      }));
      setByMonth((prev) => { const n = { ...prev }; rs.forEach((j) => { n[j.month] = j.items || []; }); return n; });
      const last = rs[rs.length - 1];
      setMeta({ today: last.today, tomorrow: last.tomorrow, qaPending: last.qaPending || [] });
      return last;
    } catch (e) { setErr(`작업 일지를 불러오지 못했습니다: ${e.message}`); return null; }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 보이는 달(need)을 받는다 — ‹ › · 오늘 · 보기 전환 때마다(tick) 다시 받아, 화면을 연 동안 다른 세션의
  // 등록·전이나 다른 기기의 오너 QA 도 반영한다. 받는 동안은 캐시를 그대로 보여 깜빡이지 않는다.
  // 첫 응답의 today(KST, 서버 기준)로 기준일을 맞춘다.
  const need = monthsFor(view, anchor);
  useEffect(() => {
    fetchMonths(need).then((j) => {
      if (first.current && j && j.today) {
        first.current = false;
        setAnchor(j.today); setSel(j.today);
      }
    });
  }, [need.join('|'), tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = useMemo(() => {
    const seen = new Map();
    for (const ym of Object.keys(byMonth)) for (const x of byMonth[ym]) seen.set(x.id, x);
    return [...seen.values()];
  }, [byMonth]);
  const byDate = useMemo(() => {
    const m = {};
    for (const x of items) (m[x.date] ||= []).push(x);
    return m;
  }, [items]);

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
      // 항목 날짜의 달과 지금 보는 달을 다시 받는다(QA 대기 목록은 다른 달 항목일 수 있다)
      await fetchMonths([...new Set([...need, ymOf(x.date)])]);
    } catch (e) { setErr(`처리하지 못했습니다: ${e.message}`); }
    finally { setBusy(false); }
  };

  if (viewId) return <ReportViewer id={viewId} onClose={() => setViewId('')} fetchImpl={fetchImpl} />;
  if (!meta) return <div className="admin-empty">{err || '작업 일지 불러오는 중…'}</div>;

  const today = meta.today;
  const switchView = (v) => {
    setView(v); setAnchor(sel); setTick((t) => t + 1);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* 저장 불가 환경 */ }
  };
  const nav = (k) => {
    if (view === 'week') { setAnchor(addDays(anchor, 7 * k)); setSel(addDays(sel, 7 * k)); }
    else {
      const ym = shiftMonth(ymOf(anchor), k);
      setAnchor(`${ym}-01`); setSel(ymOf(today) === ym ? today : `${ym}-01`);
    }
    setOpen(null); setTick((t) => t + 1);
  };
  const pick = (k) => { setSel(k); setOpen(null); if (filter === 'qa') setFilter('all'); };

  const cells = cellsFor(view, anchor);
  const pass = (x) => filter === 'all' || categoryOf(x) === filter;
  const qaAll = meta.qaPending.filter((x) => categoryOf(x) === 'qa');
  const perCell = view === 'week' ? 4 : 1;
  const row = (x) => (
    <Row key={x.id} x={x} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)}
      canQa={isSuperAdmin} onQa={onQa} busy={busy} today={today} onOpenReport={setViewId} />
  );

  let list;
  if (filter === 'qa') {
    const g = {};
    for (const x of qaAll) (g[x.date] ||= []).push(x);
    list = (
      <>
        <div className="wl-lh">
          <h3>육안 QA 대기 전체<span className="wl-sub">날짜와 상관없이 {qaAll.length}건</span></h3>
          <span className="wl-sum"><Badges c={{ plan: 0, done: 0, qa: qaAll.length, bad: 0 }} /></span>
        </div>
        <div className="wl-list">
          {qaAll.length ? Object.keys(g).sort().map((d) => (
            <div key={d}>
              <div className="wl-grp">{labelOf(d)} · {g[d].length}건</div>
              {g[d].map(row)}
            </div>
          )) : <div className="wl-empty">육안 QA 를 기다리는 작업이 없습니다.</div>}
        </div>
      </>
    );
  } else {
    const dayAll = byDate[sel] || [];
    const day = dayAll.filter(pass);
    list = (
      <>
        <div className="wl-lh">
          <h3>{labelOf(sel)}<span className="wl-sub">{sel === today ? '오늘' : sel === meta.tomorrow ? '내일' : ''}</span></h3>
          <span className="wl-sum"><Badges c={countOf(dayAll)} /></span>
        </div>
        <div className="wl-list">
          {day.length ? day.map(row) : <div className="wl-empty">이 날짜에 기록된 작업이 없습니다.</div>}
        </div>
      </>
    );
  }

  return (
    <div className="wl">
      {err && <div className="admin-send-status error">{err}</div>}
      <div className="wl-top">
        <div className="wl-mnav">
          <button type="button" className="wl-ib" aria-label={view === 'week' ? '이전 주' : '이전 달'} onClick={() => nav(-1)}>‹</button>
          <h3 className="wl-month">{titleOf(view, anchor)}</h3>
          <button type="button" className="wl-ib" aria-label={view === 'week' ? '다음 주' : '다음 달'} onClick={() => nav(1)}>›</button>
          <button type="button" className="wl-today" onClick={() => { setAnchor(today); setSel(today); setOpen(null); setTick((t) => t + 1); }}>오늘</button>
        </div>
        <div className="wl-right">
          <div className="wl-filters" role="group" aria-label="분류">
            {FILTERS.map(([k, label]) => (
              <button key={k} type="button" className={`wl-f${filter === k ? ' is-on' : ''}`} aria-pressed={filter === k} onClick={() => { setFilter(k); setOpen(null); }}>
                {k !== 'all' && <i className={`is-${k}`} aria-hidden="true" />}{label}{k === 'qa' && qaAll.length ? ` ${qaAll.length}` : ''}
              </button>
            ))}
          </div>
          <div className="wl-seg" role="group" aria-label="보기">
            {[['week', '주'], ['month', '월']].map(([v, label]) => (
              <button key={v} type="button" className={view === v ? 'is-on' : ''} aria-pressed={view === v} onClick={() => switchView(v)}>{label}</button>
            ))}
          </div>
        </div>
      </div>

      <div className={`wl-cal is-${view}`} role="grid" aria-label={`${titleOf(view, anchor)} 달력`}>
        {WD.map((w, i) => <div key={w} className={`wl-dow${i === 0 ? ' is-sun' : i === 6 ? ' is-sat' : ''}`}>{w}</div>)}
        {cells.map((c) => {
          // 월간의 앞뒤 달 칸은 비운다 — 그 달을 받았는지(주간에서 넘어왔는지)에 따라 보였다 말았다 하지 않게
          const all = c.inMonth ? (byDate[c.key] || []) : [];
          const l = all.filter(pass);
          const cnt = countOf(all);
          const overN = all.filter((x) => isOverdue(x, today)).length;
          const dim = filter !== 'all' && !l.length;
          const isSel = c.key === sel && filter !== 'qa';
          return (
            <button key={c.key} type="button" role="gridcell"
              className={`wl-cell${c.inMonth ? '' : ' is-out'}${isSel ? ' is-sel' : ''}${c.key === today ? ' is-now' : ''}${dim ? ' is-dim' : ''}`}
              aria-selected={isSel} aria-label={`${labelOf(c.key)} ${all.length}건${overN ? `, 지난 날짜 미완료 ${overN}건` : ''}`}
              onClick={() => pick(c.key)}>
              <span className="wl-dn"><b>{c.day}</b>{overN > 0 && <em className="wl-over">지남 {overN}</em>}</span>
              {!dim && view === 'week' && <span className="wl-cnt"><Badges c={cnt} /></span>}
              {!dim && l.slice(0, perCell).map((x) => <span key={x.id} className={`wl-ti is-${categoryOf(x)}`}>{x.title}</span>)}
              {!dim && l.length > perCell && <span className="wl-more">+ {l.length - perCell}건 더</span>}
              <span className="wl-dots" aria-hidden="true">
                {['done', 'plan', 'qa', 'bad'].filter((k) => cnt[k]).map((k) => <i key={k} className={`is-${k}`} />)}
              </span>
            </button>
          );
        })}
      </div>

      <section className="wl-panel" aria-label={filter === 'qa' ? '육안 QA 대기 작업' : '선택한 날짜의 작업'}>
        {list}
      </section>
    </div>
  );
}
