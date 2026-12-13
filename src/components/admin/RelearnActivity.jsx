import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { STAGES, sliceActivity, funnelNote, subscriberNetLabel, lastSendView } from './relearnModel.mjs';
import './RelearnActivity.css';

/* 어드민 개요 「ReLearn이 쓰이고 있나」 — '최근 데일리 발송 추이' 자리 (2026-12-08, 시안 relearn_mock 정본)
 *
 * 데이터: /admin/api/relearn/activity — GA4 가 센 ReLearn 루프·메일 유입(30일) + 구독자 요약.
 *   발송 결과는 '어제 발송' 한 칸으로 줄였다(자세한 건 Q1). 그 칸은 대시보드가 이미 읽는 emailLogs 최신 1건.
 * 색: ReLearn cyan 단일 색조 + 틴트 사다리(단계가 깊을수록 옅다). 색마다 뜻 하나.
 * 그래프 SVG 는 ViewsTrend 와 같이 컨테이너의 실제 px 폭으로 그린다.
 * 이용자가 적은 지금은 % 를 만들지 않는다 — 사람 수만(relearnModel.mjs PCT_MIN_BASE).
 */

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const weekday = (iso) => WEEK[new Date(`${iso}T00:00:00Z`).getUTCDay()];
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

function WarnIcon() {
  return (
    <svg className="adm-fail-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M8 1.5 15 14H1z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 6v3.5M8 11.5v.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export default function RelearnActivity({ data, loadError, lastLog, logOk }) {
  const [n, setN] = useState(14);
  const [hover, setHover] = useState(null);
  const [width, setWidth] = useState(0);
  /* 차트 상자는 응답이 온 뒤에야 생긴다 — 콜백 ref 로 붙는 순간부터 잰다(ViewsTrend 와 같은 이유) */
  const [box, boxRef] = useState(null);
  const tipRef = useRef(null);

  useLayoutEffect(() => {
    if (!box) return undefined;
    const measure = () => setWidth(Math.round(box.clientWidth));
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(box);
    return () => ro?.disconnect();
  }, [box]);

  const view = useMemo(() => sliceActivity(data?.ga4, n), [data, n]);

  const geo = useMemo(() => {
    if (!view || !width) return null;
    const W = Math.max(260, width), narrow = W < 520;
    const H = narrow ? 190 : 220, L = 26, R = 4, T = 10, B = 24;
    const iw = W - L - R, ih = H - T - B;
    const max = Math.max(4, ...view.daily.map((d) => d.active));
    const step = max <= 10 ? 2 : max <= 20 ? 5 : max <= 50 ? 10 : max <= 100 ? 20 : 50;
    const ymax = Math.ceil(max / step) * step;
    const bw = iw / view.daily.length, gap = Math.max(2, bw * 0.3), barw = bw - gap;
    return { W, H, L, R, T, B, iw, ih, step, ymax, bw, gap, barw, y: (v) => T + ih - (v / ymax) * ih };
  }, [view, width]);

  // 툴팁 위치 — 인라인 style 대신 ref 로(패턴 예산)
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip || !geo || hover === null) return;
    const xpx = geo.L + hover * geo.bw + geo.bw / 2;
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(Math.max(0, xpx - tw / 2), geo.W - tw)}px`;
  }, [hover, geo]);

  const subs = data?.subscribers;
  const send = lastSendView(lastLog, kstToday());
  const ga4Error = loadError || (data && !data.ga4?.ok ? data.ga4?.error || '알 수 없는 오류' : null);

  const mailRow = (
    <div className="rla-mail">
      <div className="rla-tile">
        <div className="rla-k">구독자</div>
        {subs?.ok ? (
          <>
            <div className="rla-v">{subs.active.toLocaleString('ko-KR')}</div>
            <div className="rla-d">{subscriberNetLabel(subs.windows?.[n], n)}</div>
          </>
        ) : (
          <><div className="rla-v is-none">—</div><div className="rla-d">{subs ? `구독자를 읽지 못했습니다 — ${subs.error}` : '불러오지 못했습니다'}</div></>
        )}
      </div>
      <div className="rla-tile">
        <div className="rla-k">메일 링크로 온 방문 (일별)</div>
        {view ? (
          <>
            {(() => {
              const sw = 200, sh = 34, d = view.daily, mx = Math.max(1, ...d.map((x) => x.mail));
              const px = (i) => (d.length > 1 ? 2 + (i / (d.length - 1)) * (sw - 6) : sw / 2);
              const py = (v) => sh - 4 - (v / mx) * (sh - 10);
              const last = d.length - 1;
              return (
                <svg className="rla-spark" width={sw} height={sh} viewBox={`0 0 ${sw} ${sh}`} role="img" aria-label={`메일 링크 방문 ${n}일 일별 추이`}>
                  <polyline className="rla-line" points={d.map((x, i) => `${px(i).toFixed(1)},${py(x.mail).toFixed(1)}`).join(' ')} />
                  <circle className="rla-dot" cx={px(last)} cy={py(d[last]?.mail || 0)} r="3" />
                </svg>
              );
            })()}
            <div className="rla-d">{n}일 합계 {view.mailSum}회</div>
          </>
        ) : (
          <><div className="rla-v is-none">—</div><div className="rla-d">GA4 값이 없어 비워 둡니다</div></>
        )}
      </div>
      <div className="rla-tile">
        <div className="rla-k">{send ? send.label : '최근 발송'}</div>
        {send ? (
          <>
            <div className={`rla-v${send.failed ? ' is-warn' : ''}`}>{send.ok} / {send.total}</div>
            <div className={`rla-d${send.failed ? ' is-warn' : ''}`}>
              {send.failed ? <><WarnIcon />실패 {send.failed}건 · 상세는 &lsquo;자동화 실행&rsquo;</> : '성공 · 상세는 ‘자동화 실행’'}
            </div>
          </>
        ) : (
          <><div className="rla-v is-none">—</div><div className="rla-d">{logOk ? '발송 기록 없음' : logOk === false ? '불러오지 못했습니다' : '불러오는 중'}</div></>
        )}
      </div>
    </div>
  );

  const head = (
    <div className="adm-panel-head">
      <h3 id="ov-relearn">ReLearn 활동</h3>
      <span className="adm-panel-aside">{view ? `최근 ${n}일 · GA4 · 내부 방문 제외` : ga4Error ? 'GA4 조회 실패' : '불러오는 중'}</span>
    </div>
  );

  if (!view) {
    return (
      <section className="adm-panel rla" aria-labelledby="ov-relearn">
        {head}
        {ga4Error ? (
          <p className="adm-note adm-m0 adm-fail" role="status"><WarnIcon />GA4를 읽지 못했습니다 — {ga4Error}</p>
        ) : (
          <p className="adm-note adm-m0">GA4 집계를 불러오는 중입니다.</p>
        )}
        {mailRow}
      </section>
    );
  }

  const { daily, active, prev, stages, returning7, mailSum } = view;
  const ref = stages[3].v;
  const top = Math.max(1, ...stages.map((s) => s.v));
  const lblEvery = geo ? Math.max(1, Math.ceil(42 / geo.bw)) : 1;

  return (
    <section className="adm-panel rla" aria-labelledby="ov-relearn">
      {head}
        <div>
          <div className="rla-sub">루프 단계별 인원 <span>{n}일 · 사람 수</span></div>
          <div className="rla-fun">
            {stages.map((s, i) => (
              <div key={s.k}>
                <div className="rla-fun-r">
                  <span>{s.label}</span>
                  <svg className="rla-fun-bar" width="100%" height="14" aria-hidden="true" focusable="false">
                    <rect className="rla-fun-track" width="100%" height="14" rx="4" />
                    {s.v > 0 && <rect className={`rla-c-${s.k}`} width={`${(s.v / top) * 100}%`} height="14" rx="4" />}
                  </svg>
                  <span className="rla-fun-n">{s.v}</span>
                </div>
                {i < stages.length - 1 && funnelNote(s.v, stages[i + 1].v) && (
                  <div className="rla-fun-drop">{funnelNote(s.v, stages[i + 1].v)}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      <details className="adm-more">
        <summary>자세히</summary>
      <div className="rla-seg" role="group" aria-label="기간">
        {[14, 30].map((d) => <button key={d} type="button" aria-pressed={n === d} onClick={() => { setN(d); setHover(null); }}>{d}일</button>)}
      </div>

      <div className="rla-tiles">
        <div className="rla-tile"><div className="rla-k">{n}일 활동한 사람</div><div className="rla-v">{active}</div>
          <div className="rla-d">{prev === null ? '직전 기간 데이터 없음' : `직전 ${n}일 ${prev}명`}</div></div>
        <div className="rla-tile"><div className="rla-k">다시 온 사람</div><div className="rla-v">{returning7}</div>
          <div className="rla-d">최근 7일 · 재방문자</div></div>
        <div className="rla-tile"><div className="rla-k">회고까지 간 사람</div><div className="rla-v">{ref}</div>
          <div className="rla-d">루프 끝까지</div></div>
        <div className="rla-tile"><div className="rla-k">메일로 들어온 방문</div><div className="rla-v">{mailSum}</div>
          <div className="rla-d">{n}일 · 메일 링크 클릭 후 방문</div></div>
      </div>

        <div>
          <div className="rla-sub">일별 활동한 사람 <span>막대를 누르면 단계별 인원</span></div>
          <div className="rla-chartbox" ref={boxRef} onMouseLeave={() => setHover(null)}>
            {geo && (
              <svg className="rla-chart" width={geo.W} height={geo.H} viewBox={`0 0 ${geo.W} ${geo.H}`} role="img"
                aria-label={`최근 ${n}일 일별 활동한 사람 수 막대그래프`}>
                <g className="rla-axis">
                  {Array.from({ length: geo.ymax / geo.step + 1 }, (_, i) => i * geo.step).map((v) => (
                    <g key={v}>
                      <line className={v ? 'rla-gridline' : 'rla-base'} x1={geo.L} x2={geo.W - geo.R} y1={geo.y(v)} y2={geo.y(v)} />
                      <text x={geo.L - 6} y={geo.y(v) + 4} textAnchor="end">{v}</text>
                    </g>
                  ))}
                  {daily.map((d, j) => ((daily.length - 1 - j) % lblEvery === 0
                    ? <text key={d.date} x={geo.L + j * geo.bw + geo.bw / 2} y={geo.H - 7} textAnchor="middle">{md(d.date)}</text> : null))}
                </g>
                {daily.map((d, j) => {
                  const x = geo.L + j * geo.bw + geo.gap / 2, h = geo.y(0) - geo.y(d.active), r = Math.min(4, h, geo.barw / 2);
                  return (
                    <g key={d.date}>
                      {h > 0 && <path className="rla-bar" d={`M${x},${geo.y(0)} V${geo.y(d.active) + r} q0,-${r} ${r},-${r} H${x + geo.barw - r} q${r},0 ${r},${r} V${geo.y(0)} Z`} />}
                      <rect className={`rla-hit${hover === j ? ' is-on' : ''}`} x={geo.L + j * geo.bw} y={geo.T} width={geo.bw} height={geo.ih}
                        onMouseEnter={() => setHover(j)} onTouchStart={() => setHover(j)} />
                    </g>
                  );
                })}
              </svg>
            )}
            <div className={`rla-tip${hover !== null ? ' is-on' : ''}`} ref={tipRef} role="status" aria-live="polite">
              {hover !== null && daily[hover] && (
                <>
                  <b>{md(daily[hover].date)} ({weekday(daily[hover].date)}) · 활동 {daily[hover].active}명</b>
                  {STAGES.map(([k, label]) => (
                    <div className="rla-row" key={k}><span><i className={`rla-sw rla-c-${k}`} />{label}</span><span className="rla-num">{daily[hover][k]}명</span></div>
                  ))}
                  <div className="rla-row is-sum"><span>메일로 온 방문</span><span className="rla-num">{daily[hover].mail}</span></div>
                </>
              )}
            </div>
          </div>
        </div>

      {mailRow}

      <p className="adm-note">
        사람 수는 GA4가 센 <strong>서로 다른 방문자</strong> · <strong>내부 방문 제외</strong>(GA4 내부 트래픽 필터 기준) · 20명 미만은 % 미표시
      </p>
      </details>
    </section>
  );
}
