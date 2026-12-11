// 빌드 산출물 점검 — 문서 뷰어(SandboxDoc) 청크에 효과 본문이 남아 있는지 본다(postbuild 첫 단계, Docker 빌드에서도 돈다).
// 계기: 2026-12-11 효과 안 변수 가림(TDZ)을 minifier 가 상수로 접어 효과 본문을 통째로 지웠다(`useEffect(()=>{},…)`).
//       높이 측정·링크 가로채기가 사라져 운영 체계·보고서 화면 아래쪽이 잘렸다. 단독 빌드로는 재현되지 않고
//       앱 전체 빌드에서만 나타나므로, 소스 검사가 아니라 실제 산출물을 본다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// overflow:hidden!important — withCsp 가 넣는 안쪽 스크롤 차단 style(WL:nty3y4vmrhpNmDxyPGLO). 빠지면 이중 스크롤이 돌아온다
export const SANDBOX_MARKERS = ['ResizeObserver', 'auxclick', '"srcdoc"', 'fonts.ready', 'overflow:hidden!important'];

/** 청크 코드 → 빠진 표지 목록(비면 통과). 빈 효과 `useEffect(()=>{},` 가 있으면 그것도 보고 */
export function checkSandboxChunk(code) {
  const miss = SANDBOX_MARKERS.filter((k) => !code.includes(k));
  if (/useEffect\(\(\)=>\{\},/.test(code)) miss.push('빈 useEffect');
  return miss;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'assets'));
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^SandboxDoc-[\w-]+\.js$/.test(f)) : [];
  if (files.length !== 1) {
    console.error(`[bundle-check] ERROR — SandboxDoc 청크를 하나로 찾지 못함(${files.length}개, ${dir}). 컴포넌트 이름이 바뀌었으면 이 검사도 함께 고치십시오.`);
    process.exit(1);
  }
  const miss = checkSandboxChunk(fs.readFileSync(path.join(dir, files[0]), 'utf8'));
  if (miss.length) {
    console.error(`[bundle-check] ERROR — ${files[0]} 에 효과 본문이 없음: ${miss.join(', ')}`);
    if (miss.some((k) => k !== 'overflow:hidden!important')) console.error('  ↳ SandboxDoc 의 useEffect 가 빌드에서 지워졌습니다(변수 가림·TDZ 등). 화면 높이 측정·링크 가로채기가 동작하지 않습니다.');
    if (miss.includes('overflow:hidden!important')) console.error('  ↳ withCsp 의 스크롤 차단 style 이 번들에 없습니다(sandboxCsp.mjs). 문서 뷰어에 안쪽 스크롤이 다시 생깁니다.');
    process.exit(1);
  }
  console.log(`[bundle-check] PASS — ${files[0]} 효과 본문·스크롤 차단 유지(${SANDBOX_MARKERS.length}개 표지)`);
}
