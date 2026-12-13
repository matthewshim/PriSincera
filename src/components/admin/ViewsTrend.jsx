import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import './ViewsTrend.css';

/* 어드민 개요 Q4 「콘텐츠가 읽히고 있나」 — 일자별 추이 (2026-12-08, 시안 views_mock 정본)
 *
 * 데이터: /admin/api/{builderslog,plannersview}/stats 의 글별 { total, daily, series[30] }.
 *   series 는 서버가 KST 30일(오늘 포함)로 준다 — 14일/30일 전환은 여기서 뒤에서 자른다.
 * 그래프 SVG 는 컨테이너의 **실제 px 폭**으로 그린다(viewBox = 렌더 크기). viewBox 축소로
 *   글자가 작아지지 않게 하려는 것이고, 크기가 바뀌면 ResizeObserver 로 다시 그린다.
 * 색은 CSS 클래스로만 준다(.vt-pv / .vt-bl) — 섹션 색: PV 아래, BL 위.
 */

/* 앰버 선 — 이 날짜(KST)부터 조회 기록에서 내부·자동화 브라우저가 빠진다(shouldRecordView 배포일).
   선은 이 날짜 막대의 **앞**에 그린다. 화면 각주와 범례가 이 상수 하나를 읽는다. */
export const INTERNAL_EXCLUDED_FROM = '2026-12-08';

const SECTIONS = { pv: "Planner's View", bl: "Builder's Log" };
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const weekday = (iso) => WEEK[new Date(`${iso}T00:00:00Z`).getUTCDay()];
const fmt = (n) => n.toLocaleString('ko-KR');
const sum = (a) => a.reduce((x, y) => x + y, 0);

/** 글 목록(메타 ∪ 집계 문서) — 메타에 없는 집계 문서도 버리지 않는다(slug 를 제목으로) */
function buildArticles(blMeta, pvMeta, blStats, pvStats) {
  const out = [];
  for (const [sec, meta, stats] of [['bl', blMeta, blStats], ['pv', pvMeta, pvStats]]) {
    const seen = new Set();
    for (const a of meta || []) {
      seen.add(a.slug);
      out.push({ sec, slug: a.slug, title: (typeof a.title === 'object' ? a.title.ko : a.title) || a.slug, pub: a.date || null,
        label: sec === 'bl' ? `BL ch.${a.chapterNo}` : (a.series?.order ? `PV ${a.series.order}편` : 'PV'), st: stats?.[a.slug] });
    }
    for (const [slug, st] of Object.entries(stats || {})) if (!seen.has(slug)) out.push({ sec, slug, title: slug, pub: null, label: null, st });
  }
  return out;
}

