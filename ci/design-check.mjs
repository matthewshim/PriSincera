/**
 * design-check — 디자인 시스템 §4-2/§9 타이포 규범 자동 검증 (prebuild 게이트)
 *
 * ERROR(빌드 차단): src CSS의 font-size가
 *   - [0.66rem, 1.0rem) 밴드의 비토큰 리터럴 (ReLearn 사태와 동일 클래스의 마이크로 위반)
 *   - 동일 밴드의 px 값 (10.56px~15.99px)
 * WARN(통과·로그만): 그 외 비토큰 리터럴(헤딩 계열·장식 마이크로 라벨) — §9-7 백로그.
 * 제외: 내부 어드민(AdminDashboard.css, ServiceDocs.css)·index.css의 16px 루트 정의.
 *
 * 근거: docs/core/design_system.md v5.1+ — "font-size는 --fs-* 토큰만, 임의 값 금지"
 *
 * docs 게이트(2026-11-03): 내부 문서(docs/**.md)의 이모지 ERROR + Revision History
 *   'Author' 열 ERROR. 발행물 게이트와 달리 단색 조판 기호는 허용한다(아래 docsEmojiGate 주석).
 *
 * i18n 게이트(2026-08-04): src JSX/JS 소스의 한국어 하드코딩 ERROR.
 *   UI 문자열은 언어팩(src/locales/{ko,en,ja}.json) + t()만 허용 — 조용한 ko 폴백 탓에
 *   누락이 화면에서 안 보이는 문제의 재발 방지책. 예외는 I18N_EXCLUDE(파일 단위) 또는
 *   라인 마커 'i18n-ok'(사유 필수). console.* 개발 로그·주석은 검사하지 않음.
 */
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { execFileSync } from 'child_process';

