/**
 * Planner's View 표지 부품 — 책장(목록)과 글 화면이 함께 쓴다 (WL:vJXFqbzb7UxgoN04rXvg)
 *
 * - PvGlyph: 연재 문양. 연재마다 모양 하나, 편 번호만큼 도형이 늘어난다(1편은 하나, 3편은 셋).
 *   색을 구분하기 어려운 사람도 연재를 알아보게 하는 장치다. 문양을 정하지 않은 연재는 편 수를 세는 기본 문양을 쓴다.
 * - PvMiniCover: 글 화면의 작은 표지(경로, 이전·다음 편 카드).
 * - PvSpine: 글 화면 오른쪽 연재 목록의 책등.
 * 표지 바탕색은 src/data/pvCover.mjs 가 정한다. 모두 장식이라 aria-hidden 이다.
 */
import { coverColor, hueTable } from '../../data/pvCover.mjs';
import seriesMeta from '../../data/plannersViewSeries.json';

/** 연재 id → 표지 색 계열. 연재 목록 순서로 정해져 책장과 글 화면이 같은 색을 쓴다 */
export const PV_HUES = hueTable(seriesMeta.map((s) => s.id));

const ARCH = [[60, 30], [90, 30], [75, 56], [45, 56], [105, 56]];

/** 연재 id → 편 번호를 받아 도형 목록을 돌려준다. 정하지 않은 연재는 기본 문양. */
function shapes(seriesId, part) {
  const n = Math.max(1, Math.min(part, 8));
  if (seriesId === 'cheap-execution') {
    return Array.from({ length: n }, (_, i) => <circle key={i} cx="75" cy="42" r={7 + 8 * i} />);
  }
  if (seriesId === 'endless-launch') {
    return [
      ...Array.from({ length: n }, (_, i) => <path key={i} d={`M8 ${82 - 12 * i} Q80 ${82 - 12 * i} 140 ${22 - 4 * i}`} />),
      <circle key="dot" cx="140" cy="22" r="2.5" />,
    ];
  }
  if (seriesId === 'learning-again') {
    return ARCH.slice(0, Math.min(n, ARCH.length)).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="24" />);
  }
  if (seriesId === '__standalone') return []; // 연재 없는 단독 글 — 셀 편 수가 없다
  // 기본 문양 — 문양을 정하지 않은 연재는 편 수를 세는 표시(세로 4줄 + 사선 묶음)를 쓴다 (디자인 규칙 §1-3-1, v7.26)
  const cols = [...Array(Math.min(n, 4)).keys()].map((i) => i * 10)
    .concat(Array.from({ length: Math.max(0, n - 5) }, (_, k) => 58 + k * 10));
  const off = 75 - Math.max(...cols) / 2;
  return [
    ...cols.map((c, i) => <line key={i} x1={off + c} y1="16" x2={off + c} y2="70" />),
    ...(n >= 5 ? [<line key="tally" x1={off - 6} y1="60" x2={off + 36} y2="26" />] : []),
  ];
}

export function PvGlyph({ seriesId, part, className }) {
  return (
    <svg className={className} viewBox="0 0 150 86" aria-hidden="true" focusable="false">
      {shapes(seriesId, part)}
    </svg>
  );
}

export function PvMiniCover({ seriesId, part, className }) {
  const hue = PV_HUES[seriesId];
  return (
    <span className={className} style={{ '--pv-cover': coverColor(hue, part) }} aria-hidden="true">
      <PvGlyph seriesId={seriesId} part={part} />
      <b>{String(part).padStart(2, '0')}</b>
    </span>
  );
}

export function PvSpine({ seriesId, part }) {
  return <i className="pv-spine" style={{ '--pv-cover': coverColor(PV_HUES[seriesId], part) }} aria-hidden="true" />;
}
