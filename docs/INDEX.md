# 문서 인덱스 & 거버넌스 가이드

PriSincera 프로젝트의 모든 기획, 디자인, 엔지니어링 문서는 본 인덱스를 통해 체계적으로 탐색할 수 있습니다. 
새로 합류한 개발자나 AI 에이전트는 프로젝트 구조 및 비즈니스 철학을 파악할 때 이 가이드를 가장 먼저 정독하고, 문서의 추가/변경 시 최하단의 **지속 가능한 문서 생성 및 버전 관리 규칙(Index Concept)**을 엄격하게 준수해 주세요.

---

## core/ (글로벌 공통 규격 & 가이드라인)
전체 플랫폼에 글로벌하게 적용되는 핵심 기획, 공통 디자인 토큰, 인프라 및 보안 아키텍처에 관한 표준 명세서입니다.
*   **[서비스 개요 (Service Overview)](core/service_overview.md)** (`service_overview.md`): "PriSincera가 무엇인가"를 5분에 파악하는 최상위 진입 문서 — 제품 포트폴리오(ReLearn·Planner's View·Builder's Log·Sylphio·Waymark)와 배움–실행–복기 성장 플라이휠. **신규자 1순위 필독.** 2026-12-05 갱신 — ReLearn 랜딩/앱 분리·E1 용어·메일 v2.
*   **[메서드 전서 (Methods Compendium)](core/methods_compendium.md)** (`methods_compendium.md`): PriSincera가 "무엇을 어떻게 하는가"를 3층위로 집약한 단일 레퍼런스 — ① 제품·운영 방법론(성장 플라이휠·가변비 0 운영) · ② 엔지니어링 기법(Git-less 커밋·동적 사이트맵·SSR 메타 SSOT 등) · ③ API 메서드(HTTP 엔드포인트 일람). 각 항목은 정본 문서·소스로 연결되는 **집약 뷰**.
*   **[전체 아키텍처 개요 (Architecture Overview)](core/architecture_overview.md)** (`architecture_overview.md`): 웹·서버·API·Firestore·GCS·파이프라인(Cloud Run Jobs)·Gemini·배포를 한 장으로 조망하는 시스템 구조도 및 데이터 흐름 맵. 2026-12-05 갱신 — composer 선정·메일 경로(§3-1: `CURATION_V2` off, `MAIL_V2_ENABLED` true).
*   **[데이터 모델 ERD (Data Model ERD)](core/data_model_erd.md)** (`data_model_erd.md`): Firestore 컬렉션과 관계를 코드에서 복원한 ERD — 운영 서비스 13개 컬렉션 일람(2026-12-05 `daily_signal_candidates` 추가, `scores.R`·`rImputed`·`prompt_title` 필드), 클라이언트 접근 규칙, 미구현 Waymark 설계, 알려진 불일치. 운영 DB 대조 전 기준. **active.**
*   **[개인정보·데이터 수명주기 정책 (Privacy & Data Lifecycle)](core/privacy_data_lifecycle.md)** (`privacy_data_lifecycle.md`): 웹 서비스의 개인정보 보유 현황·외부 처리자·운영자 접근 범위를 코드 기준으로 정리하고, 공백 10건(2건 해결)과 보존 기간·삭제 절차 제안을 담은 문서. 2026-12-05 갱신 — GA4 수집 시작, 후보 풀 90일, `/privacy`·파기 잡은 예정. **draft(오너 결정·법률 검토 대기).**
*   **[인프라 현황 (Infrastructure SSOT)](core/infrastructure_2026-09.md)** (`infrastructure_2026-09.md`): 웹 서빙 아키텍처 정본 — 2026-09 **LB 방식 → Firebase Hosting rewrite** 전환(비용 97%↓), 삭제 리소스(고정 IP 136.110.131.58·LB·SSL 인증서) **재참조 금지** 목록, 새 DNS/도메인/SSL 구성. **인프라 작업 시 필독.**
*   **[온보딩 가이드 (Onboarding)](core/onboarding_guide.md)** (`onboarding_guide.md`): 기획·디자인·개발 **역할별 필독 경로** + 신규 개발자 환경 셋업 체크리스트 + 문서 작성 거버넌스.
*   **[개발·운영 가이드 (Development Guide)](core/development_guide.md)** (`development_guide.md`): 로컬 환경 구축, 깃 브랜치 전략, **Node(Express) `server.mjs` 컨테이너** 기반 GCP Cloud Run 배포 및 긴급 대응 장애 극복 시나리오.
*   **[운영 런북 (Operations Runbook)](core/operations_runbook.md)** (`operations_runbook.md`): 배치 파이프라인·GCS·Firestore·Gemini **데이터 플레인 장애 대응** — 잡 수동 재실행, 당일 피드 누락 복구, Gemini 할당량 소진, Admin "지금 생성" 진단, 백업 수칙, ReLearn 개편 플래그·롤백·배포 금지 시간대(§3-1, 2026-12-05). **운영자 필독.**
*   **[환경변수·시크릿 레퍼런스 (Environment Reference)](core/environment_reference.md)** (`environment_reference.md`): 웹/파이프라인/로컬이 사용하는 **전체 env·시크릿과 저장 위치**(Secret Manager 매핑·로테이션 포함) 단일 레퍼런스. 2026-12-05 갱신 — `CURATION_V2`, 웹 CSP 허용 도메인(§1-1).
*   **[프런트엔드 안정성 체크리스트 (FE Stability)](core/front_end_stability_checklist.md)** (`front_end_stability_checklist.md`): 배포 전후 프런트엔드 장애를 예방하기 위한 렌더링·번들·런타임 진단 점검표.
*   **[데이터 계약 v2 — 웹↔macOS (Data Contract)](data_contract_v2.md)** (`data_contract_v2.md`, *루트*): PaceNote 웹 REST와 데스크톱 IPC가 공유하는 데이터 형상 계약 — 가산적(additive) 설계 원칙.
*   **[디자인 시스템 (Design System)](core/design_system.md)** (`design_system.md`): 8pt 그리드·OLED 흑백 컬러 토큰·**역할 기반 타입 스케일 11단**(구 0.05rem 균일 격자 35단에서 압축)·자간/행간/라운드/버튼 기하 토큰·컴포넌트 규범(§9)과 prebuild 자동 집행 게이트(`design-check` 12차원 + `pattern-budget` 28지표 래칫)를 아우르는 표준 가이드라인. **v7.21(2026-12-06)** — §1-3-1 **'색 = 종류, 아이콘 = 제품'**(플랫폼=브랜드 그라디언트, 글=골드, 서비스=시안·인디고·사파이어) 신설. **디자이너 1순위 필독.**
*   **[AI 생성 디자인 패턴 감사 (AI Pattern Audit)](core/ai_pattern_audit.md)** (`ai_pattern_audit.md`): 바이브코딩이 수렴하는 디자인 패턴 **8계층(A~H) 분류 체계**와 전 CSS 31개·JSX 49개 **전수 실측 진단** 정본 — 재질·구성·타이포·모션·카피·구조 부채 + **버튼 기하(G)·텍스트 배치(H)**. 핵심 명제: *"v5.0은 AI 티를 색에서 지웠으나, 본체는 재질·구성 공식·장식 밀도·컨트롤 기하다."* 메타 진단: **디자인 12차원 중 CI 집행은 `font-size` 1개뿐.** **active(진단 정본).**
*   **[AI 패턴 개선 계획서 (AI Pattern Remediation Plan)](core/ai_pattern_remediation_plan.md)** (`ai_pattern_remediation_plan.md`): 위 감사에 대응하는 **5단계(P0~P4) 실행 정본** — 투두 **58건 전건 완료(2026-11-01)** + 지표 진척 대시보드 + 재현용 측정 스크립트(`ci/pattern-metrics.mjs`) + 결정 D-1~D-10 전건 확정. 원칙: **조항 추가가 아니라 예산(budget) 집행**(장식 개수를 CI가 센다) · 토큰 **압축** · 전역 메트릭(G·H) **선행**. 착수·완료 시 본 문서를 갱신. **active.**
*   **[통합 어드민 개편 추진 계획 (Admin Redesign)](core/admin_redesign_plan.md)** (`admin_redesign_plan.md`): 어드민 실측 진단(고유 font-size 32종·토큰 0%·인라인 63건=전체의 64%·`--admin-*` 평행 토큰계)과 4단계 로드맵(기획→규범→구현→집행). 완료 조건은 **`design-check`의 `EXCLUDE` 2파일을 비우는 것**. 결정 요청 5건 대기. **draft.**
*   **[육안 QA 계획서 (Visual QA Plan)](core/visual_qa_plan.md)** (`visual_qa_plan.md`): **기계 게이트가 통과시킨 것만** 보는 QA 절차 정본 — 지면 13개 티어 매트릭스(지면 × 3로케일 × 4폭), 캡처 하네스 전제, **판정 렌즈 10종**, 이슈 분류 **R(회귀)/P(선재)/N(규범 결함)**. N은 조항 추가가 아니라 기존 조항 수정·지표화로 처리한다. 1차(홈 집중) 실행 기록은 포인터로 두고, **§10-2 잔여 범위가 현행 정본**이다. **active.**
*   **[스크롤 인터랙션 강화 제안서](core/scroll_interaction_proposal.md)** (`scroll_interaction_proposal.md`): 별똥별(Shooting Star) 모티브 기반 메인 페이지 카드 및 오브젝트 스크롤/호버 인터랙션 강화 계획서.
*   **[보안 취약점 점검 보고서 (Security Audit)](core/security_audit.md)** (`security_audit.md`): XSS 방어, CORS 정책, Rate Limiter 적용 등 실질적 라이브 보안 조치 이력 및 권장 수칙.
*   **[저장소 보안 규범 (Security Spec)](core/security_spec.md)** (`security_spec.md`): public 저장소 전제의 절대 금지 규칙(N-1~N-6)·적용 완료 하드닝(.claude gitignore·**에이전트 git 경로는 열고 훅이 전수 검사**(v2.1 정정 — 구 "push 권한 회수"는 실재한 적 없는 통제였다)·trust proxy·시크릿 스캐너 3중 훅·훅 이동성 fail-closed)·퍼블릭 시크릿 커밋 사고 대응·기존 방어 현행 유지. **active.** (2026-10 Candela→core 일반화 이관)
*   **[SEO 메타·페이지 타이틀 표준 (SEO Meta Standard)](core/seo_meta_standard.md)** (`seo_meta_standard.md`): 전 카테고리 페이지 타이틀/메타를 일관 표준으로 통일하되 카테고리별 SEO를 유지하는 규격 — SSR(`server.mjs`)·CSR(`useSEO.js`) 이중 소스 정합(SSOT) 공유 모듈 `src/data/seoMeta.mjs`. 2026-12-05 §11 noindex 지면(`/relearn/today`) 신설. **active(구현 완료).**
*   **[잔여 작업 백로그 (Task Backlog)](core/task_backlog.md)** (`task_backlog.md`): 리런 통폐합 완료 시점 기준 잔여 작업의 **단일 정본** — 검증·리팩터·디자인/SEO 백로그·결정 대기 항목. 착수·완료 시 본 문서를 갱신.
*   **[BI 중심 프리미엄 UX 가이드](core/bi_centered_ux_guide.md)** (`bi_centered_ux_guide.md`): 네온 컬러를 절제하고 명독성과 심미성을 극한으로 끌어올린 하이엔드 다크 테마 디자인 수칙.
*   **[브랜드 아이덴티티 가이드 (Branding)](core/branding.md)** (`branding.md`): Star Prism Identity의 기하학적 철학과 슬로건, 핵심 심볼 활용 규격서.
*   **[비즈니스 모델 기획서 (Business Model)](core/business_model.md)** (`business_model.md`): 브랜드 정의 + 디지털 제품 3종(ReLearn·Builder's Log·Sylphio)의 수익 구조와 무료 티어 비용 철학(§6) 정의서.
*   **[API 사용량·과금 분석 (API Usage & Cost)](core/api_usage_analysis.md)** (`api_usage_analysis.md`): AI 커밋 매칭 API 호출에 따른 토큰 한도 분석 및 과금 안정성 분석 리포트.
*   **[인증·권한 아키텍처 (Authentication)](core/authentication_architecture.md)** (`authentication_architecture.md`): Google OAuth 단일 인증 + Firebase ID 토큰 Bearer 검증 + Firestore `admin_config` 화이트리스트/역할(super_admin·admin) 인가, admin 전용 `adminApp` 세션 격리 아키텍처.
*   **[Admin 콘솔 메뉴·기능 명세서 (Admin Console Spec)](core/admin_console_specification.md)** (`admin_console_specification.md`): 리런 통합 반영 Admin 사이드바 재편(그룹 4→3·탭 10→8) 정본 — Common·Builder's Log·ReLearn 그룹 구조, 탭별 기능·API 매핑, 파이프라인 탭 흡수·학습자 현황 통합 및 부채 정리 내역. 2026-12-05 §9 테스트 발송(항상 v2·`[TEST]`·수신 1명) 신설. **active(구현 완료).**
*   **[다국어 지원(i18n) 확장 계획서](core/internationalization_plan.md)** (`internationalization_plan.md`): 프론트엔드 다국어 바인딩, Firestore 스키마 다국어화, 글로벌 SEO 전략 및 점진적 3단계 로드맵 계획서.
*   **[언어별 SSR 확장 계획서 (i18n SSR Plan)](core/i18n_ssr_plan.md)** (`i18n_ssr_plan.md`): 백로그 4-2 상세 계획 — URL 전략(경로 프리픽스 권장)·5단계 로드맵(메타 로케일화→로케일 경로→셸 정합→프리렌더→번역 파이프라인)·리스크·결정 요청. **draft(승인 대기).**
*   **[메인 정체성 리뉴얼 설계안 (Home Identity Renewal)](core/home_identity_renewal_plan.md)** (`home_identity_renewal_plan.md`): 메인 페이지가 퍼스널 브랜딩→제품군 확장으로 모호해진 정체성을 진단하고, 'PriSincera = Matthew Shim의 퍼스널 브랜드'로 주어를 통일 — 서비스 3종을 태도가 낳은 산출물로 종속·Base 강등·히어로 개인 정체성 명시. **draft(카피 확인 2건 후 구현).**
*   **[모바일 최적화 제안서 (Mobile Optimization)](core/mobile_optimization_proposal.md)** (`mobile_optimization_proposal.md`): 모바일 퍼스트 시대 사용성 극대화를 위한 터치 타겟 접근성, iOS 화면 줌 배제, 마우스 추적 생략 및 콘텐츠 가로 넘침 방지 전면 개선안.
*   **[메인 페이지 개선 추진계획](core/main_page_revision_plan.md)** (`main_page_revision_plan.md`): 외부 메인 분석 문서를 **코드에 전수 대조해 검증한 뒤** 채택분만 추린 내부 추진계획. 외부 문서의 **사실관계 오류 7건**(React 18 표기·SSR 존재 미인지·Inter 미로딩 주장·별똥별 주사율 논거 등)과 **규범 충돌 4건**(제품 카드 위계 분리·썸네일·배지 신설·임의 px)을 배제하고, 외부가 놓친 결함 5건(메타 이중 소스·바이어 문자 역순·앵커 부재 등)을 추가했다. 최우선은 별자리 RA/DEC/거리/등급이 **순번 산술로 생성**되는 문제. **active.**

---

## relearn/ (리런 — 통합 서비스 도메인)
**Daily Digest(배움)** 와 **Pace Note(실행·복기)** 를 하나의 여정으로 묶는 신규 통합 서비스 **리런(ReLearn)** 관련 명세서입니다.
*   **[리런 통합 서비스 추진 계획서 (Product Strategy)](relearn/product_strategy.md)** (`product_strategy.md`): "제로부터 다시 배우는 러너" — 명칭 확정(리런=Re-Learn+Re-run) + 배움·실행·복기 3-stage 통합 UX + 전환기 무파괴 이행 후 **기존 두 서비스 승계(일몰 게이트 §5-1)** 로드맵. 성장 루프([growth_loop_plan](pacenote/growth_loop_plan.md)) 백엔드 연결의 표면화. 2026-12-05 용어를 E1(Add to Run · Today's Run · Run → ReLearn → Run Log)로 현행화.
*   **[배움 스테이지 리디자인 제안서 (Learn Stage Redesign)](relearn/learn_stage_redesign_proposal.md)** (`learn_stage_redesign_proposal.md`): STAGE 01 배움 4채널의 지면 효율·채널 존(Zoning) 구획·정보 생략을 전방위 진단한 리디자인 제안 — Compact-first + Progressive Disclosure. **active(구현 완료).**
*   **[ReLearn UI 구현 명세서 (UI Specification)](relearn/ui_specification.md)** (`ui_specification.md`): ReLearn 출하 기준 화면 명세(v2.0, 2026-12-05) — `/relearn` 소개 랜딩과 `/relearn/today` 앱(noindex) 분리, 앱 헤더·Today's Picks·Deep Dive 채널 탭·Today's Run 패널, 딥링크(`?add=`·`?level=senior`·`#deep`), E1 용어, 색 §9-18, GA4 퍼널·반응형, 지난 날짜 뷰.
*   **[리런 일자축 통일 추진 계획 (Daily-Axis Unification)](relearn/daily_axis_unification_plan.md)** (`daily_axis_unification_plan.md`): "이게 진짜 통합인가" 오너 리뷰 환류 — 배움(일)/활동(주) **리듬 불일치**를 진단하고, 주 단위 활동(실행·복기·기록)을 **일 단위로 통일** + `/relearn`·`/relearn/daily/:date`를 **하나의 날짜 뷰로 통합**하는 추진 계획. `completedAt` 가산·streak 순화(꾸준함)·이원 스키마·무손실 5단계 로드맵. **draft(승인 대기).**

---

## pacenote/ (PaceNote 도메인 — 웹 UI는 ReLearn으로 통합)
주간 궤도·회고 데이터 계층과 추천 엔진 명세입니다. **독립 웹 UI(/pacenote)는 2026-07-20 ReLearn으로 통합·비공개**되었으며, API·추천 엔진·macOS 계획은 현행 유지됩니다.
*   **[PaceNote 제품 전략서 (Product Strategy)](pacenote/product_strategy.md)** (`product_strategy.md`): 마이크로 트래커 기반 액션 플랫폼의 기획 의도, MVP 사양 및 비즈니스 비전.
*   **[PaceNote UI 명세서 (Bento Calendar)](pacenote/ui_specification.md)** (`ui_specification.md`): *(archived — ReLearn 통합)* 구 /pacenote 페이지의 13주 Bento 캘린더·옴니 검색·포트폴리오 내보내기 사양.
*   **[PaceNote AI 추천 엔진 명세서](pacenote/ai_recommendation_engine.md)** (`ai_recommendation_engine.md`): Firestore 풀 분리, 고인물 방지 동적 퇴출(Eviction) 알고리즘 및 스스로 진화하는 AI 프롬프트 피드백 루프 사양서.
*   **[성장 루프 닫기 실행 계획서](pacenote/growth_loop_plan.md)** (`growth_loop_plan.md`): 배움→실행→복기→개인화 플라이휠을 닫는 5-Phase 실행 계획 — `completed`/회고 신호를 추천 엔진·다이제스트로 환류(신규 AI 비용 0). **프로덕트 우선 확장 1순위 베팅.**
*   **[PaceNote macOS 사업계획서](archive/mac_app_business_plan.md)** (`archive/mac_app_business_plan.md`): *(archived — 계획 폐기 2026-07-22)* PaceNote를 통합 macOS 데스크톱 앱으로 확장하려던 사업계획. Phase 0 산출물(Data Contract v2·트랙 파이프라인·sync-daily-gcs)은 웹이 실사용 중이므로 존치.

---

## builders-log/ (Builders' Log 서비스 도메인)
프로덕션 제품의 생생한 기획 및 엔지니어링 제작 과정을 투명하게 공개하는 **Builder's Log** 관련 명세서입니다.
*   **[Builder's Log 퍼블리싱 가이드](builders-log/publishing_guide.md)** (`publishing_guide.md`): 빌더스 로그 연재 시나리오, 작성 톤앤매너 가이드라인 및 관리자 발행 워크플로우. **§6 이모지 금지 규범**(발행 본문·메타 전 로케일, 3겹 자동 집행)과 §5 Revision History 제외 정책이 여기에 있다.
*   **[Admin 통합 CMS 개발기](builders-log/admin_integration.md)** (`admin_integration.md`): Read-Only 서버리스 환경 극복을 위한 GitHub API 연동 Git-less 원격 커밋 기술, 3중 보안 시크릿 스캐너, Firestore 기반 일별/누적 조회수 정밀 통계 시스템.
*   **[Builder's Log UI 명세서](builders-log/ui_specification.md)** (`ui_specification.md`): 최신 포스트 가로 분할 압축, 하위 포스트 균등 2열 그리드 및 3단계 디바이스 반응형 최적화 카드 디자인 사양서.
*   **[SEO 크롤러 대응 개발기](builders-log/seo_optimization.md)** (`seo_optimization.md`): 정적 사이트맵 충돌 제거를 통한 100% 실시간 동적 사이트맵 동기화, SPA 한계를 뛰어넘는 검색 로봇 전용 개별 메타 태그 서버 사이드 인젝션 아키텍처.
*   **[천체 시뮬레이션 개발기](builders-log/celestial_simulation_strategy.md)** (`celestial_simulation_strategy.md`): 네온 SF 스타필드를 천체물리학적 사실주의로 고도화한 메인 영웅 섹션 WebGL 엔진 개발 로그.
*   **[데일리 다이제스트 v4.0 개편기](builders-log/daily_digest_overhaul.md)** (`daily_digest_overhaul.md`): 디자인 시스템 v4.0을 이메일에 투사하고 Pace Note·Builder's Log를 결합한 메일 아키텍처 개편 개발 로그.

---

## daily-digest/ (Daily Digest 도메인 — 웹 UI는 ReLearn으로 통합)
일일 콘텐츠 파이프라인·소싱 정책 명세입니다. **독립 웹 UI(/daily)는 2026-07-20 ReLearn으로 통합·비공개**되었으며(아카이브 상세는 /relearn/daily/:date), 파이프라인·정책은 현행 유지됩니다.
*   **[Daily Digest UI 명세서 (Chrono-Calendar)](daily-digest/ui_specification.md)** (`ui_specification.md`): *(archived — ReLearn 통합)* 구 /daily 페이지의 Bento Chrono-Calendar·Quick Peek UX 사양.
*   **[콘텐츠 출처·프로비넌스 정책 (Sourcing Policy)](daily-digest/content_sourcing_policy.md)** (`content_sourcing_policy.md`): 콘텐츠 유형별 출처/원문 URL 부여 기준 — IT Tech Signal(실제 RSS 수집·원문 링크) vs Tech Track·어학(AI 생성·출처 없음) 구분, 사실성 고지 의무 및 향후 수집 연동(하이브리드) 거버넌스 결정 정책서. 2026-12-05 IT Signal 채점 R(독자 적합)·선정 규칙 v1/v2(`CURATION_V2`, 현재 off) 추가.

---

## waymark/ (Waymark — 의사결정 동반 서비스)
Candela(자동매매) 슬롯을 **의사결정 동반 서비스 Waymark**로 전환한 신규 도메인입니다. 결정을 많이 내리는 사람(기획·PO·PM·리더)을 위한 **결정 저널 + 먼저 찾아오는 AI 동반자 + 경험담**. 기존 자동매매 계획은 폐기되어 [아카이브](archive/candela_trading_archive.md)로 통합, 레포 전체 보안 규범은 [core/security_spec](core/security_spec.md)로 이관되었습니다.
*   **[Waymark 재포지셔닝 제안서 (Repositioning Proposal)](waymark/repositioning_proposal.md)** (`repositioning_proposal.md`): Candela(자동매매) → Waymark(의사결정 동반) 전환의 근거·서비스 개요·**ReLearn 차별화(경계: 성장을 돕는다/결정을 지킨다)**·명칭 확정(Waymark)·전환 범위·진행 현황. **active(차별화 경계 승인·정식 문서 세트 대기).**
*   **[Waymark 소개 페이지 UI 명세 (UI Specification)](waymark/ui_specification.md)** (`ui_specification.md`): `/waymark` 선공개 소개 페이지 구현 명세 — 형제 랜딩 전개 공식(단일 컨테이너+섹션 리듬·eyebrow→타이틀→리드·좌측 리딩·CTA 닫는 카드), 섹션 6종(히어로·문제공감·핵심 루프·AI 4모드·경험담 티저·CTA), 브랜드(indigo·lavender/✦ 웨이포인트), 라우트·GNB·모바일·메인 카드·3개국어·SEO 통합. **active(구현 완료).**
*   **[Waymark 추진계획서 (Execution Plan)](waymark/execution_plan.md)** (`execution_plan.md`): **경영진 보고용** — 경영 요약·기회·전략 적합성·추진 범위/마일스톤(M0~M4·GA '27.3)·자원/비용(가변비 0 지향)·KPI·**의사결정 요청(스택·예산·베타 시드)**·리스크·타임라인. **draft.**
*   **[Waymark 제품 전략서 (Product Strategy)](waymark/product_strategy.md)** (`product_strategy.md`): **서비스(운영 제품) 빌드 전략 정본** — 문제·페르소나(결정 피로 실무 리더), 핵심 가치·ReLearn 경계, 핵심 루프, **MVP 범위(풀 루프·경험담 커뮤니티 소싱·시간 규칙 먼저찾아옴)**, 성공 지표(North Star·KPI), 로드맵(M0~M4 · GA '27.3), 리스크. **draft.**
*   **[Waymark 기능 명세서 (Functional Spec)](waymark/functional_spec.md)** (`functional_spec.md`): 주니어 즉시 착수 수준 — 기능 F-1~F-10 수용 기준(AC), 화면 S-1~S-10, IA/내비, AI 4모드 톤·프롬프트 가이드·하드룰, 먼저찾아옴 스케줄 규칙(중요도·조용시간·감쇠), 경험담 매칭/검수 체크리스트, 분류셋, 카피·보이스, 비기능 요구. **draft.**
*   **[Waymark 보안·프라이버시 규범 (Security & Privacy)](waymark/security_spec.md)** (`security_spec.md`): C1~C4 데이터 분류, 위협 모델(IDOR·LLM 유출·프롬프트 인젝션·내부자), 인증/인가/RLS 테넌트 격리, 암호화·시크릿, **AI 보안(최소 전송·무학습/무보존·레드액션·인젝션 방어·출력 가드레일)**, 경험담 3중 관문·익명성, 프라이버시/컴플라이언스(PIPA/GDPR·삭제/내보내기), 로깅·백업·사고 대응, **출시 전 보안 게이트**. **draft.**
*   **[Waymark 시스템 아키텍처 (System Architecture)](waymark/system_architecture.md)** (`system_architecture.md`): 기존 웹앱 `prisincera-web`(Express `server.mjs` + React SPA·PWA)에 **편입**하는 구조 — 클라이언트 → `/api/waymark/*`(`waymark-api.mjs`, Bearer 인증·승인 게이트) → firebase-admin **Firestore**(`waymark_*` 컬렉션, 클라이언트 직접 접근은 Rules로 차단), 먼저찾아옴 = Cloud Scheduler → Cloud Run Job `waymark-nudge`(이메일 + FCM 웹푸시), 체험 AI = 서버 Groq 프록시(캡·폴백), 심화 = BYOK(Anthropic·Gemini, `src/pages/waymark/byok.js`). v0.1의 Next.js·Supabase·pgvector 안은 폐기(개정 내역에만 남음). **draft.**
*   **[Waymark MVP 재범위 결정 (MVP Rescope)](waymark/mvp_rescope_plan.md)** (`mvp_rescope_plan.md`): 풀 루프 MVP를 **얇은 루프(R1)** 로 줄인 방향 결정 — 왜 줄였는지, 무엇을 먼저 하는지. 구축 상세는 아래 mvp_build_plan. **draft.**
*   **[Waymark MVP 상세 구축 계획 (MVP Build Plan)](waymark/mvp_build_plan.md)** (`mvp_build_plan.md`): 얇은 루프의 실제 구축 계획 — §1 아키텍처 결정(서버 REST + admin Firestore·공통 인증 재사용·먼저찾아옴 Job), 화면 S-1~S-9, 마일스톤. **draft.**
*   **[Waymark 배포 런북 — M1 프로덕션 (Deploy Runbook)](waymark/deploy_runbook.md)** (`deploy_runbook.md`): M1을 프로덕션에서 동작시키는 1회성 GCP 설정 절차 — GROQ 시크릿, `waymark-nudge` Job, Cloud Scheduler, cloudbuild 자동 갱신. **현재 구성이 어떻게 만들어졌는지의 기록 겸 재구축 절차.**
*   **[Waymark 초대제 베타 추진계획서 (Invite Beta Plan)](waymark/invite_beta_plan.md)** (`invite_beta_plan.md`): 전면 공개 대신 **초대제 베타**로 가는 이유와 흐름 — 승인 게이트(`accessStatus`)·승인 API·Admin 탭·랜딩 CTA와 동의. 게이트는 `waymark-api.mjs`에 구현됨.
*   **[Waymark 약관·개인정보·위기대응 초안 (Legal Drafts)](waymark/legal_drafts.md)** (`legal_drafts.md`): 이용약관·개인정보 처리방침·위기 대응(자해·위기 신호 감지 시 안내) 문구 초안과 운영자 결정 사항. 최종 문구·법적 판단은 운영자. **draft.**

---

## planners-view/ (Planner's View — 기획자의 시선 글 지면)
기획자의 판단 기준을 기록하는 글 지면 **Planner's View** 의 콘텐츠·발행 규범입니다. 제작 과정 기록인 Builder's Log와의 경계는 publishing_guide §1에 있습니다.
*   **[Planner's View 콘텐츠 규격 (Content Guide)](planners-view/content_guide.md)** (`content_guide.md`): 글의 구조·톤·표기 규격(§2-6 이모지·글리프 금지 포함). 글을 쓰기 전에 필독. **active.**
*   **[Planner's View 발행 가이드 (Publishing Guide)](planners-view/publishing_guide.md)** (`publishing_guide.md`): 섹션 정체성(Builder's Log와의 경계)·콘텐츠 저장 구조(`public/content/planners-view/`·`plannersViewMeta.json`·시리즈)·발행 절차. **active.**

---

## migration/ (인프라 이관 검토)
*   **[Cloudflare·Supabase 이관 계획 (보류)](migration/cloudflare_supabase_migration_plan.md)** (`cloudflare_supabase_migration_plan.md`): GCP → Cloudflare·Supabase 이관 검토안. **deferred — 2026-08-02 이관 보류, GCP 유지 결정.** 현행 인프라는 [infrastructure_2026-09](core/infrastructure_2026-09.md)가 정본이며, 이 문서를 근거로 인프라를 바꾸지 마십시오.

---

## sylphio/ (Sylphio 서비스 도메인)
실시간 온디바이스 AI 동시통역 비서 에이전트 **Sylphio** 관련 명세서입니다.
*   **[Sylphio 웹 랜딩 기획 명세서](sylphio/web_landing_plan.md)** (`web_landing_plan.md`): 오로라 에너지 코어 및 실시간 타이핑 번역 시뮬레이터가 결합된 통합 랜딩 페이지 UI/UX 기술 기획서.
*   **[Sylphio API Key 연동 가이드](sylphio/api_key_guide.md)** (`api_key_guide.md`): 구글 제미나이 및 오픈AI API Key 발급부터 Pro 모드 Secure Keychain 연동을 돕는 유저용 상세 매뉴얼.
*   **[Sylphio 개인정보 처리방침 (Privacy)](sylphio/privacy_policy.md)** (`privacy_policy.md`): App Store 심사 무결성 보장을 위한 100% 로컬 데이터 무수집 개인정보 서약서. 웹 게시 주소는 `/legal/sylphio`(약관 및 정책 센터 Sylphio 탭) — 구 `/sylphio/privacy`는 301 (2026-12-08).
*   **[Sylphio 지면 디자인 시스템 정합 점검](sylphio/design_system_audit.md)** (`design_system_audit.md`): 4지면(서비스 소개·API Key 가이드·개인정보 처리방침·서브탭 내비) 전수 실측 — **게이트가 PASS인 상태에서 게이트가 보지 못하는 것만** 다룬다. 결함 10건 + **오탐 2건 판정 기록**(JSX 조건부 렌더는 CSS 셀렉터 기반 지표에 보이지 않는다 · 헤딩 순서는 파일 순서가 아니라 렌더 순서다). **2026-11-03 — 8건 완결**(`design_system.md` v7.0 §9-15 섹션 헤더 공식·§9-16 섹션 리듬 신설 후 적용), 잔여는 A(i18n 342키)와 전역으로 옮긴 H·G뿐이다. **§6-1에 이 보고서 자체의 오류 3건을 교정 기록**으로 남겼다 — 헤딩 교정 건수 6→7, 생hex 대상 8→13, 생px 간격은 Sylphio 항목이 아니라 전역 165건 중 38건. **active.**
*   **[Sylphio 랜딩 검토 보고서](sylphio/landing_review.md)** (`landing_review.md`): macOS 앱 최신 정책 대비 웹 랜딩·API 키 가이드 문구/팩트 정합성 검토 및 수정 제안.
*   **[Sylphio 랜딩 수정 계획서 (v2.1)](sylphio/landing_modification_plan.md)** (`landing_modification_plan.md`): 영어·한국어 무제한 무료 + Pro Lifetime(다국어·요약) 정책을 랜딩/시뮬레이터에 반영하는 수정 계획.
*   **[Sylphio 가이드·개인정보 지면 디자인 개정 계획](sylphio/guide_design_revision_plan.md)** (`guide_design_revision_plan.md`): API Key 가이드·개인정보 처리방침 지면을 공통 문서 셸(`SylphioDocShell`)로 정리한 범위·결정(2026-11-15 오너 승인)·변경 내역. **active.**

---

## archive/ (역사적 참고용 통합 아카이브)
서비스 고도화 및 통폐합 마일스톤이 완전히 완수됨에 따라, 과거의 개발 파편들을 고맥락 중심으로 고밀도 병합하여 보관 중인 참고서입니다.
*   **[캔델라 자동매매 아카이브 (Candela — Automated Trading)](archive/candela_trading_archive.md)** (`candela_trading_archive.md`): *(2026-10-17 archived — Waymark 피벗)* 폐기된 개인 자동매매·공개 사례 연구 계획 7종(전략·3계층 아키텍처·데이터 계약·UI 게이트·로드맵 + 트레이딩 전용 보안·사고 대응)의 고밀도 요약. 레포 보안 규범은 [core/security_spec](core/security_spec.md)로 존치.
*   **[이메일 발송 엔진 전환 아카이브](archive/email_migration_history.md)** (`email_migration_history.md`): 외부 SaaS(Buttondown) 의존성을 완전 탈피하고 Gmail SMTP 자체 엔진 전환 및 중복 발송 차단용 Firestore 선행 락(Pending Lock) 해결사.
*   **[PriSignal 레거시 아카이브](archive/prisignal_legacy_archive.md)** (`prisignal_legacy_archive.md`): 과거 독립형 IT 큐레이션 웹 시절의 탭 리디자인, 카드 진입 스태거 효과, 구독 CTA 및 소셜 프루프 컴포넌트 변천사.
*   **[PriStudy 레거시 아카이브](archive/pristudy_legacy_archive.md)** (`pristudy_legacy_archive.md`): 과거 어학 마이크로러닝 앱 시절의 초기 MVP 데이터베이스 스키마 및 비즈니스 일어/프롬프트 3단계 확장 기획 기록.
*   **[메인 페이지·파이프라인 진화 아카이브](archive/index_page_evolution.md)** (`index_page_evolution.md`): 초기 메인 레이아웃부터 모바일 GNB 햄버거 메뉴 개선, 서비스 중심 Bento Box 랜딩 리뉴얼, 백엔드 파이프라인(`composer.mjs`) 3단계 모듈화 리팩토링 이력.
*   **[인프라 스케일업 계획서 아카이브](archive/scaling_plan.md)** (`scaling_plan.md`): *(2026-07-22 archived)* Firestore·Auth 도입, 메모리 증설, 잡 확장 등 제안 전부가 구현 완료되어 역할이 종료된 초기 스케일업 계획. 현행 구조는 [architecture_overview](core/architecture_overview.md) 참조.
*   **[동적 OG 이미지 전략 아카이브](archive/og_image_strategy.md)** (`og_image_strategy.md`): *(2026-07-22 archived)* 구 PriSignal 화면 기준 OG 카드 UI 계획. 아티클 OG 수집 파이프라인(`rss.mjs`·`backfill-og.mjs`)은 현행 유지, 사이트 OG 규범은 [seo_meta_standard](core/seo_meta_standard.md)가 대체.

---

# 지속 가능한 문서 생성 및 버전 관리 규칙 (Index Concept)

PriSincera 프로젝트는 서비스 고도화와 새로운 도메인 확장이 끊임없이 이루어집니다. 본 프로젝트에 참여하는 모든 기획자, 개발자, 그리고 **AI 에이전트**는 문서 생성, 수정, 폴더 배치 시 아래 명시된 **인덱스 콘셉트(Index Concept) 거버넌스 규칙**을 상시 참조하고 100% 준수해야 합니다.

```
                  [ 규칙 준수 자가 진단 워크플로우 ]
                  
     신규 기획/명세 발생 ──► 1. 도메인 확인 (Core / Service / Archive)
                                  │
                                  ▼
     2. 파일명 규칙 적용 ◄─── 적절한 서브 폴더 선정 (docs/core/, docs/pacenote/ 등)
     (접두사 금지, 스네이크 케이스)
          │
          ▼
     3. 템플릿 작성 (YAML Frontmatter & Revision History 주입)
          │
          ▼
     4. INDEX.md 링크 업데이트 ──► 최종 검증 & Commit / Push
```

### 1. 도메인 중심의 수직적 디렉토리 배치 규칙
*   **단순 수평 계층 분할 금지**: `docs/architecture/`, `docs/design/`, `docs/business/`와 같이 기능의 맥락을 수평적으로 쪼개어 배치하지 마십시오.
*   **서비스 단위 수직 응집 고수**: 신규 명세가 발생하면 해당 문서가 관여하는 비즈니스/도메인을 식별한 뒤 적절한 폴더(`pacenote/`, `builders-log/`, `daily-digest/`) 하위에 응집시키십시오.
*   **글로벌 공통 규격**: 모든 서브 서비스가 의존하거나 플랫폼 전반의 인프라/스타일 가이드는 `core/` 내부에 집적시킵니다.
*   **신규 도메인 신설 수칙**: 기존 폴더에 속하지 않는 신규 서비스(SaaS)가 확장되는 경우에만 `docs/` 최상위에 새로운 영문 소문자/하이픈 기반의 단일 도메인 폴더(예: `docs/zodiac-map/`)를 신설할 수 있습니다.

### 2. 파일명 명명 표준 (Naming Conventions)
*   **`PriSincera_` 접두사 영구 배제**: 저장소 전체가 PriSincera 프로젝트이므로 파일명의 중복 접두사는 불필요한 노이즈(Redundancy)입니다. 과감히 배제하십시오.
*   **소문자 스네이크 케이스(`snake_case`) 사용**: 모든 마크다운 파일명은 공백 없이 영문 소문자와 언더스코어(`_`)로만 구성합니다. (예: `ui_specification.md`, `UI-Specification.md`, `PriSincera_UISpec.md`)
*   **역할 정의형 파일명 매칭**:
    *   `product_strategy.md` : 비즈니스 기획, 로드맵, 목표 타겟 기획서 전용
    *   `ui_specification.md` : 프론트엔드 UI 구성 요소, 애니메이션, 스크롤 인터랙션, 반응형 스펙 전용
    *   `architecture_spec.md` 또는 구체적 모듈명 : 시스템 아키텍처, DB 스키마, 파이프라인 흐름 및 백엔드 설계 전용
    *   `development_guide.md` : 개발 환경 셋업, Git 전략, 로컬 개발 프로세스 전용

### 2.5 문서 제목(H1)·사이드바 라벨 표기 표준 (Title Convention)
admin **「서비스 문서」 사이드바 라벨은 각 문서의 첫 H1(`# …`)에서 자동 추출**됩니다(편집형은 `nav_title` frontmatter 우선). 목록의 스캔성과 인지성을 위해 모든 문서 H1은 아래 단일 포맷을 100% 준수하십시오.

*   **포맷**: `{한글 제목} ({English, 선택})` — **선두 글리프를 붙이지 않습니다.**
    *   예) `# 전체 아키텍처 개요 (Architecture Overview)`, `# 운영 런북 (Operations Runbook)`
*   **접두사 "PriSincera" 배제**: 파일명과 동일 논리로 제목에도 중복 브랜드 접두사를 넣지 마십시오. (`PriSincera 전체 아키텍처` → `전체 아키텍처 개요`)
*   **한글 主 + 영문 병기**: 한글 제목을 기본으로 하고, 정식 기술 명칭이 있으면 `( )`로 영문을 병기합니다. `[사업계획서]`·`[기획서]` 같은 브라켓 태그는 금지하고 표준 접미어(개요/아키텍처/명세서/계획서/가이드/보고서/정책/런북/레퍼런스/체크리스트)로 표현합니다.
*   **선두 글리프 금지(2026-11-03)** — 구 규칙은 문서 타입을 이모지 1개로 인코딩했습니다. **폐지합니다.** 폴더 그룹이 이미 도메인을 말하고, 타입은 표준 접미어(위 항목)가 말합니다. 사이드바 아이콘은 문자열이 아니라 `ServiceDocs`가 폴더별로 렌더하므로 제목에 글리프를 넣을 이유가 없습니다. 적용 범위·사유는 [publishing_guide §6](builders-log/publishing_guide.md)·[content_guide §2-6](planners-view/content_guide.md).
*   **길이**: 사이드바 가독을 위해 40자 이내 권장. 장문 편집형(개발기)은 본문 H1에 마케팅 톤을 유지하되 `nav_title:` frontmatter로 짧은 라벨(예: `SEO 크롤러 대응 개발기`)을 별도 부여합니다.

### 3. 활성 스펙의 표준 메타데이터(YAML Frontmatter) 강제화
모든 **활성(Active/Draft)** 문서의 극최상단(1라인)에는 반드시 아래 규격의 YAML Frontmatter 블록을 수록해 문서의 생동성과 영향받는 코드를 명확히 매핑하십시오.

```yaml
---
status: active | draft | archived  # active: 현재 가동 스펙, draft: 기획 중, archived: 레거시 아카이브
domain: Core | ReLearn | PaceNote | BuildersLog | DailyDigest | Sylphio | Candela | Waymark  # 서비스 도메인
nav_title: 짧은 사이드바 라벨    # (선택) 편집형 개발기 등 본문 H1과 사이드바 라벨을 분리할 때만
last_updated: YYYY-MM-DD  # 최신 업데이트 날짜
version: vX.Y  # 문서 버전 정보
target_files:  # 이 사양이 지배 및 규제하고 있는 실제 코드 파일 목록 (Clickable Link 권장)
  - src/pages/ReLearn.jsx
  - pacenote-api.mjs
---
```

### 4. 개정 내역 테이블 (Revision History) 표준화
YAML 블록이 끝난 직후 헤더 아래에 단순 덮어쓰기를 지양하고 변경 사항을 기록하는 Revision History 테이블을 의무적으로 삽입하십시오.
**열은 `Version`·`Date`·`Description`·`Impact Area` 4열로 고정합니다.** 구 `Author` 열은 2026-11-03에 폐지했습니다 — 전 행이 `AI Agent`/`Designer`로 사실상 단일값이어서 가로 폭만 먹고 아무것도 구분하지 못했습니다(편집자는 커밋 이력과 어드민 수정 이력이 기록합니다). `design-check`의 `docsEmojiGate`가 재유입을 빌드에서 차단합니다.

```markdown
## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v1.0 | 2026-05-20 | 최초 13주 Bento Grid 캘린더 사양 정의 | PaceNoteWeeklyCalendar |
| v1.1 | 2026-05-21 | Voyage Log(회고) 실시간 자동저장 및 옴니 모달 스펙 추가 | PaceNoteDashboard |
```

### 5. 아카이브(Archive) 보존 수칙
*   **파편화 방지**: 마일스톤이 완료되었거나 통폐합된 구버전 기획서들은 개별 파일로 방치하여 탐색 노이즈를 만들지 마십시오.
*   **역사서 고밀도 병합**: 레거시 파일들은 기존의 대표 아카이브 병합 문서(`email_migration_history.md`, `prisignal_legacy_archive.md`, `pristudy_legacy_archive.md`, `index_page_evolution.md`) 중 가장 알맞은 곳을 찾아 요약본으로 수록한 후 기존 파일을 완전히 제거(`git rm`)하여 저장소의 청결함을 영구적으로 유지하십시오.

### 6. 인덱스 앵커 및 동기화 (Strict Index Syncing)
*   **원클릭 동기화**: 신규 문서를 생성하거나 기존 문서를 `archived` 처리하여 위치를 바꿀 때는, **반드시 이 `docs/INDEX.md` 파일을 동시에 편집**하여 새로운 상대 경로로 링크를 현행화하십시오.
*   **최신성 경고**: `prebuild`의 `ci/doc-staleness.mjs`가 active 문서의 `target_files`가 `last_updated`보다 나중에 커밋되었는지 검사해 경고합니다(비차단). 커밋 기록이 필요하므로 로컬 빌드에서만 돌고, `.git`이 없는 Cloud Build에서는 건너뜁니다. 전체 목록은 `npm run docs:staleness`로 봅니다.
*   **기계 신호 0**: `ci/doc-integrity.mjs`가 active 문서의 없는 대상 경로·깨진 상대 링크·빈 대상을 봅니다. pre-commit·pre-push·`npm test`는 막고, Cloud Build `prebuild`는 경고만 합니다(`.git`이 없으면 `docs/`를 직접 걸어 같은 검사를 합니다).
*   **깨진 링크(Dead Link) 원천 차단**: 문서 내부의 파일 상대 경로(예: `[디자인 시스템 (Design System)](core/design_system.md)`) 및 소스 코드 링크(예: `[Header.jsx](../../src/components/layout/Header.jsx)`)가 브라우저 및 에디터에서 클릭 시 실제로 열리는지 반드시 3중 검증해야 합니다.
