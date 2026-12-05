// ReLearn picks 헬퍼 단위 테스트 — 웹 쪽 순수 함수(정렬·잘라내기·일본어 읽기 괄호)
import test from 'node:test';
import assert from 'node:assert/strict';
import { speakableJp, plainJp, clipTitle, ADD_MAX, sortSignal } from '../src/components/relearn/picks.js';

test('speakableJp: 반각·전각 후리가나 괄호를 걷어 한 번만 읽힌다', () => {
  assert.equal(speakableJp('今期(こんき)の事業計画(じぎょうけいかく)を達成する'), '今期の事業計画を達成する');
  assert.equal(speakableJp('前例（ぜんれい）にとらわれない'), '前例にとらわれない');
  assert.equal(speakableJp('協議(きょうぎ)'), '協議');
  assert.equal(speakableJp('括弧なし'), '括弧なし');
  assert.equal(speakableJp(''), '');
  assert.equal(speakableJp(undefined), '');
  assert.equal(plainJp('今期(こんき)'), '今期');
});

test('clipTitle: UTF-16 길이 ADD_MAX 이하, 서로게이트 쌍을 가르지 않는다', () => {
  const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  for (const s of ['가'.repeat(101), '😀'.repeat(60), 'x'.repeat(99) + '😀', 'a'.repeat(98) + '😀😀']) {
    const r = clipTitle(s);
    assert.ok(r.length <= ADD_MAX, r.length);
    assert.ok(!lone.test(r));
    assert.ok(r.endsWith('…'));
  }
  assert.equal(clipTitle('  짧은   제목 '), '짧은 제목');
});

test('sortSignal: DM → 점수 → publishedAt(시각 없으면 UTC 자정) → 제목', () => {
  const arts = [
    { title: 'UX Research Cheat Sheet', weightedScore: 40.5, publishedAt: 'Fri, 04 Dec 2026 18:00:00 +0000', isDmPick: true },
    { title: 'Design Systems 101', weightedScore: 40.5, publishedAt: 'Fri, 04 Dec 2026 18:00:00 +0000', isDmPick: true },
    { title: 'Heeding the call', weightedScore: 36, publishedAt: 'Fri, 04 Dec 2026', isDmPick: true },
    { title: '2026.49: Agent Questions', weightedScore: 36, publishedAt: 'Fri, 04 Dec 2026 18:00:00 +0000', isDmPick: true },
    { title: 'Not DM', weightedScore: 99, publishedAt: '', isDmPick: false },
  ];
  assert.deepEqual(sortSignal(arts).map((a) => a.title),
    ['Design Systems 101', 'UX Research Cheat Sheet', '2026.49: Agent Questions', 'Heeding the call', 'Not DM']);
});
