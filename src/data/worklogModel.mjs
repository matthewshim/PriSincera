/**
 * 작업 일지 — 순수 모델 (2026-12-07, 시안 v2 승인)
 *
 * admin-api(worklog-api.mjs)·CLI(ci/worklog.mjs)·테스트가 같은 검증·전이 규칙을 쓴다.
 * Firestore 의존이 없다 — 저장은 worklog-api.mjs 가 한다.
 * 데이터(예정·완료 기록)는 어드민 전용 Firestore 에만 있다. 이 파일·레포에는 넣지 않는다.
 */

export const COL = {
  ITEMS: 'worklog_items',
  DEPLOYS: 'worklog_deploys',
  ALERTS: 'worklog_alerts', // MVP 미사용 — 보안 규칙에서만 명시(후속 배포에서 사용)
  REPORTS: 'admin_reports', // 내부 보고서 원문(report-store.mjs) — 작업 일지는 id 로만 가리킨다
};

export const KINDS = ['bug', 'feature', 'content', 'deps', 'security', 'ops'];
export const PRODUCTS = ['relearn', 'waymark', 'sylphio', 'pv', 'bl', 'site', 'admin', 'pipeline'];
export const GRADES = ['P0', 'P1', 'P2', 'P3'];
export const STATUSES = ['planned', 'in_progress', 'deployed', 'qc_passed', 'owner_confirmed', 'on_hold', 'rolled_back'];
export const QA_STATES = ['pending', 'pass', 'issue'];

/* 상태 전이표 — 진행 단계(예정→진행→배포→QC 통과→오너 확인) + 보류·롤백.
   owner_confirmed 는 **오너 QA 버튼으로만** 들어간다(PATCH 로는 불가). */
export const TRANSITIONS = {
  planned: ['in_progress', 'deployed', 'on_hold'],
  in_progress: ['planned', 'deployed', 'on_hold'],
  deployed: ['in_progress', 'qc_passed', 'rolled_back'],
  qc_passed: ['in_progress', 'rolled_back'],
  owner_confirmed: ['rolled_back'],
  on_hold: ['planned', 'in_progress'],
  rolled_back: ['planned', 'in_progress'],
};

export const HISTORY_MAX = 50;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const SLOT_RE = /^([01]\d|2[0-3]):[0-5]\d$|^(오전|오후|야간)$/;
const SHA_RE = /^[0-9a-f]{7,40}$/;
const BRANCH_RE = /^[A-Za-z0-9._\/-]{1,100}$/;
const REV_RE = /^[a-z0-9-]{1,80}$/;
const AT_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/;
const OWNER_RE = /^[A-Za-z0-9가-힣 ._-]{1,30}$/;
const SCREEN_ORIGIN = 'https://www.prisincera.com';
export const REPORT_DOCS_MAX = 10;   // screens 와 같은 상한
/* 보고 문서 — claude.ai 아티팩트 주소만. 저장값은 아래 정본형으로 다시 조립한다.
   화면(WorkLog.jsx)도 같은 정규식으로 다시 검사하고, 맞지 않으면 텍스트로만 보인다. */
export const REPORT_DOC_PATH_RE = /^\/artifact\/[A-Za-z0-9_-]{10,64}$/;
export const REPORT_DOC_URL_RE = /^https:\/\/claude\.ai\/artifact\/[A-Za-z0-9_-]{10,64}$/;
const REPORT_DOC_BASE = 'https://claude.ai/artifact/';
/* 보고 문서 종류(선택) — 허용 목록은 여기 한 곳(관문 A C3). 목록 밖 값은 400.
   종류가 없는 기존 항목은 저장값을 바꾸지 않고, 읽을 때 reportDocKind() 로 'other'(기타)로 본다. */
/* 내부 보고서(admin_reports/<id>) id — 서버(report-store)가 만드는 무작위 20자. 라벨·날짜에서 만들지 않는다(관문 A R1).
   reportDocs 는 이제 {label, id, kind?} 를 받는다(R7). claude.ai 주소({label, url})는 새로 받지 않고,
   이미 저장된 항목을 그대로 다시 저장하는 경우(이관 전 병행 기간)만 통과시킨다 — 이관이 끝나면 정리 커밋에서 url 경로를 지운다. */
export const REPORT_ID_RE = /^[A-Za-z0-9]{20}$/;
export const REPORT_DOC_KINDS = ['plan', 'res', 'mock', 'sec', 'ops', 'other'];
export const reportDocKind = (d) => (d && REPORT_DOC_KINDS.includes(d.kind) ? d.kind : 'other');

