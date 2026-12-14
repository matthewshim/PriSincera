/* 자동화 6종의 예정 시각과 오늘 상태 — 순수 함수만 (WL:5IUR7TskuBK03nnFDefT). 시험: ci/dashboardJobs.test.mjs
 *
 * **Scheduler 일정을 바꾸면 아래 JOB_TIMES 도 함께 고친다.** 절차: docs/core/operations_runbook.md 의 「일정 변경」.
 * 시각은 모두 한국 시각. 매시 도는 일은 그날 첫 실행(00:00)을 예정 시각으로 본다. */

export const JOB_TIMES = {
  'pacenote-composer': { at: '00:00' },
  collector: { at: '06:00' },
  'tech-composer': { at: '06:45' },
  'study-composer': { at: '07:30' },
  composer: { at: '08:00' },
  'waymark-nudge': { at: '00:00', hourly: true },
};
export const GRACE_MIN = 10;       // 예정 시각에서 이만큼 지나도 기록이 없으면 시작하지 못한 것
export const STUCK_MIN = 40;       // 가장 긴 제한 시간 30분 + 여유 10분
export const HOURLY_GAP_MIN = 70;  // 매시 도는 일의 다음 실행까지 60분 + 여유 10분

const MIN = 60_000;
const kstMs = (date, hm = '00:00') => Date.parse(`${date}T${hm}:00+09:00`);

/* 모르는 일은 하루가 끝날 때까지 '없음'이라 하지 않는다 */
const planOf = (job) => JOB_TIMES[job] || { at: '23:49' };
const isDue = (job, date, now) => now >= kstMs(date, planOf(job).at) + GRACE_MIN * MIN;

/**
 * 잡 하나의 오늘 상태.
 *  failed 실패 / missing2·missing3 이틀째·이틀 넘게 기록 없음 / missing 예정 시각이 지났는데 오늘 기록 없음
 *  broken 매시 도는 일이 끊김 / stuck 끝나지 않음 / degraded 성능 저하 / before 예정 시각 전 / running 실행 중 / ok
 * @param {{ job: string, cells: object[] }} j  cells 의 마지막 칸이 오늘
 * @param {number} now 응답을 받은 시각(ms)
 */
export function jobToday(j, now) {
  const cells = j.cells || [], c = cells.at(-1);
  if (!c) return 'before';
  if (c.status === 'failed') return 'failed';
  if (c.status === 'none') {
    const due = isDue(j.job, c.date, now);
    let gone = 0;   // 어제까지 이어진 기록 없음
    for (let i = cells.length - 2; i >= 0 && cells[i].status === 'none'; i--) gone++;
    const streak = gone + (due ? 1 : 0);
    if (streak >= 3) return 'missing3';
    if (streak === 2) return 'missing2';
    return due ? 'missing' : 'before';
  }
  const age = (now - Date.parse(c.startedAt || '')) / MIN;   // 시작 시각이 없으면 NaN — 아래 비교는 모두 거짓
  if (planOf(j.job).hourly && age > HOURLY_GAP_MIN) return 'broken';
  if (c.status === 'running') return age > STUCK_MIN ? 'stuck' : 'running';
  return c.status === 'degraded' ? 'degraded' : 'ok';
}

/* 주황 조건이 겹칠 때의 순서 — 맨 앞 하나를 적고 나머지는 '외 N종'(디자이너 12/14). 네 번째는 '외'가 붙을 때의 짧은 글 */
const AMBER = [
  ['missing3', '이틀 넘게 기록 없음', '이틀 넘게 없음', '기록 없음'],
  ['missing2', '이틀째 기록 없음', '이틀째 없음', '기록 없음'],
  ['missing', '오늘 기록 없는 일', '오늘 기록 없음', '기록 없음'],
  ['broken', '한 시간 넘게 실행 없음', '실행 끊김'],
  ['stuck', '끝나지 않은 일', '끝나지 않음'],
  ['degraded', '성능 저하', '성능 저하'],
];
const AMBER_KEYS = AMBER.map(([k]) => k);

