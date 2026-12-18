// PV 서재 장면 래스터화(WL:BPWtl3Mv2tFh9fBl5lGV, 보고서 v2 8장) — 요소 3,900개·흐림 필터라 SVG 그대로는 첫 그리기 비용이 크다.
// 입력: tools/hero-scenes/pv/pv_<폭>.svg(scenes.py 출력) → public/hero/pv_<폭>.avif·.webp(2배 해상도).
// 목표 용량: 데스크톱 120KB · 모바일 60KB 이하(AVIF 기준). 빌드에 넣지 않는다 — 장면을 바꿀 때만 손으로 돌린다.
// 실행: node tools/hero-scenes/raster-pv.mjs
import sharp from 'sharp';
import { readFileSync, statSync } from 'node:fs';
const SRC = new URL('./pv/', import.meta.url), OUT = new URL('../../public/hero/', import.meta.url);
const LIMIT = { S: 60, M: 60, L: 120, 1440: 120, 1920: 120 };   // S·M·L 은 v4 폭 구간(WL:BPWtl3Mv2tFh9fBl5lGV), 옛 390 은 S·M 이 대신함
const Q = { avif: Number(process.env.AVIF_Q || 50), webp: Number(process.env.WEBP_Q || 70) };
let bad = 0;
for (const w of ['S', 'M', 'L', 1440, 1920]) {
  const svg = readFileSync(new URL(`pv_${w}.svg`, SRC));
  const img = sharp(svg, { density: 144 });   // 72dpi × 2 = 2배 해상도
  const meta = await img.metadata();
  for (const [fmt, opts] of [['avif', { quality: Q.avif, effort: 6 }], ['webp', { quality: Q.webp, effort: 6 }]]) {
    const out = new URL(`pv_${w}.${fmt}`, OUT);
    await sharp(svg, { density: 144 })[fmt](opts).toFile(out.pathname);
    const kb = Math.round(statSync(out).size / 1024);
    const over = fmt === 'avif' && kb > LIMIT[w];
    if (over) bad++;
    console.log(`pv_${w}.${fmt}`, `${meta.width}x${meta.height}`, `${kb}KB`, over ? `> ${LIMIT[w]}KB` : '');
  }
}
process.exit(bad ? 1 : 0);
