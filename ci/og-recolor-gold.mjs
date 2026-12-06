// Builder's Log·Planner's View OG를 골드로 재채색해 -v2 파일로 낸다 (색 = 종류 개편, 2026-12-06).
// 원본 생성기는 ci/gen_og_images.py(PIL)인데 별 배경이 파이썬 random 시드에서 나와 다른 환경에서
// 똑같이 재현할 수 없다. 그래서 원본 PNG를 입력으로 받아, 생성기의 합성 순서대로 액센트 레이어의
// 최종 기여 가중치 W를 계산하고  after = before + W * (gold - accent)  로만 바꾼다.
// 액센트가 닿지 않는 픽셀(배경·별·유리·흰 글자)은 바이트 그대로 남는다.
// 입력: public/og-builderslog.png · public/og-plannersview.png (옛 파일 — 이미 공유된 링크용으로 유지)
// 출력: public/og-builderslog-v2.png · public/og-plannersview-v2.png
// 실행: node ci/og-recolor-gold.mjs   (레포 루트에서)
import { createRequire } from 'module';
import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const require = createRequire(path.join(ROOT, 'package.json'));
const sharp = require('sharp');

const S = 2, W2 = 2400, H2 = 1260, W = 1200, H = 630;
const GOLD = [229, 178, 93]; // #E5B25D --color-gold
const VARIANTS = {
  builderslog:  { accent: [165, 180, 252] }, // #A5B4FC
  plannersview: { accent: [199, 210, 254] }, // #C7D2FE
};
const GLOW_POW = Number(process.env.GLOW_POW || 2); // PIL 은 RGBA 를 비-premultiplied 로 블러 → 색 기여 ∝ m²

// 2x 캔버스에서 마스크(0..1)를 만들고 1x 로 Lanczos 축소 → Float32Array
async function mask(svgBody, sigma) {
  let img = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W2}" height="${H2}"><rect width="100%" height="100%" fill="#000"/>${svgBody}</svg>`)).greyscale();
  if (sigma) img = sharp(await img.png().toBuffer()).greyscale().blur(sigma);
  const buf = await sharp(await img.png().toBuffer()).resize(W, H, { kernel: 'lanczos3' }).greyscale().raw().toBuffer();
  const f = new Float32Array(W * H); for (let i = 0; i < f.length; i++) f[i] = buf[i] / 255; return f;
}
const ell = (cx, cy, r) => `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r}" fill="#fff"/>`;
const poly = (pts) => `<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="#fff"/>`;

const cx = Math.trunc(W2 * 0.5), cy = Math.trunc(H2 * 0.325), Rc = 132 * S, rIn = Rc / Math.sqrt(3);
const pt = (deg, r) => [cx + r * Math.cos(deg * Math.PI / 180), cy + r * Math.sin(deg * Math.PI / 180)];
const up = [pt(-90, Rc), pt(30, Rc), pt(150, Rc)], down = [pt(90, Rc), pt(-30, Rc), pt(210, Rc)];
const acc = [pt(30, Rc), pt(0, rIn), pt(60, rIn)];
const orbit = Math.trunc(Rc * 1.34), comet = pt(-52, orbit);

async function weights() {
  const g = async (x, y, r, a, blur) => { const m = await mask(ell(x, y, r), blur); return m.map(v => a / 255 * Math.pow(v, GLOW_POW) ); };
  const gA = async (x, y, r, a, blur) => { const m = await mask(ell(x, y, r), blur); return m.map(v => a / 255 * v); }; // 감쇠(1-α)용
  const L = {
    warm1c: await g(Math.trunc(W2*0.52), Math.trunc(H2*1.06), 620*S, 150, 210*S),
    halo:   await gA(Math.trunc(W2*0.50), Math.trunc(H2*0.30), 360*S, 95, 180*S),
    warm2c: await g(Math.trunc(W2*0.86), Math.trunc(H2*0.82), 240*S, 70, 150*S),
    warm2a: await gA(Math.trunc(W2*0.86), Math.trunc(H2*0.82), 240*S, 70, 150*S),
    prism:  await gA(cx, cy, 180*S, 60, 90*S),
    gUp:    (await mask(poly(up))).map(v => v * 76 / 255),
    gDown:  (await mask(poly(down))).map(v => v * 76 / 255),
    accGc:  await g(Math.trunc((acc[0][0]+cx)/2), Math.trunc((acc[0][1]+cy)/2), 70*S, 90, 34*S),
    accGa:  await gA(Math.trunc((acc[0][0]+cx)/2), Math.trunc((acc[0][1]+cy)/2), 70*S, 90, 34*S),
    accT:   (await mask(poly(acc))).map(v => v * 235 / 255),
    comet:  await gA(Math.trunc(comet[0]), Math.trunc(comet[1]), 22*S, 200, 12*S),
    core:   await gA(cx, cy, 40*S, 210, 20*S),
  };
  const N = W * H, wWarm = new Float32Array(N), wAcc = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const tail = (1 - L.comet[i]) * (1 - L.core[i]);
    const afterAccT = tail, afterAccG = (1 - L.accT[i]) * afterAccT;
    const afterGlass = (1 - L.accGa[i]) * afterAccG;
    const afterPrism = (1 - L.gUp[i]) * (1 - L.gDown[i]) * afterGlass;
    const afterWarm2 = (1 - L.prism[i]) * afterPrism;
    const afterHalo = (1 - L.warm2a[i]) * afterWarm2;
    const afterWarm1 = (1 - L.halo[i]) * afterHalo;
    wWarm[i] = L.warm1c[i] * afterWarm1 + L.warm2c[i] * afterWarm2;
    wAcc[i] = L.accGc[i] * afterAccG + L.accT[i] * afterAccT;
  }
  return { wWarm, wAcc };
}

