/* 별 초상 — 시안 v2.7 portrait.js를 모듈로 옮김(WL:5SIwnbaCn4R57s8EVv0r, 주 WL:Yit37TxT5kGWD5zCWKak).
   흐름: 흩어진 별 → SINCERITY(1.2초) → 멈춤(0.6초) → 같은 별이 흘러 초상(1.8초) → 선언(0.6초) = 4.2초.
   점 배열은 메타데이터를 지운 사본(portrait_clean.png)에서 만든 v2.3 배열(원래 방향). 데스크톱 20,000 · 휴대폰 9,000을
   따로 나눠 그 크기에 맞는 쪽만 불러온다(동적 import). 어깨 흐림(fade 0.1)은 셰이더에서만.
   시작: 초상 상자가 화면에 35% 들어오면 한 번. 움직임 줄이기·같은 세션 재방문은 완성 정지. 완성 뒤 그리기 멈춤.
   커서가 가까우면(반경 64) 별이 밀렸다가 돌아오고 그동안만 그린다. WebGL이 없으면 대체 그림(PNG).
   반복(v2.7): 8초 주기, 5회 뒤 정지 — loopCtl.js가 맡는다. 막대는 움직임 시작부터 한 주기 전체(오너 1/2). */
import { WORDS } from './words';
import { PVERT, PFRAG } from './portraitShaders';
import { getLoopCtl, reducedMotion, setPg } from './loopCtl';

const FADE = 0.1;
const loadPts = (key) => (key === 'm' ? import('./data/portraitPts_m.js') : import('./data/portraitPts_d.js')).then((m) => m.default);

