---
status: active
domain: Core
last_updated: 2026-12-22
version: v1.4
target_files: []
target_files_none: 사업 문서, 대상 코드 없음
---

# 비즈니스 모델 기획서 (Business Model)

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v1.0 | 2026-06-29 | 퍼스널 브랜드 정체성·컨설팅 확장 4모델·실행 계획 정리 | BM 전반 |
| v1.1 | 2026-07-22 | **§6 디지털 제품 포트폴리오 수익 모델 신설** — 리런 통합(3제품 체제) 반영, 제품별 수익 구조·무료 티어 비용 철학 명문화 (기존 본문은 컨설팅·브랜딩 축으로 범위 명시) | §6 |
| v1.3 | 2026-12-22 | **§6 현행화(문서 점검 후속, WL:Qm7DdJBoZUwKtyEad0PA)** — ① Sylphio를 Freemium·Pro Lifetime IAP에서 「1.0 모든 기능 무료」(2026-12-12 확정)로 고쳤다. 앱 소스의 인앱 결제는 1.0 출시본에서 뺄 일로 적었다(Full-stack Developer 확인 12/22). 낡은 정책 문서(landing_modification_plan, Pro 전제) 링크를 소개 지면으로 바꿨다. ② 다이어리 이름을 ReLearn에서 Thinker's Diary로, 메일을 「ReLearn Daily」에서 지금 이름인 데일리 메일로 고쳤다(사이트·처리방침의 표기). ③ Builder's Log 주소를 `/builderslog`에서 `/builders-log`로 고쳤다. ④ 빠져 있던 Planner's View를 표에 넣었다. §1~§5는 고치지 않았다 | §6 |
| v1.2 | 2026-12-17 | **다이어리 주소 갱신** — §6 표의 지면 주소 `/thinkers-diary`(옛 `/relearn`은 301, WL:hBOB7D93kV4rYUY1Unv1) | §6 |
| v1.4 | 2026-12-22 | **개인 정보 정리(WL:WWNPaaSMkuXQGJbieUwN)** — §1~§5의 개인 신상·개인 활동 계획을 빼고 §1 브랜드 정의(이름·슬로건·핵심 가치·톤)만 남겼다. §6은 첫 문장의 §1~§5 언급만 맞췄다 | §1~§6 |

## 1. 브랜드 정의

* **이름:** PriSincera (프리신세라) — Pri- (Priority의 접두어) + Sincera (진심), "진심을 우선순위에 둔다"
* **슬로건:** Sincerity, Prioritized.
* **핵심 가치:** 태도(Attitude) · 우선순위(Priority) · 진심(Sincera)
* **톤앤매너:** 절제된 권위 + 따뜻한 진정성

> 옛 §1~§5에 있던 개인 신상·개인 활동 계획은 개인 정보라 2026-12-22 공개 저장소에서 뺐습니다(WL:WWNPaaSMkuXQGJbieUwN). 제품 수익 모델은 §6이 다루며, 다른 문서가 가리키는 §6 번호는 그대로 둡니다.

---

## 6. 디지털 제품 포트폴리오 수익 모델 (2026-12 현행)

> §1이 브랜드 정의라면, 본 절은 실제 운영 중인 **웹 지면과 앱의 수익 구조**를 다룹니다. 제품 구성의 상세는 [service_overview](service_overview.md) §2 참조. (Daily Digest·PaceNote는 2026-07-20 통합 서비스 ReLearn으로 승계됐고, ReLearn은 2026-12에 **Thinker's Diary**로 이름과 주소를 바꿨다 — 옛 `/relearn`은 301)

| 제품 | 수익 모델 | 역할 |
| :--- | :--- | :--- |
| **Thinker's Diary** (`/thinkers-diary`) | **무료** — 매일 아침 데일리 메일 구독·성장 루프 데이터 축적 | 리드 확보·리텐션·데이터 해자. 향후 PRO(개인화 고도화) 여지 |
| **Planner's View** (`/planners-view`) | **무료** — 기획 관점 글, 주 1편(월요일) | 브랜딩·신뢰 자산 → 컨설팅(§3) 유입 경로 |
| **Builder's Log** (`/builders-log`) | **무료** — 제작 과정 공개 콘텐츠, 2주 1편(목요일) | 브랜딩·신뢰 자산 → 컨설팅(§3) 유입 경로 |
| **Sylphio** (macOS) | **무료** — 1.0은 모든 기능 무료(2026-12-12 확정). 앱 소스에 남아 있는 Pro 평생 소장 인앱 결제는 1.0 출시본에서 뺀다. AI 비용은 **BYOK**로, AI 업체가 사용자 본인 키로 직접 청구 | 1.0 기준 직접 과금 없음. 사이트에는 결제 코드가 없다. 가격 표기는 소개 지면 `/sylphio` 가격 칸(ko ₩0·en $0·ja ¥0)이 기준이다 |

**비용 철학**: Firestore·GCS·Cloudflare 무료 티어 + Gemini 무료 키 조합으로 **개발사 가변비 ≈ 0**을 유지한다(1인 운영 전제). 유저 증가가 비용 증가로 직결되지 않는 구조가 모든 무료 정책의 전제다 — 한도 실측은 [api_usage_analysis](api_usage_analysis.md).

> PaceNote의 macOS 데스크톱 앱 확장(IAP) 계획은 **2026-07-22 폐기** — [archive/mac_app_business_plan](../archive/mac_app_business_plan.md).
