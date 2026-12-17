/* .md 내보내기 — 결정 기록 묶음(B-3, WL:XnnsfVhm5demZxzhlzXM). 위기 기록도 본인 사본이라 원문을 싣고 안내문은 덧붙이지 않는다(PD 12/17) */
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

test('결정 묶음 — 정한 것·날짜·답·이유를 싣고, 위기 기록은 원문 그대로·안내문 없이, 빈 문장은 싣지 않는다', () => {
  const md = buildExportMarkdown({
    t, date: '2026-12-17', current: null, timeline: [],
    decisions: [
      { id: 'a', text: '회고를 금요일로', reason: '주간 마감\n전에', createdDate: '2026-12-17', revisitDate: '2026-12-24', answer: 'keep', crisis: false },
      { id: 'b', text: '그냥 둔다', reason: '', createdDate: '2026-12-17', revisitDate: '2027-01-17', answer: null, crisis: false },
      { id: 'c', text: '요즘 사라지고 싶어요', reason: '', crisis: true, createdDate: '2026-12-17', revisitDate: '2026-12-24', answer: null },
      { id: 'd', text: '  ', crisis: false },
    ],
  });
  assert.match(md, /^## 결정 모음$/m);
  assert.match(md, /^- 회고를 금요일로\n {2}- 2026-12-17 적음 · 다시 볼 날 2026-12-24 · 그대로 간다\n {2}- 이유: 주간 마감 전에$/m);
  assert.match(md, /^- 그냥 둔다\n {2}- 2026-12-17 적음 · 다시 볼 날 2027-01-17$/m);
  assert.match(md, /^- 요즘 사라지고 싶어요\n {2}- 2026-12-17 적음 · 다시 볼 날 2026-12-24$/m);
  assert.equal((md.match(/^- /gm) || []).length, 3, '결정 세 줄(빈 문장만 제외)');
  if (CRISIS) assert.ok(!md.includes(CRISIS), '위기 안내문은 덧붙이지 않는다');
});

test('결정 묶음 — 목록이 없거나 원문이 빈 기록만 있으면 묶음 제목도 없다', () => {
  for (const decisions of [null, undefined, [], [{ id: 'c', crisis: true }], [{ id: 'd', text: ' ' }]]) {
    const md = buildExportMarkdown({ t, date: '2026-12-17', current: null, timeline: [], decisions });
    assert.doesNotMatch(md, /## 결정 모음/);
  }
});

test('결정 묶음 — 위기 기록은 표시·안내문·순서 구분 없이 일반 기록과 같은 꼴(ISO 권고·PD 12/17)', () => {
  const base = { id: 'c', text: '요즘 사라지고 싶어요', reason: '그냥', createdDate: '2026-12-17', revisitDate: '2026-12-24', answer: 'unsure' };
  const other = { id: 'a', text: '회고를 금요일로', reason: '', createdDate: '2026-12-16', revisitDate: '2026-12-23', answer: null };
  const mk = (crisis) => buildExportMarkdown({ t, date: '2026-12-17', current: null, timeline: [], decisions: [base, other].map((d) => (crisis === undefined ? d : { ...d, crisis: d === base ? crisis : false })) });
  const asCrisis = mk(true);
  assert.equal(asCrisis, mk(false), '위기 여부로 파일이 달라지지 않는다');
  assert.equal(asCrisis, mk(undefined), 'crisis 필드가 없어도 같다(서버 내보내기 응답 꼴)');
  assert.ok(asCrisis.indexOf('요즘 사라지고 싶어요') < asCrisis.indexOf('회고를 금요일로'), '받은 순서 그대로');
  assert.doesNotMatch(asCrisis, /위기|crisis|도움|상담|1393|109/i);
  if (CRISIS) assert.ok(!asCrisis.includes(CRISIS));
  const src = readFileSync(new URL('../src/components/relearn/diaryExportMd.mjs', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/crisis/i.test(src), '내보내기 함수는 crisis 를 읽지 않는다');
});
