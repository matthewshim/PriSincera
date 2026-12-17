---
status: active
domain: Core
last_updated: 2026-12-17
version: v1.6
target_files:
  - src/pages/ReLearnLanding.jsx
  - src/pages/DailyView.jsx
  - src/components/relearn/TodayLoop.jsx
  - pipeline/src/lib/daily-email.mjs
  - src/pages/BuildersLog.jsx
  - src/pages/PlannersView.jsx
  - src/pages/SylphioLanding.jsx
---

# 서비스 개요 (Service Overview)

> **5분 안에 "PriSincera가 무엇인가"를 파악하기 위한 최상위 진입 문서.** 신규 합류자(기획·디자인·개발)는 이 문서를 가장 먼저 읽고, 이후 역할별 [온보딩 가이드](onboarding_guide.md)로 이동하세요.

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v1.0 | 2026-06-24 | 서비스 전체 개요·제품 포트폴리오·성장 플라이휠 최초 정의 | Service |
| v1.1 | 2026-07-15 | **ReLearn 출시 반영** — 통합 성장 루프 서비스(`/relearn`) 포트폴리오 등재. Daily Digest·PaceNote는 전환기 병존 후 리런으로 승계 예정([relearn/product_strategy](../relearn/product_strategy.md) §4·§5-1) | Service, ReLearn |
| v1.6 | 2026-12-17 | **다이어리 주소 이전·D1** — 지면 주소를 `/thinkers-diary`(소개)·`/thinkers-diary/today`(앱)로 옮김(옛 `/relearn` 301). 소개 화면 히어로 아래 칸에 하위 메뉴 "소개 · 오늘"(오늘 화면 자리는 히어로 결정 뒤, WL:hBOB7D93kV4rYUY1Unv1·LoRs2aBcftha3qfIxDhY) | Thinker's Diary |
| v1.5 | 2026-12-05 | **ReLearn UX 개편 2~6단계 반영** — 지면을 소개 랜딩(`/relearn`)과 앱(`/relearn/today`)으로 분리, 채널·루프 용어를 E1(Tech Track · IT Signal · AI Prompt · Business Japanese, Add to Run · Today's Run · Run → ReLearn → Run Log)로, 데일리 메일 v2 켜짐, 큐레이션 v2는 배포됐으나 꺼져 있음(`CURATION_V2`) | Service, ReLearn |
| v1.4 | 2026-09-22 | Planner's View IA 전환 반영 — 목록 없는 뷰 중심에서 **시리즈 연재 구조**(루트=목록)로 승격 | Service, PlannersView |
| v1.3 | 2026-08-31 | **Planner's View 신설 등재** — 기획자 관점 섹션(`/planners-view`, GNB 1순위) 포트폴리오 추가. Builder's Log와의 경계(제작 기록 vs 관점)를 명시하고 잘못 적힌 `/builderslog` 경로를 `/builders-log`로 정정 | Service, PlannersView |
| v1.2 | 2026-07-22 | **승계 완료 반영** — Daily Digest·PaceNote 독립 웹 UI는 2026-07-20 리런으로 승계·비공개(구 경로 301). 포트폴리오를 3제품 체제(ReLearn·Builder's Log·Sylphio)로 재편, target_files 삭제 파일 정리 | Service 전반 |

---

## 1. 한 줄 정의

**"제로부터 다시 배우는 러너(Learner & Runner)"를 위한, 배움–실행–복기의 성장 플라이휠 플랫폼.** 매일의 지식 소비(배움 4채널)에서 고른 것이 오늘의 할 일(**Today's Run**)이 되고, 그 실행이 한 줄 회고(**ReLearn**)를 거쳐 다음 배움을 개인화한다 — 이 루프 전체가 단일 서비스 **ReLearn**(소개 `/relearn` · 앱 `/relearn/today`)이다.

운영 철학: **중앙 서버/DB 의존 최소화 + 무료 티어 최대 활용**으로 유저가 늘어도 가변 비용이 0에 수렴하는 1인 운영 구조.

## 2. 제품 포트폴리오

| 제품 | 경로 | 핵심 가치 | 성격 |
| :--- | :--- | :--- | :--- |
| **ReLearn** | `/thinkers-diary`(소개 랜딩) · `/thinkers-diary/today`(앱, noindex) | **고르고 → 실행하고 → 다시 배우는 성장 루프** — 배움 4채널(Today's Picks · Deep Dive) + Today's Run(Run → ReLearn → Run Log)을 한 화면에. "매일 제로에서, 다시 배우고 다시 달린다" | **플래그십(Loop)** |
| **Planner's View** | `/planners-view` | 기획자의 관점·판단을 기록하는 에세이 섹션 — 무엇을·누구를 위해·왜 지금 만들 것인가. **시리즈 연재** 구조(목록 + 퍼머링크) | 브랜딩 |
| **Builder's Log** | `/builders-log` | 제작 과정을 투명 공개하는 정적 CMS 블로그 — **커밋으로 증명되는 기록**(챕터·Key Shipments) | 브랜딩 |
| **Sylphio** | `/sylphio` | 온디바이스 AI 동시통역 비서(별도 데스크톱 제품) | 확장 제품 |
| **Waymark** | (예정) | 결정을 많이 내리는 사람(기획·PO·PM·리더)을 위한 **결정 저널 + 먼저 찾아오는 AI 동반자 + 경험담** — Candela(자동매매)에서 피벗. 전환 배경은 [waymark/repositioning_proposal](../waymark/repositioning_proposal.md) | **기획 중(draft)** |
| **Admin** | `/admin` | 콘텐츠/파이프라인/구독/문서 관리 대시보드 — 메뉴 구조는 [admin_console_specification](admin_console_specification.md) | 내부 운영 |

> **구 서비스 위상**: Daily Digest(`/daily`)와 PaceNote(`/pacenote`)의 독립 웹 UI는 **2026-07-20 리런으로 승계 완료**되어 비공개다(구 경로는 서버 301, 아카이브 상세는 `/thinkers-diary/daily/:date`). 백엔드 API·콘텐츠 파이프라인·데이터는 그대로 가동 중이며, 리런이 이를 소비한다. 두 도메인의 명세는 `daily-digest/`·`pacenote/` 폴더에 유지된다.

### 2.1. 배움(Learn) 채널 구성 — 구 Daily Digest 콘텐츠
채널 이름은 3개 언어 공통 영어다(2026-12-05 개편 5단계).
- **IT Signal**: 실제 RSS 매체를 수집→AI 스코어링/큐레이션 (실제 출처·원문 링크 O). 선정 규칙 v2(독자 적합 R 관문)는 배포됐으나 꺼져 있다(`CURATION_V2`, [content_sourcing_policy §3.1](../daily-digest/content_sourcing_policy.md)).
- **AI Prompt / Business Japanese**: AI 생성 학습 콘텐츠.
- **Tech Track**: 수준별(Junior–Mid / Senior–Lead) **하이브리드** — 실제 RSS 근거 위에 `학습(개념) → 실전(액션) → 원문`. 출처 정책은 [content_sourcing_policy](../daily-digest/content_sourcing_policy.md) 참조.
- 과거 날짜 열람은 앱의 날짜 뷰(`/thinkers-diary/daily/:date` — 오늘과 같은 골격, Today's Run은 읽기 전용 — [relearn/ui_specification §9](../thinkers-diary/ui_specification.md)).
- 이메일 채널: 매일 08:00(KST) 발송 **"ReLearn Daily"**. 2026-12-05부터 **v2 템플릿**(Today's Picks 4장 + IT Signal DM 2~4순위 + Today's Run 열기 버튼, 링크는 앱 `/thinkers-diary/today` 딥링크 `?add=` 등)으로 발송하고, v2 렌더가 실패하면 v1 템플릿으로 폴백한다([architecture_overview §3-1](architecture_overview.md)). 구독/해지는 앱 설정 단추(탭 열 아래)의 계정 메뉴와 랜딩에서 관리.

### 2.2. 실행·복기(Run · ReLearn · Run Log) — 구 PaceNote
- **Today's Run** 패널: ① Run(할 일 체크리스트) → ② ReLearn(한 줄 회고) → ③ Run Log(이번 달 실천일·최근 7일·회고 수·.md 내보내기)를 한 패널에.
- **Add to Run**: 픽·Deep Dive의 버튼 한 번으로 오늘 할 일에 담는다. Tech Track 카드는 실전 항목 N개를 한꺼번에(`Add all N`, 저장은 기존 `add-orbit`), 나머지 3채널은 커스텀 할 일(`/add`). 데이터 저장소는 그대로 PaceNote(`pacenotes/{uid}`)다.
- AI 추천 풀(Today's Run의 '추천에서 찾기' 소스, 동적 퇴출 알고리즘) — [pacenote/ai_recommendation_engine](../pacenote/ai_recommendation_engine.md).

## 3. 성장 플라이휠 (Growth Flywheel)

```
   [배움 Input]            [실행 Action]            [복기 Feedback]
  배움 4채널   ──Add to Run──▶   Today's Run   ──ReLearn 한 줄──▶  Run Log·개인화
       ▲                                                          │
       └─────────────  다음 주 개인화 피드(키워드 가중치)  ◀────────┘
```

> **2026-07 현재**: 이 플라이휠은 두 층으로 구현되어 있다 — ① **데이터 층**은 성장 루프([growth_loop_plan](../pacenote/growth_loop_plan.md), Phase 0~4 가동 중: 담기·완료 신호 → 추천·다이제스트 렌즈 환류. 회고는 보관·표시만 하고 추천에는 쓰이지 않는다 — [task_backlog 6-9](task_backlog.md)), ② **화면 층**은 **ReLearn**(`/relearn/today`)이 배움·실행·복기를 단일 여정으로 표면화(2026-12-05 개편 후 구조는 [ui_specification](../relearn/ui_specification.md) v2.0). 상세: [relearn/product_strategy](../relearn/product_strategy.md) · [relearn/ui_specification](../relearn/ui_specification.md).

## 4. 비즈니스 모델 (요약)
- 무료(Free) + 일부 PRO/구독.
- 인프라: Firestore·GCS·Cloudflare 무료 티어 + Gemini 무료 키 → **개발사 가변비 ≈ 0**.
- 상세: [business_model](business_model.md). (macOS 데스크톱 앱 확장 계획은 2026-07-22 폐기 — [archive/mac_app_business_plan](../archive/mac_app_business_plan.md))

## 5. 다음에 읽을 것
- **전체 기술 구조** → [architecture_overview](architecture_overview.md)
- **역할별 필독 경로 & 셋업** → [onboarding_guide](onboarding_guide.md)
- **디자인 언어** → [design_system](design_system.md) · [branding](branding.md)
- **도메인 상세** → `relearn/` · `daily-digest/` · `pacenote/` · `builders-log/` · `planners-view/` · `sylphio/` 폴더
