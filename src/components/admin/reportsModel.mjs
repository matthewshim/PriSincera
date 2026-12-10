/**
 * 어드민 '보고서' 메뉴 — 순수 함수 (WL:sB12oSiowiADQHEIOo7j, 시안 v1 오너 승인)
 *
 * 작업 일지 항목(GET /admin/api/worklog?month=… 응답 items)의 reportDocs 를 보고서 한 건 = 한 줄로 펼친다.
 * 저장소를 새로 만들지 않는다. 종류는 worklogModel 의 허용 목록 하나만 쓴다(없거나 목록 밖이면 '기타').
 * 날짜 = 그 주소가 보고 문서 칸에 처음 들어간 history 시각(KST). history 에서 못 찾으면 항목 날짜.
 */
import { REPORT_DOC_KINDS, reportDocKind, reportDocKey, todayKST } from '../../data/worklogModel.mjs';

export const REPORT_KIND_LABEL = { plan: '계획서', res: '조사', mock: '시안', sec: '보안 보고', ops: '운영 체계', other: '기타' };
export const REPORT_KIND_ORDER = REPORT_DOC_KINDS;
/* 조회 범위(관문 A C5) — 이번 달 포함 최근 3개월. 기존 월 조회 API 를 달마다 한 번 부른다. */
export const REPORT_MONTHS = 3;

const pad = (n) => String(n).padStart(2, '0');

/** 기준 'YYYY-MM-DD'(KST) 에서 최근 n개월 'YYYY-MM' — 최신 달이 앞 */
export function recentMonths(today, n = REPORT_MONTHS) {
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
  });
}

/** 그 문서(내부 id 또는 이관 전 url)가 보고 문서 칸에 처음 들어간 history 시각 → KST 날짜. 없으면 '' */
function addedDate(item, key) {
  for (const h of item.history || []) {
    if (!h || h.field !== 'reportDocs' || !Array.isArray(h.next)) continue;
    const inPrev = Array.isArray(h.prev) && h.prev.some((d) => reportDocKey(d) === key);
    if (!inPrev && h.next.some((d) => reportDocKey(d) === key)) {
      const t = Date.parse(h.at);
      if (Number.isFinite(t)) return todayKST(new Date(t));
    }
  }
  return '';
}

/**
 * 항목 배열 → 보고서 줄 배열(최신순). 같은 항목이 여러 달 응답에 겹쳐 와도 id 로 한 번만 센다. 삭제 항목은 뺀다.
 * 줄: { key, date, reportId(내부) | url(이관 전), kind, label, url, itemId, itemTitle, product }
 */
export function collectReports(items) {
  const seen = new Map();
  for (const x of items || []) if (x && x.id && !x.deleted) seen.set(x.id, x);
  const rows = [];
  for (const x of seen.values()) {
    (x.reportDocs || []).forEach((d, i) => {
      if (!d) return;
      const url = d.id ? '' : String(d.url || '');
      rows.push({
        key: `${x.id}:${i}`,
        date: addedDate(x, reportDocKey(d)) || String(x.date || ''),
        reportId: d.id ? String(d.id) : '',
        kind: reportDocKind(d),
        label: String(d.label || ''),
        url,
        itemId: String(x.id),
        itemTitle: String(x.title || ''),
        product: String(x.product || ''),
        order: i,
      });
    });
  }
  // 최신 날짜 먼저 → 같은 날은 항목 id·칸 순서로 고정(새로고침해도 순서가 흔들리지 않게)
  rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : b.order - a.order));
  return rows;
}

/** 검색어(보고서·작업 이름, 대소문자 무시)·제품·종류 필터 — 화면 안에서만 거른다(서버 질의에 넘기지 않음, C5) */
export function filterReports(rows, { q = '', product = '', kind = '' } = {}) {
  const t = String(q).trim().toLowerCase();
  return rows.filter((r) => (!kind || r.kind === kind)
    && (!product || r.product === product)
    && (!t || `${r.label} ${r.itemTitle}`.toLowerCase().includes(t)));
}