// ── 시크릿 훅 설치 검증 (fail-closed) ─────────────────────────────────────
// `.git/hooks`는 clone되지 않는다. 즉 새 환경에서 훅의 기본값은 '부재'이고,
// 부재한 훅은 아무 소리 없이 통과한다(fail-open) — 환경을 오가며 작업할 때
// 가장 위험한 성질이다. 저장소를 통해 이동하는 이 게이트가 그 구멍을 막는다:
// 훅이 활성화되지 않은 환경에서는 빌드가 실패하므로 배포도 불가능하다.
// Docker 빌드 컨텍스트는 .dockerignore로 .git이 빠지므로 자동으로 건너뛴다.
(function assertHooksInstalled() {
  let inWorkTree = false;
  try {
    inWorkTree = execFileSync('git', ['rev-parse', '--is-inside-work-tree'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString().trim() === 'true';
  } catch { /* git 없음 = 컨테이너/CI */ }
  if (!inWorkTree || process.env.CI) return;

  let hooksPath = '';
  try {
    hooksPath = execFileSync('git', ['config', '--get', 'core.hooksPath'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString().trim();
  } catch { /* 미설정 */ }

  if (hooksPath !== '.githooks') {
    console.error('[design-check] ERROR — 시크릿 스캐너 훅이 활성화되지 않았습니다.');
    console.error('  이 저장소는 public이며, push된 시크릿은 회수할 수 없습니다.');
    console.error('  활성화: npm install   (또는 git config core.hooksPath .githooks)');
    process.exit(1);
  }
})();

const ROOT = 'src';
/* ── EXCLUDE 정책 (P4-5 명문화, 2026-11-01) ────────────────────────────────
 * [원칙] **제외 목록은 허가가 아니라 사각지대다.** 이 목록은 두 번 결함을 숨겼다:
 *   ① `max-width: 1400px` ×2 — §3-3 금지대역[880,2000] 위반인데 통과(P0-4에서 발견)
 *   ② 생값 `font-size` 72건 — 10~48px·0.72~1.6rem이 그대로(P3-8에서 발견)
 * [적용 범위] 아래 목록은 **`font-size` 규칙에만** 적용된다. 어드민은 밀도 높은 데이터
 *   도구라 공개 지면의 타입 스케일(11단)을 그대로 쓰면 테이블이 깨질 수 있다 —
 *   이것이 제외의 **유일한** 사유다.
 * [제외하지 않는 것] radius·letter-spacing·line-height·font-weight·transition·
 *   max-width 금지대역·접근성 게이트는 **어드민도 전역 집행**한다(이미 100% 준수).
 * [해제 조건] 어드민 전용 타입 스케일을 별도 토큰군으로 선언하거나, 공개 스케일로
 *   마이그레이션하면 이 목록을 비운다. → 계획서 P3-10에서 결정한다.
 * [금지] 새 파일을 이 목록에 추가하지 마십시오. 위반이 나오면 코드를 고치는 것이
 *   원칙이고, 제외는 **사유를 여기에 적어야만** 가능합니다. */
/* 2026-11-27: **비었다.** 어드민 전용 타입 스케일(--afs-* 6단)을 선언하고
   font-size 89건을 전부 토큰으로 승계해 해제 조건을 이행했다(admin_redesign_plan P1·P2).
   정책이 요구한 그대로다 — "제외 목록은 허가가 아니라 사각지대다."
   **이 목록은 비어 있어야 한다. 다시 채우지 마십시오.** */
const EXCLUDE = new Set([]);
// v6.0 (P3-8): 35단 0.05rem 균일 격자 → **11단 역할 기반 모듈러 스케일**로 교체.
// 허용 font-size는 아래 11개 값뿐이다. 토큰 이름도 숫자(--fs-082를 부르는 이름)에서
// 역할(--fs-sm 등)로 바꿨다 — 이름이 값 추가를 유도하지 않게 하는 것이 핵심이다.
const TOKENS = new Set([
  '0.7', '0.8', '0.9', '1', '1.15', '1.3', '1.5', '1.75', '2.1', '2.4', '3',
]);

function* cssFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* cssFiles(p);
    else if (p.endsWith('.css')) yield p;
  }
}

const errors = [];
const warns = [];
for (const file of cssFiles(ROOT)) {
  const rel = file.split('\\').join('/');
  if (EXCLUDE.has(rel)) continue;
  const css = readFileSync(file, 'utf-8').replace(/\r\n/g, '\n'); // CRLF 정규화(Windows 로컬 오탐 방지)
  /* 주석을 **길이 보존 공백**으로 마스킹한 사본 — 규칙 검사는 이쪽에서 한다.
     규범 설명 주석에 `transition: all`·`border-radius: inherit` 같은 예시 문구가 들어 있어
     원문을 그대로 스캔하면 자기 문서를 위반으로 신고한다(2026-11-01 실제 발생).
     오프셋이 보존되므로 행번호 계산은 종전과 동일하다. */
  const code = css.replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));
  // §3-3 v5.5: 대역[880,2000]px의 px max-width 리터럴 금지 (--container/--measure 토큰만)
  const wre = /(?<!\()max-width:\s*([0-9]+)px/g;
  let wm;
  while ((wm = wre.exec(css)) !== null) {
    const w = parseInt(wm[1], 10);
    if (w >= 880 && w <= 2000) {
      const line = css.slice(0, wm.index).split('\n').length;
      errors.push(`${rel}:${line} max-width: ${w}px (§3-3 — var(--container)/var(--measure)만 허용)`);
    }
  }
  /* §3-3 규칙 6(2026-12-23, WL:sErwqga0yK36dEznisn5): 여백은 --container 밖에 둔다.
     max-width 가 맨 var(--container) 인 상자에 좌우 padding 이 있으면 글자 폭이 1200 보다 좁고 왼쪽이 GNB 로고와 어긋난다
     (홈 4섹션·BL 목록·Waymark 152, Sylphio 144 였다). 그런 상자는 calc(var(--container) + 2 * 패딩) 으로 쓴다. */
  for (const m of code.matchAll(/\{([^{}]*)\}/g)) {
    const body = m[1];
    if (!/(?:^|[;\s])max-width:\s*var\(--container\)\s*(?:;|$)/.test(body)) continue;
    const zero = (v) => /^(?:0|0px)$/.test(v);
    let side = false;
    for (const d of body.matchAll(/(?:^|[;\s])padding(-left|-right|-inline|-inline-start|-inline-end)?:\s*([^;!]+)/g)) {
      const v = d[2].trim().split(/\s+/);
      if (d[1]) { if (v.some((x) => !zero(x))) side = true; continue; }
      const h = v.length === 1 ? [v[0]] : v.length <= 3 ? [v[1]] : [v[1], v[3]];
      if (h.some((x) => !zero(x))) side = true;
    }
    if (side) {
      const line = css.slice(0, m.index).split('\n').length;
      errors.push(`${rel}:${line} max-width: var(--container) 상자에 좌우 padding (§3-3 규칙 6 — 여백은 --container 밖: calc(var(--container) + 2 * 패딩))`);
    }
  }
  /* ── P4-1 차원 확대 (2026-11-01) ──
     감사 §2-8의 메타 진단: "디자인 12차원 중 집행되는 것은 font-size 1개이고,
     그 1개의 허용값이 35종이다." P1~P3에서 아래 차원들을 전수 토큰화했으므로
     **이제 하드 규칙으로 고정한다** — 고친 것을 지키는 장치가 없으면 다음 생성
     사이클에 되돌아간다(리비전 25회가 밟은 경로).
     ⚠️ **이 주석은 2026-11-27까지 사실이 아니었다 — 정정한다.** "이 블록은 어드민을
     제외하지 않는다"고 적혀 있었지만, 위 루프 머리의 `if (EXCLUDE.has(rel)) continue;`가
     **파일 전체를 건너뛰고 있었다.** 즉 radius·자간·행간·굵기·transition·max-width 금지대역이
     어드민에 **한 번도 집행된 적이 없다.** EXCLUDE를 비우자 `.admin-date-chip`의 radius
     위반 1건이 즉시 드러났다 — 정책이 경고한 "제외 목록은 허가가 아니라 사각지대다"의
     **세 번째 사례**다(앞선 둘: max-width 1400px / 생값 font-size 72건).
     교훈: 제외의 **범위를 주석으로 적는 것**과 **코드가 그 범위를 지키는 것**은 다르다. */
  {
    // ① border-radius — 토큰 / 0 / 50% / inherit 만
    const okRadius = /^(?:var\(--(?:radius-(?:xs|sm|md|lg|pill)|admin-radius)\)|0|50%|inherit)$/;
    for (const m of code.matchAll(/border-radius:\s*([^;}!]+)/g)) {
      const parts = m[1].trim().split(/\s+/);
      if (parts.every((v) => okRadius.test(v))) continue;
      const line = code.slice(0, m.index).split('\n').length;
      errors.push(`${rel}:${line} border-radius: ${m[1].trim()} (§9-10 P4-1 — var(--radius-*)/0/50%/inherit만 허용)`);
    }
    /* ①-b 버튼 라운드 — **사각 단일**(§4-4 v6.2). 규범만 적어두면 되돌아가므로 집행한다.
       대상: 셀렉터에 btn/cta/button이 있는 규칙. 허용: --radius-sm / 50%(아이콘 전용 정사각).
       제외: CTA **컨테이너**(버튼이 아니라 문구+버튼을 감싸는 패널)와 배지·바 같은 비클릭 요소. */
    {
      const BTN = /(^|[\s,>])\.[a-z0-9_-]*(btn|cta|button)[a-z0-9_-]*(:|\s|,|$)/i;
      const NOT_A_BUTTON = /rl-login-cta|wm-cta|intro-cta|cross-cta|waveform-bar/;
      const rr = /([^{}]+)\{([^{}]*)\}/g; let m2;
      while ((m2 = rr.exec(code)) !== null) {
        const sel = m2[1].trim().replace(/\s+/g, ' ');
        if (!BTN.test(sel + ' ') || NOT_A_BUTTON.test(sel)) continue;
        const r = /border-radius:\s*([^;}!]+)/.exec(m2[2]);
        if (!r) continue;
        const v = r[1].trim();
        if (v === 'var(--radius-sm)' || v === '50%' || v === 'inherit') continue;
        const line = code.slice(0, m2.index).split('\n').length;
        errors.push(`${rel}:${line} 버튼 라운드 ${v} — ${sel.slice(0, 40)} (§4-4 v6.2 — CTA·클릭 버튼은 var(--radius-sm) 사각 단일. 알약 금지)`);
      }
    }
    /* ①-c **버튼처럼 생긴 비(非)btn 셀렉터** — ①-b는 이름에 btn/cta/button이 있는 규칙만 본다.
       그래서 `.maker-note-link`(오픈소스 링크 버튼)가 알약으로 남아 있었다(오너 발견 2026-11-01).
       이름으로 거르는 방식의 한계다. 형태로 찾는다: radius + (padding|min-height) + 클릭성.
       **차단하지 않고 WARN**으로 둔다 — 이 목록에는 클릭 버튼(→ `--radius-sm`)과
       배지·칩(→ `--radius-xs`)이 섞여 있어 역할 판단이 필요하고, 그 판단은 사람이 한다. */
    {
      const BTN = /(^|[\s,>])\.[a-z0-9_-]*(btn|cta|button)[a-z0-9_-]*(:|\s|,|$)/i;
      const CLICKY = /cursor:\s*pointer/;
      const CLICKY_NAME = /-link|-tab\b|-chip|-pill|-item|-action|-restore|-logout|-play/;
      const rr = /([^{}]+)\{([^{}]*)\}/g; let m3;
      while ((m3 = rr.exec(code)) !== null) {
        const sel = m3[1].trim().replace(/\s+/g, ' ');
        if (BTN.test(sel + ' ')) continue;
        const r = /border-radius:\s*([^;}!]+)/.exec(m3[2]);
        if (!r) continue;
        const v = r[1].trim();
        if (v === 'var(--radius-sm)' || v === 'var(--radius-xs)' || v === '50%' || v === 'inherit') continue;
        if (!/padding:|min-height:/.test(m3[2])) continue;
        if (!(CLICKY.test(m3[2]) || CLICKY_NAME.test(sel))) continue;
        const line = code.slice(0, m3.index).split('\n').length;
        warns.push(`${rel}:${line} 버튼형 라운드 ${v} — ${sel.slice(0, 36)} (§4-4 — 클릭 버튼이면 --radius-sm, 배지·칩이면 --radius-xs)`);
      }
    }
    // ② letter-spacing — --tracking-* 만
    for (const m of code.matchAll(/letter-spacing:\s*([^;}!]+)/g)) {
      if (/^var\(--tracking-(?:tight|wide|wider|widest|ultra)\)$/.test(m[1].trim())) continue;
      const line = code.slice(0, m.index).split('\n').length;
      errors.push(`${rel}:${line} letter-spacing: ${m[1].trim()} (P1-H3 — var(--tracking-*)만 허용)`);
    }
    // ③ line-height — --leading-* 만
    for (const m of code.matchAll(/line-height:\s*([^;}!]+)/g)) {
      if (/^var\(--leading-(?:none|tight|snug|normal|relaxed|loose)\)$/.test(m[1].trim())) continue;
      const line = code.slice(0, m.index).split('\n').length;
      errors.push(`${rel}:${line} line-height: ${m[1].trim()} (P1-H4 — var(--leading-*)만 허용)`);
    }
    // ④ font-weight — 400/500/600만. 700+는 '화면 전체가 굵어지는' 원인이고,
    //    100/300/800/900은 Inter가 로드하지 않아 영문 로케일에서 합성된다(P1-H5).
    for (const m of code.matchAll(/font-weight:\s*([^;}!]+)/g)) {
      const v = m[1].trim();
      if (/^(?:400|500|600|normal|inherit)$/.test(v)) continue;
      const line = code.slice(0, m.index).split('\n').length;
      errors.push(`${rel}:${line} font-weight: ${v} (P1-H5 — 400/500/600만. 700+ 금지, 100/300/800/900은 미로드 굵기)`);
    }
    // ⑤ transition: all 금지 — 의도 외 속성 전이·레이아웃 스래싱(P2-5)
    for (const m of code.matchAll(/transition:\s*all\b/g)) {
      const line = code.slice(0, m.index).split('\n').length;
      errors.push(`${rel}:${line} transition: all (P2-5 — 전이 속성을 명시하십시오)`);
    }
  }

  const re = /font-size:\s*([0-9.]+)(rem|px)/g;
  let m;
  while ((m = re.exec(css)) !== null) {
    const num = parseFloat(m[1]);
    const unit = m[2];
    const remVal = unit === 'px' ? num / 16 : num;
    if (unit === 'rem' && TOKENS.has(String(num))) continue; // 토큰 값 리터럴 허용(토큰 정의부 포함)
    if (unit === 'px' && num === 16) continue;               // html 루트 기준값 허용
    const line = css.slice(0, m.index).split('\n').length;
    errors.push(`${rel}:${line} font-size: ${m[1]}${unit} (§4-2 v5.6 — --fs-* 등재 토큰만 허용)`);
  }
  // v5.13 §9-1 가변 콘텐츠 타이틀 예외: font-size clamp()의 상·하한은 --fs-* 토큰만 허용.
  // 기존 정규식이 'font-size: clamp(' 뒤를 읽지 못하던 사각을 가시화. 유동 중간값(vw/vh/%)은 허용.
  // v5.17: 선재 raw clamp 8곳 전수 토큰화 완료 → ERROR 승격(v5.6 폰트 리터럴 WARN→ERROR 선례와 동일 단계 승격).
  const clampRe = /font-size:\s*clamp\(([^)]*)\)/g;
  let cm;
  while ((cm = clampRe.exec(css)) !== null) {
    const litRe = /([0-9.]+)(rem|px)/g;
    let lm;
    while ((lm = litRe.exec(cm[1])) !== null) {
      const num = parseFloat(lm[1]);
      const unit = lm[2];
      if (unit === 'rem' && TOKENS.has(String(num))) continue; // 토큰 값 리터럴 허용(정의부 등)
      const line = css.slice(0, cm.index).split('\n').length;
      errors.push(`${rel}:${line} font-size: clamp(...${lm[1]}${unit}...) (§9-1 v5.13 — clamp endpoint는 var(--fs-*) 토큰만 허용)`);
    }
  }
}

