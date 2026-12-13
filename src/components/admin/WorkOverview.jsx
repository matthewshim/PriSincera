import { useLayoutEffect, useState } from 'react';
import { KIND, PRODUCT, STATUS } from './worklogLabels.mjs';
import { md, nextDay, weekday, revisedLabel, chartGeometry, percent } from './workOverviewModel.mjs';
import './WorkOverview.css';

/* 어드민 대시보드 「작업 현황」 (WL:Vc6Oe6kKm8VnxBIy9tBn, 2026-12-13 오너 승인 시안)
 *
 * 데이터: /admin/api/worklog/summary(요약만) · /admin/api/opmodel/info(판 이름·개정 시각만).
 * 불러오지 못한 것과 0건을 섞지 않는다 — 실패하면 숫자 자리는 '–' 이고 이유를 적는다.
 * 색: 완료 = 초록(채움), 남은 일 = 무채 빗금. 색을 못 가려도 무늬로 갈린다. 주황은 날짜 지남에만.
 */

const SHARE = [['product', '제품'], ['kind', '종류'], ['owner', '담당']];
const shareLabel = (by, k) => (by === 'product' ? PRODUCT[k] : by === 'kind' ? KIND[k] : k) || k || '미지정';

function Stat({ label, value, note, warn }) {
  return (
    <div className={`wo-stat${warn ? ' is-warn' : ''}`}>
      <div className="wo-k">{label}</div>
      <div className="wo-v">{value}</div>
      <div className="wo-d">{warn && <b className="wo-mark" aria-hidden="true">!</b>}{note}</div>
    </div>
  );
}