// 텍스트 커버리지 α: 밴드 위/아래 빈 행으로 배경을 세로 보간, (p-bg) 를 (텍스트색-bg) 에 투영
function textAlpha(px, bands) {
  const a = new Float32Array(W * H), isAcc = new Uint8Array(W * H);
  for (const { y0, y1, color, accent } of bands) {
    // 강조어 x 범위: 밴드 안에서 b-r 이 큰 밝은 픽셀
    let ax0 = W, ax1 = -1;
    if (accent) for (let y = y0; y <= y1; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3, r = px[i], b = px[i + 2];
      if (r + px[i+1] + b > 360 && b - r > 30) { ax0 = Math.min(ax0, x); ax1 = Math.max(ax1, x); }
    }
    for (let y = y0 + 1; y < y1; y++) {
      const t = (y - y0) / (y1 - y0);
      for (let x = 0; x < W; x++) {
        const k = y * W + x, i = k * 3, j0 = (y0 * W + x) * 3, j1 = (y1 * W + x) * 3;
        const useAcc = accent && x >= ax0 - 3 && x <= ax1 + 3;
        const tc = useAcc ? accent : color;
        let num = 0, den = 0;
        for (let c = 0; c < 3; c++) { const bg = px[j0+c]*(1-t) + px[j1+c]*t; num += (px[i+c]-bg)*(tc[c]-bg); den += (tc[c]-bg)**2; }
        a[k] = Math.max(0, Math.min(1, num / den)); isAcc[k] = useAcc ? 1 : 0;
      }
    }
  }
  return { a, isAcc };
}

const { wWarm, wAcc } = await weights();
const warmD = (accent) => GOLD.map((g, c) => Math.trunc(g * 0.3) - Math.trunc(accent[c] * 0.3));

async function run(name, accent, inFile, outFile, target = GOLD) {
  const px = await sharp(inFile).removeAlpha().raw().toBuffer();
  const { a, isAcc } = textAlpha(px, [
    { y0: 338, y1: 374, color: [150, 160, 205] },          // kicker (PERI)
    { y0: 394, y1: 468, color: [255, 255, 255] },          // wordmark
    { y0: 490, y1: 553, color: [255, 255, 255], accent },  // tagline
  ]);
  const dW = target.map((g, c) => Math.trunc(g * 0.3) - Math.trunc(accent[c] * 0.3));
  const dA = target.map((g, c) => g - accent[c]);
  const out = Buffer.alloc(px.length);
  for (let k = 0; k < W * H; k++) {
    const under = 1 - a[k];
    for (let c = 0; c < 3; c++) {
      let v = px[k*3+c] + under * (wWarm[k] * dW[c] + wAcc[k] * dA[c]);
      if (isAcc[k]) v += a[k] * dA[c];
      out[k*3+c] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png({ compressionLevel: 9 }).toFile(outFile);
  console.log('saved', outFile);
  return out;
}

for (const [name, { accent }] of Object.entries(VARIANTS)) {
  await run(name, accent, path.join(ROOT, 'public', `og-${name}.png`), path.join(ROOT, 'public', `og-${name}-v2.png`));
  console.log(`✓ public/og-${name}-v2.png`);
}
