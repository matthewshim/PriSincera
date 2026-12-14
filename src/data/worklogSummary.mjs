/**
 * 대시보드 「작업 현황」 요약 — 순수 계산 (WL:Vc6Oe6kKm8VnxBIy9tBn)
 *
 * Firestore 조회는 worklogStore.mjs 의 workSummary() 가 하고, 여기서는 받은 항목만 센다.
 * 응답에는 화면에 쓰는 칸만 담는다 — 이력(history)·메모·근거 링크는 애초에 읽지 않는다(ISO 조건 2).
 */
import { GRADES, isOverdue, OVERDUE_STATUSES } from './worklogModel.mjs';

export const PAST_DAYS = 7;          // 오늘 포함 최근 7일
export const NEXT_DAYS = 7;          // 내일부터 7일
export const TOP_MAX = 5;
export const WORKLOG_FIRST_DATE = '2026-12-08';   // 작업 일지 기록을 시작한 날 — 그 전 날짜는 0건이 아니라 '기록 전'
/* 조회마다 읽는 문서 상한(ISO 조건 3). 닿으면 truncated 로 알려 화면이 '일부만 셌다'고 적는다. */
export const SUMMARY_READ_LIMIT = 1000;
export const SUMMARY_FIELDS = ['date', 'title', 'kind', 'product', 'grade', 'owner', 'status', 'deleted', 'ownerQa.state'];

/* 완료 = 배포된 뒤의 단계 전부. 보류·롤백은 완료도 남은 일도 아니라서 세지 않는다. */
const DONE = ['deployed', 'qc_passed', 'owner_confirmed'];
const isDone = (x) => DONE.includes(x.status);
const isLeft = (x) => OVERDUE_STATUSES.includes(x.status);

export function addDays(key, n) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const summaryWindow = (today) => ({ from: addDays(today, 1 - PAST_DAYS), to: addDays(today, NEXT_DAYS) });

function tally(list, key) {
  const m = new Map();
  for (const x of list) m.set(x[key], (m.get(x[key]) || 0) + 1);
  return [...m].map(([k, n]) => ({ k: String(k || ''), n })).sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));
}

const gradeRank = (x) => { const i = GRADES.indexOf(x.grade); return i < 0 ? GRADES.length : i; };

/**
 * @param near  창(최근 7일·앞으로 7일) 안의 항목
 * @param open  예정·진행 항목 전체(날짜 무관)
 * @param qc    육안 QA 대기(qc_passed) 항목 전체
 */
export function summarize({ near, open, qc, today, truncated = false }) {
  const live = (l) => l.filter((x) => !x.deleted);
  const { from, to } = summaryWindow(today);
  const inWindow = live(near).filter((x) => isDone(x) || isLeft(x));
  const left = live(open).filter(isLeft);

  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const l = inWindow.filter((x) => x.date === d);
    days.push({ date: d, done: l.filter(isDone).length, left: l.filter(isLeft).length, ...(d < WORKLOG_FIRST_DATE ? { before: true } : {}) });
  }

  const recent = inWindow.filter((x) => x.date <= today);
  const todays = inWindow.filter((x) => x.date === today);
  const overdue = left.filter((x) => isOverdue(x, today)).sort((a, b) => a.date.localeCompare(b.date) || gradeRank(a) - gradeRank(b));
  const byGrade = (a, b) => gradeRank(a) - gradeRank(b) || a.date.localeCompare(b.date) || OVERDUE_STATUSES.indexOf(b.status) - OVERDUE_STATUSES.indexOf(a.status) || a.title.localeCompare(b.title);
  const todayLeft = left.filter((x) => x.date === today).sort(byGrade);
  const nextLeft = left.filter((x) => x.date > today).sort(byGrade);

  return {
    today,
    counts: {
      // 작업 일지 화면의 '육안 QA 대기' 와 같은 기준 — 오너가 이슈로 표시한 것은 빼고 센다
      qa: live(qc).filter((x) => x.status === 'qc_passed' && !['pass', 'issue'].includes(x.ownerQa && x.ownerQa.state)).length,
      inProgress: left.filter((x) => x.status === 'in_progress').length,
      doneToday: todays.filter(isDone).length,
      allToday: todays.length,
      overdue: overdue.length,
      overdueSince: overdue.length ? overdue[0].date : '',
    },
    days,
    later: left.filter((x) => x.date > to).length,
    share: { total: recent.length, product: tally(recent, 'product'), kind: tally(recent, 'kind'), owner: tally(recent, 'owner') },
    // 날짜 지남 먼저(오래된 순) → 오늘 남은 일(등급순) → 자리가 남으면 앞으로의 일(등급순)
    top: [...overdue, ...todayLeft, ...nextLeft].slice(0, TOP_MAX).map((x) => ({
      id: x.id, date: x.date, title: x.title, owner: x.owner, status: x.status, overdue: isOverdue(x, today),
    })),
    truncated,
  };
}
