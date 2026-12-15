import { Component, useId, useLayoutEffect, useState } from 'react';
import Icon from '../../common/Icon';
import useBoxWidth from '../useBoxWidth.mjs';
import { VERTICAL_BELOW, columnGeometry, countScale, dayLabels, dayTotals, rowParts, trendGeometry, weekday } from './chartModel.mjs';

/* 대시보드가 함께 쓰는 그림 부품 (WL:5IUR7TskuBK03nnFDefT). 색은 .dc-<k> 클래스가 정한다(Dashboard.css) */

const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const full = (v) => (v === null || v === undefined ? '–' : v.toLocaleString('ko-KR'));

export const MARK = { bad: ['×', '실패'], warn: ['!', '주의'], none: ['•', ''], ok: [<Icon key="ok" name="check" size={10} />, '이상 없음'] };
export function Mark({ tone }) {
  const [glyph, say] = MARK[tone];
  return <i className={`dash-mark is-${tone}`} {...(say ? { role: 'img', 'aria-label': say } : { 'aria-hidden': true })}>{glyph}</i>;
}

export function Head({ title, children }) {
  return <div className="dash-sh"><h4>{title}</h4>{children && <span>{children}</span>}</div>;
}

/** 다시 불러오기 — 부르는 동안 disabled 로 두면 키보드 초점이 사라지므로 aria-disabled 로 알리고 누름만 막는다 */
export function Retry({ onRetry, busy, className }) {
  return <button type="button" className={className} aria-disabled={busy || undefined} onClick={() => { if (!busy) onRetry(); }}>{busy ? '불러오는 중' : '다시 불러오기'}</button>;
}

/** 불러오지 못했거나 불러오는 중 — 0 이라는 뜻이 아니라고 적는다 */
export function Blocked({ what, loading, onRetry, busy }) {
  if (loading) return <p className="adm-note adm-m0">{what} 불러오는 중입니다.</p>;
  return (
    <div className="dash-empty" role="status">
      <b><Mark tone="warn" />{what} 불러오지 못했습니다</b>
      <span>0이라는 뜻이 아닙니다.</span>
      {onRetry && <Retry className="admin-btn-secondary" onRetry={onRetry} busy={busy} />}
    </div>
  );
}

/** 영역 하나가 그리다 멈춰도 나머지 대시보드는 남긴다 */
export class AreaGuard extends Component {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(err) { console.error('[dashboard]', err); }
  render() {
    if (!this.state.broken) return this.props.children;
    return <section className="adm-panel"><p className="adm-note adm-m0" role="status">{this.props.name}: 화면을 그리지 못했습니다. 값이 0이라는 뜻이 아닙니다.</p></section>;
  }
}

/** 남는 높이까지 늘어나는 차트 자리 — 그림은 자리 위에 띄워서, 그림이 자리를 다시 키우지 않는다 */
function Room({ min, children }) {
  const [h, setH] = useState(min);
  const [box, ref] = useState(null);
  useLayoutEffect(() => {
    if (!box) return undefined;
    const measure = () => setH(Math.max(min, Math.floor(box.clientHeight)));
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(box);
    return () => ro?.disconnect();
  }, [box, min]);
  return <div className="dash-room" ref={ref} style={{ minHeight: min }}>{children(h)}</div>;
}

/**
 * 날짜별 막대와 그 밑의 숫자표. 숫자는 실제 표라서 낭독기도 읽는다.
 * 안쪽 폭이 380 보다 좁으면 날짜를 세로로 놓고 막대를 표 안에 눕힌다.
 * @param series [{k,label,short,values}]  쌓는 순서대로. 값이 null 이면 '–'
 * @param rows   [{k,label,short,values,strong,flag}]  막대가 없는 줄. flag 면 0보다 클 때 빨간 밑줄
 * @param cut    이 칸 앞에 세로선을 긋고 cutLabel 을 적는다. hatch 는 빗금으로 칠할 묶음
 * @param fill   옆 칸이 더 길면 막대 그림을 늘려 끝을 맞춘다
 */
