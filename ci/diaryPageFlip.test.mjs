// 다이어리 쪽 넘김(WL:LoRs2aBcftha3qfIxDhY, 인터랙션 설계 v3 7장 · report_diary_inbook_v2) — 날짜 바꿈만(소개↔오늘은 히어로 4단계 WL:BPWtl3Mv2tFh9fBl5lGV 에서 없앰)
// 순서: 누름 → 위끝 맞춤(즉시) → View Transition 안에서 쪽 교체 → 새 쪽만 0.3s·24px. reduced-motion·미지원은 즉시. 스와이프·3D 없음.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { flipTo, waitForPage, isPlainClick, bookTop, alignBook, KEEP_SCROLL } from '../src/components/relearn/pageFlip.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** 가짜 창 — 쪽 표식은 navigate 가 불린 뒤 생긴다 */
function fakeWin({ scrollY = 0, reduce = false, vt = true } = {}) {
  const log = [];
  const pages = [];
  const root = { dataset: {} };
  const doc = {
    documentElement: root,
    querySelectorAll: (sel) => (sel === '[data-pg]' ? pages.map((v) => ({ getAttribute: () => v })) : []),
  };
  if (vt) {
    doc.startViewTransition = (cb) => {
      log.push(['vt', { ...root.dataset }]);
      const updateCallbackDone = Promise.resolve().then(cb);
      return { updateCallbackDone, finished: updateCallbackDone.then(() => log.push(['finished'])) };
    };
  }
  const win = {
    document: doc, scrollY,
    scrollTo: (o) => log.push(['scroll', o]),
    matchMedia: (q) => ({ matches: reduce && /reduce/.test(q) }),
  };
  const navigate = (to) => { log.push(['nav', to]); pages.push(to === '/b' ? 'about' : 'day:2026-12-18'); };
  return { win, doc, root, log, navigate };
}

test('넘김 — 위끝 맞춤은 즉시(instant), 갱신 콜백 안에서 쪽 교체, 끝나면 html 표식을 지운다', async () => {
  const f = fakeWin({ scrollY: 400 });
  let done = 0;
  const r = flipTo(f.navigate, '/t', { dir: 'next', match: (pg) => pg.startsWith('day:'), onDone: () => { done++; } }, f.win);
  assert.equal(r, 'flip');
  assert.deepEqual(f.log[0], ['scroll', { top: 0, behavior: 'instant' }]);
  assert.deepEqual(f.log[1], ['vt', { pgDir: 'next', pgKind: 'day' }]);
  await new Promise((q) => setTimeout(q, 50));
  assert.deepEqual(f.log.find((x) => x[0] === 'nav'), ['nav', '/t']);
  assert.equal(done, 1);
  assert.deepEqual(f.root.dataset, {});
});

test('넘김 — 이미 맨 위면 스크롤하지 않는다, prev', async () => {
  const f = fakeWin();
  flipTo(f.navigate, '/b', { dir: 'prev', match: (pg) => pg === 'about' }, f.win);
  assert.equal(f.log.filter((x) => x[0] === 'scroll').length, 0);
  assert.deepEqual(f.log[0], ['vt', { pgDir: 'prev', pgKind: 'day' }]);
  await new Promise((q) => setTimeout(q, 50));
});

test('reduced-motion·미지원은 startViewTransition 을 부르지 않고 바로 바꾼다(그래도 새 쪽을 기다려 onDone)', async () => {
  for (const opt of [{ reduce: true }, { vt: false }]) {
    const f = fakeWin(opt);
    let done = 0;
    assert.equal(flipTo(f.navigate, '/t', { match: (pg) => pg.startsWith('day:'), onDone: () => { done++; } }, f.win), 'plain');
    assert.ok(!f.log.some((x) => x[0] === 'vt'));
    assert.deepEqual(f.root.dataset, {});
    await new Promise((q) => setTimeout(q, 50));
    assert.equal(done, 1, JSON.stringify(opt));
  }
});

test('waitForPage — 표식이 안 생기면 시간이 다 돼 false, 생기면 true', async () => {
  const none = { querySelectorAll: () => [] };
  assert.equal(await waitForPage(() => true, none, { timeout: 30, step: 5 }), false);
  const one = { querySelectorAll: () => [{ getAttribute: () => 'about' }] };
  assert.equal(await waitForPage((pg) => pg === 'about', one, { timeout: 30, step: 5 }), true);
});