export function initPortrait(fig, { onFlat } = {}) {
  const stage = fig.querySelector('.pf-stage'), cv = fig.querySelector('.pf-canvas');
  const pgEl = fig.querySelector('.pf-pg');
  const rm = reducedMotion();
  const T1 = 1.2, T2 = T1 + 0.6, T3 = T2 + 1.8, T4 = T3 + 0.6;
  const S = { t: 0, raf: 0, running: false, visible: false, ratio: 0, started: false, done: false, dead: false, push: { x: -1e4, y: -1e4, s: 0, tx: -1e4, ty: -1e4, ts: 0 } };
  const cleanups = [];
  const listen = (el, ev, fn) => { el.addEventListener(ev, fn); cleanups.push(() => el.removeEventListener(ev, fn)); };

  function wordPts(N) {
    const Wd = WORDS.S, W = 1880, H = 350, k = 0.5, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); x.scale(k, k); x.fill(new Path2D(Wd.d));
    const a = x.getImageData(0, 0, W, H).data, cells = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (a[(j * W + i) * 4 + 3] > 127) cells.push(i, j);
    const out = [], R = Math.random, M = cells.length / 2, wordH = 700 / Wd.w;
    for (let n = 0; n < N; n++) { const m = (R() * M) | 0; out.push([(cells[m * 2] + R()) / k / Wd.w - 0.5, ((cells[m * 2 + 1] + R()) / k / 700 - 0.5) * wordH]); }
    return out;
  }
  function build(key, P) {
    const raw = atob(P.b64), N = P.n, dv = new DataView(new ArrayBuffer(raw.length)), B = 9;
    for (let i = 0; i < raw.length; i++) dv.setUint8(i, raw.charCodeAt(i));
    const por = [];
    for (let i = 0; i < N; i++) por.push([dv.getUint16(i * B, true) / 65535 - 0.5, dv.getUint16(i * B + 2, true) / 65535 - 0.5, dv.getUint8(i * B + 4) / 255, dv.getUint8(i * B + 5) / 20, dv.getUint8(i * B + 6) / 255, dv.getUint8(i * B + 7) / 255, dv.getUint8(i * B + 8) / 255]);
    const wd = wordPts(N);
    por.sort((a, b) => a[0] - b[0]); wd.sort((a, b) => a[0] - b[0]);
    const pairs = por.map((p, i) => [wd[i], p]);
    for (let i = pairs.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [pairs[i], pairs[j]] = [pairs[j], pairs[i]]; }
    const buf = new Float32Array(N * 13), R = Math.random;
    pairs.forEach(([w, p], i) => buf.set([w[0], w[1], p[0], p[1], R(), R(), R(), R(), p[2], p[3], p[4], p[5], p[6]], i * 13));
    S.buf = buf; S.N = N; S.key = key; S.ref = P.ref;
  }
  function setup() {
    let g = null;
    try { g = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true }); } catch { g = null; }
    S.gl = g; if (!g) return;
    const sh = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); return s; };
    const pr = g.createProgram(); g.attachShader(pr, sh(g.VERTEX_SHADER, PVERT)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, PFRAG)); g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) { S.gl = null; return; }
    S.sbo = g.createBuffer(); g.useProgram(pr); g.bindBuffer(g.ARRAY_BUFFER, S.sbo); g.bufferData(g.ARRAY_BUFFER, S.buf, g.STATIC_DRAW);
    S.sat = [['w', 2, 0], ['p', 2, 8], ['r', 4, 16], ['l', 2, 32], ['c3', 3, 40]].map(([n, c, o]) => [g.getAttribLocation(pr, n), c, o]);
    S.U = {}; ['res', 'dpr', 'sz', 'pad', 'a1', 'a2', 't', 'push', 'ref', 'amp', 'fade'].forEach((n) => { S.U[n] = g.getUniformLocation(pr, n); });
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.clearColor(0, 0, 0, 0);
    S.pr = pr;
  }
  const keyFor = () => (stage.getBoundingClientRect().width < 420 ? 'm' : 'd');
  function measure() {
    if (S.dead) return;
    const r = cv.getBoundingClientRect(), d = Math.min(1.75, window.devicePixelRatio || 1);
    S.cw = r.width; S.ch = r.height; S.d = d; S.sz = stage.getBoundingClientRect().width;
    const w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const key = S.sz < 420 ? 'm' : 'd';
    if (key !== S.key && !S.loading) {
      S.loading = true;
      loadPts(key).then((P) => {
        S.loading = false; if (S.dead) return;
        build(key, P); const g = S.gl; if (g) { g.bindBuffer(g.ARRAY_BUFFER, S.sbo); g.bufferData(g.ARRAY_BUFFER, S.buf, g.STATIC_DRAW); }
        draw();
      }, () => { S.loading = false; });
    }
    draw();
  }
  const cl = (v) => Math.max(0, Math.min(1, v));
  function draw() {
    const g = S.gl; if (!g || !S.cw) return;
    const t = S.t, a1 = cl(t / T1), a2 = cl((t - T2) / (T3 - T2));
    g.viewport(0, 0, cv.width, cv.height); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
    const U = S.U; g.useProgram(S.pr);
    g.uniform2f(U.res, S.cw, S.ch); g.uniform1f(U.dpr, S.d); g.uniform1f(U.sz, S.sz); g.uniform1f(U.a1, a1); g.uniform1f(U.a2, a2); g.uniform1f(U.ref, S.ref); g.uniform1f(U.amp, S.amp == null ? 1 : S.amp); g.uniform1f(U.fade, FADE);
    g.uniform1f(U.t, t + (S.idle || 0)); g.uniform3f(U.push, S.push.x, S.push.y, S.push.s);
    g.bindBuffer(g.ARRAY_BUFFER, S.sbo);
    S.sat.forEach(([loc, c, o]) => { g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, c, g.FLOAT, false, 52, o); });
    g.drawArrays(g.POINTS, 0, S.N);
    if (!S.looping) fig.classList.toggle('is-done', t >= T3);
  }
  function stop() { cancelAnimationFrame(S.raf); S.running = false; }
  function loop() {
    if (S.dead || S.running || !S.visible || !S.gl) return;
    S.running = true; let last = 0;
    const tick = (ms) => {
      const dt = Math.min(0.05, last ? (ms - last) / 1000 : 0.016); last = ms;
      if (S.rep) {
        const R = S.rep; R.e += dt; const D = (T3 - T2) * 0.7;
        S.t = R.e < D ? T3 - (T3 - T2) * (R.e / D) : R.e < D + 0.6 ? T2 : Math.min(T3, T2 + (T3 - T2) * ((R.e - D - 0.6) / D));
        if (R.e >= D * 2 + 0.6) { S.t = T4; S.rep = null; S.moving = false; S.motionEnd = performance.now(); S.lastMotion = (S.motionEnd - S.motionStart) / 1000; }
      } else if (!S.done) {
        S.t = Math.min(T4, S.t + dt);
        if (S.t >= T4) { S.done = true; S.motionEnd = performance.now(); S.moving = false; S.lastMotion = (S.motionEnd - S.motionStart) / 1000; try { sessionStorage.setItem('pf_done', '1'); } catch { /* 무시 */ } }
      } else S.idle = (S.idle || 0) + dt;
      const p = S.push, k = 1 - Math.exp(-dt / (p.ts > p.s ? 0.08 : 0.13));
      p.s += (p.ts - p.s) * k; p.x += (p.tx - p.x) * (1 - Math.exp(-dt / 0.08)); p.y += (p.ty - p.y) * (1 - Math.exp(-dt / 0.08));
      if (p.tap) { p.tap -= dt; if (p.tap <= 0) { p.tap = 0; p.ts = 0; } }
      draw();
      if (S.done && !S.rep && p.ts === 0 && p.s < 0.01) { p.s = 0; draw(); stop(); return; }
      S.raf = requestAnimationFrame(tick);
    };
    S.raf = requestAnimationFrame(tick);
  }
  function still(t) { stop(); S.t = t; S.done = t >= T4; draw(); }
  function start() {
    if (S.started || S.dead) return;
    const C = getLoopCtl();
    if (C.on && C.busy(null)) { clearTimeout(S.defer); S.defer = setTimeout(() => { if (S.visible) start(); }, 200); return; }
    S.started = true; S.motionStart = performance.now(); S.moving = true; loop();
  }

  let revisit = false; try { revisit = sessionStorage.getItem('pf_done') === '1'; } catch { /* 무시 */ }
  let io = null, ro = null, unreg = null;

  const key0 = keyFor();
  S.loading = true;
  loadPts(key0).then((P) => {
    S.loading = false;
    if (S.dead) return;
    build(key0, P); setup();
    if (!S.gl) { fig.classList.add('is-flat', 'is-done'); if (onFlat) onFlat(); return; }
    ro = new ResizeObserver(measure); ro.observe(stage); measure();
    const rect = () => cv.getBoundingClientRect();
    listen(stage, 'pointermove', (e) => {
      if (!S.done || e.pointerType === 'touch') return;
      const r = rect(); S.push.tx = e.clientX - r.left; S.push.ty = e.clientY - r.top; if (S.push.s < 0.01) { S.push.x = S.push.tx; S.push.y = S.push.ty; } S.push.ts = 1; loop();
    });
    listen(stage, 'pointerleave', () => { S.push.ts = 0; loop(); });
    listen(stage, 'pointerdown', (e) => {
      if (!S.done || e.pointerType !== 'touch') return;
      const r = rect(); S.push.x = S.push.tx = e.clientX - r.left; S.push.y = S.push.ty = e.clientY - r.top; S.push.ts = 1; S.push.tap = 0.25; loop();
    });
    io = new IntersectionObserver(([e]) => {
      S.visible = e.isIntersecting; S.ratio = e.isIntersecting ? e.intersectionRatio : 0;
      if (!S.visible) { stop(); return; }
      if (e.intersectionRatio >= 0.35 && !S.started && !S.frozen) start(); else if (S.started) loop();
    }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
    if (rm || revisit) { S.frozen = true; S.started = true; still(T4); }
    io.observe(stage);

    const CTL = getLoopCtl();
    if (CTL.on) {
      let hov = false, foc = false;
      listen(stage, 'pointerenter', () => { hov = true; }); listen(stage, 'pointerleave', () => { hov = false; });
      listen(fig, 'focusin', () => { foc = true; }); listen(fig, 'focusout', () => { foc = false; });
      unreg = CTL.register({ name: 'portrait', cyc: 8, motionStart: () => S.motionStart || 0, arriving: () => !S.done, moving: () => (!!S.moving || (S.started && !S.done)) && S.visible, endedAt: () => S.motionEnd, dur: () => S.lastMotion || 3.12,
        ratio: () => (S.visible ? S.ratio : 0),
        ok: () => S.visible && S.done && !hov && !foc && !fig.matches(':focus-within'),
        start() { S.looping = true; S.amp = 0.7; S.rep = { e: 0 }; S.moving = true; S.motionStart = performance.now(); S.frozen = false; loop(); },
        pg(p, prev) { setPg(pgEl, p, prev); } });
      fig.classList.add('is-pg');
    }
  });

  return () => {
    S.dead = true; stop(); clearTimeout(S.defer);
    if (io) io.disconnect(); if (ro) ro.disconnect(); cleanups.forEach((f) => f());
    if (unreg) unreg();
    fig.classList.remove('is-pg');
    const ext = S.gl && S.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext();
  };
}
