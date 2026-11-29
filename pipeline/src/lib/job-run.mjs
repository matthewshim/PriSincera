/**
 * job-run — 배치 잡 실행 결과를 한곳에 적는다 (G2)
 *
 * [왜 필요했나]
 * 잡 7종(collector·composer·tech-composer·pacenote-composer·study-composer·
 * monitor·waymark-nudge)의 성공·실패가 **어디에도 모이지 않았다.** 각자 stdout 에
 * 찍고 끝나서, 어드민은 "오늘 수집이 돌았나"만 간접 추론했고 나머지 6종은
 * 돌았는지조차 알 수 없었다. 대시보드 Q1("오늘 자동화가 다 돌았나")이 점선 칩
 * 6개로 비어 있던 이유다. 정본: docs/core/admin_redesign_plan.md G2
 *
 * [설계 원칙]
 * 1. **기록 실패가 잡을 죽이지 않는다.** 모든 쓰기는 삼켜진다 — 관측 장치가
 *    관측 대상을 망가뜨리면 안 된다.
 * 2. **문서 1개 = (잡, KST 날짜) 1칸.** 재시도해도 칸이 늘지 않고, 14일 그리드가
 *    단순 범위 조회가 된다.
 * 3. **매시 도는 잡도 하루 한 칸.** waymark-nudge 는 하루 24회 돈다 —
 *    runs/failures 를 누적해 "24회 중 0 실패"로 읽히게 한다.
 * 4. **호출부의 기존 동작을 바꾸지 않는다.** 에러는 그대로 다시 던진다.
 */
import { db, FieldValue } from './firestore.mjs';

export const JOB_RUNS = 'job_runs';

/** KST 기준 날짜 — 프로젝트 전역 규약(일자 집계는 전부 KST) */
function kstDate(d = new Date()) {
  return new Date(d.getTime() + 9 * 60 * 60 * 1000).toISOString().split('T')[0];
}

async function write(job, date, patch) {
  try {
    await db.collection(JOB_RUNS).doc(`${job}__${date}`).set(
      { job, date, ...patch }, { merge: true }
    );
  } catch (err) {
    // 삼킨다 — 원칙 1. 다만 조용히는 아니다.
    console.warn(`[job-run] ${job} 기록 실패:`, err.message);
  }
}

/**
 * 잡 본체를 감싼다.
 *   main().catch(...)  →  withJobRun('collector', main).catch(...)
 */
export async function withJobRun(job, fn) {
  const date = kstDate();
  const startedAt = new Date();
  await write(job, date, {
    status: 'running',
    startedAt: startedAt.toISOString(),
    runs: FieldValue.increment(1),
  });

  try {
    const result = await fn();
    const finishedAt = new Date();
    await write(job, date, {
      status: 'success',
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt - startedAt,
      error: null,
    });
    return result;
  } catch (err) {
    const finishedAt = new Date();
    await write(job, date, {
      status: 'failed',
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt - startedAt,
      /* 스택이 아니라 메시지만 — 어드민 화면에 그대로 뜨고, 스택에는 경로·토큰 같은
         환경 정보가 섞일 수 있다. 전문은 Cloud Logging 에 남는다. */
      error: String(err && err.message ? err.message : err).slice(0, 300),
      failures: FieldValue.increment(1),
    });
    throw err; // 원칙 4
  }
}

export { kstDate };
