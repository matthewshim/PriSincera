---
status: active
domain: PlannersView
last_updated: 2026-12-03
version: v2.4
target_files:
  - src/data/plannersViewMeta.json
  - src/data/plannersViewSeries.json
  - src/pages/PlannersView.jsx
  - src/pages/PlannersViewDetail.jsx
  - public/content/planners-view/
  - server.mjs
---

# Planner's View 퍼블리싱 가이드

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v2.4 | 2026-12-03 | **§5-4 조회수 절 신설 · §6 '조회수 집계 없음' 공백 해제** — 엔드포인트(`POST /api/plannersview/:slug/view`)와 어드민 조회(`GET /admin/api/plannersview/stats`)가 신설돼 공백이 해소됐는데 표에는 그대로 남아 있었다. 도입 직후 기록이 전부 500 이었던 사실도 함께 적어, 초기 수치를 실제 0 으로 오독하지 않게 한다 | publishing_guide, server.mjs |
| v2.3 | 2026-11-27 | **§6 '어드민 발행 UI 미지원' 공백 해제** — 공백이 아니라 비대상으로 확정. 어드민 아티클 퍼블리싱을 제거해 섹션 파라미터화 선행 조건이 소멸했다 | publishing_guide §6 |
| v1.0 | 2026-08-31 | 섹션 신설 — 뷰 중심 IA(루트=최신 글)·canonical 정책·발행 절차·스키마·알려진 공백 정의 | PlannersView, server.mjs, Header/Footer/WorkSection |
| v2.2 | 2026-10-21 | **§5 발행 후 SNS 배포 절 신설** — 피드 구조·고정 맺음 문구·링크는 첫 댓글 규칙을 문서화(양식이 문서에 없어 매 편 이전 게시물에서 톤을 복원하는 비용이 반복됐다). 해시태그를 **4개 고정**(고정 축 3 + 편별 축 1)으로 규범화 — '끝나지 않는 출시' 2편부터 전환. 기존 §5 알려진 공백은 §6으로 이동 | PlannersView 발행 운영 |
| v2.1 | 2026-10-17 | §2-4 목록 묶음 정렬·넘버링 규범 신설 — 시리즈는 **최신 글 기준 내림차순**(등록순이면 새 연재가 아래로 밀린다). 시리즈 간 번호는 붙이지 않고 계보를 설명 문장으로 밝힌다 | PlannersView 목록 |
| v2.0 | 2026-09-22 | **IA 전환(루트=목록) + 시리즈 도입** — 목록 없는 뷰 중심 구조를 폐기하고 `/planners-view`를 목록으로 승격. canonical 오버라이드·사이트맵 예외 철회(자기참조로 단순화), 시리즈 정본(`plannersViewSeries.json`) 신설, 상세에 연재 내비게이션 추가. 글 규격은 [content_guide](content_guide.md)로 분리 | 전면 |

---

> **문서 분담**: 본 문서는 **어디에 두고 어떻게 배포하는가**(메커니즘)를 다룹니다. **무엇을 어떻게 쓰는가**(글 규격·시리즈 운영·메타 문안)는 [content_guide](content_guide.md)가 정본입니다.

---

## 1. 섹션 정체성 — Builder's Log와의 경계 (규범)

두 섹션은 **형식이 아니라 성격**으로 갈린다.

| | **Builder's Log** | **Planner's View** |
| :--- | :--- | :--- |
| 무엇을 | PriSincera 프로덕트를 **만든 기록** | 만드는 일에 대한 **관점·판단** |
| 증거 | 커밋(Key Shipments)·챕터 연대기 | 경험과 논지 (커밋 없음) |
| 메타 | `chapterNo` + `commits[]` | `series` + `author` + `pullQuote` + `readMinutes` |

**커밋으로 증명되지 않는 글을 Builder's Log에 넣지 않는다.** 챕터 연대기가 희석되고, `commits: []` 상태로 최신 글이 되면 Featured 카드의 Key Shipments 패널이 빈 상자로 렌더된다.

---

## 2. 아키텍처

### 2-1. 라우트 (v2.0 — IA 전환)

| 경로 | 화면 |
| :--- | :--- |
| `/planners-view` | **목록** — 섹션 히어로 + 시리즈별 글 묶음 |
| `/planners-view/{slug}` | **글**(퍼머링크) — 브레드크럼 + 히어로 + 본문 + 연재 내비 |

- 컴포넌트는 `PlannersView.jsx`(목록) / `PlannersViewDetail.jsx`(상세)로 분리한다. Builder's Log와 같은 네이밍 문법.
- **예약 슬러그**: `archive` · `all` · `index` 는 글 슬러그로 쓰지 않는다(향후 하위 라우트용).

