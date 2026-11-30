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
      /* 스택이 아니라 메시지만, 그리고 **가린 뒤에** 저장한다.
         [실제 유출, 2026-11-30] 구 코드의 주석은 "스택에 토큰이 섞일 수 있다"고만
         적었다 — 메시지 자체가 시크릿을 품는 경우를 보지 못했다. monitor 잡이
         `Headers.append: "Token <실제 토큰>" is an invalid header value` 로 실패했고,
         그 값이 Firestore 에 저장돼 **대시보드 Q1 에 그대로 출력되고 있었다.**
         관측 장치가 시크릿을 퍼뜨리면 안 된다. 전문은 Cloud Logging 에만 남는다. */
      error: redact(err && err.message ? err.message : err),
      failures: FieldValue.increment(1),
    });
    throw err; // 원칙 4
  }
}

/**
 * 오류 메시지에서 자격증명으로 보이는 것을 가린다.
 *
 * 모양을 남기고 값만 지운다 — `Headers.append: "Token [가림]" is an invalid header value`
 * 처럼 **무엇이 왜 깨졌는지는 읽히되 값은 못 읽게** 한다. 진단 가능성과 비밀 유지를
 * 둘 다 포기하지 않기 위해서다.
 */
export function redact(input) {
  let s = String(input == null ? '' : input).replace(/[\r\n]+/g, ' ');
  for (const { re } of SECRET_PATTERNS_LITE) s = s.replace(re, '[가림]');
  return s.slice(0, 300);
}

/* 정본은 src/data/secretPatterns.mjs 다. 여기서 import 하지 않는 이유: 이 모듈은
   파이프라인 잡(Cloud Run Job)에서도 로드되는데 그쪽은 src/ 를 번들하지 않는다.
   **모양이 열린 토큰**(UUID·긴 불투명 문자열)까지 포함해 정본보다 넓게 잡는다 —
   가려서 잃는 것은 진단 정보 일부이고, 안 가려서 잃는 것은 시크릿이다. */
const SECRET_PATTERNS_LITE = [
  { re: /AIza[0-9A-Za-z\-_]{35}/g },
  { re: /gh[pousr]_[A-Za-z0-9]{36}/g },
  { re: /github_pat_[A-Za-z0-9_]{50,}/g },
  { re: /xox[baprs]-[A-Za-z0-9-]{10,48}/g },
  { re: /\bAKIA[0-9A-Z]{16}\b/g },
  { re: /\bgsk_[A-Za-z0-9]{20,}/g },
  { re: /\bsk-[A-Za-z0-9_-]{20,}/g },
  /* UUID — Buttondown·Groq 등이 토큰으로 쓴다 */
  { re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi },
  /* 24자 이상 불투명 문자열(공백·구분자 없는 영숫자) */
  { re: /\b[A-Za-z0-9_\-]{32,}\b/g },
];

export { kstDate };