export function DayBars({ caption, dates, today, series, rows = [], lab = 78, height = 166, scale, fmt = full, cut = -1, cutLabel, hatch, tick = full, fill }) {
  const [width, boxRef] = useBoxWidth();
  const pid = useId();
  const n = dates.length, totals = dayTotals(series, n);
  const max = Math.max(0, ...totals.map((v) => v || 0));
  const paint = (k) => (k === hatch ? { fill: `url(#${pid})` } : {});
  const defs = hatch && (
    <defs><pattern id={pid} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect className="dash-hatch-bg" width="6" height="6" /><rect className="dash-hatch-line" width="2" height="6" />
    </pattern></defs>
  );
  const cls = (r, v) => [r.strong && 'is-strong', v === 0 && !r.strong && 'is-zero', (v === null || v === undefined) && 'is-zero', r.flag && v > 0 && 'is-flag'].filter(Boolean).join(' ') || undefined;
  const all = [...series.map((s) => ({ ...s, bar: true })), ...rows];
  const now = (d) => (d === today ? 'is-today' : undefined);

  let body = null;
  if (width && width < VERTICAL_BELOW) {
    const dw = 46, bw = Math.round(width * (all.length > 4 ? 0.3 : 0.38));
    body = (
      <table className="dash-vt">
        <caption className="dash-hide">{caption}</caption>
        <colgroup><col width={dw} /><col width={bw} />{all.map((r) => <col key={r.k} />)}</colgroup>
        <thead><tr><th scope="col"><span className="dash-hide">날짜</span></th><td />{all.map((r) => <th scope="col" key={r.k}>{r.bar && <i className={`dc-${r.k}`} aria-hidden="true" />}<span aria-label={r.label}>{r.short || r.label}</span></th>)}</tr></thead>
        <tbody>
          {dates.map((d, i) => (
            <tr key={d} className={now(d)}>
              <th scope="row">{d === today ? '오늘' : `${md(d)} ${weekday(d)}`}</th>
              <td className="dash-vbar">
                <svg width={bw - 8} height="12" aria-hidden="true" focusable="false">{defs}{rowParts(series, i, max, bw - 8).map((p) => <rect key={p.k} className={`dc-${p.k}`} x={p.x} width={p.w} height="12" rx="2" {...paint(p.k)} />)}</svg>
              </td>
              {all.map((r) => <td key={r.k} className={cls(r, r.values[i])}>{fmt(r.values[i])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (width) {
    const names = dayLabels(dates, (width - lab) / n), ti = dates.indexOf(today);
    const chart = (height) => {
      const g = columnGeometry({ series, n, width, lab, height, scale: scale || countScale(max) });
      return (
        <svg className="dash-chart" width={width} height={height} aria-hidden="true" focusable="false">
          {defs}
          {ti >= 0 && <path className="dash-today" d={`M${g.cols[ti].x0},${height} V6 q0,-4 4,-4 h${g.colw - 8} q4,0 4,4 V${height} Z`} />}
          {g.ticks.map((t) => (
            <g key={t.v}>
              <line className={t.v ? 'dash-grid' : 'dash-base'} x1={lab} x2={width} y1={t.y} y2={t.y} />
              <text className="dash-axis" x={lab - 8} y={t.y + 4} textAnchor="end">{tick(t.v)}</text>
            </g>
          ))}
          {g.cols.map((c, i) => c.parts.map((p) => <path key={`${dates[i]}${p.k}`} className={`dc-${p.k}`} d={p.d} {...paint(p.k)} />))}
          {g.cols.map((c, i) => (totals[i] === null ? <text key={dates[i]} className="dash-axis" x={c.cx} y={g.base - 8} textAnchor="middle">–</text> : null))}
          {cut > 0 && (
            <>
              <line className="dash-cut" x1={g.cols[cut].x0} x2={g.cols[cut].x0} y1="2" y2={g.base} />
              <text className="dash-axis" x={g.cols[cut].x0 - 5} y="11" textAnchor="end">{cutLabel}</text>
            </>
          )}
        </svg>
      );
    };
    body = (
      <>
        {fill ? <Room min={height}>{chart}</Room> : chart(height)}
        <table className="dash-ht">
          <caption className="dash-hide">{caption}</caption>
          <colgroup><col width={lab} />{dates.map((d) => <col key={d} />)}</colgroup>
          <thead><tr><td />{dates.map((d, i) => <th scope="col" key={d} className={now(d)}><b>{names[i]}</b><span>{d === today ? '오늘' : weekday(d)}</span></th>)}</tr></thead>
          <tbody>
            {all.map((r) => (
              <tr key={r.k} className={r.strong ? 'is-strong' : undefined}>
                <th scope="row">{r.bar && <i className={`dc-${r.k}${r.k === hatch ? ' is-hatch' : ''}`} aria-hidden="true" />}{r.label}</th>
                {r.values.map((v, i) => <td key={dates[i]} className={[now(dates[i]), cls(r, v)].filter(Boolean).join(' ') || undefined}>{fmt(v)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }
  return <div className={`dash-box${fill ? ' is-fill' : ''}`} ref={boxRef}>{body}</div>;
}

/** 30일 흐름 — 최고값과 마지막 값만 글자로 적는다 */
export function Trend30({ points, label, endLabel, height = 120, unit = '', showEnd = false }) {
  const [width, boxRef] = useBoxWidth();
  const g = trendGeometry(points, width, height);
  const few = (points || []).length < 2;
  return (
    <div className="dash-box" ref={boxRef}>
      {few && <p className="adm-note adm-m0">아직 쌓인 날이 모자라 흐름을 그리지 않습니다.</p>}
      {g && (
        <svg className="dash-chart" width={width} height={height} role="img"
          aria-label={`${label}. ${md(g.from)}부터 ${endLabel}까지, 최고 ${full(g.peak.value)}${unit}, ${endLabel} ${full(points.at(-1).value)}${unit}`}>
          <line className="dash-base" x1="0" x2={width} y1={g.base} y2={g.base} />
          <path className="dash-wash" d={g.area} /><path className="dash-line" d={g.line} />
          <circle className="dash-dot" cx={g.peak.x} cy={g.peak.y} r="3.5" />
          <text className="dash-val" x={g.peak.x} y={g.peak.y - 8} textAnchor={g.peak.anchor}>최고 {full(g.peak.value)}</text>
          {g.end && <circle className="dash-dot" cx={g.end.x} cy={g.end.y} r="3.5" />}
          {g.end && showEnd && <text className="dash-val" x={width} y={g.end.labelY} textAnchor="end">{full(g.end.value)}</text>}
          <text className="dash-axis" x="0" y={height - 4}>{md(g.from)}</text>
          <text className="dash-axis" x={width} y={height - 4} textAnchor="end">{endLabel}</text>
        </svg>
      )}
    </div>
  );
}

/** 이름 · 막대 · 비율 · 건수. max 를 주지 않으면 가장 큰 줄이 칸을 채운다 */
export function ShareRows({ rows, label, className = '' }) {
  const top = Math.max(1e-9, ...rows.map((r) => r.n));
  return (
    <ul className={`dash-rows ${className}`} aria-label={label}>
      {rows.map((r) => (
        <li key={r.k}>
          <span>{r.label}</span>
          <svg width="100%" height="12" aria-hidden="true" focusable="false"><rect className={`dc-${r.tone || 'data'}`} width={`${(r.n / top) * 100}%`} height="100%" rx="3" /></svg>
          <em>{r.pct}</em>
          {r.count && <small>{r.count}</small>}
        </li>
      ))}
    </ul>
  );
}

export function Figures({ items, small }) {
  return (
    <dl className={`dash-fig${small ? ' is-small' : ''}`}>
      {items.map((x) => <div key={x.k}><dt>{x.k}</dt><dd>{x.v ?? '–'}</dd>{x.d && <dd className={x.warn ? 'is-note is-warn' : 'is-note'}>{x.d}</dd>}</div>)}
    </dl>
  );
}
