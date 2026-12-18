/**
 * 다이어리 쪽 넘김(WL:LoRs2aBcftha3qfIxDhY, 인터랙션 설계 v3 7장 · report_diary_inbook_v2) — 날짜 바꿈(주간 줄)만.
 *   소개 ↔ 오늘 넘김은 없앴다(히어로 4단계 WL:BPWtl3Mv2tFh9fBl5lGV 보고서 7장 — 소개 화면만 히어로가 있어 책 위치가 달라짐).
 *
 * 순서: 누름 → 책 위끝 맞춤(즉시, 이미 맨 위면 스크롤 없음) → View Transition 안에서 쪽 교체 → 새 쪽만 0.3s 넘어온다.
 *   · html 의 scroll-behavior: smooth 를 피하려고 behavior: 'instant' 로 맞춘다(조건 ①)
 *   · 옛 쪽은 바로 숨기고 쪽 묶음은 애니메이션하지 않는다 — 판 높이는 새 쪽 높이로 바로 바뀐다(조건 ②, CSS 는 ReLearnDiary.css)
 *   · reduced-motion 이거나 View Transitions 미지원이면 즉시 바꾼다(startViewTransition 을 부르지 않는다)
 *   · 새 쪽은 지연 로딩일 수 있어 쪽 표식 [data-pg] 이 그려질 때까지 기다린 뒤 찍는다(최대 PAGE_WAIT_MS)
 * 스와이프·3D 넘김 없음. 서버·GA 로 보내는 것 없음.
 */
import { flushSync } from 'react-dom';

export const PAGE_WAIT_MS = 2500;

/** 새 쪽 표식이 생길 때까지 — 갱신 콜백 동안은 그리기가 멈춰 rAF 가 돌지 않을 수 있어 setTimeout 으로 본다 */
export function waitForPage(match, doc = document, { timeout = PAGE_WAIT_MS, step = 16 } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const tick = () => {
      const hit = [...doc.querySelectorAll('[data-pg]')].some((el) => match(el.getAttribute('data-pg')));
      if (hit || Date.now() - t0 >= timeout) resolve(hit);
      else setTimeout(tick, step);
    };
    tick();
  });
}

const reducedMotion = (win) => {
  try { return !!win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

/**
 * @param navigate  react-router navigate
 * @param to        주소
 * @param dir       'next'(새 쪽이 오른쪽에서) | 'prev'(왼쪽에서)
 * @param match     새 쪽 표식 판정 — (data-pg 값) => boolean
 * @param onDone    새 쪽이 그려진 뒤(초점 옮기기 등) — 넘김이 없을 때도 새 쪽을 기다린 뒤 부른다
 */
export function flipTo(navigate, to, { dir = 'next', match = () => true, onDone } = {}, win = typeof window === 'undefined' ? null : window) {
  const done = () => { try { onDone?.(); } catch { /* 초점 옮기기 실패는 조용히 */ } };
  if (!win) { navigate(to); return 'plain'; }
  const doc = win.document;
  if (win.scrollY > 0) win.scrollTo({ top: 0, behavior: 'instant' });   // 책 위끝 = 오늘 화면 scrollY 0 자리
  const plain = () => { navigate(to); waitForPage(match, doc).then(done); return 'plain'; };
  if (reducedMotion(win) || typeof doc.startViewTransition !== 'function') return plain();
  const root = doc.documentElement;
  root.dataset.pgDir = dir === 'prev' ? 'prev' : 'next';
  root.dataset.pgKind = 'day';   // 날짜 바꿈 — 주간 줄 아래 읽는 칸·쓰는 칸만(ReLearnDiary.css)
  const clear = () => { delete root.dataset.pgDir; delete root.dataset.pgKind; };
  try {
    const vt = doc.startViewTransition(async () => {
      flushSync(() => navigate(to));
      await waitForPage(match, doc);
    });
    vt.updateCallbackDone.then(done, done);
    vt.finished.then(clear, clear);
    return 'flip';
  } catch {
    clear();
    return plain();
  }
}

/** 링크 누름을 쪽 넘김으로 — 새 탭·수정 키·가운데 단추는 브라우저 기본 동작 그대로 */
export const isPlainClick = (e) => !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
