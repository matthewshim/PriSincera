import { useMemo, useState } from 'react';
import { KIND, PRODUCT, STATUS } from '../worklogLabels.mjs';
import { md, nextDay, percent } from '../workOverviewModel.mjs';
import { GROUPS, usageView, niceScale, lastLabel, million, missingNote, pctLabel } from '../tokenUsageModel.mjs';
import { STAGES, sliceActivity, funnelNote, subscriberChange, lastSendView } from '../relearnModel.mjs';
import { cellMark, latestProblem, todayLabel } from './jobSchedule.mjs';
import { aiView, contentView } from './areasModel.mjs';
import { BAR_MARKS, CALM, SESSION_ID, STATE_LABEL, barRatio, manLabel, sessionView, when } from './sessionModel.mjs';
import { Blocked, DayBars, Figures, Head, Mark, Retry, ShareRows, Trend30 } from './parts';

/* 대시보드의 여덟 영역 (WL:5IUR7TskuBK03nnFDefT). 제목 id 는 상태 칸에서 이동할 때 초점을 받는다 */

const num = (v) => v.toLocaleString('ko-KR');

function Area({ id, title, aside, children }) {
  return (
    <section className={`adm-panel dash-area ${id}`} aria-labelledby={id}>
      <div className="dash-ph"><h3 id={id} tabIndex={-1}>{title}</h3>{aside}</div>
      {children}
    </section>
  );
}
const Aside = ({ children }) => <span className="adm-panel-aside">{children}</span>;

