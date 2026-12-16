/* 대시보드 영역별 재료 — 순수 함수만 (WL:5IUR7TskuBK03nnFDefT). 시험: ci/dashboardAreas.test.mjs
 * ok 는 조회 결과다: undefined 불러오는 중, false 실패, true 읽음. 실패한 값은 null 로 두고 0 으로 바꾸지 않는다. */
import { fmtFailAt } from '../quotaFail.mjs';
import { DIARY_NAME } from '../../../data/diaryBrand.mjs';

export const CHART_DAYS = 14;
/* 이 날짜(KST)부터 조회 기록에서 내부·자동화 방문이 빠진다(shouldRecordView 배포일). 선은 이 날의 앞에 긋는다 */
export const INTERNAL_EXCLUDED_FROM = '2026-12-08';

const sum = (a) => a.reduce((x, y) => x + y, 0);
const SECTIONS = [['pv', "Planner's View", 'PV'], ['bl', "Builder's Log", 'BL']];

/** 글 목록(메타 ∪ 집계 문서) — 메타에 없는 집계 문서도 버리지 않는다(주소를 제목으로) */
function articlesOf(sec, meta, stats) {
  const out = (meta || []).map((a) => ({ sec, slug: a.slug, title: (typeof a.title === 'object' ? a.title?.ko : a.title) || a.slug, pub: a.date || null, st: stats?.[a.slug] }));
  const seen = new Set(out.map((a) => a.slug));
  for (const [slug, st] of Object.entries(stats || {})) if (!seen.has(slug)) out.push({ sec, slug, title: slug, pub: null, st });
  return out;
}

/**
 * 콘텐츠 조회. 한 곳만 실패하면 그 줄과 합계를 비우고 나머지는 보인다. 둘 다 없으면 null.
 * 글 목록(ok.blMeta)을 읽지 못했으면 새 글 수를 알 수 없다 — 세지 못한 것을 0 으로 적지 않는다.
 */
export function contentView({ meta, stats, ok }) {
  const arts = SECTIONS.flatMap(([k]) => (ok[k] ? articlesOf(k, meta[k], stats[k]) : []));
  const dates30 = (arts.find((a) => a.st?.series?.length)?.st.series || []).map((x) => x.date);
  if (!dates30.length) return null;
  const val = (a) => dates30.map((_, i) => a.st?.series?.[i]?.v || 0);
  const bySec = Object.fromEntries(SECTIONS.map(([k]) => {
    if (!ok[k]) return [k, dates30.map(() => null)];
    const mine = arts.filter((a) => a.sec === k).map(val);
    return [k, dates30.map((_, i) => sum(mine.map((v) => v[i])))];
  }));
  const both = SECTIONS.every(([k]) => ok[k]);
  const tot30 = dates30.map((_, i) => sum(SECTIONS.map(([k]) => bySec[k][i] || 0)));
  const from = Math.max(0, dates30.length - CHART_DAYS), dates = dates30.slice(from);
  const prevFrom = from - CHART_DAYS;
  const metaAll = SECTIONS.flatMap(([k]) => meta[k] || []);
  const sum14 = sum(tot30.slice(from));
  const cut = dates.indexOf(INTERNAL_EXCLUDED_FROM);
  return {
    dates, both, sum14,
    missing: SECTIONS.filter(([k]) => !ok[k]).map(([, l]) => l),
    avg: sum14 / dates.length,
    prev14: prevFrom >= 0 ? sum(tot30.slice(prevFrom, from)) : null,
    sum30: sum(tot30),
    series: SECTIONS.map(([k, label, short]) => ({ k, label, short, values: bySec[k].slice(from) })),
    fresh: dates.map((d) => (ok.blMeta ? metaAll.filter((a) => a.date === d).length : null)),
    noList: ok.blMeta === false,
    cut: cut > 0 ? cut : -1,
    points: dates30.map((date, i) => ({ date, value: tot30[i] })),
    top: arts.map((a) => {
      const v = val(a);
      return { sec: a.sec, slug: a.slug, title: a.title, pub: a.pub, today: v.at(-1), n: sum(v.slice(from)), total: a.st?.total || 0 };
    }).sort((p, q) => q.n - p.n || q.total - p.total).slice(0, 10),
  };
}

