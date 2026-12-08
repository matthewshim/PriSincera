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

function str(v, max, name, re) {
  if (typeof v !== 'string') throw new WorklogError(`${name} 는 문자열입니다`);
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

/** 수정 입력 검증 → { fields, to }. status 는 전이표로 따로 검사한다. */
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
  if (!Object.keys(f).length && !to) throw new WorklogError('바꿀 필드가 없습니다');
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
