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
 * 5. **성공과 "돌긴 했으나 내용이 기본값"은 다른 상태다.** 아래 reportDegraded 참조.
 */
import { db, FieldValue } from './firestore.mjs';
import { redact } from './redact.mjs';   // 오류 글 가림 — 저장과 어드민 응답이 같은 규칙을 쓴다

export const JOB_RUNS = 'job_runs';

/* 잡이 성공으로 끝났지만 **내용물이 기본값으로 대체된** 경우를 적는다.
 *
 * [왜 필요했나, 2026-12-01] Gemini 503 으로 SIGNAL 스코어링 4배치가 전부
 * 기본점수(S~L 전부 2점)로 떨어졌는데 composer 는 exit 0 으로 끝났고 여기엔
 * status:'success' 가 적혔다. **대시보드 Q1 의 그 칸은 초록이었고 요약문은
 * "오늘 정상"이라고 말했다** — 그날 뉴스레터 아티클 순위가 사실상 무작위였는데도.
 * 우리가 알아챈 건 한도 패널(Q5)의 실패 카운트라는 우연이었다. "오늘 자동화가
 * 다 돌았나"를 묻는 패널이 그 질문에 거짓으로 답하고 있었던 것이다.
 *
 * 폴백 자체는 옳다 — "발송 보장": 순위가 엉성한 뉴스레터가 안 나가는 뉴스레터보다
 * 낫다. 문제는 폴백이 아니라 폴백이 **보이지 않는** 것이었다.
 *
 * 반환값이 아니라 보고 채널인 이유: 폴백이 일어나는 자리(lib/gemini.mjs 의
 * scoreArticles·generateComments)는 withJobRun 에서 멀고, 반환값으로 올리려면
 * 그 사이 호출 사슬이 전부 저하 사실을 들고 와야 한다. 한 군데만 빠뜨려도 다시
 * 조용해진다. 한 프로세스 = 한 잡 실행이라 모듈 수준 누적이 안전하다. */
const degradations = [];

/**
 * 폴백이 적용됐음을 이번 잡 실행에 기록한다.
 * @param {string} what  무엇이 대체됐는지 (예: 'SIGNAL 스코어링')
 * @param {number} count 대체된 항목 수 — **1/22 와 16/22 는 다른 사건이다**
 */
export function reportDegraded(what, count = 1) {
  degradations.push({ what: String(what).slice(0, 80), count: Number(count) || 0 });
}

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
  degradations.length = 0;   // 같은 프로세스에서 두 번 돌더라도 앞 실행이 섞이지 않게
  await write(job, date, {
    status: 'running',
    startedAt: startedAt.toISOString(),
    runs: FieldValue.increment(1),
  });

  try {
    const result = await fn();
    const finishedAt = new Date();
    await write(job, date, {
      /* 저하가 보고됐으면 success 가 아니다 — Q1 이 "정상"이라고 말하면 안 된다 */
      status: degradations.length ? 'degraded' : 'success',
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt - startedAt,
      error: null,
      ...degradedPatch(),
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
      /* 저하까지 겪고 나서 실패한 실행도 있다 — 던진다고 그 사실이 사라지진 않는다.
         화면에서는 '실패'가 앞서지만 기록은 둘 다 남긴다. */
      ...degradedPatch(),
    });
    throw err; // 원칙 4
  }
}

/* 이번 실행에 쌓인 저하 보고를 문서 조각으로 바꾸고 비운다. **항상 명시적으로
   쓴다** — merge:true 라 null 을 안 적으면 같은 날 앞 실행의 저하가 남아
   재실행 뒤에도 Q1 이 계속 '성능 저하'를 띄운다(문서 1개 = 하루 1칸, 원칙 2). */
function degradedPatch() {
  const list = degradations.splice(0);
  return {
    degraded: list.length ? list : null,
    degradedCount: list.reduce((n, d) => n + d.count, 0),
  };
}

export { kstDate, redact };