// ── P4-3 접근성 게이트 (2026-11-01) ──
// 빌드·타입체커가 절대 못 잡는 종류만 본다.
//   ① 키보드 경로 없는 onClick: div/span 등 비시맨틱 요소에 onClick이 있고
//      role·onKeyDown·tabIndex가 전무하면 **키보드로는 실행할 수 없다**.
//      제외: `e.stopPropagation()`만 하는 전파 차단(동작이 아니다)과
//            모달 배경/오버레이(닫기 버튼·Escape가 별도 경로를 제공한다).
//   ② alt 없는 img
//   ③ 접근 가능 이름 없는 아이콘 전용 button (텍스트 없이 Icon/svg만, aria-label 없음)
(function a11yGate() {
  const NONSEMANTIC = /<(div|span|li|td|tr|p|h[1-6])\s([^>]*onClick[^>]*)>/g;
  for (const file of srcFiles(ROOT)) {
    if (!file.endsWith('.jsx')) continue;
    const rel = file.split('\\').join('/');
    const src = readFileSync(file, 'utf-8');
    for (const m of src.matchAll(NONSEMANTIC)) {
      /* 속성 구간을 **중괄호 균형**으로 다시 잡는다 — `onClick={e => e.stopPropagation()}`의
         화살표 `=>`에 들어 있는 `>`를 정규식이 태그 끝으로 오인해 속성이 잘렸다
         (게이트 신설 직후 전파 차단 6건을 오탐으로 신고해서 발견, 2026-11-01). */
      let i = m.index + 1 + m[1].length, depth = 0;
      for (; i < src.length; i++) {
        const ch = src[i];
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        else if (ch === '>' && depth === 0) break;
      }
      const attrs = src.slice(m.index + 1 + m[1].length, i);
      if (/role=|onKeyDown|onKeyUp|onKeyPress|tabIndex/.test(attrs)) continue;
      if (/stopPropagation/.test(attrs)) continue;
      if (/overlay|backdrop/.test(attrs)) continue;
      const line = src.slice(0, m.index).split('\n').length;
      errors.push(`${rel}:${line} <${m[1]}> + onClick (P4-3 — 키보드 경로 없음: <button>을 쓰거나 role+onKeyDown을 주십시오)`);
    }
    for (const m of src.matchAll(/<img\s([^>]*)>/g)) {
      if (/\balt=/.test(m[1])) continue;
      const line = src.slice(0, m.index).split('\n').length;
      errors.push(`${rel}:${line} <img> alt 누락 (P4-3)`);
    }
    /* 아이콘 전용 버튼의 접근명. **속성 구간을 중괄호 균형으로 잡는다** — 구 구현은
       `<button\s([^>]*)>`로 잘라서 `onClick={() => x}`의 화살표 `>`를 태그 끝으로
       오인했다. 그러면 `aria-label`이 속성 밖으로 밀려나 무시되고, 남은 쓰레기(`}>`)가
       본문으로 들어가 "텍스트 있음"이 되어 **진짜 위반을 전부 통과시켰다**
       (2026-11-01 역검증으로 발견 — 위의 onClick 검사에만 적용돼 있던 교정이다). */
    for (const m of src.matchAll(/<button(\s)/g)) {
      let i = m.index + 7, depth = 0;
      for (; i < src.length; i++) {
        const ch = src[i];
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        else if (ch === '>' && depth === 0) break;
      }
      const attrs = src.slice(m.index + 7, i);
      const close = src.indexOf('</button>', i);
      if (close === -1) continue;
      const inner = src.slice(i + 1, close);
      if (/aria-label|aria-labelledby|title=/.test(attrs)) continue;
      /* `<Icon label="…">`는 role="img" + aria-label을 내보내므로 버튼의 접근명이 된다. */
      if (/<Icon[^>]*\slabel=/.test(inner)) continue;
      /* JSX 표현식에서 오는 라벨도 **텍스트로 인정한다**. 구 구현은 `{...}`를 통째로
         지운 뒤 "텍스트 없음"을 판정해서 `{t('…')}`·`{label}`·`{r}`처럼 **보이는 글자를
         담은 표현식**을 가진 버튼을 오탐했고, 그 오탐은 저자에게 불필요한 `aria-label`을
         덧붙이게 만든다(보이는 텍스트가 이미 접근명이므로 중복이다).
         판정: 표현식은 기본적으로 텍스트로 본다. **요소를 렌더하는 것**(`<` 포함)과
         **아이콘 전용 변수**(이름에 icon)만 텍스트에서 제외한다 — 느슨한 쪽으로 틀리면
         오탐이 되고, 오탐은 규범을 불신하게 만들어 게이트 자체를 무력화한다. */
      const text = inner
        .replace(/<[^>]*>/g, '')
        .replace(/\{([^}]*)\}/g, (_, e) => (/<|icon/i.test(e) ? '' : 'LABEL'))
        .trim();
      if (text.length > 0) continue;
      if (!/<Icon|<svg|className="[^"]*icon/i.test(inner)) continue;
      const line = src.slice(0, m.index).split('\n').length;
      errors.push(`${rel}:${line} 아이콘 전용 <button>에 접근 가능 이름 없음 (P4-3 — aria-label 또는 <Icon label>을 주십시오)`);
    }
  }
})();