export class WorklogError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function canTransition(from, to) {
  return Array.isArray(TRANSITIONS[from]) && TRANSITIONS[from].includes(to);
}

/** KST 기준 오늘 'YYYY-MM-DD' */
export function todayKST(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 'YYYY-MM' → { start, end } (문자열 비교용, 양끝 포함) */
export function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) throw new WorklogError('month 는 YYYY-MM 형식입니다');
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

/**
 * R-10 서식 문자(\p{Cf}) 거절 — 한 곳. 방향 바꿈(U+202A~202E·U+2066~2069)·폭 없는 문자(U+200B~200D)·BOM 등은
 * 화면·CLI 목록에서 보이는 글자와 실제 값을 어긋나게 한다. 문자열 입력 전부(str)와 메모가 이 함수를 거친다.
 * 주의: 이모지 결합용 ZWJ(U+200D)도 Cf 라 결합 이모지는 거절된다.
 */
export function assertNoFormatChars(t, name) {
  if (/\p{Cf}/u.test(t)) throw new WorklogError(`${name} 에 보이지 않는 서식 문자(방향 바꿈·폭 없는 문자 등)를 쓸 수 없습니다`);
  return t;
}

/** 상태 전이·오너 QA 메모 — 기존처럼 상한까지 자르되 서식 문자는 거절한다. 없으면 ''. */
export function memoText(v, max, name = 'note') {
  if (v == null || v === '') return '';
  return assertNoFormatChars(String(v).slice(0, max), name);
}

/** 지난 날짜인데 아직 끝나지 않은(예정·진행) 항목 — 화면 표시용 계산. today 는 KST 'YYYY-MM-DD'(todayKST). */
export const OVERDUE_STATUSES = ['planned', 'in_progress'];
export function isOverdue(item, today) {
  return !!item && !item.deleted && OVERDUE_STATUSES.includes(item.status) && typeof item.date === 'string' && item.date < today;
}

/** 날짜 변경 이력 한 줄 — 상태는 그대로(from=to). by 는 호출 쪽(서버 인증 사용자·CLI)이 채운다. */
export function dateHistoryEntry(status, prev, next, at, by) {
  return { from: status, to: status, at, by, field: 'date', prev: prev || '', next, note: `날짜 ${prev || '-'} → ${next}` };
}

function str(v, max, name, re) {
  if (typeof v !== 'string') throw new WorklogError(`${name} 는 문자열입니다`);
  assertNoFormatChars(v, name);   // trim 전에 — U+FEFF 는 trim 이 지워 버린다
  const t = v.trim();
  if (!t || t.length > max) throw new WorklogError(`${name} 길이는 1~${max}자입니다`);
  if (re && !re.test(t)) throw new WorklogError(`${name} 형식이 올바르지 않습니다`);
  return t;
}
const oneOf = (v, list, name) => { if (!list.includes(v)) throw new WorklogError(`${name} 는 ${list.join('|')} 중 하나입니다`); return v; };

function screens(v) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > 10) throw new WorklogError('screens 는 최대 10개 배열입니다');
  return v.map((s) => {
    const label = str(s && s.label, 40, 'screens.label');
    const url = str(s && s.url, 300, 'screens.url');
    let u;
    try { u = new URL(url); } catch { throw new WorklogError('screens.url 이 URL 이 아닙니다'); }
    if (u.origin !== SCREEN_ORIGIN) throw new WorklogError(`screens.url 은 ${SCREEN_ORIGIN} 아래만 허용합니다`);
    return { label, url: u.toString() };
  });
}

/**
 * 보고 문서 주소 1개 → 정본 'https://claude.ai/artifact/<id>'. 아니면 WorklogError(400).
 *  - https: 이고 hostname 이 정확히 claude.ai (www. 등 하위 호스트·xn-- 거절, 대문자 호스트는 정규화해 허용)
 *  - port·username·password 없음, ?·# 없음(빈 쿼리·해시 포함), '%'·역슬래시·공백·제어문자 없음
 *  - pathname 이 /artifact/<10~64자 [A-Za-z0-9_-]> 와 정확히 일치하고, 원문 경로가 정규화 결과와 같다(점 구간 거절)
 */
