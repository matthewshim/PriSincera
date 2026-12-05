/**
 * exitAfter 단위 테스트 — 진행 중인 쓰기를 끊지 않고 끝난 뒤에만 종료하는지.
 * 실행: node src/tests/test-exit-after.mjs
 */
import { exitAfter } from '../lib/exit-after.mjs';

let pass = 0, fail = 0;
const assert = (c, n) => { if (c) { pass++; console.log(`  PASS ${n}`); } else { fail++; console.log(`  FAIL ${n}`); } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const quiet = { error: () => {} };

console.log('\n[exitAfter]');
{
  const events = [];
  // withJobRun 흉내: 본체의 여러 쓰기 + 마지막 job_runs 기록을 모두 await
  const run = async () => {
    await sleep(30); events.push('write:daily');
    await sleep(30); events.push('write:email_logs');
    await sleep(30); events.push('write:job_runs');
  };
  await exitAfter(run, { exit: (c) => events.push(`exit:${c}`), log: quiet });
  assert(events.join(',') === 'write:daily,write:email_logs,write:job_runs,exit:0', '모든 쓰기가 끝난 뒤에만 exit(0)');
}
{
  const events = [];
  const run = async () => { await sleep(20); events.push('write:partial'); throw new Error('boom'); };
  await exitAfter(run, { exit: (c) => events.push(`exit:${c}`), log: quiet });
  assert(events.join(',') === 'write:partial,exit:1', '실패해도 진행 중 쓰기 뒤에 exit(1)');
}
{
  let code = null;
  await exitAfter(() => { throw new Error('sync'); }, { exit: (c) => { code = c; }, log: quiet });
  assert(code === 1, '동기 예외도 exit(1)');
}
{
  let code = null;
  const prev = process.exitCode;
  process.exitCode = 1; // tech-composer 부분 성공 표시
  await exitAfter(async () => {}, { exit: (c) => { code = c; }, log: quiet });
  process.exitCode = prev;
  assert(code === 1, 'process.exitCode=1(부분 실패 표시)은 그대로 종료 코드로');
}
{
  let calls = 0;
  await exitAfter(async () => {}, { exit: () => { calls++; }, log: quiet });
  assert(calls === 1, 'exit 는 정확히 한 번');
}

console.log('\n---------------------------');
console.log(`결과: ${pass} 통과 / ${fail} 실패`);
console.log('---------------------------');
process.exitCode = fail ? 1 : 0;
