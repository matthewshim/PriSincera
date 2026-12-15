// 읽는 화면 목차 계산(WL:FJ3oejE9jOGjYmNpkgsc) — src/data/readToc.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SIDE_MIN, railWidth, tocItems, spyLine, currentIndex, visibleItem, cleanText } from '../src/data/readToc.mjs';

test('옆 목차 경계 1864 = 메뉴 240 + 여백 64 + 1096 + 2 × (32 + 200)', () => {
  assert.equal(SIDE_MIN, 240 + 64 + 1096 + 2 * (32 + 200));
  // 경계에서 한쪽 여백 232 → 폭 200, 1920 이상(틀 1616 상한) → 228
  assert.equal(railWidth((SIDE_MIN - 304 - 1096) / 2), 200);
  assert.equal(railWidth((1920 - 304 - 1096) / 2), 228);
  assert.equal(railWidth(10), 200);
  assert.equal(railWidth(999), 240);
});

test('큰 제목이 3개보다 적으면 목차를 두지 않는다', () => {
  assert.deepEqual(tocItems([{ lv: 2, text: 'a' }, { lv: 3, text: 'b' }, { lv: 2, text: 'c' }]), []);
  assert.deepEqual(tocItems(null), []);
  assert.equal(tocItems([{ lv: 2, text: 'a' }, { lv: 2, text: 'b' }, { lv: 2, text: 'c' }]).length, 3);
});

test('작은 제목은 앞선 큰 제목에 딸리고, 빈 글자·다른 단계는 버린다', () => {
  const it = tocItems([{ lv: 3, text: '머리 앞' }, { lv: 2, text: 'A' }, { lv: 3, text: 'A-1' }, { lv: 4, text: 'x' }, { lv: 2, text: '' },
    { lv: 2, text: 'B' }, { lv: 3, text: 'B-1' }, { lv: 2, text: 'C' }]);
  assert.deepEqual(it.map((x) => [x.lv, x.text, x.parent]), [[3, '머리 앞', -1], [2, 'A', -1], [3, 'A-1', 1], [2, 'B', -1], [3, 'B-1', 3], [2, 'C', -1]]);
});

test('작은 제목은 지금 읽는 절의 것만 보인다', () => {
  const it = tocItems([{ lv: 2, text: 'A' }, { lv: 3, text: 'A-1' }, { lv: 2, text: 'B' }, { lv: 3, text: 'B-1' }, { lv: 2, text: 'C' }]);
  assert.deepEqual(it.map((_, i) => visibleItem(it, i, 0)), [true, true, true, false, true]);
  assert.deepEqual(it.map((_, i) => visibleItem(it, i, 3)), [true, false, true, true, true]);   // 현재가 B-1 이면 B 절이 펼쳐진다
  assert.equal(visibleItem(it, 9, 0), false);
});

test('현재 위치 선: 창 위쪽 25%, 머리줄 아래 최소 96, 막대가 있으면 40 더', () => {
  assert.equal(spyLine(77, 1080, false), 77 + Math.round((1080 - 77) * 0.25));
  assert.equal(spyLine(77, 300, false), 77 + 96);
  assert.equal(spyLine(77, 300, true), 77 + 96 + 40);
});

test('선을 지난 마지막 제목, 끝까지 내리면 보이는 마지막 제목', () => {
  assert.equal(currentIndex([-500, -10, 120, 600], 300, false, 1000), 2);
  assert.equal(currentIndex([400, 900], 300, false, 1000), 0);          // 아직 첫 제목 전 → 첫 항목
  assert.equal(currentIndex([-500, 120, 600, 980], 300, true, 1000), 2); // 끝: 창 아래 40 안쪽의 마지막(980은 밖)
});

test('제목 글자의 공백을 한 칸으로', () => {
  assert.equal(cleanText('  6-1.\n  작업   일지 '), '6-1. 작업 일지');
  assert.equal(cleanText(null), '');
});

test('목차는 새 요청·저장소 쓰기를 하지 않고, iframe 문서를 고치지 않는다(관문 조건)', () => {
  const src = fs.readFileSync(new URL('../src/components/admin/ReadToc.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\bfetch\s*\(|localStorage|sessionStorage|indexedDB|document\.cookie/);
  // 제목 요소는 복제본에서만 손댄다(cloneNode) — 원본에 remove·setAttribute·innerHTML 쓰기 없음
  assert.match(src, /cloneNode\(true\)/);
  assert.doesNotMatch(src, /\bh\.(remove|setAttribute|innerHTML|textContent\s*=)/);
  const sb = fs.readFileSync(new URL('../src/components/admin/SandboxDoc.jsx', import.meta.url), 'utf8');
  // iframe 의 sandbox 속성은 allow-same-origin 하나뿐(스크립트 허용 없음)
  assert.deepEqual(sb.match(/^\s+sandbox=.*$/gm).map((l) => l.trim()), ['sandbox="allow-same-origin"']);
});

test('목차 이동 뒤 고정: 도착(또는 scrollend) 전엔 유지, 도착 뒤 2px 넘게 움직이면 푼다 — iframe 위 휠도 스크롤로 잡힌다', async () => {
  const { lockStep } = await import('../src/data/readToc.mjs');
  let r = lockStep({ target: 5000, rest: null }, 3000, false);   // 부드럽게 가는 중
  assert.deepEqual([r.trip.rest, r.unlock], [null, false]);
  r = lockStep(r.trip, 5000, false);                              // 도착
  assert.deepEqual([r.trip.rest, r.unlock], [5000, false]);
  r = lockStep(r.trip, 5001, false);                              // 흔들림 1px 은 그대로
  assert.equal(r.unlock, false);
  r = lockStep(r.trip, 5500, false);                              // 사용자가 굴림(본문 iframe 위 휠 포함)
  assert.deepEqual([r.trip, r.unlock], [null, true]);
  // 목표에 못 닿고 멈춘 경우(문서 끝·중간에 끊김) — scrollend 자리가 기준
  r = lockStep({ target: 9000, rest: null }, 7000, true);
  assert.equal(r.trip.rest, 7000);
  assert.equal(lockStep(r.trip, 7400, false).unlock, true);
  assert.deepEqual(lockStep(null, 1, false), { trip: null, unlock: false });
});
