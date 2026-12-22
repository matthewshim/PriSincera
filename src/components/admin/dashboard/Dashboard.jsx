import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import useBoxWidth from '../useBoxWidth.mjs';
import { dateLabel, revisedLabel } from '../workOverviewModel.mjs';
import { TABS, kstDay, layoutOf, readView, strip, tabBadge, withView } from './dashboardModel.mjs';
import { AiArea, ContentArea, JobsArea, RelearnArea, SessionArea, TokenArea, UseArea, WorkArea } from './areas';
import { SESSION_ID, SESSION_VIEW } from './sessionModel.mjs';
import { productRows } from './areasModel.mjs';
import { AreaGuard, Mark } from './parts';
import './Dashboard.css';

/* 어드민 통합 대시보드 — 모든 정보를 펼쳐 보인다 (WL:5IUR7TskuBK03nnFDefT, 2026-12-14 오너 승인 시안)
 *
 * 맨 위 8칸은 어느 폭에서나 먼저 보인다. 1,199 까지는 그 아래를 탭 4개로 나누고, 1,200 부터는 탭 없이 모두 편다.
 * 값은 부모(AdminDashboard)가 한 번에 불러온다 — 탭을 바꿔도 다시 부르지 않는다. 권한 없는 값은 부르지도 그리지도 않는다.
 */

const AREA_VIEW = { 'dash-work': 'work', 'dash-token': 'work', [SESSION_ID]: SESSION_VIEW, 'dash-jobs': 'ops', 'dash-ai': 'ops', 'dash-content': 'content', 'dash-use': 'use', 'dash-relearn': 'use' };
const FIRST_AREA = { work: 'dash-work', ops: 'dash-jobs', content: 'dash-content', use: 'dash-use' };
const NARROW = '(max-width: 1199px)';
const TIGHT = 1100;   // 본문 폭이 이보다 좁은 PC 에서는 상태 칸에 짧은 이름을 쓴다(8칸이 되며 긴 이름이 잘림)

/* 휴대폰에서는 시각을 빼 제목과 한 줄에 놓는다 */
const revised = (at, layout) => (layout === 'is-s' ? revisedLabel(at).split(' · ')[0] : revisedLabel(at));

/* 차트는 폭을 잰 다음 그림에서 높이가 정해진다 — 그려진 뒤에 옮겨야 자리가 맞는다 */
const scrollTo = (el) => el?.scrollIntoView({ block: 'start', behavior: 'instant' });
const afterPaint = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));

/* 지금 보는 영역 — 머리 바로 아래까지 올라온 마지막 제목(맨 끝까지 내렸으면 마지막 줄). 나란히 놓인 영역은 보던 탭의 것, 없으면 왼쪽을 고른다 */
const REACHED = 160;
function headAt(root, keep) {
  const end = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
  const line = end ? Infinity : (document.querySelector('.admin-header')?.offsetHeight || 0) + REACHED;
  const up = [...(root?.querySelectorAll('.dash-area h3') || [])].filter((h) => h.getClientRects().length)
    .map((h) => ({ id: h.id, view: AREA_VIEW[h.id], top: Math.round(h.getBoundingClientRect().top) })).filter((h) => h.top < line);
  const top = Math.max(...up.map((h) => h.top)), row = up.filter((h) => h.top === top);
  return row.find((h) => h.view === keep) || row[0] || null;
}
const areaAt = (root, keep) => headAt(root, keep)?.view || null;

/* 다시 부른 뒤 버튼이 사라졌으면 초점을 그 영역의 제목으로 옮긴다 */
const keepFocus = (run) => () => {
  const id = document.activeElement?.closest?.('.dash-area')?.querySelector('h3')?.id;
  return Promise.resolve(run()).then(() => afterPaint(() => {
    if (id && (!document.activeElement || document.activeElement === document.body)) document.getElementById(id)?.focus({ preventScroll: true });
  }));
};

function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const m = window.matchMedia(NARROW), on = () => setNarrow(m.matches);
    on(); m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

