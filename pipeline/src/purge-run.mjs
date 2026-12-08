/**
 * purge 단독 실행 진입점 — runPurge 를 한 번만 돌리고 결과 건수를 로그로 남긴다.
 *
 * pacenote-composer 잡 이미지에서 인자만 바꿔 실행한다(풀 갱신·Gemini 는 부르지 않는다):
 *   gcloud run jobs execute pacenote-composer --region asia-northeast3 --args=src/purge-run.mjs --wait
 * dry-run 판정은 lib/purge.mjs 의 isPurgeDryRun 그대로 — PURGE_DRY_RUN 이 'false' 일 때만 실제 파기.
 * 실행 기록은 job_runs 의 'purge-run__{KST 날짜}' 에 남긴다(페이스노트 잡의 오늘 기록을 덮지 않게 이름을 나눈다).
 */
import { pathToFileURL } from 'node:url';
import { runPurge, isPurgeDryRun } from './lib/purge.mjs';

export const PURGE_RUN_JOB = 'purge-run';

/** db·컬렉션·env 를 주입받아 한 번 실행한다(테스트가 가짜 db 를 넘긴다). */
export async function purgeOnce(db, COLLECTIONS, { env = process.env, now = Date.now(), log = console.log } = {}) {
  const dryRun = isPurgeDryRun(env);
  log(`[purge-run] 시작 — ${dryRun ? 'DRY-RUN(쓰기 없음)' : '실제 파기'}`);
  const r = await runPurge(db, COLLECTIONS, { dryRun, now, log });
  log(`[purge-run] 결과 — dryRun=${r.dryRun} · 해지 구독자 ${r.planned.subscribers} · 발송 이력 주소 ${r.planned.emailLogs}`
    + ` · 실패 기록 ${r.planned.failedEmails} · 처리 ${r.written}건 · 시각 없음 건너뜀 ${r.skipped.noTimestamp}${r.capped ? ' · 상한 도달(나머지는 다음 실행)' : ''}`);
  return r;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [{ db, COLLECTIONS }, { withJobRun }, { exitAfter }] = await Promise.all([
    import('./lib/firestore.mjs'), import('./lib/job-run.mjs'), import('./lib/exit-after.mjs'),
  ]);
  exitAfter(() => withJobRun(PURGE_RUN_JOB, () => purgeOnce(db, COLLECTIONS)), { label: '[purge-run]' });
}
