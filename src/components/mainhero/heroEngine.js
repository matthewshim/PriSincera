/* 메인 히어로 별 그림 — 시안 v2.6 seat.js를 모듈로 옮김(WL:5SIwnbaCn4R57s8EVv0r, 주 WL:Yit37TxT5kGWD5zCWKak).
   빌린 것: 오너 번들 「보는 자리」 WORDS·VERT·FRAG와 점 배열 만들기(build·rows). 시안의 추상화 단계(#lv)·주소 토큰은 뺐다(LV='full' 고정과 같음).
   도착 때 한 번: 은하 → SINCERITY(2.0초) → 잠시(0.6초) → 측면으로 돌아 PRIORITY에서 멈춤. 멈춘 뒤 그리기 멈춤.
   같은 세션 재방문·움직임 줄이기는 끝 상태(PRIORITY) 정지 그림. 화면 밖이면 멈춤. WebGL이 없으면 2D 점 그림을 한 번.
   반복(v2.7): 6초 주기, 5회 뒤 정지 — loopCtl.js가 맡는다. 막대는 움직임 시작부터 한 주기 전체(오너 1/2). */
import { WORDS } from './words';
import { VERT, FRAG } from './heroShaders';
import { getLoopCtl, reducedMotion, setPg } from './loopCtl';

