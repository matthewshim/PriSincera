import { useMemo } from 'react';
import useBoxWidth from './useBoxWidth.mjs';
import { md } from './workOverviewModel.mjs';
import { GROUPS, usageView, usageGeometry, lastLabel, million, pctLabel, missingNote } from './tokenUsageModel.mjs';
import './WorkOverview.css';
import './TokenUsage.css';

/* 어드민 대시보드 「담당별 토큰 사용량」 (WL:FWaIFg7rVyj6XEHHGxyE, 2026-12-13 오너 승인 시안)
 *
 * 데이터: /admin/api/token-usage — 이 Mac 의 세션 기록을 하루 한 번 손으로 집계해 올린 값(ci/token-usage.mjs).
 * 요금이나 남은 한도가 아니라 담당끼리 견주는 크기다. 색은 담당을 따라가고, 작은 값은 이름과 숫자로 읽는다.
 */

function UsageChart({ view, labels }) {
  const [width, boxRef] = useBoxWidth();
  const g = width ? usageGeometry(view.days, view.today, width) : null;
  const { days } = view;
  return (
    <div className="wo-chartbox" ref={boxRef}>
      {g && (
        <svg className="wo-chart" width={g.W} height={g.H} viewBox={`0 0 ${g.W} ${g.H}`} role="img"
          aria-label={`하루 환산 사용량과 담당 구성, ${md(days[0].date)}부터 ${md(days[days.length - 1].date)}까지`}>
          {g.ticks.map((t) => (
            <g key={t.v}>
              <line className={t.v ? 'wo-grid' : 'wo-base'} x1={g.L} x2={g.W - g.R} y1={t.y} y2={t.y} />
              <text className="wo-axis" x={g.L - 6} y={t.y + 4} textAnchor="end">{t.v}</text>
            </g>
          ))}
          {g.bars.map((b, j) => (
            <g key={b.date}>
              <title>{b.missing ? `${md(b.date)} 집계 없음` : `${md(b.date)} 합계 ${million(b.total)}백만, ${GROUPS.map((x) => `${labels[x.k]} ${million(days[j].by[x.k])}`).join(', ')}`}</title>
              <rect className="wo-hit" x={b.x0} y={g.T} width={g.bw} height={g.ih} />
              {b.parts.map((p) => <path key={p.k} className={`tu-${p.k}`} d={p.d} />)}
              {b.label && <text className={`wo-lab${b.isToday ? ' is-today' : ''}`} x={b.cx} y={b.top} textAnchor="middle">{b.label}</text>}
              {b.missing && <text className="wo-lab is-before" x={b.cx} y={b.top} textAnchor="middle">–</text>}
              {b.showDate && <text className={`wo-axis${b.isToday ? ' is-today' : ''}`} x={b.isToday ? g.W - g.R : b.cx} y={g.H - 5} textAnchor={b.isToday ? 'end' : 'middle'}>{md(b.date)}{b.isToday ? ' 오늘' : ''}</text>}
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

/** @param usage { data, err, loading } */
export default function TokenUsage({ usage, onRetry }) {
  const { data, err, loading } = usage;
  const view = useMemo(() => usageView(data), [data]);
  const last = lastLabel(data?.lastAt);
  const labels = Object.fromEntries(GROUPS.map((g) => [g.k, g.k === 'etc' ? view?.etcLabel : g.label]));
  const top = view?.share[0]?.v || 1;

  return (
    <section className="adm-panel tu" aria-labelledby="ov-token">
      <div className="adm-panel-head">
        <h3 id="ov-token">담당별 토큰 사용량</h3>
        <span className="adm-panel-aside">
          {data ? last.text : err ? '불러오지 못함' : '불러오는 중'}
          {data && last.stale && <span className="tu-stale"> · <b className="wo-mark" aria-hidden="true">!</b>갱신 안 됨</span>}
        </span>
      </div>
      {!data && err ? (
        <div className="wo-empty" role="status">
          <b><span className="wo-mark" aria-hidden="true">!</span>사용량을 불러오지 못했습니다</b>
          <span>0이라는 뜻이 아닙니다.</span>
          <button type="button" className="admin-btn-secondary" onClick={onRetry} disabled={loading}>{loading ? '불러오는 중' : '다시 불러오기'}</button>
        </div>
      ) : !data ? <p className="adm-note adm-m0">사용량을 불러오는 중입니다.</p>
        : !view ? (
          <div className="wo-empty">
            <b>{data.lastAt ? '최근 14일에 집계된 사용량이 없습니다' : '아직 집계된 사용량이 없습니다'}</b>
            <span>{data.lastAt ? '집계가 멈춘 것일 수 있습니다.' : '하루 한 번 모으며, 첫 집계 뒤에 나타납니다.'}</span>
          </div>
        ) : (
          <>
            <div className="wo-cols is-even">
              <div>
                <div className="wo-sh"><h4>하루 환산 사용량</h4><span>백만</span></div>
                <UsageChart view={view} labels={labels} />
                <div className="wo-legend">
                  {GROUPS.map((g) => <span key={g.k}><i className={`tu-${g.k}`} aria-hidden="true" />{labels[g.k]}</span>)}
                </div>
              </div>
              <div>
                <div className="wo-sh"><h4>담당별 점유율</h4><span>{view.last === view.today ? '최근 7일' : `${md(view.shareFrom)}~${md(view.last)}`}</span></div>
                <div className="wo-rows tu-rows">
                  {view.share.map((r) => (
                    <div className="wo-row" key={r.role}>
                      <span>{r.role}</span>
                      <svg width="100%" height="12" aria-hidden="true" focusable="false"><rect className={`tu-${r.group}`} width={`${(r.v / top) * 100}%`} height="12" rx="3" /></svg>
                      <em>{pctLabel(r.pct)}</em>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <p className="adm-note adm-m0">
              환산 사용량(백만): 쓴 모델과 종류마다 무게를 달리해 합친 값입니다. 다시 읽은 대화는 가볍게, 새로 쓴 답은 무겁게 셉니다.
              요금이나 남은 한도가 아닙니다. 이 Mac에서 쓴 양만 집계하며, {view.last === view.today ? '오늘 값은 아직 모으는 중입니다.' : `${md(view.last)} 값은 집계한 때까지의 양입니다.`}{missingNote(view.days)}
            </p>
          </>
        )}
    </section>
  );
}