export function normalizeReportDocUrl(raw) {
  const bad = (why) => new WorklogError(`reportDocs.url ${why}`);
  if (typeof raw !== 'string' || !raw || raw.length > 300) throw bad('는 1~300자 문자열입니다');
  if (/[\s\p{Cc}%\\?#]/u.test(raw)) throw bad('에 공백·제어문자·%·역슬래시·?·# 를 쓸 수 없습니다');
  let u;
  try { u = new URL(raw); } catch { throw bad('이 URL 이 아닙니다'); }
  if (u.protocol !== 'https:') throw bad('은 https 만 허용합니다');
  if (u.hostname !== 'claude.ai') throw bad('은 claude.ai 만 허용합니다');
  if (u.port || u.username || u.password || u.search || u.hash) throw bad('에 포트·계정·쿼리·해시를 쓸 수 없습니다');
  if (!REPORT_DOC_PATH_RE.test(u.pathname)) throw bad('은 /artifact/<id> 형식만 허용합니다');
  const prefix = 'https://claude.ai';
  if (raw.slice(0, prefix.length).toLowerCase() !== prefix || raw.slice(prefix.length) !== u.pathname) throw bad('은 정규화 전후 경로가 같아야 합니다');
  return REPORT_DOC_BASE + u.pathname.slice('/artifact/'.length);
}

/** 라벨 1~40자 평문(제어문자 없음) */
function reportLabel(v) {
  const t = str(v, 40, 'reportDocs.label');
  if (/\p{Cc}/u.test(t)) throw new WorklogError('reportDocs.label 에 제어문자를 쓸 수 없습니다');
  return t;
}

/** 보고 문서 한 칸의 열쇠 — 내부 id 또는(이관 전) 정본 url */
export const reportDocKey = (d) => (d && (d.id || d.url)) || '';

/**
 * prev = 지금 저장된 reportDocs. url 칸은 prev 에 같은 정본 주소가 있을 때만 통과(새 claude.ai 주소 거절).
 * id 칸은 형식만 여기서 보고, 문서가 실제로 있는지는 저장소(worklogStore)가 트랜잭션 안에서 확인한다.
 */
export function reportDocs(v, prev = []) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > REPORT_DOCS_MAX) throw new WorklogError(`reportDocs 는 최대 ${REPORT_DOCS_MAX}개 배열입니다`);
  const prevUrls = new Set((Array.isArray(prev) ? prev : []).filter((d) => d && d.url && !d.id).map((d) => d.url));
  const out = v.map((d) => {
    let doc;
    if (d && d.id != null) {
      if (d.url != null) throw new WorklogError('reportDocs 칸에는 id 와 url 을 함께 쓸 수 없습니다');
      if (typeof d.id !== 'string' || !REPORT_ID_RE.test(d.id)) throw new WorklogError('reportDocs.id 는 내부 보고서 id(영숫자 20자)입니다');
      doc = { label: reportLabel(d.label), id: d.id };
    } else {
      const url = normalizeReportDocUrl(d && d.url);
      if (!prevUrls.has(url)) throw new WorklogError('reportDocs 는 이제 내부 보고서 id 만 받습니다(claude.ai 주소는 새로 붙일 수 없음)');
      doc = { label: reportLabel(d && d.label), url };
    }
    // kind 는 선택 — 키가 없거나 null 이면 저장하지 않는다(기존 항목과 같은 모양). 있으면 허용 목록만.
    if (d && d.kind != null) doc.kind = oneOf(d.kind, REPORT_DOC_KINDS, 'reportDocs.kind');
    return doc;
  });
  if (new Set(out.map(reportDocKey)).size !== out.length) throw new WorklogError('reportDocs 에 같은 문서가 두 번 있습니다');
  return out;
}

/** 등록 입력 검증 → 저장할 필드. 알 수 없는 키는 버린다. */
export function validateNew(input = {}) {
  const status = input.status == null ? 'planned' : oneOf(input.status, ['planned', 'in_progress'], 'status(등록 시)');
  return {
    date: str(input.date, 10, 'date', DATE_RE),
    slot: input.slot == null || input.slot === '' ? '' : str(input.slot, 5, 'slot', SLOT_RE),
    title: str(input.title, 120, 'title'),
    kind: oneOf(input.kind, KINDS, 'kind'),
    product: oneOf(input.product, PRODUCTS, 'product'),
    grade: oneOf(input.grade, GRADES, 'grade'),
    owner: str(input.owner, 30, 'owner', OWNER_RE),
    status,
    links: {
      branch: input.branch ? str(input.branch, 100, 'branch', BRANCH_RE) : '',
      mergeSha: input.mergeSha ? str(String(input.mergeSha).toLowerCase(), 40, 'mergeSha', SHA_RE) : '',
      revision: '', buildId: '', deployedAt: '',
    },
    screens: screens(input.screens),
    reportDocs: reportDocs(input.reportDocs),
  };
}

/**
 * 등록 메모(--note) 검증 → history 첫 줄에 실을 문자열. 없으면 ''.
 * 출처·근거 링크용. 길이 1~200자(상태 전이 메모와 같은 상한), 토큰 모양은 지운다.
 * 개인정보(이메일·이름 등)는 넣지 않는다 — 문서 원칙, 코드로 판별하지 않는다.
 */
