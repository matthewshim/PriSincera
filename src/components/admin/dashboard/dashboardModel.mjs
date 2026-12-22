/* 대시보드 맨 위 8칸·탭·주소의 ?view= — 순수 함수만 (WL:5IUR7TskuBK03nnFDefT). 시험: ci/dashboardModel.test.mjs
 * 규칙의 정본: 어드민 명세의 「대시보드」. 불러오지 못한 값은 0 이 아니라 '–' 로 적는다. */
import { jobsTile } from './jobSchedule.mjs';
import { quotaFailState } from '../quotaFail.mjs';
import { SESSION_VIEW, SESSION_ID, sessionTile, sessionView } from './sessionModel.mjs';

export const TABS = [
  { k: 'work', label: '작업' },
  { k: 'ops', label: '운영' },
  { k: 'content', label: '콘텐츠' },
  { k: 'use', label: '이용' },
];
export const DEFAULT_VIEW = 'work';

/** ?view= → 탭. 정해 둔 네 값 하나만 받는다. 모르는 값·같은 이름 두 번은 작업 탭. 받은 글자는 돌려주지 않는다 */
export function readView(search) {
  const got = new URLSearchParams(search || '').getAll('view');
  return (got.length === 1 && TABS.find((t) => t.k === got[0])?.k) || DEFAULT_VIEW;
}

/** 지금 주소에 탭 이름만 바꿔 적는다(정해 둔 이름만). 다른 값과 # 는 그대로 */
export function withView(href, view) {
  const u = new URL(href);
  u.searchParams.delete('view');
  u.searchParams.set('view', TABS.some((t) => t.k === view) ? view : DEFAULT_VIEW);
  return `${u.pathname}${u.search}${u.hash}`;
}

/** 본문 폭 → 배치. x 두 영역씩 / l 한 영역 안에서 두 칸 / m 한 칸으로 쌓음 / s 휴대폰. 폭을 재기 전에는 m */
export const layoutOf = (w) => (w >= 1400 ? 'is-x' : w >= 880 ? 'is-l' : w >= 560 || !w ? 'is-m' : 'is-s');

const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const shift = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
export const kstDay = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

/** 메일 발송 실패 — 최근 7일(오늘 포함)은 빨강, 더 오래된 것은 회색, 없으면 초록 */
export function mailTile(logs, today) {
  const bad = (logs || []).map((l) => ({ date: String(l.date || ''), n: Math.max(0, (Number(l.totalRecipients) || 0) - (Number(l.successCount) || 0)) })).filter((l) => l.n > 0);
  const sum = (a) => a.reduce((s, l) => s + l.n, 0);
  const week = bad.filter((l) => l.date >= shift(today, -6)).sort((a, b) => b.date.localeCompare(a.date));
  if (week.length) {
    const one = week.length === 1;
    return { tone: 'bad', n: sum(week), text: one ? `최근 7일, ${md(week[0].date)}에 ${week[0].n}통` : `최근 7일, 마지막 ${md(week[0].date)}에 ${week[0].n}통`, short: `${md(week[0].date)}에 ${week[0].n}통` };
  }
  if (bad.length) return { tone: 'none', n: sum(bad), text: '7일보다 오래된 실패', short: '오래된 실패' };
  return { tone: 'ok', n: 0, text: '최근 실패 없음', short: '없음' };
}

/** AI 호출 실패 — 오늘 실패가 아직 복구되지 않았을 때만 주황 */
export function aiTile(providers, now) {
  const today = kstDay(now);
  const open = (providers || []).filter((p) => {
    const at = Date.parse(p.lastFailAt || '');
    if (!Number.isFinite(at) || kstDay(at) !== today) return false;
    const s = quotaFailState({ ...p, lastFailReason: p.lastFailReason || '사유 기록 없음' }, new Date(now));
    return Boolean(s) && !s.recovered;
  });
  if (!open.length) return { tone: 'ok', n: 0, text: '오늘 남은 실패 없음', short: '없음' };
  return { tone: 'warn', n: open.reduce((s, p) => s + Math.max(1, Number(p.lastFailures) || 0), 0), text: '오늘, 복구 안 됨', short: '복구 안 됨' };
}

export function trialTile(t) {
  const near = Number(t.nearCap) || 0, out = Number(t.exhausted) || 0;
  if (!near && !out) return { tone: 'ok', n: 0, text: '곧 다 쓸 사람 없음', short: '없음' };
  const parts = [near && `곧 다 쓸 사람 ${near}명`, out && `다 쓴 사람 ${out}명`].filter(Boolean);
  return { tone: 'warn', n: near + out, text: parts.join(', '), short: out ? `다 씀 ${out}명` : `곧 ${near}명` };
}