/** 제품 5종의 규모와 누적 이용 — 불러오지 못한 값은 '–' */
export function productRows({ study, pipeline, meta, stats, ok, approved, trialUsers, isSuper }) {
  const n = (v, unit) => (v === null || v === undefined ? '–' : `${v.toLocaleString('ko-KR')}${unit}`);
  const total = (k) => (ok[k] ? sum(Object.values(stats[k] || {}).map((v) => v?.total || 0)) : null);
  const collected = !pipeline || pipeline.unavailable ? '수집 상태 –' : pipeline.collector?.status === 'success' ? '오늘 수집됨' : '오늘 수집 전';
  return [
    { name: DIARY_NAME, size: `콘텐츠 ${n(study?.totalContent, '개')} · ${collected}`, use: `학습자 ${n(study?.totalLearners, '명')}` },
    { name: "Builder's Log", size: `글 ${n(ok.blMeta === false ? null : meta.bl?.length, '편')}`, use: `조회 ${n(total('bl'), '회')}` },
    { name: "Planner's View", size: `글 ${n(meta.pv?.length, '편')}`, use: `조회 ${n(total('pv'), '회')}` },
    { name: 'Waymark', size: isSuper ? `승인 ${n(approved, '명')}` : '초대제 베타', use: `체험 ${n(trialUsers, '명')}` },
    { name: 'Sylphio', size: '소개 페이지 3개', use: '따로 세지 않음' },
  ];
}

/* 사용량 기록에 남는 부르는 곳의 이름 — 모르는 이름은 코드로 적지 않고 '그 밖의 작업'에 더한다 */
const CALLERS = { pipeline: '메일·학습 글 자동 작업', 'admin-translate': '어드민 번역', 'waymark-companion': 'Waymark 체험' };
const PROVIDERS = { gemini: 'Gemini', groq: 'Groq' };

/** AI 한도 — /quota/usage. 실패했거나 아직이면 null */
export function aiView(usage, now) {
  if (!usage || usage.unavailable) return null;
  const list = usage.providers || [], dates = usage.days || [];
  const at = (p, i) => (p.cells || []).find((c) => c.date === dates[i]);
  const by = {};
  for (const p of list) for (const [k, v] of Object.entries(p.byCaller || {})) { const l = CALLERS[k] || '그 밖의 작업'; by[l] = (by[l] || 0) + v; }
  const callers = Object.entries(by).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  const failed = list.filter((p) => Number.isFinite(Date.parse(p.lastFailAt || ''))).sort((a, b) => Date.parse(b.lastFailAt) - Date.parse(a.lastFailAt))[0];
  let last = null;
  if (failed) {
    const back = Date.parse(failed.lastAt || '') > Date.parse(failed.lastFailAt);
    last = { recovered: back, text: `마지막 실패는 ${fmtFailAt(failed.lastFailAt, new Date(now))}(${failed.lastFailReason || '사유 기록 없음'})이며 ${back ? '다시 시도해 복구됐습니다' : '아직 복구되지 않았습니다'}.` };
  }
  const today = (p) => at(p, dates.length - 1)?.calls || 0;
  const name = (p) => PROVIDERS[p.provider] || p.label;
  return {
    dates,
    series: list.map((p) => ({ k: p.provider, label: name(p), short: name(p), values: dates.map((_, i) => at(p, i)?.calls || 0) })),
    failures: dates.map((_, i) => sum(list.map((p) => at(p, i)?.failures || 0))),
    callers, callerTotal: sum(callers.map((c) => c.n)), last,
    meters: list.map((p) => ({ label: name(p), used: today(p), limit: p.limit || null })),
    trial: usage.trial || null,
    firestore: usage.firestore && !usage.firestore.unavailable ? usage.firestore : null,
  };
}
