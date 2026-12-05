/**
 * exitAfter — 잡 본체가 **완전히 끝난 뒤** 프로세스를 명시적으로 종료한다.
 *
 * 왜: Firestore(gRPC)·SMTP 풀·HTTP keep-alive 핸들이 이벤트 루프를 붙잡아, 일을 다 마친 잡이
 * 스스로 끝나지 않는다. Cloud Run Job 은 그걸 타임아웃(300s) 실패로 보고 maxRetries 만큼
 * 잡 전체를 다시 돌린다(2026-11-15~12-04 collector 20일 연속 FAILED, 재수집·덮어쓰기 3회).
 *
 * 쓰기를 끊지 않는다는 근거: exit 는 run() 이 돌려준 promise 가 **settle 된 뒤에만** 부른다.
 * run 은 withJobRun(job, main) 이고, withJobRun 은 main 의 모든 await(저장·메일 발송·Pending 락
 * 갱신·failed_emails 배치)와 job_runs 마지막 기록까지 await 한 뒤에 settle 한다. 각 잡의 본체에는
 * await 하지 않은 비동기 작업(forEach(async)·.then 체인·떠 있는 타이머)이 없다(2026-12-05 점검).
 * tests/test-exit-after.mjs 가 "진행 중인 쓰기가 끝나기 전에는 exit 가 불리지 않는다"를 검증한다.
 *
 * 종료 코드: 성공이면 process.exitCode(부분 실패를 표시한 잡은 1) 또는 0, 실패면 1.
 */
export function exitAfter(run, { label = 'job', exit = (code) => process.exit(code), log = console } = {}) {
  return Promise.resolve()
    .then(run)
    .then(
      () => exit(typeof process.exitCode === 'number' ? process.exitCode : 0),
      (err) => {
        log.error(`❌ ${label} 실패:`, err && err.message ? err.message : err);
        if (err && err.stack) log.error(err.stack);
        exit(1);
      },
    );
}