> **v1.0에서 무엇이 바뀌었나**: v1.0은 목록을 두지 않고 `/planners-view`가 최신 글 본문을 그대로 렌더했다(ReLearn의 `오늘=루트` 문법 차용). 초기 편수가 적을 때 목록이 관문 역할만 한다는 판단이었다. **편수를 꾸준히 늘리기로 하면서(오너 결정 2026-09-22) 전제가 바뀌었다** — 연재를 순서대로 읽히게 하려면 묶어 보여주는 지면이 필요하고, GNB로 재방문한 독자가 이미 읽은 글을 다시 마주하는 문제도 있었다. 목록을 루트로 올리면서 GNB·브레드크럼 상위·canonical이 한 방향으로 정리된다.

### 2-2. 저장소

- **본문**: `public/content/planners-view/{slug}[_en|_ja].md`
- **글 메타**: `src/data/plannersViewMeta.json` (배열 맨 앞이 최신)
- **시리즈 정본**: `src/data/plannersViewSeries.json` — 시리즈 제목·설명의 단일 소스

### 2-3. canonical·사이트맵 (v2.0에서 단순화)

- **모든 경로가 자기참조 canonical**을 쓴다. 루트(목록)와 글(퍼머링크)이 서로 다른 콘텐츠를 렌더하므로 중복 색인 문제가 없다.
- **사이트맵에 루트와 모든 퍼머링크를 등재**한다.
- 글 경로는 `og:type=article` + `article:published_time` + `Article` JSON-LD를 방출한다. 루트(목록)는 `website`.
- 퍼머링크는 **절대 리다이렉트하지 않는다.** 외부에 공유된 링크가 시한부가 되어서는 안 된다.

> v1.0의 canonical 오버라이드(루트 → 퍼머링크)와 사이트맵 루트 제외 규칙은 **철회됐다**. 루트가 목록이 되면서 그 예외가 필요 없어졌다. [seo_meta_standard §10](../core/seo_meta_standard.md) 참조.

### 2-4. 탐색 구조

| 지면 | 역할 |
| :--- | :--- |
| 목록(루트) | 시리즈별 묶음 · 연재 순서 · 단독 글 (묶음 순서는 아래 규칙) |
| 상세 상단 | 브레드크럼 `Planner's View › {시리즈명}` — 연재물은 현재 노드에 시리즈명을 쓴다([design_system §9-9](../core/design_system.md)) |
| 상세 사이드바 | 목차(主) + **이 시리즈**(현재 글 하이라이트) |
| 상세 하단 | **← 이전 편 / 다음 편 →** + 목록으로 돌아가기 |

> 히어로 메타의 `N편` 배지는 **비링크**다. 시리즈 전용 URL이 없으므로 링크를 걸면 '시리즈를 보여준다'는 어포던스가 전체 목록으로 착지한다. 시리즈 전용 앵커·라우트를 만들 때 함께 링크를 복원한다.

**묶음 순서 — 최신 글 기준 내림차순 (규범)**

시리즈 묶음은 **각 시리즈의 최신 글 발행일**로 정렬한다. 등록순으로 두면 새로 시작한 연재가 아래로 밀려 "지금 쓰고 있는 것"이 첫 화면에서 보이지 않는다. 최신순이면 새 시리즈를 추가할 때 **수동으로 올릴 필요가 없다**. 묶음 **안**은 연재 정순(§2-4 위) — 시리즈는 1편부터 읽어야 한다. 단독 글 묶음은 성격이 달라 항상 마지막.

**시리즈 간 번호는 붙이지 않는다 (규범)**

시리즈는 '순서대로 읽어야 하는 관계'가 아니라 **'이어지는 관계'** 다. 각 시리즈는 앞 연재를 몰라도 단독으로 읽히게 쓴다. 번호(`시리즈 1`·`시리즈 2`)는 읽는 순서를 강제하는 기호라 이 관계를 잘못 말하고, **최신순 정렬과 역행해**(2번이 위, 1번이 아래) 오히려 혼란을 만든다. 주제가 다른 시리즈가 늘면 번호 자체가 의미를 잃는다.

계보는 **시리즈 설명의 한 문장**으로 밝힌다 — 번호보다 정확하고 풍부하다.
> 앞선 연재 '실행이 값싸진 시대'에서 이어집니다.

사이드바는 1100px 이하에서 숨겨지므로([design_system §9-11](../core/design_system.md)), 하단 연재 내비는 **상시 배치**한다. 모바일에서 탐색 수단이 0이 되지 않게 하는 장치다.

---

## 3. 발행 절차 (파일 기반)

