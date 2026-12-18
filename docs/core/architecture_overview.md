---
status: active
domain: Core
last_updated: 2026-12-17
version: v1.7
target_files:
  - server.mjs
  - pacenote-api.mjs
  - admin-api.mjs
  - pipeline/src/composer.mjs
  - pipeline/src/services/ScoringService.mjs
  - pipeline/src/services/CandidatePoolService.mjs
  - pipeline/src/services/MailService.mjs
  - pipeline/src/lib/daily-email.mjs
  - cloudbuild.yaml
---

# 전체 아키텍처 개요 (Architecture Overview)

> 흩어진 인프라·모듈을 **한 장으로 조망**하기 위한 문서. 신규 개발자는 [service_overview](service_overview.md) 다음으로 이 문서를 읽으세요.

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| **v1.7** | 2026-12-17 | **다이어리 주소 이전** — SPA 라우트 `/thinkers-diary`·`/thinkers-diary/today`·`/thinkers-diary/daily/:date`, 옛 `/relearn`·`/daily`·`/pacenote`는 서버 301(쿼리 유지). 주소 상수 정본은 `pipeline/src/lib/diaryPath.mjs`(웹·파이프라인 이미지 공용) | §1 |
| **v1.6** | 2026-12-05 | **ReLearn UX 개편 2~6단계 반영** — SPA에 `/relearn/today`(앱, noindex) 추가, Firestore `daily_signal_candidates` 추가, §3-1 신설: 큐레이션 v2 플래그(`CURATION_V2`, 현재 off)와 메일 v2 발송 경로(`prepareDailyEmail` 렌더 가드, `MAIL_V2_ENABLED=true`) | §1, §2, §3-1 |
| **v1.5** | 2026-11-30 | **monitor 잡 제거** — 계층도와 잡 일람에서 `monitor(주간)` 삭제. Cloud Run Job·Cloud Scheduler·Secret 전부 삭제됨 | monitor 은퇴 |
| v1.0 | 2026-06-24 | 전체 스택·데이터 흐름·파이프라인 맵 최초 정의 | Architecture |
| v1.1 | 2026-07-22 | **리런 통합·실측 정합** — SPA 라우트에서 구 `/daily`·`/pacenote`를 301 표기로 전환, 유령 `builderslog-api.mjs` 참조를 실제 구조(server.mjs 인라인 + admin-api)로 정정 | §1, §2 |
| v1.4 | 2026-09-22 | Planner's View IA 전환 — 루트=목록(`PlannersView.jsx`) + 퍼머링크 상세(`PlannersViewDetail.jsx`)로 분리, 시리즈 정본 `plannersViewSeries.json` 추가 | §1, §2 |
| v1.3 | 2026-08-31 | **Planner's View 신설 반영** — SPA 라우트 맵에 `/planners-view` 추가. 섹션 메타(`plannersViewMeta.json`)는 Builder's Log와 동일하게 server.mjs가 사이트맵·SEO 프록시용으로 로드하며, 조회수 API는 두지 않음 | §1, §2 |
| v1.2 | 2026-08-02 | **비용/인프라 실측 정합** — `prisincera-web` min-instances 0(scale-to-zero) + 결제 안전장치(예산·킬스위치) 반영, §4 스케줄 실측 정정(composer 08:00·monitor 매일 08:30·중복 제거) | §1, §4 |

---

## 1. 스택 한눈에

