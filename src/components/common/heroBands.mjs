/**
 * 히어로 장면 폭 구간 표(WL:RYbvqpz8UrUCXFWkn3Dy, 디자이너 dy4 2판 2장 · 오너 12/18 "제안대로 진행") — 순수 함수, HeroScene.jsx 와 시험이 같이 쓴다.
 *   v4 = ≤599 S · 600–768 M · 769–1279 L · 1280–1899 1440 · ≥1900 1920(네 지면 공통 규칙). 다이어리가 먼저 쓴다.
 *   BL·Sylphio·PV 도 v4(WL:BPWtl3Mv2tFh9fBl5lGV, 디자이너 deliver_scenes_bl_sy_20261218 · deliver_scenes_pv_20261218) — 네 지면 모두 같은 구간.
 *   PV 는 래스터 <picture>(heroMarkup.mjs)가 이 표의 줄을 그대로 미디어 쿼리로 쓴다. 옛 R1(768 이하 390)은 대신함.
 * ja 다이어리는 389 미만에서 Sn(로그인 단추 두 줄과 겹치지 않게 지난 줄을 뺀 변형, 디자이너 2장).
 */
export const BANDS = {
  v4: { base: '1440', rows: [['(max-width: 599px)', 'S'], ['(max-width: 768px)', 'M'], ['(max-width: 1279px)', 'L'], ['(min-width: 1900px)', '1920']] },
};
/** 꼴 → 구간 표. 지금은 네 지면 모두 v4 — 지면마다 다른 표가 생기면 BANDS 에 더하고 이 줄을 바꾼다 */
export const BAND_OF = { dy: 'v4', bl: 'v4', sy: 'v4', pv: 'v4' };
export const JA_NARROW = '(max-width: 388.98px)';
const DY_LOCALES = ['ko', 'en', 'ja'];
const dyLocale = (locale) => (DY_LOCALES.includes(locale) ? locale : 'ko');
export const bandOf = (look) => BANDS[BAND_OF[look] || 'v4'];

/** 이 꼴·언어에서 지켜볼 미디어 쿼리 */
export const sceneQueries = (look, locale = 'ko') => [
  ...bandOf(look).rows.map(([q]) => q),
  ...(look === 'dy' && dyLocale(locale) === 'ja' ? [JA_NARROW] : []),
];

/** 폭 구간 이름 — matches(q) 가 참인 첫 줄, 없으면 base */
export const sceneBand = (look, matches, locale = 'ko') => {
  const t = bandOf(look);
  const hit = t.rows.find(([q]) => matches(q));
  const band = hit ? hit[1] : t.base;
  if (look === 'dy' && band === 'S' && dyLocale(locale) === 'ja' && matches(JA_NARROW)) return 'Sn';
  return band;
};

export const sceneFile = (look, band, locale = 'ko') => {
  if (look === 'dy') return `./scenes/dy_${dyLocale(locale)}_${band}.svg`;
  return `./scenes/${look === 'sy' ? 'sy_d' : look}_${band}.svg`;
};