function Strip({ tiles, small, tight, onGo }) {
  return (
    <ul className={`dash-strip${small ? ' is-small' : ''}`} aria-label="지금 상태">
      {tiles.map((t) => (
        <li key={t.k}>
          <button type="button" className={`is-${t.tone}`} onClick={() => onGo(t.go)}>
            <span>{!small && <Mark tone={t.tone} />}{small || tight ? t.chip : t.label}{small && t.go.menu && <em aria-hidden="true"> ›</em>}</span>
            <strong>{small && <Mark tone={t.tone} />}{t.n ?? '–'}</strong>
            <small>{small ? t.short : t.text}</small>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Tabs({ view, badges, onPick }) {
  const refs = useRef({});
  const onKey = (e) => {
    const i = TABS.findIndex((t) => t.k === view);
    const to = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i + TABS.length - 1) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onPick(TABS[to].k);
    refs.current[TABS[to].k]?.focus({ preventScroll: true });
  };
  return (
    <div className="adm-tabs dash-tabs" role="tablist" aria-label="대시보드 영역" onKeyDown={onKey}>
      {TABS.map((t) => {
        const on = t.k === view, b = badges[t.k];
        return (
          <button type="button" key={t.k} ref={(el) => { refs.current[t.k] = el; }} role="tab" id={`dash-tab-${t.k}`} aria-selected={on} aria-controls={`dash-panel-${t.k}`}
            tabIndex={on ? 0 : -1} className={`adm-tab${on ? ' active' : ''}`} onClick={() => onPick(t.k)}>
            {t.label}
            {b && <><span aria-hidden="true"><Mark tone={b.tone} /></span><span className="dash-hide"> {b.say}</span></>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * @param got   조회 결과 — 없음 불러오는 중 / true 읽음 / false 실패
 * @param perm  { isSuper, canOp } — 서버가 다시 검사한다. 여기서는 부르지 않은 칸을 그리지 않을 뿐이다
 * @param at    자동화·AI 응답을 받은 시각(ms). 예정 시각이 지났는지는 이 시각으로 본다
 */
export default function Dashboard({ data, got, perm, at, actions }) {
  const { work, usage, session, op, jobs, ai, series, relearn, relearnErr, logs, study, pipeline, waymark, meta, stats } = data;
  const [view, setView] = useState(() => readView(window.location.search));
  const [jumps, setJumps] = useState(0);   // 같은 탭 안에서 다시 이동할 때도 초점을 옮긴다
  const [width, boxRef] = useBoxWidth();
  const narrow = useNarrow();
  const root = useRef(null), jump = useRef(null);
  const seen = useRef(view);   // 넓은 화면에서 지금 보고 있는 영역의 탭
  const seenArea = useRef(null);   // 좁은 화면에서 지금 보고 있는 영역 — 세션 비우기만 PC 로 넘어갈 때 그 자리로 간다
  const placed = useRef(-1);   // 우리가 옮겨 놓은 자리 — 사용자가 움직이기 전에는 seen 을 다시 고르지 않는다
  const now = at || Date.now(), today = kstDay(now);
  /* 세션 비우기만 1분마다 다시 본다 — 화면을 켜 둔 채 30분이 지나면 '갱신 안 됨'으로 바뀌어야 한다(QC 관찰 3). 값은 다시 부르지 않는다 */
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setClock(Date.now()), 60e3); return () => clearInterval(id); }, []);
  const sessionNow = Math.max(now, clock);

  const tiles = useMemo(() => {
    try {
      return strip({ got, counts: work.data?.counts, waymarkPending: waymark.pending, isSuper: perm.isSuper, canOp: perm.canOp, session: session?.data?.status, sessionNow, jobs: jobs?.jobs, logs, providers: ai?.providers, trial: ai?.trial, now });
    } catch (err) { console.error('[dashboard] 상태 계산 실패:', err); return null; }
  }, [got, work.data, waymark.pending, perm.isSuper, perm.canOp, session, sessionNow, jobs, logs, ai, now]);

  const setRoot = useCallback((el) => { root.current = el; boxRef(el); }, [boxRef]);

  /* 머리 높이를 재서 탭 줄과 제목이 그 아래에 멈추게 한다 */
  useLayoutEffect(() => {
    const head = document.querySelector('.admin-header'), el = root.current;
    if (!head || !el) return undefined;
    const set = () => el.style.setProperty('--dash-top', `${head.offsetHeight}px`);
    set();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
    ro?.observe(head);
    return () => ro?.disconnect();
  }, []);

  const pick = useCallback((next) => {
    setView(next);
    window.history.replaceState(window.history.state, '', withView(window.location.href, next));
    jump.current = { view: next };
  }, []);

  /* 상태 칸 → 해당 영역(탭이면 그 탭을 열고) 또는 처리하는 메뉴 */
  const go = useCallback((to) => {
    if (to.menu) return actions.openMenu(to.menu);
    if (narrow) pick(to.view);
    jump.current = { id: to.id };
    setJumps((n) => n + 1);
    return undefined;
  }, [actions, narrow, pick]);

  useLayoutEffect(() => {
    const j = jump.current;
    jump.current = null;
    if (!j) return;
    if (j.id) {
      const h = document.getElementById(j.id);
      h?.focus({ preventScroll: true });
      scrollTo(h);
      afterPaint(() => scrollTo(h));
      return;
    }
    /* 내려서 보다가 탭을 바꾸면 새 탭의 첫 줄이 탭 줄 바로 아래에 오게 한다. 위에서 바꿨으면 그대로 둔다 */
    const p = document.getElementById(`dash-panel-${j.view}`), tabs = root.current?.querySelector('.dash-tabs');
    if (p && tabs && p.getBoundingClientRect().top < tabs.getBoundingClientRect().bottom) scrollTo(p);
  }, [view, jumps]);

  /* 화면을 돌려 탭과 펼친 화면이 바뀌어도 보던 영역을 지킨다 */
  useEffect(() => {
    if (narrow) {
      seen.current = view;
      const onNarrow = () => { seenArea.current = window.scrollY > 0 ? headAt(root.current, view)?.id || null : null; };
      onNarrow();
      window.addEventListener('scroll', onNarrow, { passive: true });
      return () => window.removeEventListener('scroll', onNarrow);
    }
    const on = () => {
      if (Math.abs(window.scrollY - placed.current) < 4) return;
      placed.current = -1;
      seen.current = window.scrollY > 0 ? areaAt(root.current, seen.current) : null;
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [narrow, view]);
  const was = useRef(narrow);
  useLayoutEffect(() => {
    if (was.current === narrow) return;
    was.current = narrow;
    const to = seen.current;
    if (!to) return;
    if (narrow) { setView(to); window.history.replaceState(window.history.state, '', withView(window.location.href, to)); }
    if (window.scrollY > 0) {
      afterPaint(() => {
        /* 운영 탭 맨 위의 세션 비우기를 보던 중이면 PC 에서도 그 영역으로(FIRST_AREA.ops 는 자동화 실행) */
        const area = !narrow && seenArea.current === SESSION_ID && AREA_VIEW[SESSION_ID] === to ? SESSION_ID : FIRST_AREA[to];
        scrollTo(document.getElementById(narrow ? `dash-panel-${to}` : area));
        placed.current = window.scrollY;
        seen.current = to;
      });
    }
  }, [narrow]);

  const layout = layoutOf(width), wide = layout === 'is-x';
  const ok = useMemo(() => ({ bl: got.bl, pv: got.pv, blMeta: got.blMeta }), [got.bl, got.pv, got.blMeta]);
  const again = (...keys) => ({ onRetry: keepFocus(() => actions.retry(keys)), busy: keys.some((k) => actions.retrying[k]) });
  const area = {
    work: <AreaGuard name="작업 현황"><WorkArea work={work} onRetry={keepFocus(actions.retryWork)} onOpenWorklog={actions.openWorklog} onOpenItem={actions.openItem} /></AreaGuard>,
    session: perm.canOp && <AreaGuard name="세션 비우기"><SessionArea session={session} now={sessionNow} fold={narrow} onRetry={keepFocus(actions.retrySession)} /></AreaGuard>,
    token: perm.canOp && <AreaGuard name="담당별 토큰 사용량"><TokenArea usage={usage} onRetry={keepFocus(actions.retryUsage)} /></AreaGuard>,
    jobs: <AreaGuard name="자동화 실행"><JobsArea runs={jobs} ok={got.jobs} at={now} again={again('jobs', 'ai')} /></AreaGuard>,
    content: <AreaGuard name="콘텐츠 조회"><ContentArea meta={meta} stats={stats} ok={ok} today={today} again={again(...['bl', 'pv', 'blMeta'].filter((k) => got[k] === false))} /></AreaGuard>,
    use: <AreaGuard name="제품 이용"><UseAreaBox {...{ series, got, study, pipeline, meta, stats, waymark, ai, perm, wide }} again={again('series')} /></AreaGuard>,
    relearn: <AreaGuard name="ReLearn 활동"><RelearnArea data={relearn} err={relearnErr} log={logs[0]} mailOk={got.mail} today={today} wide={wide} again={again('relearn')} /></AreaGuard>,
    ai: <AreaGuard name="AI 한도"><AiArea usage={ai} ok={got.ai} at={now} series={series} seriesOk={got.series} today={today} again={again('jobs', 'ai')} againReads={again('series')} /></AreaGuard>,
  };
  const panels = { work: [area.work, area.token], ops: [area.session, area.jobs, area.ai], content: [area.content], use: [area.use, area.relearn] };

  return (
    <div className={`dash ${layout}`} ref={setRoot}>
      <div className="dash-title">
        <h2>통합 대시보드</h2>
        <span>{dateLabel(new Date(now))}</span>
        {perm.canOp && (
          <button type="button" className="dash-link" onClick={actions.openOpmodel}>
            운영 체계 {op.data ? `${op.data.label ? `${op.data.label} · ` : ''}${revised(op.data.updatedAt, layout)}` : op.err ? '개정 시각을 불러오지 못함' : '불러오는 중'} ›
          </button>
        )}
      </div>
      {tiles ? <Strip tiles={tiles} small={layout === 'is-m' || layout === 'is-s'} tight={width > 0 && width < TIGHT} onGo={go} />
        : <p className="adm-note dash-warn" role="status"><Mark tone="warn" />상태를 계산하지 못했습니다. 이상이 없다는 뜻이 아닙니다. 아래 영역에서 확인하세요.</p>}

      {narrow ? (
        <>
          <Tabs view={view} badges={Object.fromEntries(TABS.map((t) => [t.k, tiles && tabBadge(t.k, tiles, got)]))} onPick={pick} />
          {TABS.map((t) => (
            <div key={t.k} role="tabpanel" id={`dash-panel-${t.k}`} aria-labelledby={`dash-tab-${t.k}`} className="dash-panel" tabIndex={0} hidden={t.k !== view}>
              {panels[t.k].map((x, i) => <div key={i}>{x}</div>)}
            </div>
          ))}
        </>
      ) : (
        <>
          {area.work}
          {area.session}
          <div className="dash-row is-token">{area.token}{area.jobs}</div>
          <div className="dash-row is-content">{area.content}{area.use}</div>
          <div className="dash-row">{area.relearn}{area.ai}</div>
        </>
      )}
    </div>
  );
}

function UseAreaBox({ series, got, study, pipeline, meta, stats, waymark, ai, perm, wide, again }) {
  const products = productRows({ study, pipeline, meta, stats, ok: got, approved: got.waymark ? waymark.approved : null, trialUsers: ai?.trial?.users, isSuper: perm.isSuper });
  return <UseArea series={series} ok={got.series} products={products} wide={wide} again={again} />;
}