// ── 세션 비우기 (WL:zSwvW700vJXZqPfqX2ca) — 자동화 실행의 표(.dj)를 그대로 쓴다 ──
export function SessionArea({ session, now, fold, onRetry }) {
  const [open, setOpen] = useState(false);
  const v = useMemo(() => sessionView(session.data?.status, now), [session.data, now]);
  if (!session.data) return <Area id={SESSION_ID} title="세션 비우기"><Blocked what="세션 상태를" loading={!session.err} onRetry={onRetry} busy={session.loading} /></Area>;
  if (!v) return <Area id={SESSION_ID} title="세션 비우기"><div className="dash-empty" role="status"><b>아직 잰 값이 없습니다</b><span>Mac의 측정 프로그램이 처음 숫자를 올리면 보입니다.</span></div></Area>;
  const of = (st) => v.rows.filter((r) => r.state === st);
  const calm = (r) => CALM.includes(r.state), rest = v.rows.filter(calm).length;
  const shown = fold && !open ? v.rows.filter((r) => !calm(r)) : v.rows;
  const hit = of('urgent').length + of('good').length;
  const fig = (st, warn) => ({ k: STATE_LABEL[st], v: v.stale ? '–' : of(st).length, d: v.stale ? '알 수 없음' : of(st).map((r) => r.role).join(', ') || '없음', warn: warn && !v.stale && of(st).length > 0 });
  const aside = <Aside>마지막 갱신 {when(v.updatedAt, now)}{v.stale && <> · <span className="dash-warn"><Mark tone="warn" />갱신 안 됨</span></>}</Aside>;
  return (
    <Area id={SESSION_ID} title="세션 비우기" aside={aside}>
      <Head title={v.stale ? '지금 비울 세션을 알 수 없습니다' : hit ? `지금 비울 세션 ${hit}개` : '지금 비울 세션이 없습니다'} />
      {v.stale && <p className="adm-note dash-warn" role="status">30분 넘게 갱신되지 않았습니다. Mac이 꺼져 있을 수 있습니다. 아래 길이는 {when(v.updatedAt, now)}에 잰 값입니다.</p>}
      <Figures items={[fig('urgent', true), fig('good'), fig('memo')]} />
      <table className="dj is-session">
        <caption className="dash-hide">세션별 대화 길이와 상태</caption>
        <thead><tr><td /><th scope="col">대화 길이</th><th scope="col" className="dj-now">상태</th><th scope="col" className="dj-why">마지막 비우기</th><th scope="col" className="dj-why">인계 메모</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.role} className={calm(r) ? 'is-calm' : undefined}>
              <th scope="row">{r.role}</th>
              <td className="dj-grid"><div><svg width="100%" height="12" aria-hidden="true" focusable="false">
                <rect className="dash-track" width="100%" height="100%" rx="3" /><rect className="dc-data" width={`${barRatio(r.tokens) * 100}%`} height="100%" rx="3" />
                {BAR_MARKS.map((x) => <line key={x} className="ds-tick" x1={`${x * 100}%`} x2={`${x * 100}%`} y1="0" y2="12" />)}
              </svg><em>{manLabel(r.tokens)}</em></div></td>
              <td className="dj-now">{v.stale ? '–' : <span className={r.state === 'urgent' ? 'is-warn' : r.state === 'good' ? 'is-good' : undefined}>{r.state === 'urgent' ? '! ' : ''}{STATE_LABEL[r.state]}{r.state === 'urgent' && r.memoFirst && ' · 인계 메모 먼저'}</span>}</td>
              <td className="dj-why"><span className="dash-only-narrow">비우기 </span>{when(r.startedAt, now)}</td>
              <td className="dj-why"><span className="dash-only-narrow">메모 </span>{r.handoffAt ? when(r.handoffAt, now) : '없음'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {fold && rest > 0 && <button type="button" className="admin-btn-secondary ds-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '접기' : `${rest === v.rows.length ? '세션' : '나머지'} ${rest}개 보기`}</button>}
      <p className="adm-note">세로선은 20만·30만, 막대 끝은 자동 요약되는 약 37만입니다.</p>
    </Area>
  );
}

// ── 작업 현황 ──
const SHARE = [['product', '제품별', PRODUCT], ['kind', '종류별', KIND], ['owner', '담당별', null]];
const overdueText = (date, today) => `${Math.max(1, Math.round((Date.parse(today) - Date.parse(date)) / 86400e3))}일 지남`;

export function WorkArea({ work, onRetry, onOpenWorklog, onOpenItem }) {
  const d = work.data;
  const open = <button type="button" className="dash-link" onClick={onOpenWorklog}>작업 일지 열기 ›</button>;
  if (!d) return <Area id="dash-work" title="작업 현황" aside={open}><Blocked what="작업 일지를" loading={!work.err} onRetry={onRetry} busy={work.loading} /></Area>;
  const dates = d.days.map((x) => x.date), started = d.days.findIndex((x) => !x.before);
  const series = [
    { k: 'fin', label: '완료', values: d.days.map((x) => (x.before || x.date > d.today ? null : x.done)) },
    { k: 'left', label: '남은 일', values: d.days.map((x) => (x.before ? null : x.left)) },
  ];
  return (
    <Area id="dash-work" title="작업 현황" aside={open}>
      <div className="dw">
        <div className="dw-days">
          <Head title="날짜별 작업">진행 중 <b>{d.counts.inProgress}</b> · 오늘 완료 <b>{d.counts.doneToday}</b> / 오늘 작업 {d.counts.allToday}</Head>
          <DayBars caption="최근 7일과 앞으로 7일의 완료와 남은 일" dates={dates} today={d.today} series={series} hatch="left" fill />
          {(started > 0 || d.later > 0) && (
            <p className="adm-note">{[started > 0 && `기록은 ${md(dates[started])}부터 있습니다.`, d.later > 0 && `${md(nextDay(dates.at(-1)))} 이후에 ${d.later}건이 더 있습니다.`].filter(Boolean).join(' ')}</p>
          )}
          {d.truncated && <p className="adm-note adm-fail"><Mark tone="warn" />항목이 많아 일부만 셌습니다. 정확한 수는 작업 일지에서 확인하세요.</p>}
        </div>
        <div className="dw-top">
          <Head title="주요 작업">날짜 지난 일 먼저</Head>
          {d.top.length === 0 ? <p className="adm-note adm-m0">남은 작업이 없습니다.</p> : (
            <div className="dw-list">
              {d.top.map((x) => (
                <button type="button" key={x.id} onClick={() => onOpenItem(x)}>
                  <span className={x.overdue ? 'is-warn' : undefined}>{x.overdue ? `! ${overdueText(x.date, d.today)}` : x.status === 'in_progress' ? '진행 중' : STATUS[x.status] || x.status}</span>
                  <small>{x.owner} · {md(x.date)}</small>
                  <b>{x.title}</b>
                </button>
              ))}
            </div>
          )}
        </div>
        {SHARE.map(([k, title, names]) => (
          <div key={k} className={`dw-share is-${k}`}>
            <Head title={title}>최근 7일 {d.share.total}건</Head>
            {d.share[k].length === 0 ? <p className="adm-note adm-m0">최근 7일에 등록된 작업이 없습니다.</p> : (
              <ShareRows label={`${title} 작업 비율`} rows={d.share[k].map((r) => ({ k: r.k || '-', label: (names ? names[r.k] : r.k) || r.k || '미지정', n: r.n, pct: percent(r.n, d.share.total), count: `${r.n}건` }))} />
            )}
            {k === 'kind' && <p className="adm-note">작업 하나는 제품, 종류, 담당에 한 번씩만 셉니다.</p>}
          </div>
        ))}
      </div>
    </Area>
  );
}

// ── 담당별 토큰 사용량 ──
const TOKEN_LABEL = { pd: ['Product Director', 'PD'], fd: ['Full-stack Dev', 'FD'], ad: ['App Dev 1·2', 'AD'] };

export function TokenArea({ usage, onRetry }) {
  const { data, err, loading } = usage;
  const view = useMemo(() => usageView(data), [data]);
  const last = lastLabel(data?.lastAt);
  const aside = data && <Aside>{last.text}{last.stale && <> · <span className="dash-warn"><Mark tone="warn" />갱신 안 됨</span></>}</Aside>;
  if (!data) return <Area id="dash-token" title="담당별 토큰 사용량"><Blocked what="사용량을" loading={!err} onRetry={onRetry} busy={loading} /></Area>;
  if (!view) {
    return (
      <Area id="dash-token" title="담당별 토큰 사용량" aside={aside}>
        <div className="dash-empty">
          <b>{data.lastAt ? '최근 14일에 집계된 사용량이 없습니다' : '아직 집계된 사용량이 없습니다'}</b>
          <span>{data.lastAt ? '집계가 멈춘 것일 수 있습니다.' : '하루 한 번 모으며, 첫 집계 뒤에 나타납니다.'}</span>
        </div>
      </Area>
    );
  }
  const { days } = view;
  const of = (f) => days.map((d) => (d.missing ? null : f(d)));
  const series = GROUPS.map((g) => ({ k: g.k, label: TOKEN_LABEL[g.k]?.[0] || view.etcLabel, short: TOKEN_LABEL[g.k]?.[1] || '그 외', values: of((d) => d.by[g.k]) }));
  const s = niceScale(Math.max(...days.map((d) => d.total)) / 1e6);
  const scale = { top: s.top * 1e6, ticks: s.ticks.map((v) => v * 1e6) };
  return (
    <Area id="dash-token" title="담당별 토큰 사용량" aside={aside}>
      <div className="dash-cols">
        <div>
          <Head title="하루 사용량">단위 백만 · 집계는 {md(days[0].date)}부터</Head>
          <DayBars caption="담당 묶음별 하루 사용량, 단위 백만" dates={days.map((d) => d.date)} today={view.today} series={series} lab={112}
            rows={[{ k: 'total', label: '합계', strong: true, values: of((d) => d.total) }]} scale={scale} tick={(v) => v / 1e6} fmt={(v) => (v === null ? '–' : million(v))} />
          <p className="adm-note">다시 읽은 대화는 가볍게 셉니다.{missingNote(days)}</p>
        </div>
        <div>
          <Head title="담당별 점유율">{view.last === view.today ? '최근 7일' : `${md(view.shareFrom)}~${md(view.last)}`}</Head>
          <ShareRows className="is-role" label="담당별 점유율" rows={view.share.map((r) => ({ k: r.role, label: r.role, n: r.v, tone: r.group, pct: pctLabel(r.pct) }))} />
        </div>
      </div>
    </Area>
  );
}

// ── 자동화 실행 ──
const CELL = { o: ['is-ok', '', '성공'], w: ['is-warn', '!', '주의'], f: ['is-bad', '×', '실패'], n: ['', '', '기록 없음'] };

export function JobsArea({ runs, ok, at, again }) {
  const jobs = runs?.jobs || [];
  return (
    <Area id="dash-jobs" title="자동화 실행" aside={<Aside>최근 14일</Aside>}>
      {!ok ? <Blocked what="자동화 실행 이력을" loading={ok === undefined} {...again} /> : jobs.length === 0 ? <p className="adm-note adm-m0">등록된 자동화가 없습니다.</p> : (
        <>
          <table className="dj">
            <caption className="dash-hide">자동화별 최근 14일의 실행 결과</caption>
            <thead>
              <tr>
                <td />
                <th scope="col"><span className="dash-hide">날짜별 결과</span><span className="dj-cells is-head" aria-hidden="true">{(runs.days || []).map((d, i, a) => <i key={d}>{i === a.length - 1 ? '오늘' : i === 0 ? md(d) : Number(d.slice(8, 10))}</i>)}</span></th>
                <th scope="col" className="dj-now">오늘</th><th scope="col" className="dj-why">최근 14일의 문제</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => {
                const now = todayLabel(j, at), marks = j.cells.map((_, i) => cellMark(j, i, at));
                const say = j.cells.flatMap((c, i) => (marks[i] === 'o' ? [] : [`${md(c.date)} ${CELL[marks[i]][2]}`]));
                return (
                  <tr key={j.job}>
                    <th scope="row">{j.label}</th>
                    <td className="dj-grid"><span className="dj-cells" role="img" aria-label={say.length ? say.join(', ') : '14일 모두 성공'}>{marks.map((m, i) => <i key={j.cells[i].date} className={CELL[m][0]}>{CELL[m][1]}</i>)}</span></td>
                    <td className="dj-now"><span className={now.tone === 'bad' || now.tone === 'warn' ? `is-${now.tone}` : undefined}>{now.tone === 'bad' ? '× ' : now.tone === 'warn' ? '! ' : ''}{now.text}</span></td>
                    <td className="dj-why">{latestProblem(j, at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="dj-legend" aria-hidden="true">{['o', 'w', 'f', 'n'].map((m) => <span key={m}><i className={CELL[m][0]}>{CELL[m][1]}</i>{CELL[m][2]}</span>)}</div>
        </>
      )}
    </Area>
  );
}

// ── 콘텐츠 조회 ──
/* 일부만 불러오지 못함 — 남은 값은 그대로 보인다 */
const Partial = ({ again, children }) => (
  <p className="adm-note dash-warn" role="status"><Mark tone="warn" />{children}{again && <> <Retry className="dash-link" {...again} /></>}</p>
);

export function ContentArea({ meta, stats, ok, today, again }) {
  const v = useMemo(() => contentView({ meta, stats, ok }), [meta, stats, ok]);
  const waiting = ok.bl === undefined || ok.pv === undefined, lost = ok.bl === false || ok.pv === false;
  if (waiting || !v) {
    return <Area id="dash-content" title="콘텐츠 조회">{waiting || lost ? <Blocked what="조회 기록을" loading={waiting} {...again} /> : <p className="adm-note adm-m0">아직 남아 있는 날짜별 기록이 없습니다.</p>}</Area>;
  }
  const part = v.both ? '' : `${v.series.find((s) => s.values[0] !== null).label}만`;
  return (
    <Area id="dash-content" title="콘텐츠 조회">
      {!v.both && <Partial again={again}>{v.missing.join(', ')} 조회를 불러오지 못해 합계에 없습니다. 0회라는 뜻이 아닙니다.</Partial>}
      {v.noList && <Partial again={v.both ? again : null}>Builder's Log 글 목록을 불러오지 못했습니다. 새 글 수는 비우고 제목 자리에는 글 주소를 적었습니다.</Partial>}
      <div className="dash-cols is-even">
        <div>
          <Figures items={[
            { k: '최근 14일', v: num(v.sum14), d: part || (v.prev14 === null ? '앞선 기록 없음' : `앞선 14일 ${num(v.prev14)}회`) },
            { k: '하루 평균', v: num(Math.round(v.avg)), d: part || '최근 14일' },
            { k: '최근 30일', v: num(v.sum30), d: part || '아래 흐름의 합계' },
          ]} />
          <DayBars caption="날짜별 조회 수와 새 글 수" dates={v.dates} today={today} series={v.series} lab={98} cut={v.cut} cutLabel="12/8부터 내부 방문 제외"
            rows={[{ k: 'total', label: '합계', strong: true, values: v.both ? v.points.slice(-v.dates.length).map((p) => p.value) : v.dates.map(() => null) }, { k: 'fresh', label: '새 글', values: v.fresh }]} />
          <p className="adm-note dash-only-narrow">12/8부터는 내부 방문을 뺀 값입니다.</p>
          <Head title="30일 흐름">{part || '두 곳 합계'}</Head>
          <Trend30 label="최근 30일 조회" points={v.points} endLabel="오늘" unit="회" height={110} />
        </div>
        <div>
          <Head title="많이 읽힌 글 10개">PV Planner's View · BL Builder's Log</Head>
          <table className="dash-tb dc-posts">
            <thead><tr><th scope="col">글</th><th scope="col">발행</th><th scope="col">오늘</th><th scope="col">14일</th><th scope="col">누적</th></tr></thead>
            <tbody>
              {v.top.map((a) => (
                <tr key={a.sec + a.slug}>
                  <th scope="row"><div><i className={`dc-${a.sec}`} aria-hidden="true" /><em>{a.sec === 'pv' ? 'PV' : 'BL'}</em><span>{a.title}</span></div></th>
                  <td>{a.pub ? md(a.pub) : '–'}</td><td>{a.today}</td>
                  <td className="is-bar"><b>{num(a.n)}</b><svg width="100%" height="4" aria-hidden="true" focusable="false"><rect className="dc-data" x={`${100 - (a.n / Math.max(1, v.top[0].n)) * 100}%`} width={`${(a.n / Math.max(1, v.top[0].n)) * 100}%`} height="4" rx="2" /></svg></td>
                  <td>{num(a.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Area>
  );
}

// ── 제품 이용 ──
export function UseArea({ series, ok, products, wide, again }) {
  const pts = series?.traffic?.points;
  return (
    <Area id="dash-use" title="제품 이용">
      <div className="dash-cols is-even">
        <div>
          <Head title="웹 요청">최근 30일 · 로봇 방문 포함</Head>
          {ok ? <Trend30 label="웹 요청" points={pts} endLabel="최근 24시간" unit="회" height={wide ? 230 : 184} showEnd /> : <Blocked what="웹 요청을" loading={ok === undefined} {...again} />}
        </div>
        <div>
          <Head title="제품별 현황" />
          <table className="dash-tb is-products">
            <thead><tr><th scope="col">제품</th><th scope="col">규모</th><th scope="col">누적 이용</th></tr></thead>
            <tbody>{products.map((p) => <tr key={p.name}><th scope="row">{p.name}</th><td>{p.size}</td><td>{p.use}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </Area>
  );
}

// ── ReLearn 활동 ──
const STAGE_SHORT = { view: '보기', add: '담기', done: '완료', ref: '회고' };

export function RelearnArea({ data, err, log, mailOk, today, wide, again }) {
  const v = useMemo(() => sliceActivity(data?.ga4, 14), [data]);
  const loading = !data && !err;
  const subs = data?.subscribers, send = lastSendView(log, today);
  const mail = [
    { k: '구독자', v: subs?.ok ? num(subs.active) : null, d: subs?.ok ? subscriberChange(subs.windows?.[14]) : loading ? '불러오는 중' : '불러오지 못함' },
    send ? { k: send.label, v: `${send.ok}/${send.total}`, d: send.failed ? `실패 ${send.failed}통` : '모두 보냄', warn: send.failed > 0 }
      : { k: '최근 발송', v: null, d: mailOk ? '발송 기록 없음' : mailOk === false ? '불러오지 못함' : '불러오는 중' },
  ];
  if (!v) return <Area id="dash-relearn" title="ReLearn 활동"><Blocked what="GA4 집계를" loading={loading} {...again} /><Figures items={mail} /></Area>;
  const dates = v.daily.map((d) => d.date), of = (k) => v.daily.map((d) => d[k]);
  const top = Math.max(1, ...v.stages.map((s) => s.v));
  return (
    <Area id="dash-relearn" title="ReLearn 활동" aside={<Aside>20명이 안 되면 비율은 적지 않습니다</Aside>}>
      <div className="dash-cols">
        <div>
          <Head title="날짜별 활동한 사람">GA4 기준</Head>
          <DayBars caption="날짜별 활동한 사람과 단계별 사람 수" dates={dates} today={today} lab={88} height={wide ? 220 : 166}
            series={[{ k: 'act', label: '활동한 사람', short: '활동', values: of('active') }]}
            rows={[...STAGES.map(([k, label]) => ({ k, label, short: STAGE_SHORT[k], values: of(k) })), { k: 'mail', label: '메일로 방문', short: '메일', values: of('mail') }]} />
          <Figures items={[
            { k: '활동한 사람', v: num(v.active), d: v.prev === null ? '앞선 기록 없음' : `앞선 14일 ${num(v.prev)}명` },
            { k: '다시 온 사람', v: num(v.returning7), d: '최근 7일' },
            { k: '메일로 방문', v: num(v.mailSum), d: '최근 14일' },
            ...mail,
          ]} />
        </div>
        <div className="dash-fill">
          <Head title="단계별 사람 수">최근 14일</Head>
          <ol className="dr-steps">
            {v.stages.map((s, i) => (
              <li key={s.k}>
                <span>{s.label}</span>
                <svg width="100%" height="16" aria-hidden="true" focusable="false"><rect className={`dc-${s.k}`} width={`${(s.v / top) * 100}%`} height="16" rx="4" /></svg>
                <em>{num(s.v)}명</em>
                <small>{i === v.stages.length - 1 ? '마지막 단계' : funnelNote(s.v, v.stages[i + 1].v)}</small>
              </li>
            ))}
          </ol>
          <Head title="30일 흐름">활동한 사람</Head>
          <Trend30 label="최근 30일 활동한 사람" points={data.ga4.daily.map((d) => ({ date: d.date, value: d.active }))} endLabel="오늘" unit="명" height={wide ? 210 : 150} />
        </div>
      </div>
    </Area>
  );
}

// ── AI 한도 ──
function Meter({ label, used, limit }) {
  return (
    <div>
      <span>{label}</span>
      <em><b>{num(used)}</b>{limit ? ` / ${num(limit)}` : '회'}</em>
      {limit ? <svg width="100%" height="8" aria-hidden="true" focusable="false"><rect className="dash-track" width="100%" height="8" rx="4" /><rect className="dc-data" width={`${Math.min(100, (used / limit) * 100)}%`} height="8" rx="4" /></svg>
        : <small>한도를 알 수 없어 쓴 양만 적습니다.</small>}
    </div>
  );
}

export function AiArea({ usage, ok, at, series, seriesOk, today, again, againReads }) {
  const v = useMemo(() => aiView(usage, at), [usage, at]);
  const reads = (
    <div className="da-reads">
      <Head title="Firestore 읽기">최근 30일</Head>
      {seriesOk ? <Trend30 label="Firestore 읽기" points={series?.firestoreRead?.points} endLabel="최근 24시간" unit="회" height={160} showEnd /> : <Blocked what="Firestore 읽기를" loading={seriesOk === undefined} {...againReads} />}
    </div>
  );
  if (!v) return <Area id="dash-ai" title="AI 한도"><Blocked what="AI 사용량을" loading={ok === undefined} {...again} />{reads}</Area>;
  const t = v.trial, f = v.firestore;
  return (
    <Area id="dash-ai" title="AI 한도">
      {/* 순서는 휴대폰에서 읽는 순서 — 넓은 화면의 자리는 CSS 가 정한다 */}
      <div className="dash-cols da">
        <div className="da-daily">
          <Head title="하루 AI 호출">최근 14일</Head>
          <DayBars caption="날짜별 AI 호출과 실패" dates={v.dates} today={today} series={v.series} height={130} rows={[{ k: 'fail', label: '실패', values: v.failures, flag: true }]} />
          {v.last && <p className={`adm-note${v.last.recovered ? '' : ' dash-warn'}`}>{!v.last.recovered && <Mark tone="warn" />}{v.last.text}</p>}
        </div>
        <hr className="dash-hr" />
        <div className="da-limit">
          <Head title="오늘 한도">쓴 양 / 하루 한도</Head>
          <div className="da-meters">
            {v.meters.filter((m) => m.limit).map((m) => <Meter key={m.label} {...m} />)}
            {f && <><Meter label="Firestore 읽기" used={f.read} limit={f.limits.read} /><Meter label="Firestore 쓰기" used={f.write} limit={f.limits.write} /></>}
            {v.meters.filter((m) => !m.limit).map((m) => <Meter key={m.label} {...m} />)}
          </div>
          {!f && <p className="adm-note">Firestore 사용량을 불러오지 못했습니다. 0이라는 뜻이 아닙니다.</p>}
        </div>
        <div className="da-who">
          <Head title="어디서 부르나">최근 14일</Head>
          {v.callers.length === 0 ? <p className="adm-note adm-m0">최근 14일에 부른 기록이 없습니다.</p>
            : <ShareRows className="is-stacked" label="부르는 곳별 AI 호출" rows={v.callers.map((c) => ({ k: c.label, label: c.label, n: c.n, pct: percent(c.n, v.callerTotal), count: `${num(c.n)}회` }))} />}
          <Head title="체험 AI">{t && `한 사람 ${t.periodDays}일 ${t.cap}회`}</Head>
          {t ? <Figures small items={[{ k: '체험한 사람', v: t.users }, { k: '지금 쓰는 사람', v: t.active }, { k: '곧 다 쓸 사람', v: t.nearCap }, { k: '다 쓴 사람', v: t.exhausted }, { k: `이번 ${t.periodDays}일 호출`, v: num(t.usedSum) }]} />
            : <p className="adm-note adm-m0">체험 사용량을 불러오지 못했습니다. 0이라는 뜻이 아닙니다.</p>}
        </div>
        {reads}
      </div>
    </Area>
  );
}

