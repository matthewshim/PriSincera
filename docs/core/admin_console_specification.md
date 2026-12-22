---
status: active
domain: Core
last_updated: 2026-12-22
version: v1.15
target_files:
  - src/pages/AdminDashboard.jsx
  - src/components/admin/ServiceDocs.jsx
  - admin-api.mjs
  - session-reset-api.mjs
  - src/data/sessionReset.mjs
  - server.mjs
  - pipeline/src/lib/daily-email.mjs
---

# Admin 콘솔 메뉴·기능 명세서 (Admin Console Spec)

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| **v1.15** | 2026-12-22 | **세션 비우기** (WL:zSwvW700vJXZqPfqX2ca, 배치도 v2) — 대시보드에 여덟째 영역 「세션 비우기」와 맨 위 「비울 세션」 칸을 더했다(상태 8칸). 1,199px 이하에서는 운영 탭 맨 위에 두고, 지금 할 일이 없는 줄(일하는 중·여유·오래 쉼)은 「나머지 N개 보기」로 접는다. 본문 폭 1,100px 미만의 PC 에서는 상태 칸에 짧은 이름을 쓴다. 읽기 API `/session-reset` 신설, 값은 Mac 의 측정 프로그램이 10분마다 올린다([§10-5](#5-세션-비우기-v115-2026-12-22), [operations_runbook §2-3](operations_runbook.md)) | AdminDashboard, dashboard/*, session-reset-api, sessionReset |
| **v1.14** | 2026-12-14 | **대시보드 3차 후속** — 글 목록만 불러오지 못하면 새 글 수를 비우고 알린다. 탭 본문에 키보드로 들어가고, 「다시 불러오기」 뒤에도 초점이 남는다([§10](#10-대시보드-v113-2026-12-14)) | dashboard/* |
| **v1.13** | 2026-12-14 | **대시보드 개편 3차** — 일곱 영역을 접지 않고 모두 펼치고, 1,199px 이하에서는 탭 4개로 나눈다. 맨 위 상태 7칸의 색 규칙, `?view=` 주소, 불러오지 못한 값의 표시를 [§10](#10-대시보드-v113-2026-12-14)에 정했다. 조회 실패는 `unavailable`로 알리고 자동화 오류 글은 서버에서 40자까지로 줄인다. 새 API와 새 수집은 없다 | AdminDashboard, dashboard/*, admin-api |
| **v1.12** | 2026-12-13 | **대시보드 개편 2차** — 작업 현황 아래에 「담당별 토큰 사용량」을 넣었다(하루 환산 사용량, 최근 7일 점유율). 읽기 API `/token-usage` 신설. 값은 Service Operator가 하루 한 번 CLI로 올린다([operations_runbook §2-2](operations_runbook.md)) | AdminDashboard, TokenUsage, token-usage-api |
| **v1.11** | 2026-12-13 | **대시보드 개편 1차** — 맨 위를 「작업 현황」(작업 일지 요약과 날짜별 차트)으로 바꾸고, 기존 Q1~Q5와 ReLearn 활동은 두 칸씩 배치했다. 설명 글과 표는 "자세히"로 접었다. 읽기 API 2종(`/worklog/summary`, `/opmodel/info`) 신설. 이 문서의 나머지 부분에 남은 Q1~Q5는 옛 제목이며 §6 아래 대응표를 따른다 | AdminDashboard, WorkOverview, worklog-api, opmodel-api |
| **v1.10** | 2026-12-05 | **§9 테스트 발송 신설 · §8-6 저하 사유 코드 3종 추가** — `POST /email/send-test`는 메일 v2를 항상 렌더하고(구독자 발송 플래그 `MAIL_V2_ENABLED`와 무관) 제목에 `[TEST] `를 붙인다. 수신 주소는 정확히 1개만 받고 구독자 목록을 읽지 않는다. 사유 코드 `curation_v2_gate_empty`·`mail_v2_render_fallback`·`mail_render_abort` | admin-api.mjs, daily-email.mjs |
| **v1.9** | 2026-12-04 | **잡 상태에 `degraded` 신설 — Q1 이 거짓말을 하고 있었다** | job-run.mjs, gemini.mjs, admin-api.mjs, AdminDashboard |
| **v1.8** | 2026-12-01 | **외부 도구 3종을 본문 → LNB 하단으로 이동 · Q5 전폭화 · 「마지막 실패」에 시각 부여** — ① 외부 링크(GA4·Search Console·Firestore 콘솔)는 **지표가 아니라 링크**인데 Q5 옆 미터 자리에 서 있어 수치로 오독됐다. LNB 하단 블록(`.admin-sidebar-foot`)으로 옮기고 `menuGroups` 에는 **섞지 않았다** — 그쪽 항목은 전부 `setActiveTab` 을 부르는 `<button>` 이라 새 창으로 열리지 않는다. ② 2단 그리드(`.adm-ov-grid`·`.is-side`, 쓰임이 이 한 곳뿐)를 걷어 Q5 를 다른 섹션과 같은 전폭으로. ③ **「마지막 실패」가 시각 없이 사유만 떠서 고쳐진 뒤에도 묵은 503 이 현재형으로 읽혔다**(오너 지적). `ai-usage` 는 `lastFailAt` 을 처음부터 적고 있었고 `admin-api` 한 줄에서만 버려지고 있었다 — 노출 + `오늘 08:11` 형태로 표시. ④ `실패 N` 이 오늘이 아니라 **14일 합계**인데 창이 안 적혀 "오늘 38회 중 38회 실패"로 읽혔다 → `14일 실패 N` | AdminDashboard.jsx, AdminDashboard.css, admin-api.mjs |
| **v1.7** | 2026-11-30 | **`GET /metrics/series` 신설** — Cloud Monitoring 의 30일 일별 시계열(웹 요청수·Firestore 읽기). 우리 수집이 아니라 **GCP 가 줄곧 모아온 것**을 읽는다. 라우트 35 → 36 | admin-api.mjs, gcp-metrics.mjs |
| **v1.6** | 2026-11-30 | **`POST /daily/tracks/:date` 제거 — §4 의 "유지" 결정 철회** — 코드 주석의 **"삭제 금지"** 근거 두 가지를 반증한 뒤 지웠다: 파이프라인은 HTTP 가 아니라 `writeJSON` 으로 GCS 를 직접 쓰고, "외부 클라이언트(macOS 앱)" 는 존재하지 않는다(형제 `sylphio_mac` 은 별개 제품이고 이 계약의 흔적이 없다). Cloud Logging 30일 0건. 실제 용도는 **어드민 트랙 편집 UI 의 저장 경로**인데 그 UI 가 만들어진 적이 없어 앞으로도 0 이다 — 더 기다려 얻을 근거가 없다. 라우트 36 → **35** | admin-api.mjs, sync-daily-gcs.mjs |
| **v1.5** | 2026-11-30 | **`/ai/usage` → `/quota/usage` 개명 + Firestore 사용량 합류** — Q5 가 묻는 것은 "한도가 새고 있나" 이지 AI 만의 질문이 아니다. Firestore 수치는 **앱 계측이 아니라 Cloud Monitoring** 에서 읽는다(`firestore-usage.mjs`) — 호출부가 수십 곳이라 계측은 부분 집계가 되지만, Firestore 자신의 집계는 그렇지 않다. 서비스 계정에 `roles/monitoring.viewer` 부여. 라우트 36개 유지(개명이라 증감 없음). *(파일명은 같은 날 `gcp-metrics.mjs` 로 개명됐다 — 아래 v1.7 참조)* | admin-api.mjs, gcp-metrics.mjs |
| **v1.4** | 2026-11-29 | **`GET /ai/usage` 등재 (G3)** — AI 호출량 수집을 신설하며 라우트가 35 → 36이 됐다. §6 표를 만든 바로 다음 작업에서 쓰임새가 증명됐다 — 새 API 를 **표에 한 줄 더하는 것이 등재의 전부**가 된다 | admin-api.mjs |
| **v1.3** | 2026-11-29 | **§6 API 전수 대조 신설 (P0-4) — 명세 미등재 API 3건 등재 · `overview` 행 갱신** — `admin-api.mjs` 35개 라우트를 전수 대조해 소비 탭을 매핑했다. 미등재 3건: **`/plannersview/stats`**(G1 신설) · **`/jobs/runs`**(G2 신설) · **`/ai/translate`**. `overview` 행의 기능 요약이 구 대시보드("통계 카드·발송 추이·Top10")였던 것을 **질문 Q1~Q5 구조**로 교체하고 실제 호출 API 9종으로 정정했다. **발견 2건**: ① v1.1이 "`/builderslog/translate` 제거"라 적었으나 실제로는 **`/ai/translate`로 개칭·존치**였다(PaceNote 풀이 소비 — 지우면 완역 버튼이 죽는다) ② **`POST /daily/tracks/:date` 는 레포 전체에 호출자가 없다** — §4의 유지 사유인 GCS 동기화를 트리거하는 코드가 없고 실제 트랙 JSON은 `tech-composer`가 쓴다. 오너 판정 "전부 유지"에 따라 미조치·기록만 | admin-api.mjs, AdminDashboard |
| v1.2 | 2026-11-27 | **Waymark 그룹 신설 — 그룹 2→3·탭 8 유지** — Common에 얹혀 있던 `waymark` 탭(구 라벨 'Waymark 베타')을 **`체험신청 현황`**으로 고쳐 Waymark 그룹으로 이동. Common은 제품에 속하지 않는 것만 둔다는 경계 복원. 본 탭은 v1.0 이후 코드에만 있고 명세에 없던 누락분이라 **이번에 표에 처음 등재**했다. 사이드바가 빈 그룹의 헤더를 그리던 문제(비 super_admin에서 라벨만 뜨는 유령 섹션)도 `items.length > 0` 필터로 차단 | AdminDashboard 사이드바 |
| v1.1 | 2026-11-27 | **Builder's Log 그룹 폐지 — 그룹 3→2·탭 8→7** — `아티클 퍼블리싱` 탭과 `/builderslog/analyze·publish·translate·recent-commits·content/:slug` 제거. `/builderslog/meta`·`/stats`는 대시보드 Top10이 쓰므로 존치. v1.0의 "기능 보존" 원칙은 리런 통합 당시 전제였고, 6개월 미사용이 확인된 기능에는 적용하지 않았다 | AdminDashboard, admin-api |
| v1.0 | 2026-07-22 | 리런 통합 반영 메뉴 재편 명세 최초 작성 — 그룹 4→3(Common·Builder's Log·ReLearn)·탭 10→8, 파이프라인 탭 흡수·학습자 현황 통합, 죽은 API 제거·이메일 브랜딩 리런 전환 | AdminDashboard, admin-api, server |

---

## 1. 배경 — 왜 재편하는가

사용자향 웹은 2026-07-20 리런(ReLearn) 통폐합 Phase 1~3으로 승계가 완료되었으나(구 `/daily`·`/pacenote`는 서버 301), Admin 사이드바는 통합 전 구조(Common / Builder's Log / **Daily Digest** / **Pace Note** 4그룹 10탭)를 유지하고 있었다.

전수 조사 결과 **기능이 죽은 탭은 없다** — 리런은 별도 저장소 없이 기존 Daily·PaceNote API를 셸로 소비하므로, Admin이 관리하는 데이터(구독자·시그널/어학 콘텐츠·테크 트랙·pacenotes·AI 추천 풀)는 전부 리런 화면의 실소스다. 따라서 재편 원칙은 다음 세 가지다.

1. **기능 보존**: 탭·API 기능은 제거하지 않는다. 그룹핑과 명칭만 리런 기준으로 재구성한다.
2. **루프 기준 재그룹**: Daily Digest·Pace Note 그룹을 **ReLearn 단일 그룹**으로 병합한다.
3. **중복 통합**: 읽기 전용·동일 데이터 기반 탭(파이프라인, 유저 목표 인사이트)은 인접 탭에 흡수한다.

## 2. 메뉴 구조 (v1.0 확정)

1Depth 그룹은 **제품 단위**로 **Common → ReLearn → Waymark** 순이다.

구 Builder's Log 그룹은 2026-11-27 아티클 퍼블리싱 제거와 함께 소멸했고(그룹 3→2), 2026-11-27 Waymark 그룹 신설로 다시 3그룹이 됐다(탭 8). Waymark는 제품이 커지는 동안 승인 탭 하나가 Common에 얹혀 있던 것을 제품 그룹으로 꺼내 세운 것이다 — Common은 **제품에 속하지 않는 것**만 둔다는 경계를 복원했다.

| 그룹 | 탭 id | 라벨 | 기능 요약 | 주요 API (`/admin/api`) |
| :--- | :--- | :--- | :--- | :--- |
| Common | `overview` | 대시보드 | 상태 8칸 → 작업 현황 · 세션 비우기 · 담당별 토큰 사용량 · 자동화 실행 · 콘텐츠 조회 · 제품 이용 · ReLearn 활동 · AI 한도. 규칙은 [§10](#10-대시보드-v113-2026-12-14) | `/worklog/summary` `/opmodel/info` `/token-usage` `/session-reset` `/pipeline/status` `/pristudy/stats` `/builderslog/meta` `/builderslog/stats` `/plannersview/stats` `/jobs/runs` `/quota/usage` `/metrics/series` `/relearn/activity` `/email/logs` `/waymark/access` |
| Common | `docs` | 서비스 문서 | docs 허브 — md 인라인 편집·GitHub 커밋 | `/docs/history` `/docs/save` |
| Common | `admins` | 관리자 (super_admin 전용) | 관리자 계정 CRUD | `/admins` CRUD |
| ReLearn | `content` | 배움 콘텐츠 | 서브탭 3종 — 아래 §3-1 | `/daily/*` |
| ReLearn | `subscribers` | 구독·발송 | 구독자·발송 이력·테스트 발송·CSV | `/subscribers*` `/email/*` |
| ReLearn | `pacenotes` | 학습자 현황 | Pacer 테이블 + 목표 인사이트(통합) — §3-2 | `/pacenotes/users` `/pacenotes/insights` |
| ReLearn | `pacenote_pool` | AI 추천 풀 | 추천 궤도 풀 CRUD · 목표 ko→en·ja AI 완역 | `/pacenotes/pool` `/ai/translate` |
| Waymark | `waymark` | 체험신청 현황 (super_admin 전용) | 초대제 체험 신청 목록·승인/거절 | `/waymark/access` `/waymark/access/:uid/approve`·`/reject` |

## 3. 통폐합 상세

### 3-1. `content` — 배움 콘텐츠 (서브탭 3종)

리런 "배움 스테이지"의 콘텐츠 소스를 한 탭에서 관리한다. **기본 서브탭은 `track`** — 매일 자동 생성되는 운영 대상이 우선이다(구 기본값 `legacy`에서 교체).

| 서브탭 id | 라벨 | 내용 | 저장소 |
| :--- | :--- | :--- | :--- |
| `track` | 테크 트랙 | tech-composer 산출물 모니터링·수동 생성 트리거·검수 | GCS `daily/junior_·senior_*.json` |
| `legacy` | 수동 콘텐츠 | IT 시그널·AI 프롬프트·어학 문장 CRUD (이메일 발송 소스 겸용) | Firestore `daily_signals` `study_content` |
| `pipeline` | 수집 파이프라인 | Collector 상태·최근 7일 수집 현황 (읽기 전용) | GCS `daily/index.json` |

> 구 독립 탭 `pipeline`은 추가 API 없이 overview의 `/pipeline/status` 응답을 재표시하던 화면이므로 서브탭으로 흡수했다. 장기적으로 이 서브탭을 컴포저 4종(collector·composer·study·tech·pacenote) 통합 모니터로 확장할 수 있다.

### 3-2. `pacenotes` — 학습자 현황 (2탭 → 1탭)

구 `pacenotes`(Pacer 현황)와 `pacenote_insights`(유저 목표 인사이트)는 모두 읽기 전용이며 동일한 `pacenotes/{uid}/weeks` 컬렉션의 상이한 집계였다. 한 탭에서 **상단 = 유저별 주차·미션 테이블, 하단 = 커스텀 목표 인사이트 섹션**으로 통합한다. 인사이트의 poolStats는 AI 추천 풀 탭에도 표시되므로 정보 손실이 없다.

### 3-3. 구 → 신 매핑

| 구 (그룹 / 탭) | 신 (그룹 / 탭) |
| :--- | :--- |
| Daily Digest / 구독 및 이메일 발송 | ReLearn / 구독·발송 |
| Daily Digest / 콘텐츠 관리 (legacy 기본) | ReLearn / 배움 콘텐츠 (track 기본) |
| Daily Digest / 파이프라인 (독립 탭) | ReLearn / 배움 콘텐츠 › 수집 파이프라인 서브탭 |
| Pace Note / Pacer 현황 | ReLearn / 학습자 현황 (상단) |
| Pace Note / 유저 목표 인사이트 | ReLearn / 학습자 현황 (하단 통합) |
| Pace Note / AI 추천 풀 관리 | ReLearn / AI 추천 풀 |

## 4. 함께 정리한 부채

| 항목 | 조치 | 근거 |
| :--- | :--- | :--- |
| `PUT /admin/api/profile` | **제거** | 프론트가 Firebase Identity Toolkit REST를 직접 호출하도록 변경된 뒤 완전 미사용(죽은 API) |
| `POST /admin/api/daily/tracks/:date` | ~~유지 + 용도 주석 명시~~ → **제거 (2026-11-30)** | v1.0 의 유지 사유는 **"웹 ReLearn 이 소비하므로"** 였는데 그것은 **GCS 산출물**에 대한 이야기였지 이 엔드포인트에 대한 이야기가 아니었다. 코드 주석은 "외부 클라이언트(macOS 앱)·파이프라인 전용이므로 **삭제 금지**" 라고 적고 있었으나 **두 근거가 모두 반증됐다** — ① 파이프라인은 `writeJSON` 으로 GCS 를 직접 쓴다(HTTP 경유 안 함) ② 형제 디렉터리의 macOS 프로젝트는 `sylphio_mac`(별개 제품) 하나이고 이 계약의 흔적이 없다. Cloud Logging **30일 요청 0건**(같은 경로 패밀리의 GET 은 정상 기록 — 로그 누락이 아니다). 실제 용도는 `sync-daily-gcs.mjs` 머리말대로 **어드민 트랙 편집 UI 의 저장 경로**인데, 그 UI 가 만들어진 적이 없다(검수 모달은 읽기 전용). 함께 제거: `getDailyGcsSync()` · `makeCloudflarePurge()` · `sync-daily-gcs.mjs` 107줄 |
| 발송 메일 CTA `…/daily/${date}` | `…/relearn/daily/${date}`로 전환 | 301 의존 제거 + 리런 브랜딩 — [product_strategy \\#Phase E](../relearn/product_strategy.md)의 "유일한 파이프라인 접점" 해소 |
| 메일·언서브 페이지 "Daily Digest" 문구 | ReLearn 브랜딩으로 교체 | 승계 후 명칭 일원화 |

## 5. 운영 참고 (불변 사항)

- 마운트: `/admin/api`(admin-api.mjs), rate limit 15분/100, JSON 1mb — `server.mjs`.
- 인증: Firebase 토큰 + `admin_config/settings.admins` 화이트리스트(`requireAdmin`), `admins` 탭은 `super_admin` 롤 전용.
- 사용자향 API(`/api/study`, `/api/pacenote`, `/api/daily/*`, `/api/subscribe*`)는 본 재편과 무관하게 현행 유지.
- 고아 컴포넌트 4종(DailyIntro·DailyCalendar·PaceNoteWeeklyCalendar·PaceNoteChronoRibbon)은 [task_backlog 6-1](task_backlog.md) 결정(보존, 6개월 후 재검토)에 따라 본 재편 범위에서 제외.

## 6. API 전수 대조 (P0-4 · 2026-11-29)

v1.2에서 **`waymark` 탭이 코드에만 있고 명세에 없던** 누락을 발견했습니다. 같은 종류의 드리프트가 API에서도 일어나는지 전수 대조한 결과 **3건이 명세에 없었습니다.** 아래가 `admin-api.mjs`가 노출하는 **36개 라우트 전부**이며(2026-11-30 `POST /daily/tracks/:date` 제거 후 `/metrics/series` 추가), 이 표가 있으면 다음 누락은 표에 없는 줄로 즉시 드러납니다.

대시보드 제목 대응(2026-12-14): Q1 = 자동화 실행 · Q2 = 맨 위 상태 7칸 · Q3 = 제품 이용 · Q4 = 콘텐츠 조회 · Q5 = AI 한도.

| 라우트 (`/admin/api` 하위) | 메서드 | 소비처 |
| :--- | :--- | :--- |
| `/auth/verify` | GET | 전역 — 로그인 직후 롤 확인 |
| `/profile` | GET | 전역 — 프로필 모달 |
| `/stats` | GET | 없음 — 2026-12-14부터 대시보드가 부르지 않는다. 서버에는 남아 있다 |
| `/pipeline/status` | GET | `overview` · `content` › 수집 파이프라인 |
| `/pristudy/stats` | GET | `overview` |
| `/builderslog/meta` | GET | `overview` — Q3 편수 · Q4 조회 랭킹 |
| `/builderslog/stats` | GET | `overview` — Q4 |
| **`/plannersview/stats`** | GET | `overview` — Q4 **(신규 · G1에서 신설, 명세 미등재분)** |
| **`/jobs/runs`** | GET | `overview` — Q1 14일 상태 격자 **(신규 · G2에서 신설, 명세 미등재분)** |
| **`/quota/usage`** | GET | `overview` — Q5 전체(AI 호출량 · 체험 캡 · **Firestore 사용량**). 2026-11-29 `/ai/usage` 로 신설했다가 **2026-11-30 개명** — Firestore 까지 답하게 되면서 `ai` 라는 이름이 쓰임보다 좁아졌다(§10-5) |
| **`/metrics/series`** | GET | `overview` — Q3 웹 요청수 · Q5 Firestore 읽기 **30일 추세**. 출처는 Cloud Monitoring(우리 수집이 아니다) **(신규 2026-11-30)** |
| **`/worklog/summary`** | GET | `overview` — 작업 현황. 열람 권한은 `/worklog` 월 조회와 같다. 이력·메모는 읽지 않고, 조회마다 1,000건 상한(닿으면 `truncated`), `no-store` **(신규 2026-12-13)** |
| **`/opmodel/info`** | GET | `overview` — 운영 체계 한 줄. 열람 권한은 `/opmodel`과 같다. 판 이름(`v숫자`)과 개정 시각만 돌려준다, `no-store` **(신규 2026-12-13)** |
| **`/session-reset`** | GET | `overview` — 세션 비우기. 열람 권한은 `/opmodel`과 같다. `session_reset/current` 문서 하나를 정한 항목만 검사해 돌려주고(모양이 다르면 `null`), `no-store`. 쓰는 API는 없다 **(신규 2026-12-22)** |
| **`/token-usage?from=&to=`** | GET | `overview` — 담당별 토큰 사용량. 열람 권한은 `/opmodel`과 같다. 최대 92일, 담당별 환산만 돌려준다, `no-store`. 쓰는 API는 없다 **(신규 2026-12-13)** |
| `/email/logs` | GET | `overview` · `subscribers` |
| `/waymark/access` | GET | `waymark` · `overview`(Q2 승인 대기 건수) |
| `/waymark/access/:uid/approve` | POST | `waymark` |
| `/waymark/access/:uid/reject` | POST | `waymark` |
| `/docs/history` | GET | `docs` |
| `/docs/save` | POST | `docs` |
| `/admins` | GET · POST | `admins` (super_admin) |
| `/admins/:uid` | PUT · DELETE | `admins` (super_admin) |
| `/daily/content` | GET · POST | `content` › 수동 콘텐츠 |
| `/daily/content/:date` | PUT | `content` › 수동 콘텐츠 |
| `/daily/tracks/status` | GET | `content` › 테크 트랙 |
| `/daily/tracks/job-status` | GET | `content` › 테크 트랙 |
| `/daily/tracks/run` | POST | `content` › 테크 트랙 (수동 생성 트리거) |
| `/daily/tracks/:date` | GET | `content` › 테크 트랙 (검수 모달) |
| `/subscribers` | GET | `subscribers` |
| `/subscribers/export` | POST | `subscribers` (CSV) |
| `/email/send-test` | POST | `subscribers` |
| `/pacenotes/users` | GET | `pacenotes` |
| `/pacenotes/insights` | GET | `pacenotes` |
| `/pacenotes/pool` | GET · PUT | `pacenote_pool` |
| **`/ai/translate`** | POST | `pacenote_pool` — 목표 ko → en·ja 완역 **(명세 미등재분 · 아래 발견 1)** |

### 발견 1 — v1.1의 "`/builderslog/translate` 제거"는 정확하지 않았다

v1.1 행은 `/builderslog/analyze·publish·translate·recent-commits·content/:slug` **5건을 제거**했다고 적었습니다. 그중 `translate`는 **제거가 아니라 `/ai/translate`로 개칭·존치**했습니다 — AI 추천 풀의 목표 완역이 같은 핸들러를 쓰고 있어서 지우면 그 버튼이 죽습니다.

이름이 `/builderslog/translate`였던 것이 문제의 원인이었습니다. **번역은 Builder's Log의 기능이 아니라 공용 기능인데 이름이 한 섹션에 묶여 있었고**, 그래서 ① 다른 섹션(PaceNote 풀)이 남의 경로를 호출하는 상태였고 ② 그 섹션을 지울 때 "같이 지우면 된다"고 읽혔습니다. 이름이 쓰임보다 좁을 때 생기는 사슬이며 [design_system §10-5](design_system.md)에 규범으로 등재했습니다.

### 발견 2 — `POST /daily/tracks/:date` 는 호출자가 없었다 → **제거됨(2026-11-30)**

레포 전수 검색 결과 이 라우트를 호출하는 코드가 **프론트·파이프라인·서버 어디에도 없습니다**(`GET` 은 검수 모달이 씁니다). §4의 유지 사유는 "어드민 콘텐츠 수정을 트랙 피드 GCS JSON으로 동기화하는 write 경로"였지만, **그 동기화를 트리거하는 호출이 없으므로 경로는 실행되지 않습니다.** 실제 트랙 JSON은 `tech-composer`가 파이프라인에서 직접 쓰고 있습니다.

**조치하지 않았습니다** — 오너 판정이 "일단 전부 유지"(2026-11-29)이고, 미호출은 **미사용의 증거이지 제거의 근거가 아닙니다**(외부 호출자가 있을 수 있습니다). P0-2 사용량 근거가 모이면 판단 대상입니다.


---

## 8. 잡 상태 `degraded` — "성공"과 "돌긴 했으나 내용이 기본값"을 가른다 (v1.9, 2026-12-04)

### 1) 무엇이 틀려 있었나
2026-12-01, Gemini 503 으로 SIGNAL 스코어링 4배치가 전부 기본점수(S~L 전부 2점)로
떨어졌다. 그런데 `composer` 는 exit 0 으로 끝났고 `job_runs` 에는 `status: 'success'`
가 적혔다. 결과:

- Q1 의 그날 `composer` 칸은 **초록**이었다
- Q1 요약문은 **"잡 N종 중 M종이 오늘 정상입니다"** 라고 말했다
- 그날 뉴스레터 아티클 순위는 사실상 **무작위**였다

**"오늘 자동화가 다 돌았나"를 묻는 패널이 그 질문에 거짓으로 답하고 있었다.**
우리가 알아챈 건 한도 패널(Q5)의 실패 카운트라는 **우연**이었다 — 품질 사고를
한도 지표가 알려준 셈이다.

원인은 `jobsOk` 한 줄이었다. `jobs.filter((j) => !j.bad && j.everRan)` 이고
`bad` 는 `status === 'failed'` 뿐이라, **던지지 않고 기본값으로 대체한 실행은
전부 정상으로 집계됐다.**

### 2) 폴백은 유지한다
`scoreArticles` 의 주석 "발송 보장"은 **옳은 제품 결정**이다 — 순위가 엉성한
뉴스레터가 안 나가는 뉴스레터보다 낫다. 문제는 폴백이 아니라 폴백이
**보이지 않는** 것이었다. 그래서 막지 않고 **드러낸다**.

### 3) 설계
`job-run.mjs` 가 `reportDegraded(무엇, 건수)` 를 내보내고, `withJobRun` 이 종료
시점에 그것을 읽어 상태를 정한다.

| 상태 | 뜻 |
| :--- | :--- |
| `success` | 정상 종료, 저하 보고 없음 |
| **`degraded`** | 정상 종료했으나 내용 일부가 기본값으로 대체됨 |
| `failed` | 예외로 종료 (저하까지 겪었다면 그 기록도 함께 남는다) |
| `running` | 시작했으나 종결 기록이 없음 |

**반환값이 아니라 보고 채널인 이유**: 폴백이 일어나는 자리(`lib/gemini.mjs` 의
`scoreArticles`·`generateComments`·`generateEditorNote`)는 `withJobRun` 에서 멀다.
반환값으로 올리려면 그 사이 호출 사슬이 **전부** 저하 사실을 들고 와야 하고,
한 군데만 빠뜨려도 다시 조용해진다. 한 프로세스 = 한 잡 실행이라 모듈 수준
누적이 안전하다.

**건수를 함께 적는 이유**: `1/22` 와 `16/22` 는 다른 사건이다. Q1 은
`성능 저하 — SIGNAL 스코어링 16건` 처럼 무엇이 몇 건인지까지 말한다.

**`merge: true` 함정**: 문서 1개 = (잡, 날짜) 1칸이라, 저하 없는 재실행에서
`degraded: null` 을 **명시적으로 쓰지 않으면** 앞 실행의 저하가 남아 Q1 이 계속
'성능 저하'를 띄운다. `degradedPatch()` 가 항상 두 필드를 쓴다.

### 4) 두 패널의 분업
- **Q1 — "내용이 상했나"**: `degraded` 상태와 건수. 피해를 말한다.
- **Q5 — "한도가 새고 있나"**: `시도 실패` (개명). **시도** 단위라 재시도로
  흡수된 것도 들어가며, 그 자체로는 장애가 아니다. 소모를 말한다.

구 라벨 `실패 N` 은 오늘·14일 창이 섞여 읽혔고(실제로 "오늘 38회 중 38회 실패"로
오독됐다), 무엇보다 **흡수된 재시도와 실제 피해를 구분하지 못했다.**
1순위 모델이 503이면 2순위로 넘기는 것이 현재 전략이므로 시도 실패는 설계상
0이 되지 않는다 — 구분하지 않으면 영영 양치기 소년이 된다.

### 5) 상태색 제약
design_system §10-2 가 상태색을 **선언된 3종**(green·orange·red)으로 묶고 있어
네 번째 색을 만들 수 없다. 그래서 **주황을 `degraded` 에 넘기고 `running` 은
색을 쓰지 않는다**(무채 + 아웃라인) — `running` 은 종결 상태가 아니라 일시
상태이고, 경보색을 쓸 이유가 없다. 범례와 행 끝 문구가 색 단독 판독을 막는다.

### 6) 저하 사유 코드 (2026-12-05 추가)
ReLearn 개편 2·6단계가 `reportDegraded`에 넘기는 이름이다. Q1에 `what`으로 그대로 뜬다. 대응은 [operations_runbook §3-1](operations_runbook.md).

| `what` | 보고 위치 | 뜻 |
| :--- | :--- | :--- |
| `curation_v2_gate_empty` | `ScoringService.prepareCurationPool` | `CURATION_V2` 켜진 날 R 관문 통과 0개 → 그날만 v1 선정. 건수 = 탈락 수 |
| `mail_v2_render_fallback` | `daily-email.prepareDailyEmail` | 메일 v2 렌더 실패 → v1 템플릿으로 발송 |
| `mail_render_abort` | 〃 | v2·v1 모두 렌더 실패 → 그날 발송 중단(Pending 락 전) |

## 9. 테스트 발송 — `POST /email/send-test` (v1.10, 2026-12-05)

**UI 위치**: ReLearn → 구독·발송(`subscribers` 탭) → **수동 이메일 발송 (테스트)**.

| 항목 | 동작 |
| :--- | :--- |
| 수신자 | 요청 본문 `to` **정확히 1개**. 쉼표·세미콜론·공백·꺾쇠가 섞이면 400("주소 1개만") — nodemailer가 여러 주소에 모두 보내는 것을 막는다 |
| 구독자 목록 | **읽지 않는다.** 이 경로는 `subscribers`를 조회하지 않는다 |
| 템플릿 | **항상 메일 v2**(`renderDailyEmailForTest`). 구독자 발송 플래그 `MAIL_V2_ENABLED`와 무관하고, 실패해도 v1로 폴백하지 않고 500으로 오류를 드러낸다 |
| 제목 | v2 제목 앞에 `[TEST] ` |
| 데이터 | 오늘(KST) `daily_signals`·`study_content` + GCS `daily/junior_{오늘}.json`의 첫 카드(실패하면 트랙 카드만 생략) — 정기 발송과 같은 인자 조립(`buildDailyEmailParams`) |
| 기록 | `email_logs`에 쓰지 않는다(정기 발송의 중복 방지 락과 무관) |

## 10. 대시보드 (v1.13, 2026-12-14)

코드는 `src/components/admin/dashboard/`에 있다. 값은 `AdminDashboard.jsx`가 한 번에 불러오고 화면 부품은 스스로 조회하지 않는다. 탭을 바꿔도 다시 부르지 않는다.

### 1) 배치

| 화면 폭 | 모양 |
| :--- | :--- |
| 1,200px 이상 | 탭 없이 여덟 영역을 모두 펼친다. 세션 비우기는 작업 현황 바로 아래에 한 줄로 놓는다. 본문 폭이 1,400px 이상이면 그 아래의 여섯 영역을 둘씩 나란히 놓는다 |
| 1,199px 이하 | 상태 8칸 아래를 탭 4개로 나눈다 — 작업(작업 현황, 토큰), 운영(세션 비우기, 자동화, AI 한도), 콘텐츠(콘텐츠 조회), 이용(제품 이용, ReLearn) |

열린 탭은 주소의 `?view=`에 적는다. `work`, `ops`, `content`, `use`만 받고, 모르는 값이나 같은 이름이 두 번 온 주소는 작업 탭으로 연다. 받은 글자는 화면이나 조회에 쓰지 않는다. 탭을 바꿔도 방문 기록은 늘지 않는다. 탭에서 Tab 키를 누르면 탭 본문으로 들어간다.

### 2) 맨 위 상태 8칸

| 칸 | 빨강 `×` | 주황 `!` | 회색 | 누르면 |
| :--- | :--- | :--- | :--- | :--- |
| 비울 세션 (운영 열람 권한만) | – | 급함이 있음, 30분 넘게 갱신 안 됨(숫자는 `–`) | 비우기 좋음만 있음 · 급함·비우기 좋음이 없고 메모 먼저만 있음(숫자는 메모 먼저 수, 글은 PC "메모 FD 외 1"·좁은 화면 "메모 FD +1") | 세션 비우기(1,199px 이하는 운영 탭으로 바뀜) |
| 날짜 지난 일 | – | 1건 이상 | – | 작업 현황 |
| 내 확인 대기 | – | – | 1건 이상 | 작업 일지(육안 QA 대기) |
| 체험신청 승인 (super_admin만) | – | – | 1명 이상 | 체험신청 현황 |
| 자동화 | 오늘 실패 | 기록 없음, 실행 끊김, 끝나지 않음, 성능 저하 | 오늘 실행 전 | 자동화 실행 |
| 메일 발송 실패 | 최근 7일 안 | – | 7일보다 오래됨 | 구독·발송 |
| AI 호출 실패 | – | 오늘 실패했고 아직 복구 안 됨 | – | AI 한도 |
| 체험 한도 | – | 곧 다 쓸 사람이나 다 쓴 사람이 있음 | – | AI 한도 |

- 해당하는 것이 없으면 초록 체크다. 회색은 할 일이거나 아직 때가 아닌 것이라 탭에 표시를 붙이지 않는다.
- 자동화 칸에 주황 조건이 겹치면 가장 급한 하나를 적고 나머지는 "외 N종"으로 센다. 순서는 표에 적힌 순서다.
- 본문 폭이 1,100px 미만인 PC 에서는 긴 이름이 잘리므로 칸 이름을 짧은 이름(chip)으로 적는다.
- 자동화의 예정 시각과 여유 시간은 `jobSchedule.mjs`가 정한다. Cloud Scheduler의 시각을 바꾸면 이 파일도 고친다([operations_runbook §1-1](operations_runbook.md)).

### 3) 불러오지 못한 값

- 숫자 자리에 0이 아니라 `–`를 적고, 영역에는 무엇을 못 불러왔는지와 「다시 불러오기」를 둔다. 누르면 그 영역의 조회만 다시 부른다. 자동화와 AI 한도는 판정 기준 시각이 하나라 함께 부른다.
- 조회 API는 실패하면 200 응답에 `unavailable: true`를 담는다. 원래 오류 글은 응답에 넣지 않는다.
- 콘텐츠 조회는 두 곳 중 하나만 실패하면 남은 쪽만 그리고 합계를 `–`로 적는다. Builder's Log 글 목록만 실패하면 「새 글」을 `–`로 적고 제목 자리에 글 주소를 둔다.
- 「다시 불러오기」를 누른 뒤 버튼이 사라지면 초점을 그 영역의 제목으로 옮긴다.
- 자동화 오류 글은 서버에서 번호만, 또는 이메일과 비밀값을 가린 글의 앞 40자까지만 보낸다(`pipeline/src/lib/redact.mjs`).

### 4) 권한

작업 현황은 작업 일지, 토큰 사용량·세션 비우기와 운영 체계 판은 운영 체계 화면과 같은 권한을 서버가 검사한다. 체험신청 승인은 super_admin만 본다. 권한이 없는 값은 부르지도 그리지도 않는다.

### 5) 세션 비우기 (v1.15, 2026-12-22)

세션(역할)마다 지금 대화 길이를 보여 주고, 비울 때를 알린다. 판정과 숫자의 정본은 `src/data/sessionReset.mjs`이고, Mac 의 측정 프로그램과 이 화면이 함께 쓴다. 측정·알림·설치는 [operations_runbook §2-3](operations_runbook.md).

| 상태 | 조건(대화 길이 = 마지막 답의 입력 + 캐시 읽기 + 캐시 쓰기) | Mac 알림 |
| :--- | :--- | :--- |
| 오래 쉼 | 마지막 활동 뒤 12시간을 넘김. 길이와 관계없이 이것이 먼저다 | 없음 |
| 급함 | 30만 이상. 인계 메모가 낡았으면 "인계 메모 먼저"를 붙인다 | 처음 한 번, 비울 때까지 마지막 알림 뒤 2시간마다(정확히 2시간 포함). 소리 있음 |
| 일하는 중 | 20만 이상 30만 미만, 마지막 활동 뒤 10분 이하 | 없음 |
| 비우기 좋음 | 20만 이상 30만 미만, 10분을 넘게 쉼, 인계 메모가 새것 | 대화마다 한 번 |
| 메모 먼저 | 20만 이상 30만 미만, 10분을 넘게 쉼, 인계 메모가 낡음 | 없음 |
| 여유 | 20만 미만 | 없음 |

- 인계 메모(`~/PriSincera-ops/handoff/<역할>.md`)는 고친 시각이 마지막 활동 30분 전과 같거나 그 뒤면 새것이다. 파일이 없으면 낡음이다.
- 같은 역할의 대화가 여럿이면 **시작 시각이 가장 늦은 것**을 쓴다. `/clear` 하는 그 초에 이름이 든 새 기록 파일이 생기므로, 첫 답 전에도 방금 비운 대화(길이 0)가 잡힌다.
- 알림은 08:00~23:30(양 끝 포함)에만 띄운다. 그 밖에는 고르지 않고, 08:00 뒤 첫 실행 때 그때 상태로 다시 판정한다.
- 화면: 맨 위에 "지금 비울 세션 N개"와 급함·비우기 좋음·메모 먼저 개수, 아래에 역할마다 길이 막대(세로선 20만·30만, 끝 약 37만), 상태, 마지막 비우기(대화 시작), 인계 메모 시각. 줄은 상태 순서(급함 → 비우기 좋음 → 메모 먼저 → 일하는 중 → 여유 → 오래 쉼), 같으면 긴 것부터.
- 맨 위 「비울 세션」 칸은 아래 순서에서 처음 맞는 줄을 쓴다(2026-12-22 PD·디자이너, QC 관찰). 메모 먼저는 인계 메모만 쓰면 바로 비울 수 있는 할 일이라 초록 "없음"으로 두지 않는다.

| 순서 | 조건 | 색 | 숫자 | 아래 글 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 30분을 넘게 갱신 없음 | 주황 `!` | `–` | 갱신 안 됨 |
| 2 | 급함이 있음 | 주황 `!` | 급함 + 비우기 좋음 | 첫 이름 외 N(급함 먼저) |
| 3 | 비우기 좋음이 있음 | 회색 | 비우기 좋음 | 첫 이름 외 N |
| 4 | 메모 먼저만 있음 | 회색 | 메모 먼저 | 메모 첫 짧은 이름 외 N(「메모 FD 외 1」. 긴 이름은 「먼저」를 빼도 1,200·1,440 에서 두 줄로 꺾여 PC 도 짧은 이름, 칸 위 회색 상태가 메모 먼저를 말한다. 좁은 화면은 「메모 FD +1」, 360 에서 꺾이지 않게 이 글에서만 「AD 2」를 「AD2」로) |
| 5 | 그 밖 | 초록 체크 | 0 | 비울 세션 없음 |

- 영역 제목도 같은 순서를 따른다: "지금 비울 세션을 알 수 없습니다"(갱신 없음) → "지금 비울 세션 N개"(급함 + 비우기 좋음) → "인계 메모부터 쓸 세션 N개"(메모 먼저만 있음) → "지금 비울 세션이 없습니다". 칸은 할 일이 있다는데 제목이 없다고 하지 않게 한다(2026-12-22 PD).
- 화면을 켜 둔 채로도 1분마다 이 칸과 영역의 「갱신 안 됨」을 다시 판정한다. 값은 다시 부르지 않는다.
- 30분을 넘게 갱신이 없으면 상태와 개수를 `–`로 비우고 "갱신 안 됨(Mac이 꺼져 있을 수 있음)"을 적는다. 막대는 마지막으로 잰 값이다.
- 1,199px 이하에서는 운영 탭 맨 위에 둔다. 급함·비우기 좋음·메모 먼저만 펴고 나머지는 「나머지 N개 보기」(펼친 줄이 없으면 「세션 N개 보기」)로 접는다. 화면을 돌려 PC 배치로 바뀔 때 세션 비우기를 보던 중이면 그 영역으로 간다(다른 운영 탭 영역은 예전처럼 자동화 실행으로).
- 주간 한도 사용률은 넣지 않았다. 터미널 상태 줄에만 넘어오는 값인데 이 Mac 의 세션은 모두 편집기에서 돌고, 세션 기록에도 남지 않는다(2026-12-22 확인).