```
┌─────────────────────────── 사용자(브라우저) ───────────────────────────┐
│  React + Vite SPA  /thinkers-diary(랜딩) /thinkers-diary/today(앱)  /planners-view          │
│                    /builders-log  /sylphio  /waymark  /admin                     │
│  (구 /daily·/pacenote → /thinkers-diary 서버 301 — 2026-07-20 리런 승계)                │
└───────────────────────────────┬─────────────────────────────────────────┘
                                 │ Firebase Hosting (rewrite "**") · 자동 SSL
                                 │ (2026-09 LB 대체 — infrastructure_2026-09.md)
┌────────────────────────────────▼─────────────────────────────────────────┐
│  Cloud Run: prisincera-web  ──  server.mjs (Express)                       │
│   · 정적 dist/ 서빙(SPA)                                                    │
│   · API 라우터 마운트:                                                      │
│       /api/daily/*            (GCS/Firestore 프록시, 트랙 피드)            │
│       /api/pacenote/*         → pacenote-api.mjs (Firebase Auth 필요)      │
│       /admin/api/*            → admin-api.mjs (관리자 인증)                 │
│       /api/study/*            → study-api.mjs (어학, 별칭 /api/pristudy)    │
│       /api/builderslog/:slug/view (server.mjs 인라인 — 조회수)              │
│       /api/subscribe, /api/daily/index …                                   │
└──────┬───────────────────────────────┬───────────────────────────┬────────┘
       │                               │                           │
┌──────▼──────┐               ┌────────▼────────┐          ┌────────▼────────┐
│  Firestore  │               │  GCS (버킷)      │          │  Gemini API     │
│ pacenotes / │               │ daily/*.json     │          │ (무료 티어 키,   │
│ daily_signals│              │ junior_·senior_  │          │  Secret Manager) │
│ study_content│              │ index.json,      │          │ lib/gemini.mjs   │
│ subscribers /│              │ recommendations… │          └─────────────────┘
│ config / …   │              └──────────────────┘
└──────────────┘
       ▲
       │ (새벽 배치 생성·배포)
┌──────┴───────────────────────── 파이프라인 (Cloud Run Jobs, pipeline/src) ──┐
│  collector(RSS 수집) → composer(스코어링·이메일·GCS 배포)                    │
│  study-composer(어학) · tech-composer(트랙 하이브리드) · pacenote-composer   │
└────────────────────────────────────────────────────────────────────────────┘
```

> **비용/결제 안전장치 (2026-08-02)**: `prisincera-web`는 **min-instances 0**(유휴 시 scale-to-zero)로 저트래픽 상시비용을 제거했다. 여기에 **예산 가드레일 ₩10,000**(50/90/100% 경보)과 **무인 킬스위치**(예산 100% 초과 시 Cloud Function `billing-killswitch`가 billing 자동 해제)로 "결제 폭탄"을 차단한다. 운영 절차는 [operations_runbook §4-b](operations_runbook.md).

## 2. 핵심 구성요소

| 레이어 | 구현 | 비고 |
| :--- | :--- | :--- |
| **프론트엔드** | `src/` React + Vite SPA | 라우트별 lazy chunk. 마크다운은 `react-markdown`+`remark-gfm`+`rehype-highlight` |
| **호스팅 진입** | **Firebase Hosting** → rewrite `**` → Cloud Run | 무료·커스텀 도메인·자동 SSL. 2026-09 LB 대체([infrastructure_2026-09](infrastructure_2026-09.md)) |
| **웹 서버** | `server.mjs` (Express, Cloud Run `prisincera-web`) | dist 서빙 + API 라우터 마운트 + GCS 프록시 |
| **API 모듈** | `pacenote-api.mjs` · `admin-api.mjs` · `study-api.mjs` | 라우터 단위 분리. Builder's Log는 조회수만 server.mjs 인라인, 발행·통계는 admin-api 내 `/builderslog/*`. **Planner's View는 API 없음** — 정적 마크다운 + 메타 JSON만(조회수·어드민 발행 미지원, [publishing_guide §5](../planners-view/publishing_guide.md)) |
| **DB** | **Firestore** | `pacenotes/{uid}/weeks/{weekId}`, `daily_signals`, `daily_signal_candidates`(채점 후보 풀, 90일), `study_content`, `subscribers`, `config`, `admin_config`, `email_logs` 등 |
| **정적 콘텐츠** | **GCS** (직접 서빙, CDN 없음) | `daily/${date}.json`(signal+study), `daily/junior_·senior_${date}.json`(트랙), `daily/index.json` |
| **파이프라인** | `pipeline/src/*` → Cloud Run Jobs | `lib/rss.mjs`(수집), `lib/gemini.mjs`(AI), `lib/storage.mjs`(GCS) |
| **AI** | Gemini (`callGemini`) | 무료 티어, Secret Manager `GEMINI_API_KEY`. 일일 할당량 대응(재시도 중단) — [api_usage_analysis](api_usage_analysis.md) |
| **인증** | Firebase Auth (idToken) | PaceNote/Admin 보호. [authentication_architecture](authentication_architecture.md) |
| **배포** | Cloud Build(`cloudbuild.yaml`) → Cloud Run(web) + Cloud Run Jobs | 잡 이미지 갱신은 빌드 후반 단계 |

## 3. 두 갈래 데이터 흐름

