---
status: active
domain: Core
last_updated: 2026-12-23
version: v1.19
target_files:
  - src/data/seoMeta.mjs
  - server.mjs
  - src/hooks/useSEO.js
  - index.html
  - ci/prerender-fallback.mjs
---

# SEO 메타·페이지 타이틀 표준 (SEO Meta Standard)

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v1.0 | 2026-07-14 | 페이지 타이틀·메타 현황 감사 + 카테고리 일관 표준(SEO 최적화 병행) 및 적용 계획 최초 정의 | server.mjs, src/hooks/useSEO.js |
| v1.1 | 2026-07-14 | 결정(A유지·B아포스트로피·C단일폴백·D공유모듈) 반영 및 구현 완료 — SSOT `src/data/seoMeta.mjs` 신설, server.mjs·useSEO·전 페이지 정합, Sylphio useSEO 편입, canonical/keywords 방출·중복 태그 제거 | src/data/seoMeta.mjs |
| v1.2 | 2026-07-14 | 후속 완료 — 다국어 hreflang·og:locale SSR 방출 추가. 카테고리 전용 OG 이미지는 디자인 에셋 의존 백로그로 유지(단일 폴백). | src/data/seoMeta.mjs, server.mjs |
| v1.3 | 2026-07-14 | 별도 에셋 부재로 디자인 시스템 팔레트 기반 공통 대표 OG(1200×630) 생성·적용(레거시 PriSignal 교체) | public/og-image.png, public/daily-og.png |
| v1.4 | 2026-07-14 | 대표 OG를 메인 히어로 Star Prism Identity(글래스 프리즘·골드 액센트·오빗) 디자인 기반으로 리디자인 | public/og-image.png, public/daily-og.png |
| v1.5 | 2026-07-21 | 카테고리별 OG 3종(ReLearn·Builder's Log·Sylphio) 생성·PAGE_META 매핑, 제너레이터 ci/ 등재(재현성) | ci/gen_og_images.py, seoMeta.mjs |
| v1.8 | 2026-09-22 | **§10 개정 — canonical 예외 철회** — Planner's View가 루트=목록 IA로 전환(publishing_guide v2.0)되면서 루트→퍼머링크 canonical 오버라이드와 사이트맵 루트 제외 규칙이 불필요해졌다. 자기참조 canonical로 단순화하고 루트를 사이트맵에 복귀. 아티클 신호(`og:type=article`·발행일·JSON-LD)는 그대로 유효 | §5, §10, server.mjs |
| v1.7 | 2026-08-31 | **§10 신설 — 뷰 중심 섹션의 canonical·구조화 데이터** — Planner's View(루트=최신 글) 도입에 따라 canonical 오버라이드·사이트맵 등재 정책·`og:type=article`·`article:published_time`·Article JSON-LD(레포 최초) 규정. 정적 `og:type` 미제거로 아티클 경로에서 태그가 2개 방출되던 결함 수정 기록 | §5, §10, server.mjs, seoMeta.mjs |
| v1.9 | 2026-12-05 | **§11 신설 — 색인 제외(noindex) 지면.** ReLearn 개편 3단계로 `/relearn`(소개 랜딩, canonical 정본)과 `/relearn/today`(앱, noindex)가 분리됐다. `PAGE_META.noindex` → SSR은 hreflang 대신 `robots` 태그, `useSEO`는 `noindex` 옵션(언마운트 시 제거), 사이트맵·prerender 폴백 링크에서 제외. §5 라우트 표에 `/relearn/today` 추가, `/relearn` 타이틀 현행화 | §5, §11, seoMeta.mjs, server.mjs, useSEO.js, prerender-fallback.mjs |
| v1.10 | 2026-12-06 | **섹션 OG 2종 골드판 `-v2` 교체 + Builder's Log 글 상세 og:image 정정** — '색 = 종류' 개편(design_system §1-3-1)으로 Planner's View·Builder's Log OG 강조색을 골드로 재생성하고 파일명을 `og-plannersview-v2.png`·`og-builderslog-v2.png`로 바꿨다(정적 이미지는 Hosting CDN max-age=86400이라 같은 이름이면 옛 이미지가 남는다 — 새 이름이 새 캐시 키). 옛 파일은 이미 공유된 링크를 위해 남긴다. Builder's Log 글 상세는 og:image가 빠져 사이트 기본 `og-image.png`로 나가고 있었다(JSON-LD image는 섹션 OG) — 서버 override·클라이언트 useSEO 둘 다 섹션 OG로. Waymark 설명의 "곧 찾아갑니다" 삭제 | src/data/seoMeta.mjs, server.mjs, src/pages/BuildersLogDetail.jsx, public/og-*-v2.png, ci/og-recolor-gold.mjs |
| v1.13 | 2026-12-17 | **다이어리 주소 이전(WL:hBOB7D93kV4rYUY1Unv1)** — 소개 `/thinkers-diary`, 앱 `/thinkers-diary/today`(noindex), 날짜 `/thinkers-diary/daily/:date`. 옛 `/relearn…`·`/daily…`·`/pacenote…`는 서버 301(접두어만 바꾸고 쿼리 원문 유지). `PAGE_META` 키·사이트맵·§11 표 갱신, `matchStaticPath`는 낱말 경계(같거나 `/`로 이어질 때)로 판정 | §5, §11 |
| v1.19 | 2026-12-23 | **§9 OG 변형 목록 현행화(WL:OjHT84EFKNwbV4dwFO1S, 문서 감사 상 12번)** — 「3종(ReLearn 시안·Builder's Log 인디고·Sylphio)」 → 제너레이터 현재 변형(diary·builders v2·planners v2·sylphio, 옛 relearn·v1 판은 공유 링크용으로 남김). §5 다이어리 줄은 v1.18 에서 이미 맞췄다(감사 지적 158-160 해소) | §9 |
| v1.18 | 2026-12-23 | **§5 라우트 현행화 표의 다이어리 3줄 정정(WL:VelFR1rAA99XhHxlafSX, 12-18 작성분을 v1.14~v1.17 위로 옮김)** — 이름이 ReLearn → Thinker's Diary(`DIARY_NAME`)로, og 가 `og-relearn.png` → `og-diary.png` 로 바뀐 것이 표에 남아 있지 않았다. 라이브 SSR 메타(2026-12-18 GET, ko·en·ja 세 언어 같은 값 — 다이어리 메타는 언어별 값이 없다)와 맞췄다. 날짜 아카이브는 대표글이 있으면 `{대표글 제목} — Daily Digest`, og 는 대표글 이미지·없으면 기본 `og-image.png`(override 는 정적 항목의 og 를 물려받지 않는다). 다른 지면 줄은 그대로 | §5 |
| v1.17 | 2026-12-23 | **사이트맵 `/sylphio/guide` → `/guide/api-key`(WL:1v2tckGoD94vf9kQAzwt)** — `/sylphio/guide`는 화면이 `/guide/api-key?for=sylphio`로 넘기는 주소라 사이트맵에는 정본을 싣는다 | src/data/sitemap.mjs |
| v1.16 | 2026-12-23 | **§12 신설 — 없는 주소는 404(WL:N0ekVpXf23gkJTR3G2lc)** — SPA 폴백이 어떤 주소든 200·홈 메타를 줘서 크롤러가 없는 주소를 별개 문서로 쌓았다. `src/data/knownRoute.mjs`의 목록(App.jsx 라우트와 시험으로 대조)에 없으면 같은 HTML을 404 + `noindex`로 낸다. 화면 라우트가 없던 `/connect`(사이트맵에 있었음)·`/waymark/guide`(PAGE_META만 있음)도 404가 되어 사이트맵에서 `/connect`를, PAGE_META에서 `/waymark/guide`를 뺐다 | §12, server.mjs, src/data/knownRoute.mjs, ci/knownRoute.test.mjs |
| v1.15 | 2026-12-23 | **글 전용 사이트맵 `/sitemap-posts.xml`(WL:YkKRGrwUTnotxFnuStye)** — 글 상세(PV·BL)만 싣는다. Search Console 에서 글의 색인 수를 따로 보기 위해서다. `/sitemap.xml`은 이미 제출된 주소라 지면과 글을 그대로 싣고(같은 주소가 두 사이트맵에 있어도 된다), `robots.txt`에 두 사이트맵을 모두 적는다. 새 사이트맵의 Search Console 제출은 오너 몫 | §10, server.mjs, src/data/sitemap.mjs, public/robots.txt |
| v1.14 | 2026-12-23 | **다이어리 날짜별 페이지 색인 제외(WL:K5KxHnCD1YJOVJORGXTN, 오너 "제안대로 진행")** — 2026-12-22 사이트맵 275개 중 234개가 `/thinkers-diary/daily/:date`였고 글(BL·PV 34개)이 그 속에 묻혔다. 날짜별 페이지를 사이트맵에서 빼고 SSR·CSR 모두 `noindex, follow`. 사이트맵 생성은 `src/data/sitemap.mjs` 순수 함수로 옮겼다(Firestore·GCS 조회 없음). §5 표·§11 갱신 | §5, §11, server.mjs, src/data/sitemap.mjs, DailyView.jsx |
| v1.12 | 2026-12-08 | **§3 컷 기제 정정 — 기계적 150자 컷이 아니라 문장 경계 컷** — v1.11 이 "서버가 150자에서 자른다"로 적고 있었으나 `a8f43af` 이후 `cutDescription(max=150, min=80)` 이 150자 안의 마지막 문장 경계에서 끊고, 없으면 80자 이상 어절에서 `…` 를 붙인다. 그래서 방출값이 80~150자로 흩어지고 **저장값만 세면 "저장 481자·방출 98자" 같은 건을 놓친다.** 기준을 방출값으로 못박고 실제 함수로 계산하도록 했다 — 2026-12-07 에 단순 컷으로 가정해 센 대상이 41건이었고 실제는 72건이었다. [content_guide v2.3](../planners-view/content_guide.md) §4-2 와 동시 개정 | seoMeta.mjs, content_guide |
| v1.11 | 2026-12-07 | **§3·§4.2 description·title 길이 현행화** (오너 승인) — ① `description` 120~155자는 **상한이 서버 컷(150자)보다 길어** 발행 섹션에서 지켜질 수 없었다. 실측에서 Planner's View 메타 33건 중 **31건이 잘리고** en 은 318~569자였다. **140~150자 + 150자 안에서 문장 종료**로 바꾸고 정적 라우트도 같은 수를 쓰게 했다, ② §3 의 타이틀 상한이 접미어를 `| PriSincera`(13자)로만 가정해, 접미어가 30자인 글 상세에서 **en 제목 10/11편이 상한 밖**이었다 — 접미어를 합산해서 센다고 명시. 기존 발행분은 §8 순위 변동 위험 때문에 소급 수정하지 않는다. [content_guide §4-2](../planners-view/content_guide.md) v2.2 와 동시 개정 | §3, §4.2 |
| v1.6 | 2026-07-22 | **리런 통합 라우트 정합** — §1.3·§5 표의 `/daily`·`/pacenote`는 감사·이행 당시 기록임을 명시하고 현행 라우트 매핑(`/relearn`·`/relearn/daily/:date`) 추가. 아카이브된 OG 전략 문서 링크 경로 갱신 | §1, §5 |

---

## 0. 요약 (TL;DR)

- 현재 페이지 타이틀/메타는 **서버 SSR(`server.mjs`)** 과 **클라이언트 CSR(`useSEO.js`)** 의 **두 시스템이 서로 독립적**으로 생성하며, 동일 페이지에서도 두 값이 다를 수 있다.
- **Sylphio 페이지만 `useSEO`를 사용하지 않고**, 서버 타이틀도 브랜드 접미어(`| PriSincera`)를 생략한 **키워드 중심(SEO) 포맷**이라 타 카테고리와 어긋난다.
- 목표: **하나의 타이틀 템플릿**으로 전 카테고리를 일관화하되, **각 카테고리의 키워드 최적화(SEO)를 유지**한다.
- 핵심 처방: (1) **route→meta 단일 소스(SSOT)** 를 만들어 SSR·CSR이 같은 값을 쓰게 하고, (2) `{키워드형 페이지명} | PriSincera` 표준 포맷을 전 카테고리에 적용하며, (3) Sylphio에도 `useSEO`를 도입하고 canonical·og:image 기본값을 통일한다.

---

## 1. 현황 감사 — 두 개의 메타 시스템

### 1.1 서버 SSR — `server.mjs` (크롤러/소셜 카드용)
- `req.originalUrl` 분기로 route별 `title`/`description`/`image`를 만들어 `<title>`·`description`·`og:*`·`twitter:*`를 HTML에 주입([server.mjs](../../server.mjs) L508–597).
- **`keywords`·`canonical` 미방출**, og:image는 `daily-og.png` 폴백.

### 1.2 클라이언트 CSR — `useSEO.js` (SPA 런타임/브라우저 탭)
- `document.title = \`${title} | ${siteTitle}\`` 고정 포맷([useSEO.js](../../src/hooks/useSEO.js) L7). `description`/`og`/`twitter`/`keywords`/`canonical` 갱신.
- og:image 기본값은 **`og-image.png`** (SSR과 다른 파일).
- 사용처(감사 당시): Home · DailyDigest · PaceNoteDashboard · BuildersLog · BuildersLogDetail. *(현재 DailyDigest·PaceNoteDashboard는 ReLearn·ReLearnDaily로 승계)*
- **미사용: SylphioLanding / SylphioApiKeyGuide / SylphioPrivacy** → SPA 이동 시 탭 타이틀·canonical이 갱신되지 않음.

### 1.3 카테고리별 현재 타이틀 (SSR vs CSR)

| 라우트 | SSR (`server.mjs`) | CSR (`useSEO`) |
| :--- | :--- | :--- |
| `/` (Home) | `PriSincera — Sincerity, Prioritized.` | `PriSincera — Sincerity, Prioritized.` (title 빈값→기본) |
| `/daily` | `Daily Digest — 노이즈 속의 시그널과 실무 지식 \| PriSincera` | `Daily Digest \| PriSincera` |
| `/daily/:date` | `{date} Daily Digest \| PriSincera` | `Daily Digest ({date}) \| PriSincera` |
| `/daily/:date` 대표글 | `{article} \| Daily Digest — PriSincera` | (동일 훅) |
| `/pacenote` | `Pace Note — 목표와 회고 \| PriSincera` | `Pace Note \| PriSincera` |
| `/builders-log` | `Builders Log — 서비스 구축의 기록 \| PriSincera` | `Builders Log \| PriSincera` |
| `/builders-log/:slug` | `{title} \| Builder's Log` ← **접미어 없음** | `{title} \| Builder's Log \| PriSincera` ← **접미어 중복** |
| `/sylphio` | `Sylphio (실피오) — macOS용 실시간 AI 동시통역·회의록 에이전트` ← **접미어 없음** | **훅 미사용** |
| `/sylphio/guide` | `Sylphio API Key 연동 가이드 — Google Gemini & OpenAI` ← **접미어 없음** | **훅 미사용** |
| `/sylphio/privacy` | `Sylphio Privacy Policy (Zero Data Collection) — PriSincera` ← `—` 접미어 | **훅 미사용** |

> 감사 당시 표다. 2026-12-08 주소 이전: `/sylphio/privacy` → `/legal/sylphio` (server.mjs 301·쿼리 보존, 클라이언트 `<Navigate replace>`, 머지 2ddb517). `SylphioPrivacy` 페이지는 삭제됐고 화면은 `LegalCenter`(Sylphio 탭)가 맡는다.

---

## 2. 발견된 불일치 (근본 원인)

1. **이중 소스(SSOT 부재)**: SSR·CSR이 각각 타이틀을 정의 → 같은 페이지가 크롤러 뷰와 브라우저 탭에서 다른 타이틀(예: `/daily`, `/pacenote`).
2. **Sylphio `useSEO` 미사용**: 클라이언트 메타 갱신(canonical/og/탭 타이틀)이 타 카테고리와 불일치.
3. **브랜드 접미어 불일치**: 대다수 `| PriSincera` / Sylphio 메인·가이드 **없음** / Sylphio 개인정보·Daily 대표글 **`— PriSincera`**.
4. **구분자 혼용**: 브랜드 구분에 `|` 와 `—` 혼용.
5. **접미어 결손/중복**: BuildersLog 상세 SSR은 접미어 결손, CSR은 `| Builder's Log | PriSincera` 중복.
6. **og:image 기본값 이원화**: SSR `daily-og.png` vs CSR `og-image.png` → 카테고리 공유 카드 이미지 불일치.
7. **canonical·keywords 방출 불균형**: canonical은 CSR에서만(ogUrl 있을 때), SSR은 미방출. Sylphio는 둘 다 없음.
8. **description 규격 부재**: 길이/키워드 배치 기준 없음(일부 150자 컷, 일부 임의).

> **참고(SEO 의도)**: Sylphio가 접미어 없이 키워드 중심 타이틀을 쓴 것은 **키워드 전면 배치·잘림 방지**를 노린 정당한 SEO 전술이다. 본 표준은 이 **키워드-우선** 이점을 유지하면서 브랜드 접미어를 복원한다(브랜드 접미어도 CTR·브랜드 SEO에 유효).

---

## 3. SEO 원칙 (표준의 근거)

- **키워드 전면 배치**: 페이지 고유·핵심 키워드를 타이틀 앞쪽에, 브랜드는 뒤로.
- **길이 ≤ 60자(≈600px)**: 검색 결과 잘림 방지. 한글은 폭이 넓으므로 **키워드부 ≤ 약 30~34자 + `| PriSincera`(13)** 를 상한으로. **접미어는 라우트마다 길이가 다르므로 합산해서 센다** — 예컨대 글 상세의 ` — Planner's View | PriSincera` 는 30자라 제목에 쓸 수 있는 것은 30자다(2026-12-07 실측에서 en 제목 10/11편이 54~90자로 상한 밖이었다. 색인된 제목은 §8 의 순위 변동 위험 때문에 소급 수정하지 않고 신규부터 적용한다).
- **페이지별 고유성**: 모든 route의 title·description은 서로 달라야 함(중복 타이틀 SEO 감점).
- **description 140~150자**: 핵심 가치·행동 유도, 앞부분에 주요 키워드. **150자 안에서 문장이 끝나게** 쓴다 — 글 상세 분기(`server.mjs`)는 `seoMeta.mjs` 의 `cutDescription(text, max=150, min=80)` 을 거치며, **150자에서 기계적으로 자르지 않고 150자 안의 마지막 문장 경계에서 끊는다**(문장 끝이 없으면 80자 이상 어절에서 `…`). 그래서 **상한·하한은 방출값 기준**이다 — 저장값이 150자를 넘어도 방출값이 140~150자 문장 경계에서 끝나면 적합이고, 저장값이 140자 미만이면 컷이 안 걸려도 미달이다. 길이 판정은 가정이 아니라 **실제 함수로 계산**한다. 정적 라우트는 컷이 없지만 **같은 수를 쓴다**(수가 둘이면 어느 쪽도 지켜지지 않는다). 구 표기는 120~155자였고 상한이 컷보다 길어 발행 섹션에서 지켜질 수 없었다(2026-12-07 실측 — Planner's View 메타 33건 중 31건이 잘리고 있었다).
- **canonical 자기참조 필수**: 쿼리(`?lang=`) 중복 색인 방지.
- **1 페이지 = 1 메타(SSOT)**: 크롤러(SSR)와 사용자(CSR)가 동일 값을 봐야 신뢰·일관성 확보.

---

## 4. 표준 템플릿 (Title & Meta Guide)

### 4.1 타이틀 포맷
```
{페이지명 또는 키워드형 디스크립터} [— {짧은 태그라인}] | PriSincera
```
- **브랜드 접미어**: 항상 ` | PriSincera` (파이프 `|` 단일 표준). **홈(`/`)만 예외** — 루트 브랜드 타이틀 `PriSincera — Sincerity, Prioritized.` 유지.
- **내부 구분자**: 페이지명과 태그라인 사이는 `—`(엠대시). 즉 2계층: `—`(내부) / `|`(브랜드).
- **상세/글 페이지**: `{글 제목} — {카테고리} | PriSincera` (접미어 1회만, 중복 금지).

### 4.2 메타 규격
| 항목 | 규칙 |
| :--- | :--- |
| `description` | **140–150자**, 페이지 고유, 키워드 전면, 150자 안에서 문장 종료(§3) |
| `og:title`/`twitter:title` | = `title` |
| `og:description`/`twitter:description` | = `description` |
| `og:image`/`twitter:image` | 카테고리 기본 이미지, 폴백 **단일화**(예: `og-image.png`). Daily 대표글은 글 OG 유지 |
| `twitter:card` | `summary_large_image` |
| `canonical` | 자기참조 URL 항상 방출(SSR·CSR 공통) |
| `keywords` | 카테고리별 유지(우선순위 낮음), SSR·CSR 동일 방출 |

### 4.3 단일 소스(SSOT) 구조 (권장)
**`src/data/seoMeta.mjs`** 에 route→메타 리졸버를 두고 `server.mjs`·`useSEO.js`·각 페이지가 공유한다. (런타임 컨테이너에 `src/data/`만 COPY되므로 `src/config/`가 아닌 `src/data/`에 배치.)
```
resolveMeta(pathname, { locale, dynamic }) → { title, description, keywords, ogImage, canonical }
```
- 정적 라우트: 맵에서 조회. 동적(글 상세/날짜): 인자로 주입.
- 결과 → SSR은 HTML 주입, CSR은 `useSEO`가 소비. **드리프트 원천 차단.**

---

## 5. 카테고리별 적용안 (Before → After)

> 키워드는 유지·강화, 구조만 통일. (한글 폭 고려해 태그라인 축약)

| 라우트 | After — 표준 타이틀 |
| :--- | :--- |
| `/` | `PriSincera — Sincerity, Prioritized.` (홈 예외, 유지) |
| `/daily` | `Daily Digest — 매일의 IT·비즈니스 시그널 \| PriSincera` |
| `/daily/:date` | `{date} Daily Digest \| PriSincera` |
| `/daily` 대표글 | `{글 제목} — Daily Digest \| PriSincera` |
| `/pacenote` | `Pace Note — 주간 목표·회고 트래커 \| PriSincera` |
| `/builders-log` | `Builder's Log — 서비스 구축의 기록 \| PriSincera` |
| `/builders-log/:slug` | `{글 제목} — Builder's Log \| PriSincera` |
| `/sylphio` | `Sylphio — macOS 실시간 AI 통역·회의록 \| PriSincera` |
| `/sylphio/guide` | `Sylphio API Key 연동 가이드 \| PriSincera` |
| `/legal/sylphio` | `Sylphio 개인정보 처리방침 \| PriSincera` — 구 `/sylphio/privacy`는 301, canonical은 `/legal/sylphio` 자기참조 |

- Sylphio 3종은 **키워드부를 앞에 유지**(macOS·실시간·AI·통역·회의록 / API Key 연동 / 개인정보)하면서 접미어만 표준화 → SEO 손실 없이 일관화.
- description은 §4.2 규격으로 카테고리별 재정리(기존 문구 축약·키워드 정렬). 상세 문안은 구현 단계에서 확정.

> **라우트 현행화 (2026-07-20 리런 통합 이후)**: 위 §1.3·§5 표의 `/daily`·`/pacenote`는 감사·이행 당시 기록이다. 현행 `PAGE_META`(seoMeta.mjs) 키는 다음과 같다 — `/daily`·`/pacenote`는 서버 301로 소멸.
>
> | 현행 라우트 | 표준 타이틀 |
> | :--- | :--- |
> | `/thinkers-diary` | `Thinker's Diary — 매일 다시 배우는 성장 루프 \| PriSincera` (og: `og-diary.png`) — 소개 랜딩, canonical 정본·사이트맵 0.9 (2026-12-05 타이틀 변경, 2026-12-18 이름·og 현행화) |
> | `/thinkers-diary/today` | `Thinker's Diary — 오늘의 세션 \| PriSincera` (og: `og-diary.png`) — 앱, **noindex**(§11) |
> | `/thinkers-diary/daily/:date` | `{date} Daily Digest — Thinker's Diary \| PriSincera` (아카이브 상세). 대표글이 있으면 `{대표글 제목} — Daily Digest \| PriSincera`, og 는 대표글 이미지·없으면 `og-image.png` — **noindex**·사이트맵 제외(§11, 2026-12-23) |
> | `/planners-view` | `Planner's View — 기획자의 시선 \| PriSincera` (목록 — v1.8 IA 전환) |
> | `/planners-view/:slug` | `{글 제목} — Planner's View \| PriSincera` (og: `og-plannersview-v2.png`) |
> | `/builders-log`(및 상세)·`/sylphio` 3종·`/` | 위 표와 동일 — Builder's Log 목록·상세 og: `og-builderslog-v2.png`(2026-12-06부터 상세 포함) |

---

## 6. 적용 계획 (단계별) — 1~6 구현 완료(2026-07-14), 7~8 배포 후 검증 예정

1. **[표준 승인]** 본 문서(§4 템플릿·§5 매핑) 확정. `status: draft → active`.
2. **[SSOT 신설]** `src/config/seoMeta.mjs` 작성: route→메타 리졸버 + 카테고리 상수(title/description/keywords/ogImage). (신규 파일)
3. **[SSR 정합]** `server.mjs` L508–597 분기를 리졸버 호출로 교체, `keywords`·`canonical` 방출 추가, og:image 폴백 단일화.
4. **[CSR 정합]** `useSEO.js`가 동일 리졸버를 사용하도록 조정(또는 페이지에서 리졸버 결과를 전달). BuildersLog 상세 **접미어 중복 제거**.
5. **[Sylphio 편입]** SylphioLanding/ApiKeyGuide/Privacy 3종에 `useSEO` 도입(canonical·og 포함).
6. **[정적 기본값]** `index.html` 기본 태그를 표준과 정합(폴백 og:image 통일).
7. **[검증]** 각 route에 대해 (a) SSR HTML의 `<title>`/메타, (b) 브라우저 탭 타이틀이 **동일**한지 확인. `curl -A "facebookexternalhit"` 로 SSR 스냅샷 점검, 배포 후 **OG 캐시 재스크랩**(FB Sharing Debugger 등).
8. **[다국어 hreflang]** 완료 — 전 페이지 SSR에 `ko/en/ja` + `x-default` hreflang 대체 링크와 `og:locale`/`og:locale:alternate` 방출(`hreflangLinks()`·`ogLocaleTags()` in seoMeta), canonical은 쿼리 없는 자기참조. ※ SSR 본문 메타는 현재 ko 단일 → 완전한 언어별 색인은 '언어별 SSR'(§9) 후속.

---

## 7. 결정사항 (2026-07-14 확정·반영 완료)

- **A. 홈 타이틀**: 현행 `PriSincera — Sincerity, Prioritized.` **유지**.
- **B. 브랜드 표기**: **아포스트로피 `Builder's Log`** 표준 채택(전 표기 통일, BuildersLog 상세 접미어 중복도 해소).
- **C. og:image**: **단일 폴백 `og-image.png`** 통일 + **디자인 시스템 기반 공통 대표 OG(1200×630 PNG) 생성·적용**(레거시 PriSignal 이미지 교체). 카테고리 전용 이미지는 추후.
- **D. SSOT 범위**: **공유 모듈 `src/data/seoMeta.mjs` 신설**(드리프트 근절). server.mjs·useSEO·전 페이지가 이를 소비.

---

## 8. 리스크 & 검증

- **위험**: 타이틀 변경은 검색 스니펫·CTR·순위에 영향 → 카테고리 대량 동시 변경 시 일시적 순위 변동 가능. 완화: 키워드부 보존으로 급격한 변화 최소화.
- **위험**: SSR/CSR 리팩터 중 특정 route 메타 누락 → 홈 기본값으로 폴백. 완화: route별 스냅샷 회귀 점검(§6-7).
- **검증 지표**: (1) 전 route SSR·CSR 타이틀 일치, (2) 타이틀 길이 ≤ 60자, (3) canonical 자기참조 존재, (4) description 중복 0, (5) 소셜 카드 재스크랩 정상.

## 9. 잔여 백로그 (에셋/대공사 의존)

- **공통 대표 OG 이미지**: Star Prism Identity 대표 OG 적용(v1.4). **카테고리별 변형**은 `ci/gen_og_images.py`(재현 가능)로 생성해 PAGE_META `ogImage`로 매핑한다(v1.5). 현재(2026-12-23) 쓰는 판: `og-diary.png`(Thinker's Diary, 시안), `og-builderslog-v2.png`·`og-plannersview-v2.png`(글 종류 = 골드, 2026-12-06), `og-sylphio.png`(실프 블루). `og-waymark.png`(Waymark 3개 지면)는 제너레이터 밖에서 따로 만든 판이다. 옛 `og-relearn.png`·`og-builderslog.png`·`og-plannersview.png`는 이미 공유된 링크용으로 파일만 남기고 PAGE_META 는 가리키지 않는다. 잔여: 없음 — 신규 카테고리는 제너레이터 VARIANTS에 추가하고, 판을 바꿀 때는 새 이름(-v2 등)으로 낸다(CDN·SNS 캐시 키).
- **언어별 SSR 본문**: 현 SSR은 ko 단일 메타/HTML을 서빙(클라이언트 i18n). 완전한 언어별 검색 색인을 원하면 `?lang`별 서버 렌더가 필요 → 대공사 후속.

---

## 10. 콘텐츠 섹션의 canonical·구조화 데이터 (v1.8) — 규범

### 10-1. canonical은 자기참조가 기본
- 목록(`/{섹션}`)과 글(`/{섹션}/{slug}`)이 **서로 다른 콘텐츠**를 렌더하는 한, 양쪽 모두 자기참조 canonical을 쓰고 사이트맵에 함께 등재한다. 예외를 만들지 않는다.
- **퍼머링크는 리다이렉트하지 않는다.** 외부에 공유된 링크가 시한부가 되어서는 안 된다.

> **[철회된 예외 — v1.7]** v1.7은 목록 없이 **섹션 루트가 최신 글을 그대로 렌더**하는 구조(당시 Planner's View)를 전제로, 루트 canonical을 퍼머링크로 오버라이드하고 루트를 사이트맵에서 제외하는 규칙을 두었다. 같은 본문이 두 URL에 노출되는 것을 막기 위한 장치였다. 2026-09-22 해당 섹션이 루트=목록으로 전환되면서 **이 예외는 철회**한다. 앞으로 목록 없는 섹션을 만들 일이 생기면 v1.7 규칙을 되살리되, **기본형은 자기참조**임을 유지한다.

### 10-2. 아티클 신호 (`og:type` · 발행일 · JSON-LD)
- **글 경로**는 `og:type=article` 과 `article:published_time`(발행일)을 방출한다. 목록·랜딩은 `website` 유지.
- `Article` JSON-LD(`headline`·`description`·`datePublished`·`inLanguage`·`mainEntityOfPage`·`author`·`publisher`)를 `<script type="application/ld+json">` 로 주입한다. `<` 는 `\u003c` 로 이스케이프해 스크립트 조기 종료를 막는다.
- **정적 태그 제거 목록에 `og:type` 을 포함할 것** — `index.html` 의 `og:type=website` 가 남으면 글 경로에서 태그가 둘이 되고 크롤러가 앞의 값을 취해 article 신호가 무력화된다(2026-08-31 실측·수정).

### 10-3. 신규 섹션 체크리스트
- [ ] `PAGE_META` 에 라우트 등재(ogImage 포함) — `matchStaticPath` 가 최장 접두 일치이므로 상세 경로는 자동 상속
- [ ] `ci/gen_og_images.py` `VARIANTS` 에 카테고리 OG 추가 후 생성(§9)
- [ ] 사이트맵에 목록 + 전 퍼머링크 등재(퍼머링크는 글 전용 `/sitemap-posts.xml`에도 함께 — v1.15)
- [ ] SSR 프록시 분기에서 글 경로에 og:type·발행일·JSON-LD 방출
- [ ] CSR(`useSEO`)이 SSR과 동일한 canonical을 쓰는지 확인

---

## 11. 색인 제외(noindex) 지면 (v1.9, 2026-12-05) — 규범

매일 내용이 바뀌는 앱 지면은 색인하지 않는다. 현재 대상은 `/thinkers-diary/today`와 날짜 아카이브 `/thinkers-diary/daily/:date`(2026-12-23부터, WL:K5KxHnCD1YJOVJORGXTN)다. 다이어리 색인은 소개 랜딩 `/thinkers-diary`가 맡는다.

| 층 | 동작 | 위치 |
| :--- | :--- | :--- |
| 선언 | `PAGE_META['/thinkers-diary/today'].noindex = true`. `resolveMeta`가 `noindex`를 돌려준다. 동적 override(날짜 아카이브 등)는 정적 항목의 `noindex`를 물려받지 않으므로, 날짜 아카이브는 SSR 분기가 `dailyNoindex`로 따로 든다 | `src/data/seoMeta.mjs`, `server.mjs` |
| SSR | `noindex`면 hreflang 대체 링크 **대신** `<meta name="robots" content="noindex, follow">`를 낸다. canonical은 자기참조 그대로(다른 URL을 가리키면 noindex와 신호가 충돌) | `server.mjs` 메타 주입 |
| CSR | `useSEO({ noindex: true })`가 같은 robots 태그를 넣고, 다른 지면으로 SPA 이동하거나 언마운트되면 지운다. `DailyView`는 오늘·날짜 둘 다 넘긴다 | `src/hooks/useSEO.js`, `DailyView.jsx` |
| 사이트맵 | `/thinkers-diary`만 싣는다(`/thinkers-diary/today`·`/thinkers-diary/daily/*` 제외) | `src/data/sitemap.mjs` |
| prerender 폴백 | 크롤러용 폴백 링크 목록에서 `noindex` 항목을 자동 제외 | `ci/prerender-fallback.mjs` |

새 noindex 지면은 `PAGE_META`에 `noindex: true`를 넣으면 SSR robots와 prerender 폴백 제외가 따라온다. 사이트맵은 정적 목록이라 그 지면을 싣지 않으면 된다. 페이지 컴포넌트의 `useSEO`에도 `noindex: true`를 넘겨야 SPA 이동 시에도 일치한다.

---
## 12. 없는 주소 — 404 (v1.16, 2026-12-23) — 규범

SPA 폴백(`server.mjs` 마지막 `app.use`)은 `src/data/knownRoute.mjs`의 `isKnownRoute(req.path)`가 거짓이면 같은 SPA HTML을 **404**로 내고 `<meta name="robots" content="noindex, follow">`를 붙인다(hreflang 생략). 사람은 화면의 `path="*"`가 홈으로 넘긴다.

| 규칙 | 내용 |
| :--- | :--- |
| 목록 | `EXACT`(그대로 일치)·`SUBTREE`(그 아래 전부) + 글 슬러그(메타에 있는 것만) + 날짜 `YYYY-MM-DD`. 끝 `/`는 무시, 언어는 `?lang=` 쿼리라 경로 판정에 영향 없음 |
| 동기화 | 화면 라우트를 더하면 `knownRoute.mjs`에도 더한다. `ci/knownRoute.test.mjs`가 `App.jsx`의 `<Route path>`를 읽어 양쪽을 대조하고, 사이트맵의 모든 주소가 목록에 있는지 본다 |
| 안전 | 글 메타를 못 읽어 슬러그 목록이 비면 글 주소를 404로 만들지 않는다 |
| 앞선 처리 | 정적 파일·`.md`·`/api`·`/admin/api`·301 넘김(`/relearn`·`/daily`·`/pacenote`·`/sylphio/privacy`)·투어·`/docs-html`은 폴백 전에 끝나 이 판정을 받지 않는다 |

---

> 관련 문서: [SEO 아키텍처 및 크롤러 대응 명세서](../builders-log/seo_optimization.md), [동적 OG 이미지 전략 아카이브](../archive/og_image_strategy.md).
