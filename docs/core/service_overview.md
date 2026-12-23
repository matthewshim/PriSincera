---
status: active
domain: Core
last_updated: 2026-12-23
version: v1.8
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
| v1.8 | 2026-12-23 | **다이어리 하단 바 숨김 반영(WL:PAB1CLbrlCzvwUK2cznC)** — §2.2 할 일 줄에 768 이하 예외(Jw8P) | §2.2 |
| v1.7 | 2026-12-23 | **문서 점검 반영(WL:OjHT84EFKNwbV4dwFO1S 가③)** — 이름·용어를 지금 화면에 맞춤: ReLearn → Thinker's Diary, Today's Run·Run Log·Add to Run → 할 일·오늘의 한 줄·담기, 탭 익히기·읽기·써보기·말하기. 깨진 링크 `../thinkers-diary/ui_specification.md` → `../relearn/ui_specification.md`, Waymark 「예정」 → 베타·종료 정리, Sylphio 1.0 무료, 메일 제목 | 전반 |
| v1.6 | 2026-12-17 | **다이어리 주소 이전** — 지면 주소를 `/thinkers-diary`(소개)·`/thinkers-diary/today`(앱)로 옮김(옛 `/relearn` 301, `/daily`·`/pacenote` 넘김도 쿼리를 원문 그대로 이음, WL:hBOB7D93kV4rYUY1Unv1) | Thinker's Diary |
| v1.5 | 2026-12-05 | **ReLearn UX 개편 2~6단계 반영** — 지면을 소개 랜딩(`/relearn`)과 앱(`/relearn/today`)으로 분리, 채널·루프 용어를 E1(Tech Track · IT Signal · AI Prompt · Business Japanese, Add to Run · Today's Run · Run → ReLearn → Run Log)로, 데일리 메일 v2 켜짐, 큐레이션 v2는 배포됐으나 꺼져 있음(`CURATION_V2`) | Service, ReLearn |
| v1.4 | 2026-09-22 | Planner's View IA 전환 반영 — 목록 없는 뷰 중심에서 **시리즈 연재 구조**(루트=목록)로 승격 | Service, PlannersView |
| v1.3 | 2026-08-31 | **Planner's View 신설 등재** — 기획자 관점 섹션(`/planners-view`, GNB 1순위) 포트폴리오 추가. Builder's Log와의 경계(제작 기록 vs 관점)를 명시하고 잘못 적힌 `/builderslog` 경로를 `/builders-log`로 정정 | Service, PlannersView |
| v1.2 | 2026-07-22 | **승계 완료 반영** — Daily Digest·PaceNote 독립 웹 UI는 2026-07-20 리런으로 승계·비공개(구 경로 301). 포트폴리오를 3제품 체제(ReLearn·Builder's Log·Sylphio)로 재편, target_files 삭제 파일 정리 | Service 전반 |

---

## 1. 한 줄 정의

**"제로부터 다시 배우는 러너(Learner & Runner)"를 위한, 배움–실행–복기의 성장 플라이휠 플랫폼.** 매일의 오늘 콘텐츠(4장 — 익히기·읽기·써보기·말하기)에서 고른 것이 오늘의 **할 일**이 되고, 그 실행이 **오늘의 한 줄**(회고)을 거쳐 다음 배움을 개인화한다 — 이 루프 전체가 단일 서비스 **Thinker's Diary**(소개 `/thinkers-diary` · 오늘 `/thinkers-diary/today`, 옛 이름 ReLearn·옛 주소 `/relearn` 은 301)이다.

운영 철학: **중앙 서버/DB 의존 최소화 + 무료 티어 최대 활용**으로 유저가 늘어도 가변 비용이 0에 수렴하는 1인 운영 구조.

## 2. 제품 포트폴리오

| 제품 | 경로 | 핵심 가치 | 성격 |
| :--- | :--- | :--- | :--- |
| **Thinker's Diary** | `/thinkers-diary`(소개 랜딩) · `/thinkers-diary/today`(오늘, noindex) · `/thinkers-diary/daily/:date`(지난 날짜, noindex) | **고르고 → 실행하고 → 다시 배우는 성장 루프** — 오늘 콘텐츠 4장(익히기 Tech Track · 읽기 IT Signal · 써보기 AI Prompt · 말하기 Business Japanese) + 할 일 + 오늘의 한 줄을 책 한 권 모양의 한 화면에. "오늘의 나를 다시 빌드하는 곳" | **플래그십(Loop)** |
| **Planner's View** | `/planners-view` | 기획자의 관점·판단을 기록하는 에세이 섹션 — 무엇을·누구를 위해·왜 지금 만들 것인가. **시리즈 연재** 구조(목록 + 퍼머링크) | 브랜딩 |
| **Builder's Log** | `/builders-log` | 제작 과정을 투명 공개하는 정적 CMS 블로그 — **커밋으로 증명되는 기록**(챕터·Key Shipments) | 브랜딩 |
| **Sylphio** | `/sylphio` | 온디바이스 AI 동시통역 비서(별도 macOS 앱). **1.0 은 완전 무료**(2026-12-12 확정, 결제·잠금 없음) | 확장 제품 |
| **Waymark** | `/waymark`(소개) · `/waymark/app`(베타) | 결정을 많이 내리는 사람(기획·PO·PM·리더)을 위한 **결정 저널 + 먼저 찾아오는 AI 동반자** — Candela(자동매매)에서 피벗. 전환 배경은 [waymark/repositioning_proposal](../waymark/repositioning_proposal.md) | **베타 — 종료 정리 예정**(정리 절차서 WL:zfK92gdUMWacO2ReohRK, 결정 기록 기능은 다이어리로 옮김) |
| **Admin** | `/admin` | 콘텐츠/파이프라인/구독/문서 관리 대시보드 — 메뉴 구조는 [admin_console_specification](admin_console_specification.md) | 내부 운영 |

> **구 서비스 위상**: Daily Digest(`/daily`)와 PaceNote(`/pacenote`)의 독립 웹 UI는 **2026-07-20 리런으로 승계 완료**되어 비공개다(구 경로는 서버 301, 아카이브 상세는 `/thinkers-diary/daily/:date`). 백엔드 API·콘텐츠 파이프라인·데이터는 그대로 가동 중이며, 리런이 이를 소비한다. 두 도메인의 명세는 `daily-digest/`·`pacenote/` 폴더에 유지된다.

### 2.1. 배움(Learn) 채널 구성 — 구 Daily Digest 콘텐츠
채널 이름은 3개 언어 공통 영어이고, 화면의 탭 이름은 언어별 동사(ko 익히기·읽기·써보기·말하기 / en Learn·Read·Try·Speak)다.
- **IT Signal**: 실제 RSS 매체를 수집→AI 스코어링/큐레이션 (실제 출처·원문 링크 O). 선정 규칙 v2(독자 적합 R 관문)는 배포됐으나 꺼져 있다(`CURATION_V2`, [content_sourcing_policy §3.1](../daily-digest/content_sourcing_policy.md)).
- **AI Prompt / Business Japanese**: AI 생성 학습 콘텐츠.
- **Tech Track**: 수준별(Junior–Mid / Senior–Lead) **하이브리드** — 실제 RSS 근거 위에 `학습(개념) → 실전(액션) → 원문`. 출처 정책은 [content_sourcing_policy](../daily-digest/content_sourcing_policy.md) 참조.
- 과거 날짜 열람은 날짜 뷰(`/thinkers-diary/daily/:date` — 오늘과 같은 골격, 할 일은 읽기 전용 — [relearn/ui_specification §8](../relearn/ui_specification.md)).
- 이메일 채널: 매일 08:00(KST) 발송, 제목 **"Thinker's Diary · 날짜"**(v2). 2026-12-05부터 **v2 템플릿**(오늘 콘텐츠 4장 + IT Signal 2~4순위 + 할 일 열기 버튼, 링크는 `/thinkers-diary/today` 딥링크 `?add=` 등)으로 발송하고, v2 렌더가 실패하면 v1 템플릿(옛 제목 "ReLearn Daily")으로 폴백한다([architecture_overview §3-1](architecture_overview.md)). 구독/해지는 앱 설정 단추(탭 열 아래)의 계정 메뉴와 랜딩에서 관리.

### 2.2. 실행·복기(할 일 · 오늘의 한 줄) — 구 PaceNote
- **할 일**: 체크리스트(오늘만 고칠 수 있고 지난 날짜는 읽기 전용) → **오늘의 한 줄**(회고) → 기록 `.md` 내보내기. 1024 미만에서는 하단 바를 누르면 시트로 열린다(768 이하는 히어로 단추가 보이는 동안 바를 숨긴다. 로그인 상태에서는 히어로 「오늘의 한 줄 적기」로도 연다).
- **담기**: 콘텐츠 카드의 추가 버튼으로 오늘 할 일에 담는다. Tech Track 카드는 실전 항목을 한꺼번에(저장은 기존 `add-orbit`), 나머지 3채널은 직접 추가 할 일(`/add`). 데이터 저장소는 그대로 PaceNote(`pacenotes/{uid}`)다.
- AI 추천 풀(할 일의 '추천에서 찾기' 소스, 동적 퇴출 알고리즘) — [pacenote/ai_recommendation_engine](../pacenote/ai_recommendation_engine.md).

## 3. 성장 플라이휠 (Growth Flywheel)

```
   [배움 Input]            [실행 Action]            [복기 Feedback]
  오늘 콘텐츠 4장 ──담기──▶   할 일   ──오늘의 한 줄──▶  기록·개인화
       ▲                                                          │
       └─────────────  다음 주 개인화 피드(키워드 가중치)  ◀────────┘
```

> **구현 층(2026-07 정리, 2026-12 이름 반영)**: 이 플라이휠은 두 층으로 구현되어 있다 — ① **데이터 층**은 성장 루프([growth_loop_plan](../pacenote/growth_loop_plan.md), Phase 0~4 가동 중: 담기·완료 신호 → 추천·다이제스트 렌즈 환류. 회고는 보관·표시만 하고 추천에는 쓰이지 않는다 — [task_backlog 6-9](task_backlog.md)), ② **화면 층**은 **Thinker's Diary**(`/thinkers-diary/today`)가 배움·실행·복기를 단일 여정으로 표면화(구조는 [relearn/ui_specification](../relearn/ui_specification.md)). 상세: [relearn/product_strategy](../relearn/product_strategy.md) · [relearn/ui_specification](../relearn/ui_specification.md).

## 4. 비즈니스 모델 (요약)
- 지금 모든 제품이 무료다(Sylphio 1.0 포함 — 2026-12-12 확정). 유료 단계는 정해지지 않았다.
- 인프라: Firestore·GCS·Cloudflare 무료 티어 + Gemini 무료 키 → **개발사 가변비 ≈ 0**.
- 상세: [business_model](business_model.md). (macOS 데스크톱 앱 확장 계획은 2026-07-22 폐기 — [archive/mac_app_business_plan](../archive/mac_app_business_plan.md))

## 5. 다음에 읽을 것
- **전체 기술 구조** → [architecture_overview](architecture_overview.md)
- **역할별 필독 경로 & 셋업** → [onboarding_guide](onboarding_guide.md)
- **디자인 언어** → [design_system](design_system.md) · [branding](branding.md)
- **도메인 상세** → `relearn/` · `daily-digest/` · `pacenote/` · `builders-log/` · `planners-view/` · `sylphio/` 폴더