/** 맨 위 '자동화' 칸 — { tone, n, text, short } */
export function jobsTile(jobs, now) {
  const st = jobs.map((j) => jobToday(j, now));
  const count = (k) => st.filter((x) => x === k).length;
  const failed = count('failed'), degraded = count('degraded');
  if (failed) {
    return { tone: 'bad', n: failed + degraded, text: degraded ? `실패 ${failed}, 성능 저하 ${degraded}` : `실패 ${failed}종`, short: degraded ? `실패 ${failed}, 저하 ${degraded}` : `실패 ${failed}종` };
  }
  const amber = AMBER.find(([k]) => count(k));
  if (amber) {
    const [key, text, short, brief = short] = amber, n = st.filter((x) => AMBER_KEYS.includes(x)).length, rest = n - count(key);
    return { tone: 'warn', n, text: `${text} ${count(key)}종${rest ? ` 외 ${rest}종` : ''}`, short: rest ? `${brief} 외 ${rest}` : short };
  }
  const before = count('before');
  if (before) return { tone: 'none', n: before, text: `오늘 실행 전 ${before}종`, short: '오늘 실행 전' };
  return { tone: 'ok', n: 0, text: '오늘 실패와 성능 저하 없음', short: '문제없음' };
}

const LABEL = {
  failed: ['bad', '실패'], missing3: ['warn', '기록 없음'], missing2: ['warn', '기록 없음'], missing: ['warn', '기록 없음'],
  broken: ['warn', '실행 끊김'], stuck: ['warn', '끝나지 않음'], degraded: ['warn', '성능 저하'],
  before: ['none', '실행 전'], running: ['none', '실행 중'],
};
/** 격자 옆 '오늘' 칸 — { tone, text } */
export function todayLabel(j, now) {
  const st = jobToday(j, now), runs = j.cells?.at(-1)?.runs || 0;
  if (st === 'ok') return { tone: 'ok', text: `성공 ${Math.max(1, runs)}회` };
  const [tone, text] = LABEL[st];
  return { tone, text };
}

/** 격자 네모 — 'o' 성공 / 'w' 주의 / 'f' 실패 / 'n' 빈 네모 */
export function cellMark(j, i, now) {
  const c = j.cells[i];
  if (i === j.cells.length - 1) {
    const st = jobToday(j, now);
    if (st === 'failed') return 'f';
    if (st === 'broken' || st === 'stuck' || st === 'degraded') return 'w';
    return st === 'ok' ? 'o' : 'n';
  }
  /* 지난날인데 '실행 중'으로 남은 것은 끝나지 못한 것 */
  return { success: 'o', degraded: 'w', running: 'w', failed: 'f' }[c.status] || 'n';
}

const WHAT = { purge_failed: '개인정보 파기 실패', curation_v2_gate_empty: '고른 기사 없음' };
export const whatLabel = (w) => WHAT[w] || w;
const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

/** '최근 14일의 문제' — 가장 최근 것 하나. 기록이 있던 날보다 앞의 빈 날은 '기록 시작 전'이라 문제로 보지 않는다 */
export function latestProblem(j, now) {
  const cells = j.cells || [], last = cells.length - 1;
  const first = cells.findIndex((c) => c.status !== 'none');
  for (let i = last; i >= 0; i--) {
    const c = cells[i], day = i === last ? '오늘' : md(c.date);
    const st = i === last ? jobToday(j, now) : c.status;
    if (c.status === 'failed') {
      const why = c.error || '사유 기록 없음';
      return c.runs > 1 ? `${day} ${c.runs}회 중 ${c.failures}회 실패 · ${why}` : `${day} 실패 ${c.failures || 1}회 · ${why}`;
    }
    if (st === 'broken') return '오늘 한 시간 넘게 실행 없음';
    if (st === 'stuck' || (i < last && st === 'running')) return `${day} 끝나지 않음`;
    if (c.status === 'degraded') return `${day} 대체 ${c.degradedCount}건${c.degraded?.length ? ` · ${c.degraded.map((d) => whatLabel(d.what)).join(', ')}` : ''}`;
    if (c.failures > 0) return `${day} ${c.runs}회 중 ${c.failures}회 실패`;
    if (c.status === 'none') {
      if (i === last && !isDue(j.job, c.date, now)) continue;   // 아직 돌 시각이 아니다
      if (i < last && (first < 0 || i < first)) break;          // 기록을 시작하기 전
      return `${day} 기록 없음`;
    }
  }
  return '없음';
}