function DaysChart({ days, today }) {
  const [width, setWidth] = useState(0);
  const [box, boxRef] = useState(null);
  useLayoutEffect(() => {
    if (!box) return undefined;
    const measure = () => setWidth(Math.round(box.clientWidth));
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(box);
    return () => ro?.disconnect();
  }, [box]);

  const g = width ? chartGeometry(days, today, width) : null;
  const done = days.reduce((n, d) => n + d.done, 0);
  const left = days.reduce((n, d) => n + d.left, 0);
  return (
    <div className="wo-chartbox" ref={boxRef}>
      {g && (
        <svg className="wo-chart" width={g.W} height={g.H} viewBox={`0 0 ${g.W} ${g.H}`} role="img"
          aria-label={`${md(days[0].date)}부터 ${md(days[days.length - 1].date)}까지 날짜별 작업. 완료 ${done}건, 남은 일 ${left}건`}>
          <defs>
            <pattern id="wo-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect className="wo-hatch-bg" width="5" height="5" /><rect className="wo-hatch-line" width="2" height="5" />
            </pattern>
          </defs>
          {g.ticks.map((v) => (
            <g key={v}>
              <line className={v ? 'wo-grid' : 'wo-base'} x1={g.L} x2={g.W - g.R} y1={g.y(v)} y2={g.y(v)} />
              <text className="wo-axis" x={g.L - 6} y={g.y(v) + 4} textAnchor="end">{v}</text>
            </g>
          ))}
          {g.bars.map((b) => (
            <g key={b.date}>
              <title>{`${md(b.date)} ${b.before ? '기록 전' : `완료 ${b.done}건, 남은 일 ${b.left}건`}`}</title>
              {b.isToday && <rect className="wo-today" x={b.x0} y={g.T - 16} width={g.bw} height={g.ih + 16} rx="4" />}
              <rect className="wo-hit" x={b.x0} y={g.T} width={g.bw} height={g.ih} />
              {b.donePath && <path className="wo-done" d={b.donePath} />}
              {b.leftPath && <path className="wo-left" d={b.leftPath} />}
              {b.isToday && <text className="wo-lab is-today" x={b.cx} y={g.T - 21} textAnchor="middle">오늘</text>}
              {b.label && <text className={`wo-lab${b.isToday ? ' is-today' : ''}${b.before ? ' is-before' : ''}`} x={b.cx} y={b.labelY} textAnchor="middle">{b.label}</text>}
              {b.beforeLines && (
                <text className="wo-lab is-before" x={b.cx} y={b.labelY - 13} textAnchor="middle">기록<tspan x={b.cx} dy="13">전</tspan></text>
              )}
              {b.showDate && (
                <>
                  <text className={`wo-axis${b.isToday ? ' is-today' : ''}`} x={b.cx} y={g.H - 20} textAnchor="middle">{md(b.date)}</text>
                  <text className="wo-axis" x={b.cx} y={g.H - 5} textAnchor="middle">{weekday(b.date)}</text>
                </>
              )}
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

function Failed({ onRetry, busy }) {
  return (
    <div className="wo-empty" role="status">
      <b><span className="wo-mark" aria-hidden="true">!</span>작업 일지를 불러오지 못했습니다</b>
      <span>0건이라는 뜻이 아닙니다.</span>
      <button type="button" className="admin-btn-secondary" onClick={onRetry} disabled={busy}>{busy ? '불러오는 중' : '다시 불러오기'}</button>
    </div>
  );
}

/**
 * @param work    { data, err, loading } — /worklog/summary
 * @param op      null(열람 권한 없음 — 줄을 그리지 않는다) | { data, err } — /opmodel/info
 */
export default function WorkOverview({ work, op, onRetry, onOpenWorklog, onOpenItem, onOpenOpmodel }) {
  const [by, setBy] = useState('product');
  const d = work.data;
  const c = d?.counts;
  const waiting = !d && !work.err;
  const n = (v) => (c ? v : '–');
  const fail = work.err ? '불러오지 못했습니다' : '불러오는 중';
  const hasDays = d && d.days.some((x) => x.done + x.left > 0);
  const rows = d ? d.share[by] : [];
  const top = Math.max(1, ...rows.map((r) => r.n));
  const last = d?.days[d.days.length - 1].date;

  return (
    <section className="adm-panel wo" aria-labelledby="ov-work">
      <div className="adm-panel-head">
        <h3 id="ov-work">작업 현황</h3>
        <button type="button" className="wo-link" onClick={onOpenWorklog}>작업 일지 열기 ›</button>
      </div>

      <div className="wo-stats">
        <Stat label="내 확인 대기" value={n(c?.qa)} note={c ? '육안 QA 대기 기준' : fail} />
        <Stat label="진행 중" value={n(c?.inProgress)} note={c ? '전체 기간' : fail} />
        <Stat label="오늘 완료" value={n(c?.doneToday)} note={c ? `오늘 작업 ${c.allToday}건 가운데` : fail} />
        <Stat label="날짜 지남" value={n(c?.overdue)} warn={c?.overdue > 0}
          note={!c ? fail : !c.overdue ? '밀린 일이 없습니다' : c.overdue === 1 ? `${md(c.overdueSince)} 예정이던 일` : `가장 오래된 것은 ${md(c.overdueSince)} 예정`} />
      </div>

      <div className="wo-cols">
        <div>
          <div className="wo-sh"><h4>날짜별 작업</h4><span>{work.err ? '불러오지 못함' : '최근 7일과 앞으로 7일'}</span></div>
          {work.err && !d ? <Failed onRetry={onRetry} busy={work.loading} />
            : waiting ? <p className="adm-note adm-m0">작업 일지를 불러오는 중입니다.</p>
              : !hasDays ? (
                <div className="wo-empty"><b>이 기간에 등록된 작업이 없습니다</b><span>작업 일지에 등록하면 여기에 나타납니다.</span></div>
              ) : (
                <>
                  <DaysChart days={d.days} today={d.today} />
                  <div className="wo-legend">
                    <span><i className="is-done" aria-hidden="true" />완료</span>
                    <span><i className="is-left" aria-hidden="true" />남은 일(진행·예정)</span>
                  </div>
                </>
              )}
          {d && d.later > 0 && <p className="adm-note">{md(nextDay(last))} 이후에 {d.later}건이 더 있습니다.</p>}
          {d?.truncated && <p className="adm-note adm-fail">항목이 많아 일부만 셌습니다. 정확한 수는 작업 일지에서 확인하세요.</p>}
        </div>
        <div>
          <div className="wo-sh">
            <h4>어디에 쓰고 있나</h4>
            <div className="wo-seg" role="group" aria-label="나누는 기준">
              {SHARE.map(([k, l]) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>{l}</button>)}
            </div>
          </div>
          {rows.length > 0 ? (
            <>
              <div className={`wo-rows${by === 'owner' ? ' is-wide' : ''}`}>
                {rows.map((r) => (
                  <div className="wo-row" key={r.k}>
                    <span>{shareLabel(by, r.k)}</span>
                    <svg width="100%" height="12" aria-hidden="true" focusable="false"><rect className="wo-bar" width={`${(r.n / top) * 100}%`} height="12" rx="3" /></svg>
                    <em>{percent(r.n, d.share.total)}</em>
                    <small>{r.n}건</small>
                  </div>
                ))}
              </div>
              <p className="adm-note">최근 7일 작업 {d.share.total}건 기준</p>
            </>
          ) : (
            <p className="adm-note adm-m0">{d ? '최근 7일에 등록된 작업이 없습니다.' : `${fail}${work.err ? '. 0건이라는 뜻이 아닙니다.' : '입니다.'}`}</p>
          )}
        </div>
      </div>

      <div className="wo-sh"><h4>주요 작업</h4><span>날짜 지남 먼저, 다음은 등급순</span></div>
      {d && d.top.length > 0 ? (
        <div className="wo-list">
          {d.top.map((x) => (
            <button type="button" key={x.id} className="wo-item" onClick={() => onOpenItem(x)}>
              <span className={`wo-s${x.overdue ? ' is-warn' : ''}`}>{x.overdue ? <><b className="wo-mark" aria-hidden="true">!</b>날짜 지남</> : STATUS[x.status] || x.status}</span>
              <span className="wo-t">{x.title}</span>
              <span className="wo-o">{x.owner}</span>
              <span className="wo-chev" aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="adm-note adm-m0">{d ? '남은 작업이 없습니다.' : `${fail}${work.err ? '. 작업이 없다는 뜻이 아닙니다.' : '입니다.'}`}</p>
      )}

      {op && (
        <div className="wo-op">
          <span>운영 체계</span>
          {op.data?.label && <b>{op.data.label}</b>}
          <span>{op.data ? revisedLabel(op.data.updatedAt) : op.err ? '개정 시각을 불러오지 못했습니다' : '불러오는 중'}</span>
          <button type="button" className="wo-link" onClick={onOpenOpmodel}>보기 ›</button>
        </div>
      )}
    </section>
  );
}