export function initHero(root) {
  const cv = root.querySelector('.mh-stage');
  const seat = root.querySelector('.mh-seat'), btns = [...seat.querySelectorAll('.mh-seat-btn')];
  const inner = root.querySelector('.mh-in');
  const rm = reducedMotion();
  const S = { u: 0, target: 0, form: 0, time: 0, raf: 0, visible: true, running: false, phase: 'form', hold: 0, dead: false };

  function rows(word) {
    const W = 1880, H = 350, k = 0.5, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.scale(k, k); x.fill(new Path2D(word.d));
    const a = x.getImageData(0, 0, W, H).data, out = [];
    for (let j = 0; j < H; j++) { const row = []; for (let i = 0; i < W; i++) if (a[(j * W + i) * 4 + 3] > 127) row.push(i / k); out.push(row); }
    return out;
  }
  function build() {
    const Sr = rows(WORDS.S), Pr = rows(WORDS.P), N = 42000, R = Math.random, H = Sr.length;
    const cum = []; let tot = 0;
    for (let j = 0; j < H; j++) { if (Sr[j].length && Pr[j].length) tot += Math.sqrt(Sr[j].length * Pr[j].length); cum.push(tot); }
    const A = 2600, buf = new Float32Array((N + A) * 10);
    const dir = () => { const z = R() * 2 - 1, a = R() * 6.2832, q = Math.sqrt(1 - z * z); return [q * Math.cos(a), z, q * Math.sin(a)]; };
    for (let i = 0; i < N; i++) {
      const v = R() * tot; let lo = 0, hi = H - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < v) lo = m + 1; else hi = m; }
      const xs = Sr[lo], zs = Pr[lo];
      const x = (xs[(R() * xs.length) | 0] + R() * 2 - WORDS.S.w / 2) / WORDS.S.w;
      const z = (zs[(R() * zs.length) | 0] + R() * 2 - WORDS.P.w / 2) / WORDS.P.w * 0.94;
      buf.set([x, (lo + R()) / H - 0.5, z, ...dir(), R(), R(), R(), R()], i * 10);
    }
    for (let i = 0; i < A; i++) buf.set([(R() - 0.5) * 2.6, (R() - 0.5) * 1.5, (R() - 0.5) * 2.2, 0, 0, 0, R(), R(), R(), R()], (N + i) * 10);
    S.buf = buf; S.N = N; S.A = A;
  }
  function setup() {
    let g = null;
    try { g = cv.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true }); } catch { g = null; }
    S.gl = g; if (!g) return;
    const sh = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); return s; };
    const pr = g.createProgram();
    g.attachShader(pr, sh(g.VERTEX_SHADER, VERT));
    g.attachShader(pr, sh(g.FRAGMENT_SHADER, 'precision highp float;' + FRAG.replace('precision mediump float;', '')));
    g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) { S.gl = null; return; }
    g.useProgram(pr); S.pr = pr;
    S.sb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, S.sb);
    g.bufferData(g.ARRAY_BUFFER, S.buf, g.STATIC_DRAW);
    S.attrs = [['p', 3, 0], ['d', 3, 12], ['r', 4, 24]].map(([n, c, o]) => [g.getAttribLocation(pr, n), c, o]);
    S.attrs.forEach(([l, c, o]) => { g.enableVertexAttribArray(l); g.vertexAttribPointer(l, c, g.FLOAT, false, 40, o); });
    S.U = {};
    ['res', 'dpr', 'w', 'cy', 'u', 'form', 't', 'amb', 'glow', 'tall', 'amp'].forEach((n) => { S.U[n] = g.getUniformLocation(pr, n); });
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.clearColor(2 / 255, 2 / 255, 5 / 255, 1);
  }
  // 그림 상자: 위 = GNB 아래(1440 112 · 휴대폰 64), 아래 = 전환 단추 위 − 간격(16 · 24)
  function geo() {
    const w = S.w, h = S.h, n = w <= 768;
    const ib = inner.getBoundingClientRect(), rb = root.getBoundingClientRect(), sb = seat.getBoundingClientRect();
    const top = n ? 64 : 112, bottom = sb.top - rb.top - (n ? 24 : 16);
    const tall = (700 / 3762) * (n ? 1.8 : 1.42);
    const W = Math.max(160, Math.min(ib.width, (bottom - top) / tall));
    return { n, W, tall, cy: (top + bottom) / 2 / h };
  }
  function measure() {
    const w = root.clientWidth, h = root.clientHeight; if (!w || !h) return;
    S.w = w; S.h = h; S.d = Math.min(1.75, window.devicePixelRatio || 1);
    const cw = Math.round(w * S.d), chh = Math.round(h * S.d);
    if (cv.width !== cw || cv.height !== chh) { cv.width = cw; cv.height = chh; }
    draw(S.time);
  }
  function draw(t) {
    const g = S.gl, q = geo();
    if (!g) { flat(q); return; }
    g.viewport(0, 0, cv.width, cv.height); g.clear(g.COLOR_BUFFER_BIT);
    const U = S.U, n = Math.round(Math.max(7000, Math.min(42000, q.W * q.W * q.tall * 0.13)));
    g.uniform2f(U.res, S.w, S.h); g.uniform1f(U.dpr, S.d); g.uniform1f(U.w, q.W); g.uniform1f(U.cy, q.cy); g.uniform1f(U.tall, q.tall);
    g.uniform1f(U.u, S.u); g.uniform1f(U.form, S.form); g.uniform1f(U.t, t); g.uniform1f(U.amp, S.amp == null ? 1 : S.amp);
    g.uniform1f(U.amb, 1); g.uniform1f(U.glow, 0); g.drawArrays(g.POINTS, S.N, S.A);
    g.uniform1f(U.amb, 0); g.uniform1f(U.glow, 1); g.drawArrays(g.POINTS, 0, Math.round(n / 14));
    g.uniform1f(U.glow, 0); g.drawArrays(g.POINTS, 0, n);
    pressed();
  }
  function flat(q) {
    const c = cv.getContext('2d'); if (!c) return;
    const o = S.u < 0.5 ? 0 : 2;
    c.setTransform(S.d, 0, 0, S.d, 0, 0); c.fillStyle = '#020205'; c.fillRect(0, 0, S.w, S.h);
    c.fillStyle = o ? '#c9d4ff' : '#ffe6c2';
    for (let i = 0; i < Math.min(16000, S.N); i++) { const b = i * 10; c.globalAlpha = 0.4 + S.buf[b + 6] * 0.6; c.fillRect(S.w / 2 + S.buf[b + o] * q.W, S.h * q.cy + S.buf[b + 1] * q.tall * q.W, 1.3, 1.3); }
    c.globalAlpha = 1; pressed();
  }
  function pressed() {
    const side = S.u < 0.12 ? 0 : S.u > 0.88 ? 1 : -1;
    btns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.side) === (side === -1 ? Math.round(S.target) : side))));
  }
  const done = () => S.form >= 1 && S.phase === 'rest' && Math.abs(S.u - S.target) < 0.0008;
  function stop() { cancelAnimationFrame(S.raf); S.running = false; }
  function loop() {
    if (S.dead || S.running || !S.visible || !S.gl) return;
    S.running = true; let last = 0;
    const tick = (ms) => {
      const dt = Math.min(0.05, last ? (ms - last) / 1000 : 0.016); last = ms;
      S.time += dt;
      if (S.phase === 'form') { S.form = Math.min(1, S.form + dt / 2.0); if (S.form >= 1) { S.phase = 'hold'; S.hold = 0; } }
      else if (S.phase === 'hold') { S.hold += dt; if (S.hold >= 0.6) { S.phase = 'rest'; S.target = 1; } }
      const gap = S.target - S.u, v = gap * (1 - Math.exp(-dt * 5.0)), cap = dt * 0.7;
      S.u += Math.max(-cap, Math.min(cap, v));
      if (Math.abs(gap) < 0.0008) S.u = S.target;
      draw(S.time);
      if (done()) {
        S.u = S.target; draw(S.time); stop(); S.moving = false; S.arrived = true; S.motionEnd = performance.now();
        if (S.motionStart) S.lastMotion = (S.motionEnd - S.motionStart) / 1000;
        try { sessionStorage.setItem('mh_arrived', '1'); } catch { /* 저장 불가 무시 */ }
        return;
      }
      S.raf = requestAnimationFrame(tick);
    };
    S.raf = requestAnimationFrame(tick);
  }
  function still(u) { stop(); S.form = 1; S.phase = 'rest'; S.u = S.target = u; S.arrived = true; S.moving = false; draw(0); }

  build(); setup();
  const ro = new ResizeObserver(measure); ro.observe(root);
  const io = new IntersectionObserver(([e]) => { S.visible = e.isIntersecting; S.ratio = e.isIntersecting ? e.intersectionRatio : 0; if (!S.visible) stop(); else if (!done() && !rm) loop(); }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
  io.observe(root);
  measure();
  const onClick = (e) => {
    const v = Number(e.currentTarget.dataset.side);
    if (rm || !S.gl) { still(v); return; }
    S.phase = 'rest'; S.form = 1; S.target = v; S.amp = 1; S.moving = true; S.motionStart = performance.now(); loop();
  };
  btns.forEach((b) => b.addEventListener('click', onClick));
  let revisit = false; try { revisit = sessionStorage.getItem('mh_arrived') === '1'; } catch { /* 무시 */ }
  if (rm || revisit || !S.gl) still(1);
  else { S.motionStart = performance.now(); S.moving = true; loop(); }

  // 반복: 조정기에 맡긴다. 막대는 지금 낱말 단추의 윗줄(새 요소 없음), 다른 낱말 줄은 비운다
  const CTL = getLoopCtl();
  let unreg = null;
  const hov = { v: false }, foc = { v: false };
  const on = { enter: () => { hov.v = true; }, leave: () => { hov.v = false; }, fin: () => { foc.v = true; }, fout: () => { foc.v = false; } };
  if (CTL.on && S.gl) {
    root.addEventListener('pointerenter', on.enter); root.addEventListener('pointerleave', on.leave);
    root.addEventListener('focusin', on.fin); root.addEventListener('focusout', on.fout);
    unreg = CTL.register({ name: 'hero', cyc: 6, motionStart: () => S.motionStart || 0, arriving: () => !S.arrived, moving: () => !!S.moving && S.visible, /* 화면 밖에선 그리기가 멈추므로 움직임으로 세지 않는다(초상이 영영 기다리지 않게) */ endedAt: () => S.motionEnd, dur: () => S.lastMotion || 2.0,
      ratio: () => (S.visible ? S.ratio || 0 : 0),
      ok: () => S.visible && !hov.v && !foc.v && !root.matches(':focus-within'),
      start() { S.phase = 'rest'; S.form = 1; S.target = S.target > 0.5 ? 0 : 1; S.amp = 0.7; S.moving = true; S.motionStart = performance.now(); loop(); },
      pg(p, prev) { btns.forEach((b) => { const on2 = b.getAttribute('aria-pressed') === 'true'; setPg(b, on2 ? p : 0, on2 ? prev : 1); }); } });
    root.classList.add('is-pg');
  }

  return () => {
    S.dead = true; stop(); ro.disconnect(); io.disconnect();
    btns.forEach((b) => b.removeEventListener('click', onClick));
    root.removeEventListener('pointerenter', on.enter); root.removeEventListener('pointerleave', on.leave);
    root.removeEventListener('focusin', on.fin); root.removeEventListener('focusout', on.fout);
    if (unreg) unreg();
    root.classList.remove('is-pg');
    const ext = S.gl && S.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext();
  };
}