test('isPlainClick — 새 탭·수정 키·가운데 단추·이미 막힌 누름은 넘김이 아니다', () => {
  const base = { defaultPrevented: false, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  assert.equal(isPlainClick(base), true);
  for (const k of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey', 'defaultPrevented']) assert.equal(isPlainClick({ ...base, [k]: true }), false, k);
  assert.equal(isPlainClick({ ...base, button: 1 }), false);
});

test('CSS — 새 쪽만 0.3s·24px(흐림 없음), 옛 쪽 숨김, 묶음 애니메이션 없음, 루트는 찍지 않음, keyframes 하나, reduced-motion 끔', () => {
  const css = read('src/components/relearn/ReLearnDiary.css');
  assert.match(css, /html\[data-pg-dir\] \{ view-transition-name: none; \}/);
  assert.match(css, /html\[data-pg-dir="next"\] \{ --pg-dx: 24px; \}/);
  assert.match(css, /html\[data-pg-dir="prev"\] \{ --pg-dx: -24px; \}/);
  assert.match(css, /::view-transition-group\(dy-page-w\) \{ animation: none; \}/);
  assert.match(css, /::view-transition-old\(dy-page-w\) \{ animation: none; opacity: 0; \}/);
  assert.match(css, /::view-transition-new\(dy-page-w\) \{ animation: dy-page-in var\(--duration-fast\) var\(--ease-out\) both; \}/);
  assert.match(css, /@keyframes dy-page-in \{ from \{ opacity: 0; transform: translateX\(var\(--pg-dx\)\); \} \}/);
  const vt = css.slice(css.indexOf('html[data-pg-dir]'), css.indexOf('.dy-desk {'));
  assert.equal((vt.match(/@keyframes /g) || []).length, 1);   // 넘김 몫은 dy-page-in 하나(날짜 바꿈)
  assert.doesNotMatch(css, /data-pg-kind="book"/);   // 소개 ↔ 오늘 쪽 전체 넘김 없음(히어로 4단계 보고서 7장)
  assert.doesNotMatch(css.slice(css.indexOf('html[data-pg-dir]'), css.indexOf('.dy-desk {')), /blur|rotateY|perspective/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*::view-transition-new\(dy-page\),\s*::view-transition-new\(dy-page-w\) \{ animation: none; \}/);
});

test('주간 줄 날짜 바꿈도 같은 넘김 — 지난 날은 prev, 뒷날은 next, 새 쪽의 그 날 칸에 초점', () => {
  const wr = read('src/components/relearn/WeekRow.jsx');
  assert.match(wr, /flipTo\(navigate, iso === todayStr \? DIARY_TODAY : diaryDaily\(iso\), \{\s*dir: iso < date \? 'prev' : 'next', match: \(pg\) => pg === `day:\$\{iso\}`,/);
  assert.doesNotMatch(wr, /navigate\(iso === todayStr/);
});

test('책 위끝 맞춤 — .dy-desk 위끝 − GNB 보다 아래일 때만 그 자리로, 위면 그대로, 이동은 keepScroll(WL:RYbvqpz8UrUCXFWkn3Dy)', async () => {
  /** 히어로 600 아래 책(문서 기준 위끝 600), GNB 53 → 맞출 자리 547 */
  const withDesk = (scrollY) => {
    const f = fakeWin({ scrollY });
    const desk = { getBoundingClientRect: () => ({ top: 600 - f.win.scrollY }) };
    f.doc.querySelector = (sel) => (sel === '.dy-desk' ? desk : null);
    f.win.getComputedStyle = () => ({ getPropertyValue: (k) => (k === '--dy-gnb' ? ' 53px' : '') });
    return f;
  };
  assert.equal(bookTop(withDesk(0).win), 547);
  assert.equal(bookTop(withDesk(900).win), 547);   // 어디서 재도 같은 문서 위치
  const deep = withDesk(1400); alignBook(deep.win);
  assert.deepEqual(deep.log, [['scroll', { top: 547, behavior: 'instant' }]]);
  const top = withDesk(200); alignBook(top.win);
  assert.deepEqual(top.log, []);   // 히어로를 보고 있으면 그대로
  assert.equal(bookTop(fakeWin().win), 0);   // 책이 없으면 맨 위(예전과 같음)
  // 넘김 이동은 state.keepScroll 을 싣는다 — App ScrollToTop 이 0 으로 되돌리지 않게
  const f = withDesk(1400); const calls = [];
  flipTo((to, opt) => { calls.push([to, opt]); f.navigate(to); }, '/t', { match: (pg) => pg.startsWith('day:') }, f.win);
  await new Promise((q) => setTimeout(q, 50));
  assert.deepEqual(calls, [['/t', { state: KEEP_SCROLL }]]);
  assert.deepEqual(f.log[0], ['scroll', { top: 547, behavior: 'instant' }]);
  assert.deepEqual(KEEP_SCROLL, { keepScroll: true });
});