/* 불러온 상태: undefined = 불러오는 중, false = 실패, true = 읽음 */
const LOADING = { tone: 'none', n: null, text: '불러오는 중', short: '불러오는 중', loading: true };
const FAILED = { tone: 'none', n: null, text: '불러오지 못함', short: '불러오지 못함', failed: true };
const when = (ok, make) => (ok === undefined ? LOADING : ok ? make() : FAILED);

/**
 * 맨 위 8칸(세션 비우기는 운영 열람 권한이 있을 때만). 권한이 없는 칸은 만들지 않는다.
 * go: 누르면 가는 곳 — { view, id } 는 대시보드 안의 영역, { menu } 는 다른 메뉴
 */
export function strip({ got, counts, waymarkPending, isSuper, canOp, session, sessionNow, jobs, logs, providers, trial, now }) {
  const today = kstDay(now);
  return [
    ...(canOp ? [{ k: 'session', label: '비울 세션', chip: '비울 세션', go: { view: SESSION_VIEW, id: SESSION_ID },
      ...when(got.session, () => sessionTile(sessionView(session, sessionNow ?? now))) }] : []),
    { k: 'overdue', label: '날짜 지난 일', chip: '날짜 지남', go: { view: 'work', id: 'dash-work' },
      ...when(got.work, () => (counts.overdue
        ? { tone: 'warn', n: counts.overdue, text: counts.overdueSince ? `가장 오래된 날 ${md(counts.overdueSince)}` : '날짜를 알 수 없음', short: counts.overdueSince ? `${md(counts.overdueSince)}부터` : '' }
        : { tone: 'ok', n: 0, text: '지난 일 없음', short: '없음' })) },
    { k: 'qa', label: '내 확인 대기', chip: '확인 대기', go: { menu: 'qa' },
      ...when(got.work, () => (counts.qa ? { tone: 'none', n: counts.qa, text: `직접 볼 화면 ${counts.qa}개`, short: `화면 ${counts.qa}개` } : { tone: 'ok', n: 0, text: '볼 화면 없음', short: '없음' })) },
    ...(isSuper ? [{ k: 'waymark', label: '체험신청 승인', chip: '승인 대기', go: { menu: 'waymark' },
      ...when(got.waymark, () => (waymarkPending ? { tone: 'none', n: waymarkPending, text: `기다리는 사람 ${waymarkPending}명`, short: `${waymarkPending}명` } : { tone: 'ok', n: 0, text: '기다리는 사람 없음', short: '없음' })) }] : []),
    { k: 'jobs', label: '자동화', chip: '자동화', go: { view: 'ops', id: 'dash-jobs' }, ...when(got.jobs, () => jobsTile(jobs, now)) },
    { k: 'mail', label: '메일 발송 실패', chip: '메일 실패', go: { menu: 'subscribers' }, ...when(got.mail, () => mailTile(logs, today)) },
    { k: 'ai', label: 'AI 호출 실패', chip: 'AI 실패', go: { view: 'ops', id: 'dash-ai' }, ...when(got.ai, () => aiTile(providers, now)) },
    { k: 'trial', label: '체험 한도', chip: '체험 한도', go: { view: 'ops', id: 'dash-ai' }, ...when(got.trial, () => trialTile(trial)) },
  ];
}

/* 탭이 보는 칸과, 그 탭의 영역이 쓰는 조회 */
const WATCH = { work: ['overdue'], ops: ['session', 'jobs', 'ai', 'trial'], content: [], use: [] };
const SOURCES = {
  work: [['work', '작업 현황'], ['tokens', '담당별 토큰 사용량']],
  ops: [['session', '세션 비우기'], ['jobs', '자동화 실행'], ['ai', 'AI 한도'], ['firestore', 'Firestore 사용량'], ['series', 'Firestore 읽기']],
  content: [['bl', '콘텐츠 조회'], ['pv', '콘텐츠 조회'], ['blMeta', '글 목록']],
  use: [['series', '웹 요청'], ['study', '제품별 현황'], ['pipeline', '제품별 현황'], ['blMeta', '제품별 현황'], ['relearn', 'ReLearn 활동']],
};

/** 탭에 붙는 표시 — × 가 있으면 × 만. 회색(할 일·실행 전)은 붙이지 않는다. say 는 낭독기용 */
export function tabBadge(view, tiles, got) {
  const mine = tiles.filter((t) => WATCH[view].includes(t.k));
  const bad = mine.filter((t) => t.tone === 'bad').map((t) => t.label);
  if (bad.length) return { tone: 'bad', say: `실패: ${bad.join(', ')}` };
  const warn = mine.filter((t) => t.tone === 'warn').map((t) => t.label);
  const lost = [...new Set(SOURCES[view].filter(([k]) => got[k] === false).map(([, l]) => l))];
  const say = [warn.length && `주의: ${warn.join(', ')}`, lost.length && `불러오지 못함: ${lost.join(', ')}`].filter(Boolean).join('. ');
  return say ? { tone: 'warn', say } : null;
}