### Step 1. 본문 작성
`public/content/planners-view/{slug}.md` (+ `_en` · `_ja`).
구조·분량·문체 규격은 **[content_guide §2](content_guide.md)** 를 따른다. 시크릿·미공개 사업 정보 검열은 Builder's Log와 동일 기준.

### Step 2. 시리즈 확인
새 시리즈면 `plannersViewSeries.json`에 먼저 등록한다. 기존 시리즈에 이어 붙이면 `order`만 다음 번호로 잡는다. ([content_guide §3](content_guide.md))

### Step 3. 메타 등록
`plannersViewMeta.json` 배열 **맨 앞**에 추가한다.

```json
{
  "id": "pv3",
  "slug": "my-new-note",
  "title":       { "ko": "", "en": "", "ja": "" },
  "subtitle":    { "ko": "", "en": "", "ja": "" },
  "description": { "ko": "", "en": "", "ja": "" },
  "pullQuote":   { "ko": "", "en": "", "ja": "" },
  "author": { "name": "Matthew Shim",
              "role": { "ko": "웹서비스 총괄 · 프로덕트 리더", "en": "", "ja": "" } },
  "series": { "id": "cheap-execution", "order": 3 },
  "tags": ["Organization", "..."],
  "accent": "#C7D2FE",
  "date": "YYYY-MM-DD",
  "readMinutes": 6
}
```

필드별 작성 기준은 **[content_guide §4](content_guide.md)**.

### Step 4. 검증·배포
```bash
npm run build     # prebuild 게이트(design-check)가 아래 규범을 자동 검사
git add <경로 지정>   # -A/-u/. 금지
git commit && git push origin main
```
Cloud Build가 자동 배포한다.

**배포 확인은 아래 순서로 한다.** 엔트리 번들 해시 비교는 쓰지 않는다 — Cloud Build와 로컬 빌드가 **같은 커밋에서도 다른 해시**를 만들어 오판을 낳는다(2026-10-17·10-21 두 차례 헛검증).

```bash
# ① 본문 — 가장 빠르고 확실한 신호
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' \
  https://www.prisincera.com/content/planners-view/<slug>.md
#    기대: 200 text/markdown   (200 text/html 이면 SPA 폴백 = 미배포)

# ② SSR 공유 카드
curl -s https://www.prisincera.com/planners-view/<slug> | grep -c 'og:type'   # 기대 1

# ③ 사이트맵 등재
curl -s https://www.prisincera.com/sitemap.xml | grep -c '<slug>'             # 기대 1
```

메타(제목·pullQuote)는 **lazy 라우트라 엔트리가 아닌 `assets/plannersViewSeries-*.js` 청크**에 들어간다. 엔트리를 grep하면 없다.

### Step 5. SNS 배포
배포 확인 후 피드를 작성한다. 양식·해시태그 규칙은 **§5**.

---

## 4. 규범 (Normative)

- **Revision History 금지** — 발행 아티클에 넣지 않는다(내부 문서는 의무). `ci/design-check.mjs`가 `public/content/planners-view/*.md`에서 발견 시 **빌드를 실패**시킨다.
- **3개국어 동시 발행** — ko 원문 + en·ja. ([content_guide §6](content_guide.md))
- **개인 견해 고지 상시 노출** — `plannersView.disclaimer`를 제거하지 않는다.
- **UI 문자열은 언어팩 경유** — `src/locales/{ko,en,ja}.json`의 `plannersView.*`. JSX 한국어 하드코딩은 i18n 게이트가 차단한다.
- **기존 글 무손상** — 신규 등록 시 기존 객체를 건드리지 않는다. 커밋 diff에 **삭제 줄이 있으면 실수**다.

---

## 5. 발행 후 SNS 배포 (규범)

발행은 배포로 끝나지 않는다. 지금까지 전량이 링크드인을 1차 채널로 나갔고, **피드 양식이 문서화되지 않아 매번 이전 게시물을 찾아 톤을 복원**하는 비용이 반복됐다. 양식을 여기에 고정한다.

### 5-1. 구조

```
(후킹 1문장 — 선언형. 짧게.)

(블록 2~5개 — 각 2~3줄. 사이를 빈 줄로 띄운다.)

(경구형 마무리 1~2줄 — 본문의 pullQuote 또는 그에 준하는 문장)

서비스를 만들며 본 것을 정리했습니다. (링크는 첫 댓글에)

#태그
```

**첫 댓글(별도 작성)**
```
전문은 여기에 적었습니다
https://www.prisincera.com/planners-view/{slug}

'{시리즈명}' 연재의 {N}번째 글입니다. {직전 편 또는 목록}
https://www.prisincera.com/planners-view/{직전 slug}
```

