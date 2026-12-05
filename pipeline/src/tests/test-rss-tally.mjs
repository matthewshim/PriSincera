/** fetchAllFeeds 실패 카운터 — fetchFeedResult 의 ok:false 를 실패로 세는지. 실행: node src/tests/test-rss-tally.mjs */
import { tallyFeedResults } from '../lib/rss-tally.mjs';
let pass = 0, fail = 0;
const assert = (c, n) => { if (c) { pass++; console.log(`  PASS ${n}`); } else { fail++; console.log(`  FAIL ${n}`); } };
const sources = [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }];
const results = [
  { status: 'fulfilled', value: { ok: true, articles: [{ id: 1 }, { id: 2 }] } },
  { status: 'fulfilled', value: { ok: false, articles: [], error: 'Status code 404' } }, // 예전엔 '성공'으로 셌다
  { status: 'rejected', reason: new Error('x') },
  { status: 'fulfilled', value: { ok: true, articles: [] } }, // 성공했지만 새 글 없음
];
const t = tallyFeedResults(sources, results);
assert(t.successCount === 2, '성공 2(새 글 0건인 성공 포함)');
assert(t.failed.join() === 'B,C', '404(ok:false)와 rejected 를 실패로, 소스 이름으로');
assert(t.articles.length === 2, '성공한 소스의 기사만 합친다');
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exitCode = fail ? 1 : 0;