1. **콘텐츠(읽기) 흐름**: 새벽 파이프라인이 RSS 수집·AI 가공 → **GCS/Firestore**에 배포 → 클라이언트가 `server.mjs` API(`/api/daily/*`)로 받아 렌더. (트래픽 비용 ≈ 0)
2. **사용자 데이터(쓰기) 흐름**: Today's Run 할 일·회고(저장소는 PaceNote)는 클라이언트 → `pacenote-api`(인증) → **Firestore** CRUD.

### 3-1. composer 내부 — 선정과 메일 (2026-12-05)

```
scoreArticles(Gemini, SIGNAL 6항목 + R) → prepareCurationPool → 가중치 → DM 5 → filterAndCapArticles
   → daily_signals/{date} 저장 → daily_signal_candidates/{date} 저장(실패해도 계속)
   → MailService.dispatchDailyEmail → prepareDailyEmail(렌더 가드) → Pending 락 → SMTP 발송
```

- **큐레이션 v2 플래그**: `ScoringService.isCurationV2()`가 잡 env `CURATION_V2`를 호출 시점에 읽는다(`'true'`일 때만 켜짐). **현재 꺼져 있다** — 꺼져 있으면 v1 선정 규칙을 그대로 탄다. 켜면 R(독자 적합) 관문 → v2 규칙([content_sourcing_policy §3.1](../daily-digest/content_sourcing_policy.md)). 관문 통과가 0개면 그날만 v1로 되돌리고 잡을 `degraded`(`curation_v2_gate_empty`)로 남긴다.
- **후보 풀**: `CandidatePoolService`가 플래그와 무관하게 채점된 전체 후보를 `daily_signal_candidates/{date}`에 쓴다(`expireAt` 90일). 저장 실패는 경고만 남긴다.
- **메일 v2**: `lib/daily-email.mjs`의 코드 상수 `MAIL_V2_ENABLED`(현재 `true`). `prepareDailyEmail`이 발송 전에 v2(`email-template.mjs`)를 한 번 렌더해 보고, 실패하면 v1(`email-template-v1.mjs`)로, v1도 실패하면 발송을 중단한다(둘 다 `degraded` 보고). 중단은 Pending 락 이전이라 재실행으로 다시 보낼 수 있다. 메일의 앱 링크는 모두 `/relearn/today`. 어드민 테스트 발송은 플래그와 무관하게 항상 v2([admin_console_specification §9](admin_console_specification.md)).
- 운영·롤백 절차는 [operations_runbook §3-1](operations_runbook.md).

## 4. 파이프라인 잡 (Cloud Run Jobs)

| 잡 | 스크립트 | 스케줄(KST) | 역할 |
| :--- | :--- | :--- | :--- |
| collector | `collector.mjs` | 06:00 | RSS 수집 |
| composer | `composer.mjs` | 08:00 | 스코어링·DM픽·이메일·GCS 배포 |
| study-composer | `study-composer.mjs` | 07:30 | 어학 콘텐츠 생성 |
| **tech-composer** | `tech-composer.mjs` | 06:45 | 수준별 트랙 하이브리드 피드 |
| pacenote-composer | `pacenote-composer.mjs` | 00:00 | 추천 궤도 풀 갱신 |

## 5. 디렉토리 맵 (요지)
- `src/pages/`, `src/components/` — 화면·컴포넌트
- `server.mjs`, `*-api.mjs` — 웹 서버 & API
- `pipeline/src/` — 배치 파이프라인 (`lib/`, `repositories/`, `services/`, `templates/`, `config/`)
- `docs/` — 본 문서 허브
- `cloudbuild.yaml`, `pipeline/setup-infra.sh` — CI/CD·인프라

## 6. 더 읽을 것
- 개발 환경·브랜치·배포: [development_guide](development_guide.md)
- 인증: [authentication_architecture](authentication_architecture.md)
- AI 비용/할당량: [api_usage_analysis](api_usage_analysis.md)
- 스케일업 이력: [scaling_plan 아카이브](../archive/scaling_plan.md) *(제안 전부 구현 완료 — 2026-07-22 archived)*
- 데이터 계약(웹↔데스크톱): [data_contract_v2](../data_contract_v2.md)
- 추천 엔진·성장 루프(배움↔실행↔복기↔개인화): [ai_recommendation_engine](../pacenote/ai_recommendation_engine.md) · [growth_loop_plan](../pacenote/growth_loop_plan.md)