// ── i18n 게이트: JSX/JS 한국어 하드코딩 검출 ──
const I18N_EXCLUDE = [
  'src/pages/AdminDashboard.jsx',          // 내부 어드민 — ko 단일 운영 결정(2026-08-04)
  'src/components/admin/',                 // 상동
  'src/components/daily/DailyCalendar.jsx',// 로케일 삼항 내장(3개 언어 완비) 레거시 패턴
  'src/components/daily/categoryStyles.js',// 데이터 카테고리 매칭 키워드(비 UI)
  'src/contexts/LanguageContext.jsx',      // 언어 셀렉터 네이티브 라벨
  'src/data/seoMeta.mjs',                  // SSR 메타 SSOT — i18n SSR 계획 Phase A 소관
  'src/data/worklogModel.mjs',             // 작업 일지 — 어드민 전용 API·CLI 메시지(ko 단일 운영, 2026-08-04 결정 승계)
  'src/data/worklogStore.mjs',             // 상동
];

function* srcFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* srcFiles(p);
    else if (/\.(jsx|js|mjs)$/.test(p)) yield p;
  }
}

for (const file of srcFiles(ROOT)) {
  const rel = file.split('\\').join('/');
  if (I18N_EXCLUDE.some(x => rel === x || rel.startsWith(x))) continue;
  const src = readFileSync(file, 'utf-8').replace(/\r\n/g, '\n'); // CRLF 정규화 — `.`가 \r를 못 매칭해 주석 스트립이 실패하던 Windows 로컬 오탐 방지
  // 블록 주석은 줄 수를 보존하며 공백화 → 라인 인덱스 정렬 유지
  let noBlock = src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  /* ── `ko:` 사전 블록 마스킹 (P3-5, 2026-11-01) ──
     페이지 내 3로케일 사전 패턴(`const TRANSLATIONS = { ko: {...}, en: {...}, ja: {...} }`)에서
     `ko:` 블록의 한국어는 **정의상 올바르다**. 종전에는 이걸 구분할 수 없어 파일 전체를
     `I18N_EXCLUDE`에 넣었는데, 그 제외가 **진짜 누출 10건을 숨겼다** — 모의 결제 모달의
     한국어가 영문·일문 사용자에게 그대로 렌더되고 있었다.
     이제 `ko:` 블록만 공백화하고 **파일의 나머지는 계속 검사**한다(줄 수 보존). */
  noBlock = noBlock.replace(/(\bko:\s*\{)/g, (m, open, idx, whole) => {
    let d = 0, i = idx + open.length - 1;
    for (; i < whole.length; i++) {
      if (whole[i] === '{') d++;
      else if (whole[i] === '}') { d--; if (!d) break; }
    }
    return m; // 위치만 찾고 실제 치환은 아래에서 일괄 처리
  });
  {
    const ranges = [];
    for (const m of noBlock.matchAll(/\bko:\s*\{/g)) {
      let d = 0, i = noBlock.indexOf('{', m.index);
      const start = i;
      for (; i < noBlock.length; i++) {
        if (noBlock[i] === '{') d++;
        else if (noBlock[i] === '}') { d--; if (!d) break; }
      }
      ranges.push([start, i]);
    }
    for (const [a, b] of ranges.reverse()) {
      noBlock = noBlock.slice(0, a) + noBlock.slice(a, b).replace(/[^\n]/g, ' ') + noBlock.slice(b);
    }
  }
  const rawLines = src.split('\n');
  noBlock.split('\n').forEach((l, i) => {
    const code = l.replace(/(^|[^:])\/\/.*$/, '$1'); // 라인 주석 제거(https:// 보호)
    if (!/[가-힣]/.test(code)) return;
    if (rawLines[i].includes('i18n-ok') || code.includes('console.')) return;
    errors.push(`${rel}:${i + 1} 한국어 하드코딩 — 언어팩(t()) 사용 또는 'i18n-ok' 마커(사유 필수)`);
  });
}

// ── 발행 규정: 공개 아티클에 Revision History 금지 (publishing_guide §5) ──
// 내부 문서(docs/)는 Revision History 의무지만, 공개 발행 아티클에는 넣지 않는다
// (AI 작성 노출·버전 노이즈 방지). docs를 그대로 복붙하면 여기서 걸린다.
// 대상: Builder's Log + Planner's View — 발행 디렉터리가 늘면 여기에 추가한다.
(function publishedArticleRevisionGate() {
  const DIRS = ['public/content/logs', 'public/content/planners-view'];
  const re = /(^|\n)#{1,6}[^\n]*Revision History/i;
  for (const dir of DIRS) {
    let files = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.md')); } catch { continue; }
    for (const f of files) {
      if (re.test(readFileSync(join(dir, f), 'utf-8'))) {
        errors.push(`${dir}/${f}: 발행 아티클에 'Revision History' 섹션 금지 (내부 문서에만 유지 — publishing_guide §5)`);
      }
    }
  }
})();

// ── 하이라이트 문법 게이트: `==문장==` 이 실제로 <mark> 로 렌더되는지 보장 ──
// remarkHighlight 는 **하나의 텍스트 노드 안에서만** 매칭한다. 하이라이트 안에 인라인
// 마크업(*강조*·`코드`·[링크] 등)이 들어가면 노드가 쪼개져 조용히 렌더되지 않는다.
// 실제로 3편 영문에서 `*why*` 때문에 하이라이트 하나가 사라진 적이 있다(2026-10-04).
// 눈으로는 알 수 없으므로 빌드에서 막는다.
//
// 코드 블록·인라인 코드는 제외한다 — 플러그인도 건드리지 않는 영역이고, JS 의 `===`
// 같은 코드가 오탐을 낸다(Builder's Log 실측).
(function highlightSyntaxGate() {
  const DIRS = ['public/content/planners-view', 'public/content/logs'];
  const stripCode = (md) =>
    md.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');

  for (const dir of DIRS) {
    let files = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.md')); } catch { continue; }
    for (const f of files) {
      const md = stripCode(readFileSync(join(dir, f), 'utf-8'));
      const pairs = md.match(/==/g) || [];
      if (pairs.length % 2 !== 0) {
        errors.push(`${dir}/${f}: '==' 개수가 홀수 — 하이라이트가 닫히지 않았다`);
      }
      const re = /==([^=\n]+)==/g;
      let m;
      while ((m = re.exec(md)) !== null) {
        if (/[*`\[\]_]/.test(m[1])) {
          errors.push(`${dir}/${f}: 하이라이트 안에 인라인 마크업 — 렌더되지 않는다: "${m[1].slice(0, 40)}…"`);
        }
      }
    }
  }
})();

// ── 이모지 게이트: 발행 아티클 전 섹션에 이모지 금지 ──
// 정본: Planner's View [content_guide §2-6] · Builder's Log [publishing_guide §6]
//
// 두 섹션의 사유는 다르지만 결론이 같다. 뷰는 1인칭 에세이라 이모지가 문장의 어조를
// 대신해 논지를 약화시키고, 로그는 제작 기록이라 이모지가 **정보를 주지 않는 장식**으로
// 소제목마다 반복됐다(2026-11-01 전수 정리 378건 — 제목 선두 글리프·`💡` 콜아웃·
// 표의 `✅/❌/🟡` 상태 표식). 의미를 지녔던 것은 텍스트로 승계했다.
//
// 처음에는 뷰에만 적용하고 로그를 "성격이 다르다"는 이유로 제외했는데, 그 예외가
// 곧 철회됐다 — 같은 사이트의 두 발행 섹션에 서로 다른 활자 규범을 두면 독자에게는
// 일관성 없음으로만 읽힌다. **발행물에는 예외를 두지 않는다.**
//
// 적용 범위:
//   · 대상 — 두 섹션의 본문 + 메타/시리즈 정본의 독자 노출 텍스트(커밋 메시지 포함)
//   · 제외 — 내부 문서(docs/). 이 가이드 자체가 `📝`·`🔒`를 쓴다. 규범은
//            **독자에게 발행되는 텍스트**에만 적용된다
//   · 제외 — 본문의 `→`(U+2192). 이모지가 아니라 타이포그래피다(`배움 → 실행 → 복기`,
//            `4→3`). 아래 정규식이 화살표 블록을 포함하지 않는 이유다
(function articleEmojiGate() {
  // 범위를 넓게 잡으면 전각 기호·화살표까지 걸려 오탐이 난다. 실제 이모지 블록만 본다.
  const EMOJI = /[\u{1F300}-\u{1FAFF}\u{1F000}-\u{1F2FF}\u{2600}-\u{27BF}\u{FE0F}\u{1F1E6}-\u{1F1FF}]/u;
  const DIRS = [
    ['public/content/planners-view', 'content_guide §2-6'],
    ['public/content/logs', 'publishing_guide §6'],
  ];

  for (const [dir, ref] of DIRS) {
    let files = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.md')); } catch { files = []; }
    for (const f of files) {
      const md = readFileSync(join(dir, f), 'utf-8');
      md.split('\n').forEach((line, i) => {
        const m = line.match(EMOJI);
        if (m) {
          errors.push(`${dir}/${f}:${i + 1}: 발행 아티클에 이모지 금지 — "${m[0]}" (${ref})`);
        }
      });
    }
  }

  // 메타·시리즈 정본의 독자 노출 문안도 같은 규범을 받는다
  const JSONS = [
    ['src/data/plannersViewMeta.json', ['title', 'subtitle', 'description', 'pullQuote'], 'content_guide §2-6'],
    ['src/data/plannersViewSeries.json', ['title', 'description'], 'content_guide §2-6'],
    ['src/data/buildersLogMeta.json', ['title', 'subtitle', 'description'], 'publishing_guide §6'],
  ];
  for (const [path, fields, ref] of JSONS) {
    let rows;
    try { rows = JSON.parse(readFileSync(path, 'utf-8')); } catch { continue; }
    for (const row of rows) {
      for (const field of fields) {
        const val = row[field];
        if (!val || typeof val !== 'object') continue;
        for (const [loc, text] of Object.entries(val)) {
          if (typeof text === 'string' && EMOJI.test(text)) {
            errors.push(`${path}: ${row.id || row.slug} ${field}.${loc} 에 이모지 금지 (${ref})`);
          }
        }
      }
      for (const tag of row.tags || []) {
        if (typeof tag === 'string' && EMOJI.test(tag)) {
          errors.push(`${path}: ${row.id || row.slug} tags 에 이모지 금지 (${ref})`);
        }
      }
      /* Key Shipments 패널에 그대로 렌더되는 커밋 메시지도 독자 노출 텍스트다 */
      for (const c of row.commits || []) {
        for (const [loc, text] of Object.entries(c.msg && typeof c.msg === 'object' ? c.msg : {})) {
          if (typeof text === 'string' && EMOJI.test(text)) {
            errors.push(`${path}: ${row.id || row.slug} commits[${c.hash}].msg.${loc} 에 이모지 금지 (${ref})`);
          }
        }
      }
    }
  }
})();

// ── 내부 문서 게이트: docs/ 이모지 금지 + Revision History 열 규격 ──
// 정본: [publishing_guide §6] · [content_guide §2-6] — 2026-11-03에 'docs는 허용'
// 예외를 철회했다. 어드민 「서비스 문서」가 docs를 그대로 렌더하므로 독자가 보는
// 텍스트가 두 규범으로 갈려 있었다(70편 1,315건 전수 제거).
//
// 위 articleEmojiGate와 **정규식이 다르다.** 발행물은 넓게 금지하지만 내부 문서는
// 단색 조판 기호(`★ ❖ ✦ ✓ ✗ ☐ ☑`, U+2600~27BF)를 명세표에서 판정 기호로 쓴다 —
// 이쪽은 **컬러 이모지만** 본다: Emoji_Presentation 기본값이 이모지인 글자,
// 변이선택자(U+FE0F)로 이모지 표현을 요구한 글자, 그림문자 블록, 국기(지역 지시자).
// 화살표(`→ ← ↔ ▶ ◀`)·원문자(`①②③`)는 §6대로 타이포그래피이므로 대상이 아니다.
(function docsEmojiGate() {
  const EMOJI = /\p{Extended_Pictographic}️|\p{Emoji_Presentation}|[\u{1F300}-\u{1FAFF}]|[\u{1F1E6}-\u{1F1FF}]/u;

  function* docsFiles(dir) {
    let names = [];
    try { names = readdirSync(dir); } catch { return; }
    for (const name of names) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) yield* docsFiles(p);
      else if (p.endsWith('.md')) yield p;
    }
  }

  for (const f of docsFiles('docs')) {
    readFileSync(f, 'utf-8').split('\n').forEach((line, i) => {
      const m = line.match(EMOJI);
      if (m) {
        errors.push(`${f}:${i + 1}: 내부 문서에 이모지 금지 — "${m[0]}" (publishing_guide §6 — 의미를 지닌 글리프는 텍스트로 승계)`);
      }
      /* Revision History 는 4열(Version·Date·Description·Impact Area)이다.
         Author 열은 2026-11-03에 폐지했다 — 전 행이 'AI Agent'/'Designer'로
         사실상 단일값이어서 가로 폭만 먹고 아무것도 구분하지 못했다. */
      if (/^\|\s*Version\s*\|/.test(line) && /\|\s*Author\s*\|/.test(line)) {
        errors.push(`${f}:${i + 1}: Revision History 에 'Author' 열 금지 — Version·Date·Description·Impact Area 4열 (INDEX.md §4)`);
      }
    });
  }
})();

// ── 번역본 문자 게이트: 로케일 파일에 다른 문자 체계가 섞이는 것을 막는다 ──
// 두 가지 실제 사고에서 나왔다(2026-11-03):
//   · 3편 일문 초고에 비일본어 토큰(키릴)이 한 개 섞여 들어갔다. 눈으로는 못 잡는다.
//   · 5편·3편 영문이 출처 소제목을 `## 출처` 그대로 두어, 영문 독자에게 한글이 노출됐다.
// 대상은 Planner's View 로케일 파일(_en/_ja)로 한정한다 — Builder's Log 는
// 한국어 고유명사·코드가 섞이는 성격이라 같은 규칙을 걸면 오탐이 난다.
// ── 구분선 폭 게이트: 구분선을 읽기 폭에 가두지 않는다 ──
// 정본: [design_system §3-6]. 구분선은 **구조 경계**이고 `--measure`는 **읽기 폭**이다.
// 한 규칙에 둘을 얹으면 선이 본문 폭을 물려받아, 컨테이너 콘텐츠 폭(1136px)에서
// 276px 모자란 채 끊긴 것처럼 보인다 — 특히 위 형제가 컨테이너를 꽉 쓸 때 단차가 드러난다.
// 2026-11-03 오너가 홈 Journey 하단에서 발견("상단 라인이 끊어진 것 같은데").
// 전역 실측은 컨테이너 폭 22건 : 읽기 폭 2건이었다 — 지배 패턴에서의 이탈이다.
//
// 폭을 **가운데로** 묶은 경우는 통과시킨다(`margin: ... auto`) — 선과 내용이 동심이라
// 끊겨 보이지 않는다(ReLearn `.rl-account-footer`는 480px 중앙 띠로 정당하다).
(function dividerMeasureGate() {
  for (const f of cssFiles(ROOT)) {
    const src = readFileSync(f, 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = m[1].trim();
      const body = m[2];
      if (sel.startsWith('@') || sel.includes('::')) continue;
      if (!/border-(?:top|bottom):\s*[\d.]+px\s+(?:solid|dashed)/.test(body)) continue;
      if (!/max-width:\s*var\(--measure\)/.test(body)) continue;
      if (/margin:[^;]*\bauto\b|margin-(?:left|right):\s*auto/.test(body)) continue;  // 중앙 띠는 정당
      const line = src.slice(0, m.index).split('\n').length;
      errors.push(`${f}:${line} 구분선이 읽기 폭에 갇혔다 — ${sel.split('\n').pop().trim()} (§3-6 — border는 컨테이너 폭, --measure는 본문 요소에)`);
    }
  }
})();

// ── 천문 데이터 게이트: 수치를 공식으로 만들지 않는다 ──
// 정본: [main_page_revision_plan.md §3]. 2026-11-04까지 별자리 RA/DEC/거리/등급이
// 배열 순번 `ci`로 생성됐고(`350 + ci * 85` 등), 바이어 문자도 `GREEK[starIndex % 12]`로
// 붙어 Aries는 α가 가장 어두운 41 Ari에 달렸다. "Sincerity, Prioritized."를 내건 지면에서
// 그럴듯한 가짜 수치는 브랜드 주장과 직접 부딪힌다. 공식 복귀를 차단한다.
(function astronomyDataGate() {
  const f = 'src/components/hero/StarField.jsx';
  let raw;
  try { raw = readFileSync(f, 'utf-8'); } catch { return; }
  /* 주석을 걷어낸 뒤 본다 — 교정 경위를 적은 주석에 금지 패턴이 인용돼 있어
     그대로 보면 설명문이 위반으로 잡힌다(2026-11-04 자가 발각). 줄 수는 보존한다. */
  const src = raw
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + ' '.repeat(m.length - p1.length));

  // ① 순번으로 그리스 문자를 배정하지 않는다
  if (/GREEK[_A-Z]*\s*\[\s*\w*[Ii]ndex/.test(src) || /const GREEK_DESIGNATIONS/.test(src)) {
    errors.push(`${f}: 바이어 문자를 배열 순번으로 배정 금지 — 별 순서는 밝기 순이 아니다. ZODIACS의 \`bayers\`에서 읽으십시오(§3-2)`);
  }

  // ② 순번 산술로 천문 수치를 만들지 않는다
  for (const m of src.matchAll(/\b(ra|dec|dist|distLy|mag|appMag|raHours|decDegs)\w*\s*=\s*[^;\n]*\bci\b[^;\n]*[-+*/][^;\n]*/gi)) {
    const line = src.slice(0, m.index).split('\n').length;
    errors.push(`${f}:${line} 천문 수치를 순번 산술로 생성 금지 — "${m[0].trim().slice(0, 48)}" (§3-1)`);
  }

  // ③ bayers 배열은 stars와 길이가 같아야 한다
  const entries = [...src.matchAll(/name: '([A-Za-z]+)',[\s\S]{0,400}?stars: (\[[^\n]*\]),\n\s*bayers: (\[[^\n]*\]),/g)];
  for (const e of entries) {
    const nStars = (e[2].match(/\[-?\d/g) || []).length;
    const nBayer = e[3].split(',').length;
    if (nStars !== nBayer) {
      errors.push(`${f}: ${e[1]} — stars ${nStars}개 vs bayers ${nBayer}개로 길이 불일치(§3-2)`);
    }
  }
})();

(function translationScriptGate() {
  const DIR = 'public/content/planners-view';
  const CYRILLIC = /[\u0400-\u04FF]/;        // 어느 로케일에도 들어갈 이유가 없다
  const HANGUL = /[\uAC00-\uD7A3]/;          // 영문 파일에는 들어갈 이유가 없다

  let files = [];
  try { files = readdirSync(DIR).filter((f) => /_(en|ja)\.md$/.test(f)); } catch { files = []; }

  for (const f of files) {
    const isEn = f.endsWith('_en.md');
    readFileSync(join(DIR, f), 'utf-8').split('\n').forEach((line, i) => {
      const cyr = line.match(CYRILLIC);
      if (cyr) {
        errors.push(`${DIR}/${f}:${i + 1}: 번역본에 키릴 문자 혼입 — "${cyr[0]}" (초고 생성 오류)`);
      }
      if (isEn) {
        const han = line.match(HANGUL);
        if (han) {
          errors.push(`${DIR}/${f}:${i + 1}: 영문 파일에 한글 — "${han[0]}" (소제목 로케일화 누락 등, content_guide §6)`);
        }
      }
    });
  }
})();

// ── 번역본 한글 게이트(FAIL): en·ja 독자에게 한글이 보이지 않게 한다 ──
// 대상: Planner's View·Builder's Log 의 _en/_ja 본문 전 줄, 그리고 두 메타 JSON 의
// title·subtitle·description·tags·commits[].msg 가운데 en·ja 독자에게 보이는 값
// (로케일 객체면 en·ja 키, 문자열이면 모든 로케일에 그대로 보이므로 그 문자열).
// 예외는 **인라인 코드 스팬(백틱) 안의 한글 하나뿐**이다 — 지면 ko 카피를 지목하거나 원발언을
// 인용할 때 쓰는 표기다(content_guide §6, 2026-12-08). 괄호·따옴표·펜스 코드 블록은 예외가 아니다.
// 2026-12-08 까지 ja 잔여 한글·국문 태그·커밋 메시지 36건을 정리하고 0건을 확인한 뒤 WARN 없이 바로 FAIL 로 켰다.
(function translationHangulGate() {
  const HANGUL = /[\uAC00-\uD7A3\u3131-\u318E]/;
  const stripInlineCode = (line) => line.replace(/(`+)(?:(?!\1)[\s\S])*?\1/g, (m) => ' '.repeat(m.length));
  for (const dir of ['public/content/planners-view', 'public/content/logs']) {
    let files = [];
    try { files = readdirSync(dir).filter((f) => /_(en|ja)\.md$/.test(f)); } catch { files = []; }
    for (const f of files) {
      readFileSync(join(dir, f), 'utf-8').split('\n').forEach((line, i) => {
        const hit = stripInlineCode(line).match(/.{0,10}[\uAC00-\uD7A3\u3131-\u318E].{0,10}/);
        if (hit) errors.push(`${dir}/${f}:${i + 1}: 번역본에 한글 — "${hit[0].trim()}" (원어를 남길 거면 백틱 안에, content_guide §6)`);
      });
    }
  }
  const visible = (v) => (typeof v === 'string' ? [['*', v]] : v && typeof v === 'object' ? ['en', 'ja'].filter((k) => k in v).map((k) => [k, v[k]]) : []);
  for (const file of ['src/data/buildersLogMeta.json', 'src/data/plannersViewMeta.json']) {
    let meta;
    try { meta = JSON.parse(readFileSync(file, 'utf-8')); } catch { continue; }
    for (const a of meta) {
      const check = (name, v) => visible(v).forEach(([k, s]) => {
        if (HANGUL.test(String(s))) errors.push(`${file}: ${a.slug} ${name}${k === '*' ? '(전 로케일 공용 문자열)' : '.' + k} 에 한글 — "${String(s).slice(0, 24)}"`);
      });
      ['title', 'subtitle', 'description'].forEach((fl) => check(fl, a[fl]));
      (a.tags || []).forEach((t, i) => check(`tags[${i}]`, t));
      (a.commits || []).forEach((c, i) => check(`commits[${i}].msg`, c.msg));
    }
  }
})();

// ── 분량·어투 게이트: 발행 아티클 (publishing_guide §7 · §8) ──
// 둘 다 **결함이 아니라 판정**이므로 warn으로만 보고하고 빌드를 막지 않는다.
//
// 두 지표를 한 함수에 둔 이유는 실측에서 **같은 원인을 가리켰기** 때문이다.
// 14편 중 한다체 2편(ch.04·07)이 분량 상한을 넘은 2편과 정확히 일치했고, 둘 다
// 내부 설계 문서를 발행 경로로 그대로 옮긴 편이었다. 분량과 어투는 함께 넘어온다.
//
// **소급 적용하지 않는다** — 규범 시행일 이전 발행분은 당시 기준으로 쓰인 기록이므로
// 지금 기준으로 경고하지 않는다. 날짜는 메타의 date를 쓴다.
(function articleLengthAndToneGate() {
  const NORM_DATE = '2026-11-04';   // publishing_guide v1.5 시행일
  const MIN = 2500;                 // §7 하한
  const SPLIT = 5000;               // §7 분할 검토선

  let meta;
  try { meta = JSON.parse(readFileSync('src/data/buildersLogMeta.json', 'utf-8')); } catch { return; }

  /* 본문만 센다 — 제목 줄·코드 블록·표·인용은 분량과 어투 판정에서 제외한다.
     §8이 "표·코드 블록은 어투 예외"로 둔 것과 같은 범위다. */
  const bodyOf = (md) => md
    .replace(/^#.*$/gm, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^\|.*$/gm, '')
    .replace(/^>.*$/gm, '');

  for (const a of meta) {
    if (!a.date || a.date < NORM_DATE) continue;
    let md;
    try { md = readFileSync(join('public/content/logs', `${a.slug}.md`), 'utf-8'); } catch { continue; }
    const body = bodyOf(md);

    const chars = [...body.replace(/\s/g, '')].length;
    if (chars < MIN) {
      warns.push(`ch.${a.chapterNo} ${a.slug}: 본문 ${chars}자 — 하한 ${MIN}자 미달 (publishing_guide §7)`);
    } else if (chars > SPLIT) {
      warns.push(`ch.${a.chapterNo} ${a.slug}: 본문 ${chars}자 — 분할 검토선 ${SPLIT}자 초과. 한 편에 논지가 둘 이상인지 보십시오 (§7)`);
    }

    const polite = (body.match(/(습니다|입니다)[.!?]/g) || []).length;
    const plain = (body.match(/(?:었다|했다|이다|한다|된다|있다|없다)\.(?=\s|$)/g) || []).length;
    if (plain > polite) {
      warns.push(`ch.${a.chapterNo} ${a.slug}: 한다체 ${plain} > 합니다체 ${polite} — 발행 본문은 합니다체입니다. docs를 그대로 옮긴 원고인지 보십시오 (§8)`);
    }
  }
})();

if (warns.length) {
  console.warn(`[design-check] WARN ${warns.length}건 (비차단 — §9-7 스케일 확장 백로그):`);
  for (const w of warns) console.warn('  -', w);
}
if (errors.length) {
  console.error(`[design-check] ERROR ${errors.length}건 — 규범 위반(§4-2 타이포 / §3-3 폭 / i18n 언어팩).`);
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}
console.log(`[design-check] PASS — 토큰 규범 준수 (warn ${warns.length}건)`);