### 5-2. 규칙

- **링크는 본문에 넣지 않고 첫 댓글에 둔다.** 외부 링크가 본문에 있으면 도달이 깎인다는 통념을 따른 운영이며, 지금까지 전 편이 이 형태였다.
- **후킹 1문장은 반박을 유도하거나 숫자로 때린다.** 링크드인은 2~3줄에서 접히므로 그 안에서 "더 보기"를 누르게 해야 한다.
- **고정 맺음 문구** `서비스를 만들며 본 것을 정리했습니다. (링크는 첫 댓글에)` 는 연재 전체에서 바꾸지 않는다. 서명 역할을 한다.
- **사례·수치는 본문에 실제로 있는 것만 쓴다.** 피드에서 새 주장을 만들지 않는다.
- **조직명을 쓰지 않는다.** 본문과 동일 기준([content_guide §5](content_guide.md)).
- 분량은 블록 5개를 상한으로 본다. 넘어가면 본문을 읽을 이유가 사라진다.

### 5-3. 해시태그 (Normative)

**4개 고정.** 고정 축 3개 + 편별 축 1개.

| 자리 | 값 | 역할 |
| :--- | :--- | :--- |
| 1 | `#기획` | 섹션 정체성 (불변) |
| 2 | `#프로덕트` | 섹션 정체성 (불변) |
| 3 | **시리즈 축** — 예: `끝나지 않는 출시` → `#프로덕트운영` | 연재 묶음을 드러낸다 |
| 4 | **편별 축** — 예: `#AI` · `#커리어` · `#기술리더십` | 그 편의 주제 |

- 개수에는 기계적 페널티가 없다(통념상 권장 대역 3~5개). **일관성이 실제 기준**이다 — 한 편만 개수가 다르면 그것이 불규칙으로 보인다.
- 국문 태그는 모집단이 얇아 한계 도달이 사실상 0이다. 그러므로 태그는 **도달 장치가 아니라 분류 라벨**로 취급한다. 도달은 후킹 1문장과 체류 시간이 만든다.
- 모집단이 큰 일반 태그(`#AI` 등)는 도달을 넓히는 대신 해당 담론 피드에 섞인다. 시리즈 축과 함께 써서 맥락을 잡는다.
- **연혁**: 1~5편은 태그 3개(`#기획 #프로덕트` + 편별 1개)로 나갔다. `끝나지 않는 출시` 2편부터 시리즈 축을 더해 **4개로 전환**했다(연재가 기획론·운영론 두 갈래로 벌어진 데 따른 조정). 이미 게시된 편을 소급 수정하지는 않는다.

---

### 5-4. 조회수 (발행 후 측정)

**조회수 집계는 2026-11-27 에 신설됐다.** 이전까지 알려진 공백이었다.

- 기록: `POST /api/plannersview/:slug/view` — Builder's Log의 `/api/builderslog/:slug/view` 와 같은 `recordContentView` 를 쓴다. 저장소는 Firestore `plannersview_stats`
- 조회: `GET /admin/api/plannersview/stats` — 어드민 대시보드에 노출된다
- **처음 수집된 값은 신뢰하지 않는다.** 도입 직후 기록 요청이 전부 500 으로 실패해, 대시보드의 "조회 0"이 실제 0 이 아니라 집계가 깨진 상태였다(2026-11-27 수정). 수치를 판단에 쓰기 전에 **기록이 없는 것과 집계가 실패한 것을 구분**한다
- SNS 피드 성과를 볼 때는 발행일이 아니라 **피드를 올린 날**을 기준으로 본다. 두 날짜가 다른 편이 많다

---

## 6. 알려진 공백 (Known Gaps)

| 공백 | 현재 | 처리 시점 |
| :--- | :--- | :--- |
| ~~어드민 발행 UI 미지원~~ | **공백 아님으로 확정(2026-11-27)** — 어드민 아티클 퍼블리싱 자체를 제거했다. 발행은 손커밋 단일 경로다 | 폐기 — [task_backlog 12-1](../core/task_backlog.md) |
| **`readMinutes` 수동 산정** | 본문 길이 자동 계산을 두지 않았다. Builder's Log가 `description` 길이로 산정해 실제와 어긋나는 선례가 있어, 정확한 수동값을 택했다 | 편수가 늘어 수동 관리가 부담될 때 |
| **데일리 다이제스트 메일 미연동** | 메일은 Builder's Log 최신 1건만 싣는다(`composer.mjs`) | 구독자 노출을 결정할 때 |
| **태그 필터 없음** | 목록에 태그 필터·검색이 없다. 시리즈 묶음으로 충분하다고 판단 | 시리즈가 4개를 넘을 때 재검토 |
