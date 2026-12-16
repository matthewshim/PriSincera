// 다이어리 4판 추천·목록 규칙(WL:XnnsfVhm5demZxzhlzXM, 인계 v4b 11장) — src/components/relearn/picks.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { trackPanel, readPanel, buildPicks, TRACK_LIST_MAX, READ_LIST_MAX } from '../src/components/relearn/picks.js';

const feed = (level, n = 4) => ({
  cards: Array.from({ length: n }, (_, i) => ({
    id: `${level}-${i}`, title: `${level} ${i}`, domain: ['ai_llm', 'system_design', 'devops', 'tech_lead'][i % 4],
    action_challenge: { id: `ac-${level}-${i}`, tasks: [{ seq: 1, text: 'a' }, { seq: 2, text: 'b' }, { seq: 3, text: 'c' }] },
  })),
});
const junior = feed('junior');
const senior = feed('senior');

test('익히기: 목록에 추천 id가 없다 — 두 수준 모두', () => {
  for (const f of [junior, senior]) {
    for (const aff of [null, { devops: 3 }, { tech_lead: 1, ai_llm: 2 }]) {
      const { pick, list } = trackPanel(f, aff);
      assert.ok(pick);
      assert.ok(!list.some((c) => c.id === pick.id), `${pick.id} 가 목록에 있음`);
      assert.ok(list.length <= TRACK_LIST_MAX);
    }
  }
});

test('익히기: 추천의 수준 = 고른 수준(Senior를 고르면 Senior 카드)', () => {
  assert.match(trackPanel(senior, null).pick.id, /^senior-/);
  assert.match(trackPanel(junior, null).pick.id, /^junior-/);
  const picks = buildPicks({ signal: { articles: [] }, study: {} }, senior, null);
  assert.match(picks.find((p) => p.ch === 'track').card.id, /^senior-/);
});

test('익히기: 관심 도메인 1위가 추천, 점수 없으면 첫 카드, 같은 점수는 피드 순서', () => {
  assert.equal(trackPanel(junior, null).pick.id, 'junior-0');
  assert.equal(trackPanel(junior, { devops: 5 }).pick.id, 'junior-2');
  assert.deepEqual(trackPanel(junior, { devops: 5 }).list.map((c) => c.id), ['junior-0', 'junior-1', 'junior-3']);
  assert.deepEqual(trackPanel(null, null), { pick: null, list: [] });
});

test('읽기: 추천 = 정렬 1위, 목록 = 2~5위, 나머지는 더 보기 — 목록에 추천이 없다', () => {
  const arts = Array.from({ length: 23 }, (_, i) => ({ id: `a${i}`, title: `t${i}`, weightedScore: 100 - i }));
  const { pick, list, more } = readPanel([...arts].reverse());
  assert.equal(pick.id, 'a0');
  assert.deepEqual(list.map((a) => a.id), ['a1', 'a2', 'a3', 'a4']);
  assert.equal(list.length, READ_LIST_MAX);
  assert.ok(!list.some((a) => a.id === pick.id));
  assert.equal(more.length, 18);
  assert.equal(more[0].id, 'a5');
  assert.deepEqual(readPanel([]), { pick: null, list: [], more: [] });
});

test('말하기: 후리가나 줄은 한자를 괄호 읽기로 바꿔 가나만 남긴다', async () => {
  const { kanaLine } = await import('../src/components/relearn/picks.js');
  assert.equal(kanaLine('円滑(えんかつ)な 連携(れんけい)を 図(はか)る ため'), 'えんかつな れんけいを はかる ため');
  assert.equal(kanaLine('前例（ぜんれい）にとらわれない'), 'ぜんれいにとらわれない');
  assert.equal(kanaLine('ひらがなだけ'), 'ひらがなだけ');
  assert.equal(kanaLine(undefined), '');
});
