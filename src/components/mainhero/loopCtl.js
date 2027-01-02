/* 반복 조정기 — 시안 v2.7 seat.js의 window.__loopCtl을 모듈로 옮김(WL:5SIwnbaCn4R57s8EVv0r).
   v2.7 명세: 히어로 6초·초상 8초 주기, 5회 뒤 정지. 멈춤 조건: 반복 멈춤 단추·탭 숨김·포커스(재생/멈춤 단추 제외)·화면 밖.
   「마우스 올림」 멈춤은 뺐다(PD 1/2 22:0x — 히어로가 화면 전체라 데스크톱에서 반복이 사실상 돌지 않았다, 「멈춤 조건 5종」을 대신함).
   한 번에 움직이는 것 ≤1(다른 쪽이 움직이는 중이거나 끝난 지 1.5초 안이면 시작하지 않는다).
   둘 다 보일 때(PD 1/2 21:4x): 보이는 비율이 큰 쪽만 반복하고 다른 쪽은 막대째 멈춘다. 비율이 뒤집혀도 0.5초 유지될 때만 넘긴다.
   진행 막대(오너 1/2 "시작하는 시점부터 올라가야", v2.7 「쉼만 채움·전환 중 비우기」를 대신함):
   막대 = 한 주기 전체. 움직임이 시작하는 순간 0, 주기 길이(6초·8초)에 걸쳐 선형으로 차고, 100%가 되는 순간 다음 움직임이 시작되며 0.
   - 첫 도착 동안은 채우지 않는다. 도착이 끝나는 순간부터 첫 반복 시작까지를 한 주기(6초·8초)로 보고 채운다(PD 권장).
   - 손으로 누른 전환도 그 순간을 주기 시작(0)으로 본다.
   - 멈춤 조건·주도권을 잃었을 때: 막대만 그 자리에 멈춘다. 이미 시작한 움직임은 끝까지 간다(움직임까지 멈추는 안은 택하지 않음).
   - 5회 뒤: 다섯째 반복 주기의 막대가 100%가 되면 가득 찬 채 정지. */
const listeners = new Set();
let ctl = null;

/* 포커스 멈춤(PD 1/2 22:0x): 그 영역 안의 다른 링크·단추에 포커스가 있을 때만. 재생/멈춤 단추(.loop-ico) 자체는 뺀다 */
export const focusInside = (el) => { const a = typeof document !== 'undefined' && document.activeElement; return !!a && a !== document.body && el.contains(a) && !a.closest('.loop-ico'); };

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function setPg(el, p, prev) {
  if (!el) return;
  el.style.transition = p < prev ? 'none' : '';
  el.style.setProperty('--pg', p.toFixed(4));
}

function create() {
  const C = {
    on: !reducedMotion(), paused: false, max: 5, items: [],
    owner: null, flipAt: 0,
    // 다른 쪽이 움직이는 중이거나 끝난 지 1.5초 안이면 시작하지 않는다(한 번에 움직이는 것 ≤1, 넘기는 순간 겹침 0)
    busy(except) { return this.items.some((it) => it !== except && (it.moving() || performance.now() - (it.endedAt() || -1e9) < 1500)); },
  };
  const fin = (it) => it.count >= C.max && it.el >= it.cyc;
  C.isStopped = () => C.paused || (C.items.length > 0 && C.items.every(fin));
  C.notify = () => listeners.forEach((fn) => fn(C.isStopped()));
  C.toggle = () => {
    // ▶를 누르면 그 순간을 주기 시작(0)으로 보고 다시 찬다(PD 1/2). 5회를 다 한 쪽은 횟수도 0으로
    if (C.isStopped()) { C.paused = false; C.items.forEach((i) => { if (fin(i)) i.count = 0; i.el = 0; }); } else C.paused = true;
    C.notify();
  };
  C.register = (it) => {
    it.el = 0; it.count = 0; it.p = 0; it.ms = it.motionStart(); C.items.push(it);
    return () => { C.items = C.items.filter((x) => x !== it); if (!C.items.length) { clearInterval(C.timer); if (ctl === C) ctl = null; } };
  };
  let lastStopped = false, last = performance.now();
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.5, (now - last) / 1000); last = now;
    const why = C.paused ? 'button' : document.hidden ? 'hidden' : null;
    for (const it of C.items) {
      const ms = it.motionStart();
      if (ms !== it.ms) { it.ms = ms; it.el = 0; }   // 움직임 시작(반복·손 전환·도착) = 주기 시작
    }
    const can = (it) => !it.arriving() && !fin(it) && it.ok();
    // 주인 정하기: 반복할 수 있는 것 가운데 보이는 비율이 가장 큰 쪽. 지금 주인이 그대로 할 수 있는 한 0.5초 유지될 때만 넘긴다
    const vis = why ? [] : C.items.filter((it) => it.ratio() > 0 && can(it));
    if (!vis.length) { C.owner = null; C.flipAt = 0; }
    else {
      const best = vis.reduce((a, b) => (b.ratio() > a.ratio() ? b : a));
      if (!C.owner || !vis.includes(C.owner)) { C.owner = best; C.flipAt = 0; }
      else if (best !== C.owner && best.ratio() > C.owner.ratio()) {
        if (!C.flipAt) C.flipAt = now; else if (now - C.flipAt >= 500) { C.owner = best; C.flipAt = 0; }
      } else C.flipAt = 0;
    }
    for (const it of C.items) {
      const prev = it.p;
      it.state = why || (it.arriving() ? 'arriving' : fin(it) ? 'max' : !it.ok() ? 'blocked' : vis.length > 1 && it !== C.owner ? 'queue' : 'run');
      if (it.state === 'run') {
        it.el = Math.min(it.cyc, it.el + dt);
        // 주기가 다 차면 다음 움직임. 5회를 다 했으면 가득 찬 채 정지, 다른 쪽이 움직이는 중이면 가득 찬 채 기다린다
        if (it.el >= it.cyc && it.count < C.max && !C.busy(it)) { it.count++; it.start(); it.ms = it.motionStart(); it.el = 0; }
      }
      it.p = it.state === 'arriving' ? 0 : Math.min(1, it.el / it.cyc);
      if (it.pg) it.pg(it.p, prev);
    }
    const st = C.isStopped();
    if (st !== lastStopped) { lastStopped = st; C.notify(); }
  };
  if (C.on) C.timer = setInterval(tick, 200);
  return C;
}

export function getLoopCtl() {
  if (!ctl) ctl = create();
  return ctl;
}

export function subscribeLoop(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
