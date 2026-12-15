/**
 * 보고서 묶음 — 순수 규칙 (WL:rZZU8Ofq0NLrsMBfYUrV, 관문 A SEC-1214-43)
 * 서버·CLI·화면이 같은 이름표와 규칙을 쓴다. Firestore 의존이 없다(저장은 report-store.mjs).
 *
 * 같은 질문에 답하는 보고서들을 문서 하나(묶음)로 모으고, 올린 순서대로 1판·2판… 번호를 준다.
 * 올린 본문과 해시는 고치지 않는다. 뺀 판인지는 저장하지 않고 읽을 때마다 작업 일지를 보고 정한다(isVisible).
 */
import { SECRET_PATTERNS } from './secretPatterns.mjs';
import { WorklogError, REPORT_DOC_KINDS, assertNoFormatChars } from './worklogModel.mjs';

/* i18n-ok 표시: 어드민과 CLI 는 한국어 하나로 운영한다 */
export const CATEGORY_LABEL = { sylphio: 'Sylphio', writing: '글', site: '사이트·서비스', admin: '어드민·운영', biz: '사업' }; // i18n-ok: 어드민 분류 이름
export const CATEGORIES = Object.keys(CATEGORY_LABEL);
export const GROUP_STATUS = ['pending', 'approved', 'ref'];
export const FIRST_NOTE = '처음 올린 판입니다.'; // i18n-ok: 어드민 고정 문구
export const SEC_NOTE = '요약판을 새로 냈습니다.'; // i18n-ok: 보안 보고의 고정 문구(ISO)
export const TITLE_MAX = 34;   // 작업 일지 라벨(40자)에 " (99판)"이 붙을 자리를 남긴다
export const NOTE_MAX = 80;
export const VERSIONS_MAX = 99;
export const GROUP_HISTORY_MAX = 50;

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const EMAIL_RE = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}\.[A-Za-z0-9.-]{2,64}/;
/* \p{Cf} 에 들지 않지만 눈에 보이지 않는 글자 — 한글 채움 문자, 점자 빈칸, 이체 선택자, 줄·문단 구분자 등 */
const HIDDEN_RE = /[\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2028\u2029\u2800\u3164\ufe00-\ufe0f\uffa0\u{e0100}-\u{e01ef}]/u;

/** 화면에 그대로 보이는 글자 칸(제목·바뀐 것)의 검사 — 본문 검사와 같은 비밀값 규칙을 쓴다. 걸린 값은 메시지에 싣지 않는다. */
export function plainText(v, max, name) {
  if (typeof v !== 'string') throw new WorklogError(`${name} 은(는) 글자입니다`); // i18n-ok: CLI 오류
  assertNoFormatChars(v, name);
  if (/\p{Cc}/u.test(v)) throw new WorklogError(`${name} 에 제어문자를 쓸 수 없습니다`); // i18n-ok: CLI 오류
  if (HIDDEN_RE.test(v)) throw new WorklogError(`${name} 에 보이지 않는 글자를 쓸 수 없습니다`); // i18n-ok: CLI 오류
  const t = v.trim();
  if (!t || t.length > max) throw new WorklogError(`${name} 길이는 1~${max}자입니다`); // i18n-ok: CLI 오류
  if (EMAIL_RE.test(t)) throw new WorklogError(`${name} 에 이메일을 쓸 수 없습니다`); // i18n-ok: CLI 오류
  if (SECRET_PATTERNS.some(({ re }) => new RegExp(re.source, re.flags.replace(/[gy]/g, '')).test(t))) throw new WorklogError(`${name} 에 비밀값 모양의 글자가 있습니다`); // i18n-ok: CLI 오류
  return t;
}
const oneOf = (v, list, name) => { if (!list.includes(v)) throw new WorklogError(`${name} 은(는) ${list.join('|')} 중 하나입니다`); return v; }; // i18n-ok: CLI 오류

export const groupTitle = (v) => plainText(v, TITLE_MAX, '제목'); // i18n-ok: CLI 오류
export const groupNote = (v) => plainText(v, NOTE_MAX, '바뀐 것 한 줄(--note)'); // i18n-ok: CLI 오류
export const groupCategory = (v) => oneOf(v, CATEGORIES, '--category');
export const groupKind = (v) => oneOf(v, REPORT_DOC_KINDS, '--kind');

/** 날짜 칸. 빈 값은 '' — 실제로 있는 날짜만 */
export function dateOrEmpty(v, name) {
  if (v == null || v === '') return '';
  const d = new Date(`${v}T00:00:00Z`);
  if (typeof v !== 'string' || !DATE_RE.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new WorklogError(`${name} 은(는) YYYY-MM-DD 날짜입니다`); // i18n-ok: CLI 오류
  return v;
}
/** 기한은 승인 대기일 때만 */
export function groupDue(v, status) {
  const d = dateOrEmpty(v, '--due');
  if (d && status !== 'pending') throw new WorklogError('기한(--due)은 승인 대기 문서에만 적습니다'); // i18n-ok: CLI 오류
  return d;
}

export const versionLabel = (title, ver) => `${title} (${ver}판)`; // i18n-ok: 작업 일지 라벨

/**
 * 보이는 판인가 — 셋이 모두 맞아야 한다: 묶음의 versions 에 있고(호출 쪽), 그 작업이 삭제되지 않았고, 그 작업에 지금 붙어 있다.
 * item 은 그 판을 올린 원래 작업의 { deleted, reportDocs }. 없는 작업이면 null 을 준다(읽기 실패는 던져야 한다).
 */
export const isVisible = (id, item) => !!item && !item.deleted && (item.reportDocs || []).some((d) => d && d.id === id);

/** 묶음 + 작업들 → 보이는 판(번호 오름차순) */
export const visibleVersions = (group, items) => (group.versions || []).filter((v) => isVisible(v.id, items.get(v.wl))).sort((a, b) => a.ver - b.ver);

/** 화면에 내보내는 모양 — 작업 id·올린 사람·이력·해시는 넣지 않는다. 보이는 판이 없으면 null */
export function publicGroup(id, group, items) {
  const versions = visibleVersions(group, items).map((v) => ({ ver: v.ver, id: v.id, note: v.note || '', createdAt: v.createdAt }));
  if (!versions.length) return null;
  return {
    id, title: group.title, category: group.category, kind: group.kind, status: group.status, due: group.due || '',
    approvedVer: group.approvedVer || 0, approvedAt: group.approvedAt || '', versions,
  };
}

export const pushGroupHistory = (history, entry) => [...(Array.isArray(history) ? history : []), entry].slice(-GROUP_HISTORY_MAX);
