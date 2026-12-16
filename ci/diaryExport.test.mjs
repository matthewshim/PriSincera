/* .md 내보내기 — 결정 기록 묶음(B-3, WL:XnnsfVhm5demZxzhlzXM). 위기 기록은 원문도 안내문도 싣지 않는다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildExportMarkdown } from '../src/components/relearn/diaryExportMd.mjs';

const ko = JSON.parse(readFileSync(new URL('../src/locales/ko.json', import.meta.url), 'utf8'));
const t = (key, vars = {}) => {
  const v = key.split('.').reduce((o, k) => o?.[k], ko);
  return String(v ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
};
const CRISIS = JSON.parse(JSON.stringify(ko)).relearn?.dec?.crisisMsg;

test('결정 묶음 — 정한 것·날짜·답·이유를 싣고, 위기 기록·빈 문장은 싣지 않는다', () => {
  const md = buildExportMarkdown({
    t, date: '2026-12-17', current: null, timeline: [],
    decisions: [
      { id: 'a', text: '회고를 금요일로', reason: '주간 마감\n전에', createdDate: '2026-12-17', revisitDate: '2026-12-24', answer: 'keep', crisis: false },
      { id: 'b', text: '그냥 둔다', reason: '', createdDate: '2026-12-17', revisitDate: '2027-01-17', answer: null, crisis: false },
      { id: 'c', crisis: true, createdDate: '2026-12-17', revisitDate: '2026-12-24' },
      { id: 'd', text: '  ', crisis: false },
    ],
  });
  assert.match(md, /^## 정한 것$/m);
  assert.match(md, /^- 회고를 금요일로\n {2}- 2026-12-17 적음 · 다시 볼 날 2026-12-24 · 그대로 간다\n {2}- 이유: 주간 마감 전에$/m);
  assert.match(md, /^- 그냥 둔다\n {2}- 2026-12-17 적음 · 다시 볼 날 2027-01-17$/m);
  assert.equal((md.match(/^- /gm) || []).length, 2, '결정 두 줄(위기·빈 문장 제외)');
  if (CRISIS) assert.ok(!md.includes(CRISIS));
  assert.ok(!/\bc\b.*위기/.test(md));
});

test('결정 묶음 — 목록이 없거나 위기만 있으면 묶음 제목도 없다', () => {
  for (const decisions of [null, undefined, [], [{ id: 'c', crisis: true }]]) {
    const md = buildExportMarkdown({ t, date: '2026-12-17', current: null, timeline: [], decisions });
    assert.doesNotMatch(md, /## 정한 것/);
  }
});