export function validateNote(v) {
  if (v == null || v === '') return '';
  return scrub(str(v, 200, 'note'));
}

/**
 * 수정 입력 검증 → { fields, to }. status 는 전이표로 따로 검사한다.
 * 필드도 전이도 없어도 note(공백만은 제외)가 있으면 허용한다 — 상태 유지 메모 한 줄(from=to, patchItem 이 기록).
 */
export function validatePatch(input = {}, current = {}) {
  const f = {};
  if ('date' in input) f.date = str(input.date, 10, 'date', DATE_RE);
  if ('slot' in input) f.slot = input.slot === '' || input.slot == null ? '' : str(input.slot, 5, 'slot', SLOT_RE);
  if ('title' in input) f.title = str(input.title, 120, 'title');
  if ('kind' in input) f.kind = oneOf(input.kind, KINDS, 'kind');
  if ('product' in input) f.product = oneOf(input.product, PRODUCTS, 'product');
  if ('grade' in input) f.grade = oneOf(input.grade, GRADES, 'grade');
  if ('owner' in input) f.owner = str(input.owner, 30, 'owner', OWNER_RE);
  if ('screens' in input) f.screens = screens(input.screens);
  if ('reportDocs' in input) f.reportDocs = reportDocs(input.reportDocs, current.reportDocs);
  if ('branch' in input) f['links.branch'] = input.branch ? str(input.branch, 100, 'branch', BRANCH_RE) : '';
  if ('mergeSha' in input) f['links.mergeSha'] = input.mergeSha ? str(String(input.mergeSha).toLowerCase(), 40, 'mergeSha', SHA_RE) : '';
  // MVP: 커밋·리비전·배포 시각은 CLI status 로 사람이 입력한다(자동 연결은 후속 배포)
  if ('revision' in input) f['links.revision'] = input.revision ? str(input.revision, 80, 'revision', REV_RE) : '';
  if ('deployedAt' in input) f['links.deployedAt'] = input.deployedAt ? str(input.deployedAt, 30, 'deployedAt', AT_RE) : '';
  if ('deleted' in input) { if (input.deleted !== true) throw new WorklogError('deleted 는 true 만 허용합니다(소프트 삭제)'); f.deleted = true; }
  let to = null;
  if ('status' in input) {
    to = oneOf(input.status, STATUSES, 'status');
    if (to === 'owner_confirmed') throw new WorklogError('오너 확인은 오너 QA 버튼으로만 기록합니다', 403);
    if (to !== current.status && !canTransition(current.status, to)) {
      throw new WorklogError(`상태 전이 불가: ${current.status} → ${to}`, 409);
    }
    if (to === current.status) to = null;
  }
  const hasNote = input.note != null && String(input.note).trim() !== '';
  if (!Object.keys(f).length && !to && !hasNote) throw new WorklogError('바꿀 필드가 없습니다');
  return { fields: f, to };
}

export function pushHistory(history, entry) {
  const h = Array.isArray(history) ? [...history, entry] : [entry];
  return h.slice(-HISTORY_MAX);
}

/**
 * 배포에 든 커밋과 항목을 잇는다.
 *  - mergeSha 가 배포 커밋 sha(또는 배포 sha 자체)의 접두와 일치
 *  - branch 가 머지 커밋 메시지의 "(branch)" 와 일치 — 이 레포의 머지 메시지 규칙("merge: … (branch)")
 * 반환: 연결된 항목 id 목록
 */
export function matchDeploy(items, deploy) {
  const shas = [deploy.sha, ...(deploy.commits || []).map((c) => c.sha)].filter(Boolean).map((s) => s.toLowerCase());
  const msgs = (deploy.commits || []).map((c) => String(c.msg || ''));
  const hit = [];
  for (const it of items) {
    if (it.deleted) continue;
    if (!['planned', 'in_progress'].includes(it.status)) continue;
    const sha = String((it.links && it.links.mergeSha) || '').toLowerCase();
    const br = String((it.links && it.links.branch) || '');
    const bySha = sha.length >= 7 && shas.some((s) => s.startsWith(sha));
    const byBranch = br && msgs.some((m) => m.includes(`(${br})`));
    if (bySha || byBranch) hit.push(it.id);
  }
  return hit;
}

/** 응답·로그에 실을 문자열에서 토큰 모양을 지운다(방어). */
export function scrub(s) {
  return String(s || '').replace(/\b(gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,})\b/g, '[redacted]');
}