export default function ViewsTrend({ blMeta, pvMeta, blStats, pvStats, blOk, pvOk }) {
  const [days, setDays] = useState(14);
  const [sec, setSec] = useState('all');
  const [hover, setHover] = useState(null);
  const [width, setWidth] = useState(0);
  /* 차트 상자는 집계가 도착한 뒤에야 생긴다 — 마운트 1회 effect 로 재면 상자가 없을 때 재고 끝나
     SVG 가 영영 안 그려진다(로딩 순서에 따라 재현). 콜백 ref 로 상자가 붙는 순간부터 잰다. */
  const [box, boxRef] = useState(null);
  const tipRef = useRef(null);
  const [more, setMore] = useState(false);   // 자세히 — 펼치기 전에는 막대와 범례만

  useLayoutEffect(() => {
    if (!box) return undefined;
    const measure = () => setWidth(Math.round(box.clientWidth));
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(box);
    return () => ro?.disconnect();
  }, [box]);

  const articles = useMemo(() => buildArticles(blMeta, pvMeta, blStats, pvStats), [blMeta, pvMeta, blStats, pvStats]);
  // 서버 30일 날짜축 — 어느 글이든 series 가 있으면 그 날짜를 쓴다
  const allDates = useMemo(() => (articles.find((a) => a.st?.series?.length)?.st.series || []).map((x) => x.date), [articles]);
  /* 일별 기록이 남아 있는 첫 날 — 응답 series 전체(두 섹션)에서 v>0 인 가장 이른 날짜. 하드코딩하지 않는다:
     2026-12-08 실측은 11/30 이었다(구 평면 필드가 남아 있지 않음). 첫날이 창의 맨 앞이면 그 전에도
     기록이 있을 수 있으므로 "그 전은 0" 문장을 쓰지 않는다. */
  const firstRecorded = useMemo(() => {
    let first = null;
    for (const a of articles) for (const x of a.st?.series || []) if (x.v > 0 && (!first || x.date < first)) first = x.date;
    return first;
  }, [articles]);

  const view = useMemo(() => {
    const N = allDates.length;
    if (!N) return null;
    const n = Math.min(days, N);
    const from = N - n;
    const secs = sec === 'all' ? ['pv', 'bl'] : [sec];
    const vals = (a) => (a.st?.series || []).map((x) => x.v);
    const picked = articles.filter((a) => secs.includes(a.sec));
    const ds = allDates.slice(from);
    const bySec = Object.fromEntries(secs.map((s) => [s, ds.map((_, j) => sum(picked.filter((a) => a.sec === s).map((a) => vals(a)[from + j] || 0)))]));
    const tot = ds.map((_, j) => sum(secs.map((s) => bySec[s][j])));
    const total = sum(tot);
    const prevFrom = from - n;
    const prev = prevFrom >= 0 ? sum(picked.map((a) => sum(vals(a).slice(prevFrom, from)))) : null;
    const peak = tot.indexOf(Math.max(...tot));
    const events = {};
    for (const a of picked) if (a.pub && a.label && ds.includes(a.pub)) (events[a.pub] ||= []).push(a.label);
    const rows = picked.map((a) => {
      const d = vals(a).slice(from);
      return { ...a, d, today: d[d.length - 1] || 0, s: sum(d), total: a.st?.total || 0 };
    }).sort((p, q) => q.s - p.s || q.total - p.total).slice(0, 10);
    return { n, ds, secs, bySec, tot, total, prev, peak, events, rows };
  }, [allDates, articles, days, sec]);

  // 툴팁 위치 — 인라인 style 대신 ref 로(패턴 예산)
  const geo = useMemo(() => {
    if (!view || !width) return null;
    const W = Math.max(300, width), narrow = W < 560;
    const H = !more ? 180 : narrow ? 220 : 280, L = 28, R = 6, T = narrow || !more ? 10 : 26, B = 26;
    const iw = W - L - R, ih = H - T - B;
    const max = Math.max(4, ...view.tot);
    const step = max <= 10 ? 2 : max <= 20 ? 5 : max <= 50 ? 10 : max <= 100 ? 20 : 50;
    const ymax = Math.ceil(max / step) * step;
    const bw = iw / view.n, gap = Math.max(2, bw * 0.28), barw = bw - gap;
    return { W, H, L, R, T, B, iw, ih, step, ymax, bw, gap, barw, narrow: narrow || !more, y: (v) => T + ih - (v / ymax) * ih };
  }, [view, width, more]);

  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip || !geo || hover === null) return;
    const xpx = geo.L + hover * geo.bw + geo.bw / 2;
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(Math.max(0, xpx - tw / 2), geo.W - tw)}px`;
  }, [hover, geo]);

  const failed = [[pvOk, SECTIONS.pv], [blOk, SECTIONS.bl]].filter(([ok]) => ok === false).map(([, l]) => l);

  const head = (aside) => (
    <div className="adm-panel-head">
      <h3 id="ov-q4">콘텐츠 조회</h3>
      <span className="adm-panel-aside">{aside}</span>
    </div>
  );

  if (!view) {
    return (
      <section className="adm-panel" aria-labelledby="ov-q4">
        {head(failed.length ? '불러오지 못함' : blOk === undefined ? '불러오는 중' : '일자별 기록 없음')}
        <p className="adm-note">{failed.length ? '일자별 기록을 불러오지 못했습니다. 0회라는 뜻이 아닙니다.'
          : blOk === undefined ? '조회 기록을 불러오는 중입니다.' : '아직 남아 있는 일자별 기록이 없습니다.'}</p>
      </section>
    );
  }

  const { n, ds, secs, bySec, tot, total, prev, peak, events, rows } = view;
  const change = prev ? Math.round(((total - prev) / prev) * 100) : null;
  const today = ds[ds.length - 1];
  const cutIdx = ds.indexOf(INTERNAL_EXCLUDED_FROM);
  const cutBefore = cutIdx >= 0 ? cutIdx : (INTERNAL_EXCLUDED_FROM > today ? n : -1);

  const bars = [];
  if (geo) {
    const { L, T, ih, bw, gap, barw, y } = geo;
    ds.forEach((date, j) => {
      let acc = 0;
      const x = L + j * bw + gap / 2;
      secs.forEach((s, si) => {
        const v = bySec[s][j];
        if (!v) return;
        const y0 = y(acc), y1 = y(acc + v);
        acc += v;
        const top = secs.slice(si + 1).every((o) => !bySec[o][j]);
        const h = Math.max(0, (y0 - y1) - (si ? 2 : 0));   // 아래 세그먼트와 2px 간격
        const r = Math.min(4, h, barw / 2);
        bars.push(top
          ? <path key={`${date}${s}`} className={`vt-${s}`} d={`M${x},${y1 + h} V${y1 + r} q0,-${r} ${r},-${r} H${x + barw - r} q${r},0 ${r},${r} V${y1 + h} Z`} />
          : <rect key={`${date}${s}`} className={`vt-${s}`} x={x} y={y1} width={barw} height={h} />);
      });
      bars.push(<rect key={`hit${date}`} className={`vt-hit${hover === j ? ' is-on' : ''}`} x={L + j * bw} y={T} width={bw} height={ih}
        onMouseEnter={() => setHover(j)} onTouchStart={() => setHover(j)} />);
    });
  }
  const lblEvery = geo ? Math.max(1, Math.ceil(44 / geo.bw)) : 1;
  const sw = 64, sh = 26;

  return (
    <section className="adm-panel vt" aria-labelledby="ov-q4">
      {head(`최근 ${n}일${sec === 'all' ? '' : ` · ${SECTIONS[sec]}`} · ${fmt(total)}회`)}
      {secs.length > 1 && (
        <div className="vt-legend">
          <span><i className="vt-sw vt-pv-bg" />{SECTIONS.pv}</span>
          <span><i className="vt-sw vt-bl-bg" />{SECTIONS.bl}</span>
        </div>
      )}
      {failed.length > 0 && <p className="adm-note adm-m0">{failed.join(', ')} 조회는 불러오지 못해 차트에 없습니다. 0회라는 뜻이 아닙니다.</p>}
      <div className="vt-chartbox" ref={boxRef} onMouseLeave={() => setHover(null)}>
        {geo && (
          <svg className="vt-chart" width={geo.W} height={geo.H} viewBox={`0 0 ${geo.W} ${geo.H}`} role="img"
            aria-label={`최근 ${n}일 일자별 조회수 누적 막대 — 합계 ${total}회`}>
            <g className="vt-axis">
              {Array.from({ length: geo.ymax / geo.step + 1 }, (_, i) => i * geo.step).map((v) => (
                <g key={v}>
                  <line className={v ? 'vt-grid' : 'vt-base'} x1={geo.L} x2={geo.W - geo.R} y1={geo.y(v)} y2={geo.y(v)} />
                  <text x={geo.L - 6} y={geo.y(v) + 4} textAnchor="end">{v}</text>
                </g>
              ))}
              {ds.map((d, j) => ((n - 1 - j) % lblEvery === 0
                ? <text key={d} x={geo.L + j * geo.bw + geo.bw / 2} y={geo.H - 10} textAnchor="middle">{md(d)}</text> : null))}
            </g>
            {more && ds.map((d, j) => events[d] ? (
              <g key={`ev${d}`}>
                <line className="vt-publine" x1={geo.L + j * geo.bw + geo.bw / 2} x2={geo.L + j * geo.bw + geo.bw / 2} y1={geo.T - 4} y2={geo.T + geo.ih} />
                {!geo.narrow && <text className="vt-publabel" x={geo.L + j * geo.bw + geo.bw / 2} y={geo.T - 8} textAnchor="middle">{events[d].join(' · ')}</text>}
              </g>
            ) : null)}
            {more && cutBefore >= 0 && (
              <line className="vt-cutline" x1={geo.L + cutBefore * geo.bw - 1} x2={geo.L + cutBefore * geo.bw - 1} y1={geo.T} y2={geo.T + geo.ih} />
            )}
            {bars}
          </svg>
        )}
        <div className={`vt-tip${hover !== null ? ' is-on' : ''}`} ref={tipRef} role="status" aria-live="polite">
          {hover !== null && ds[hover] && (
            <>
              <b>{md(ds[hover])} ({weekday(ds[hover])}){events[ds[hover]] ? ` · ${events[ds[hover]].join(' · ')}` : ''}</b>
              {secs.map((s) => (
                <div className="vt-row" key={s}><span><i className={`vt-sw vt-${s}-bg`} />{SECTIONS[s]}</span><span className="vt-num">{bySec[s][hover]}</span></div>
              ))}
              {secs.length > 1 && <div className="vt-row is-sum"><span>합계</span><span className="vt-num">{tot[hover]}</span></div>}
            </>
          )}
        </div>
      </div>

      <details className="adm-more" onToggle={(e) => setMore(e.currentTarget.open)}>
        <summary>자세히</summary>
      <div className="vt-legend">
        <span><span className="vt-cut is-pub" />글 발행일</span>
        <span><span className="vt-cut" />여기부터 내부 방문 제외 ({md(INTERNAL_EXCLUDED_FROM)}~)</span>
      </div>

      <div className="vt-filters" role="group" aria-label="보기 조건">
        <div className="vt-seg">
          {[14, 30].map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{d}일</button>)}
        </div>
        <div className="vt-seg">
          {[['all', '전체'], ['pv', SECTIONS.pv], ['bl', SECTIONS.bl]].map(([k, l]) =>
            <button key={k} type="button" aria-pressed={sec === k} onClick={() => { setSec(k); setHover(null); }}>{l}</button>)}
        </div>
      </div>

      <div className="vt-tiles">
        <div className="vt-tile"><div className="vt-k">{n}일 조회</div><div className="vt-v">{fmt(total)}</div>
          <div className="vt-d">{change === null ? '직전 기간 데이터 없음' : `직전 ${n}일 대비 ${change >= 0 ? '+' : ''}${change}%`}</div></div>
        <div className="vt-tile"><div className="vt-k">오늘</div><div className="vt-v">{fmt(tot[tot.length - 1])}</div>
          <div className="vt-d">{md(today)} ({weekday(today)})</div></div>
        <div className="vt-tile"><div className="vt-k">하루 평균</div><div className="vt-v">{(total / n).toFixed(1)}</div>
          <div className="vt-d">{n}일 기준</div></div>
        <div className="vt-tile"><div className="vt-k">가장 많이 읽힌 날</div><div className="vt-v">{tot[peak] ? md(ds[peak]) : '-'}</div>
          <div className="vt-d">{tot[peak] ? `${fmt(tot[peak])}회 · ${events[ds[peak]]?.join(' · ') || `${weekday(ds[peak])}요일`}` : '조회 없음'}</div></div>
      </div>

      <div className="admin-table-wrap vt-tablewrap">
        <table className="admin-table vt-table">
          <thead>
            <tr><th className="vt-col-sec">섹션</th><th>아티클</th><th>{n}일 추이</th><th className="is-num vt-col-today">오늘</th><th className="is-num">{n}일</th><th className="is-num">누적</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const mx = Math.max(1, ...r.d);
              const px = (i) => (r.d.length > 1 ? (i / (r.d.length - 1)) * (sw - 4) + 2 : sw / 2);
              const py = (v) => sh - 3 - (v / mx) * (sh - 6);
              const last = r.d.length - 1;
              return (
                <tr key={r.sec + r.slug}>
                  <td className="vt-col-sec"><span className="adm-sec-tag">{r.sec === 'pv' ? 'PV' : 'BL'}</span></td>
                  <td className="admin-subject-cell"><span className="vt-title" title={r.title}>{r.title}</span><div className="adm-sec-tag vt-slug">{r.slug}</div></td>
                  <td>
                    <svg className="vt-spark" width={sw} height={sh} viewBox={`0 0 ${sw} ${sh}`} role="img" aria-label={`${r.title} ${n}일 추이`}>
                      <polyline className={`vt-line-${r.sec}`} points={r.d.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ')} />
                      <circle className={`vt-dot-${r.sec}`} cx={px(last)} cy={py(r.d[last] || 0)} r="3" />
                    </svg>
                  </td>
                  <td className="is-num vt-col-today">{r.today}</td>
                  <td className="is-num"><strong>{r.s}</strong></td>
                  <td className="is-num">{r.total}</td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={6} className="adm-note">집계된 조회가 없습니다.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="adm-note">
        세로 점선은 <strong>글 발행일</strong>입니다. 주황 점선({md(INTERNAL_EXCLUDED_FROM)}) 이후는 <strong>내부 방문(어드민·내부 표시 브라우저)을 뺀 값</strong>이고,
        그 이전 기록은 내부·외부를 나눌 수 없어 그대로 둡니다.
        {firstRecorded && firstRecorded > allDates[0] && (
          <> 일별 기록은 <strong>{md(firstRecorded)}</strong>부터 남아 있어 그 전 날짜는 0으로 보입니다(누적에는 포함).</>
        )}
      </p>
      </details>
    </section>
  );
}
