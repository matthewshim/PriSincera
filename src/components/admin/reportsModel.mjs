/**
 * 어드민 '보고서' 메뉴 — 순수 함수 (WL:rZZU8Ofq0NLrsMBfYUrV, 확정 시안 a0c3defc)
 *
 * 입력은 GET /admin/api/reports 의 groups 와 GET /admin/api/reports/<id> 응답이다. 거르기·순서·표시 글자만 정한다.
 * 짐작해서 채우지 않는다 — 분류·상태·기한·승인한 날이 비어 있으면 비었다고 적거나 자리를 비운다.
 */
import { CATEGORIES, CATEGORY_LABEL } from '../../data/reportGroups.mjs';

export { CATEGORIES, CATEGORY_LABEL };
export const REPORT_KIND_LABEL = { plan: '계획서', res: '조사', mock: '시안', sec: '보안 보고', ops: '운영 체계', copy: '문안', other: '기타' };
export const STATUS_LABEL = { pending: '승인 대기', approved: '승인함', ref: '참고' };
/* 거르지 않을 때 처음 보여 주는 '그 밖의 보고서' 수 — 나머지는 '더 보기' */
export const FIRST_ROWS = 6;

const kst = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t + 9 * 3600_000).toISOString() : ''; };
const ymd = (s, now) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return `${y === Number(kst(now.toISOString()).slice(0, 4)) ? '' : `${y}/`}${m}/${d}`;
};
/** 올린 시각(ISO) → KST '3/12'. 올해가 아니면 '2025/3/12'. 읽을 수 없으면 '' */
export const dayText = (iso, now = new Date()) => { const s = kst(iso); return s ? ymd(s, now) : ''; };
/** 올린 시각(ISO) → KST '3/12 11:30' */
export const timeText = (iso, now = new Date()) => { const s = kst(iso); return s ? `${ymd(s, now)} ${s.slice(11, 16)}` : ''; };
/** 날짜 칸('2026-12-21') → '12/21'. 없으면 '' */
export const dateText = (d, now = new Date()) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? ymd(d, now) : '');
export const dueText = (d, now = new Date()) => { const t = dateText(d, now); return t ? `${t}까지` : '기한 없음'; };

export const categoryLabel = (c) => CATEGORY_LABEL[c] || '분류 없음';
export const kindLabel = (k) => REPORT_KIND_LABEL[k] || REPORT_KIND_LABEL.other;
export const latestOf = (g) => g.versions[g.versions.length - 1];

const byUploaded = (a, b) => (latestOf(a).createdAt < latestOf(b).createdAt ? 1 : latestOf(a).createdAt > latestOf(b).createdAt ? -1 : a.id < b.id ? -1 : 1);
/* 기한이 가까운 것부터, 기한 없는 것은 맨 아래 */
const byDue = (a, b) => ((a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : byUploaded(a, b));

/** 분류 단추에 적는 문서 수 — { '': 전체, sylphio: …, … } */
export function countByCategory(groups) {
  const n = { '': groups.length };
  for (const c of CATEGORIES) n[c] = groups.filter((g) => g.category === c).length;
  return n;
}

/** 목록 화면 한 벌. 검색은 제목만 보고, 화면 안에서만 거른다(서버로 보내지 않는다). */
export function listView(groups, { q = '', category = '', status = '', all = false } = {}) {
  const t = String(q).trim().toLowerCase();
  const hit = groups.filter((g) => (!category || g.category === category) && (!t || String(g.title).toLowerCase().includes(t)));
  const pending = hit.filter((g) => g.status === 'pending').sort(byDue);
  const rest = hit.filter((g) => g.status !== 'pending' && (!status || g.status === status)).sort(byUploaded);
  const cut = !t && !category && !status && !all;
  const anyPending = groups.some((g) => g.status === 'pending');
  return {
    pending,
    pendingEmpty: pending.length ? '' : !anyPending ? '지금 승인할 것이 없습니다.' : t ? '조건에 맞는 보고서가 없습니다.' : '이 분류에는 승인할 것이 없습니다.',
    rest: cut ? rest.slice(0, FIRST_ROWS) : rest,
    more: cut ? Math.max(0, rest.length - FIRST_ROWS) : 0,
    restEmpty: rest.length ? '' : '조건에 맞는 보고서가 없습니다.',
  };
}

/** 문서 화면 제목 아래 줄의 상태 뒤 글자들 — 예: ['3판', '3/12'], ['3/20까지'], ['3/12', '올린 때 3/10 09:40'] */
export function statusParts(g, now = new Date()) {
  const single = g.versions.length === 1;
  const out = [];
  if (g.status === 'pending') out.push(dueText(g.due, now));
  if (g.status === 'approved') {
    if (!single && g.approvedVer) out.push(`${g.approvedVer}판`);
    if (g.approvedAt) out.push(dateText(g.approvedAt, now));
  }
  if (single) out.push(`올린 때 ${timeText(g.versions[0].createdAt, now)}`);
  return out.filter(Boolean);
}

/**
 * 마지막 요청만 쓰기 — 새로 시작하면 앞 요청을 취소하고, 취소되지 않고 늦게 온 답도 isCurrent() 로 버린다.
 * 화면의 제목·바뀐 것·옛 판 띠·본문이 늘 같은 응답에서 나오게 하는 장치다.
 */
export function createLatest() {
  let n = 0; let ctrl = null;
  const cancel = () => { n += 1; if (ctrl) ctrl.abort(); ctrl = null; };
  return {
    cancel,
    start() { cancel(); const my = n; ctrl = new AbortController(); return { signal: ctrl.signal, isCurrent: () => my === n }; },
  };
}

/** 판 하나 불러오기 → { state: 'ready', doc } | { state: 'removed', latestId } | { state: 'error' } | null(버릴 답) */
export async function loadReport(doFetch, id, req, headers) {
  try {
    const r = await doFetch(`/admin/api/reports/${id}`, { headers, signal: req.signal });
    const j = await r.json();
    if (!req.isCurrent()) return null;
    if (r.status === 410 && j.code === 'removed') return { state: 'removed', latestId: String(j.latestId || '') };
    if (!r.ok || j.id !== id || !j.group || !j.group.versions.some((v) => v.id === id)) return { state: 'error' };
    return { state: 'ready', doc: j };
  } catch { return req.isCurrent() ? { state: 'error' } : null; }
}
