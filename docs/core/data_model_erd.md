---
status: active
domain: Core
last_updated: 2026-12-23
version: v1.2
target_files:
  - pipeline/src/lib/firestore.mjs
  - firestore.rules
  - pacenote-api.mjs
  - study-api.mjs
  - admin-api.mjs
  - server.mjs
  - pipeline/src/lib/subscribers.mjs
  - pipeline/src/services/MailService.mjs
  - pipeline/src/services/CandidatePoolService.mjs
  - pipeline/src/repositories/DailyRepository.mjs
  - pipeline/src/lib/gemini.mjs
  - pipeline/src/study-composer.mjs
  - src/data/waymarkModel.mjs
---

# 데이터 모델 ERD (Data Model ERD)

> PriSincera의 Firestore 컬렉션과 그 관계를 한 장으로 조망하는 문서. 필드 형상의 계약은 [데이터 계약 v2](../data_contract_v2.md), Waymark 필드 설계는 [Waymark 시스템 아키텍처 §3](../waymark/system_architecture.md)가 정본이다.

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v1.0 | 2026-11-04 | 저장소에 ERD가 없어 코드·문서에서 최초 복원 | 전체 컬렉션 |
| v1.1 | 2026-12-05 | **ReLearn 개편 2·6단계 반영** — `daily_signal_candidates/{date}`(채점 후보 풀, `expireAt` 90일) 추가, `daily_signals.articles[]`의 `scores.R`·`rImputed`, `study_content.prompt_title` 필드 추가(§2-4). TTL 정책 미활성은 §4에 부채로 등재 | daily_signal_candidates, daily_signals, study_content |
| v1.2 | 2026-12-23 | **문서 점검 반영(WL:OjHT84EFKNwbV4dwFO1S 가③)** — §2-1 에 빠진 컬렉션 12개를 11줄로 추가(worklog_deploys·alerts 한 줄)(다이어리 결정 기록·작업 일지·보고서·운영 체계·토큰 사용량·세션 비우기·잡 실행·AI 호출 수·PV 조회수 등, firestore.rules 와 코드 상수로 대조). §3 Waymark 를 「설계, 미구현」 → 구현(베타)·종료 정리 예정으로 | 전체 컬렉션 |

---

## 1. 이 문서를 읽는 법

- **복원 근거**: 코드의 Firestore 읽기·쓰기 지점, `firestore.rules`, 데이터 계약 문서. **운영 DB는 조회하지 않았다.** 코드에 없는 과거 필드가 실제 문서에 남아 있을 수 있다.
- **필드 범위**: 주요 필드만 싣는다. 전체 필드 목록이 아니다.
- **관계의 성격**: Firestore에는 외래키가 없어 참조 무결성을 DB가 보장하지 않는다. 아래 관계는 모두 코드가 지키는 논리적 관계다.
- **선 표기**: 실선은 문서 ID나 서브컬렉션으로 연결된 관계, 점선은 필드 값으로만 이어지는 관계다.

## 2. 운영 중인 서비스 ERD

```mermaid
erDiagram
    FIREBASE_AUTH_USER ||--o| pacenotes : "doc ID = uid"
    FIREBASE_AUTH_USER ||--o| study_progress : "doc ID = uid"
    pacenotes ||--o{ days : "서브컬렉션"
    pacenotes ||--o{ weeks : "서브컬렉션(레거시)"
    config_pacenote_daily_pool ||..o{ days : "추천 항목 복사"
    daily_signals ||..o| study_content : "같은 날짜 ID"
    daily_signals ||..o| daily_signal_candidates : "같은 날짜 ID"
    daily_signals ||..o| email_logs : "date"
    email_logs ||..o{ failed_emails : "date"
    subscribers ||..o{ failed_emails : "email = to"

    FIREBASE_AUTH_USER {
        string uid PK
        string email
    }
    pacenotes {
        string uid PK
        string email
        string lastActive
        map profile "domainAffinity, completion, reflections"
    }
    days {
        string date PK "YYYY-MM-DD KST"
        array currentPace "Task 배열"
        array recommendedPace "Task 배열"
        string statement
        string createdAt
    }
    weeks {
        string weekId PK "예: 2026-W26"
        string startDate
        string endDate
        array currentPace
        array recommendedPace
        string statement
    }
    config_pacenote_daily_pool {
        array pool "추천 항목"
        string updatedAt
    }
    study_progress {
        string uid PK
        string email
        array completed_dates
        int current_streak
        int longest_streak
        string last_study_date
    }
    subscribers {
        string emailHash PK
        string email
        string status "active, unsubscribed"
        string source
        date subscribedAt
        date unsubscribedAt
    }
    daily_signals {
        string date PK
        string status
        array articles "scores.S~L·R, rImputed"
        array dm_picks
        string updatedAt
    }
    daily_signal_candidates {
        string date PK
        bool curationV2
        bool gateFellBack
        int total
        int selectedCount
        int gateDroppedCount
        array dm_picks
        array articles "gatePassed, selected, isDmPick"
        string savedAt
        timestamp expireAt "저장 + 90일"
    }
    study_content {
        string date PK
        string prompt_title "없으면 null"
        string updatedAt
    }
    email_logs {
        string id PK "daily-날짜"
        string date
        string status "pending, completed"
        string subject
        int totalRecipients
        int successCount
        int failedCount
        array results
    }
    failed_emails {
        string id PK "자동 생성"
        string date
        string to
        string error
        string status "pending_retry"
        string createdAt
    }
    admin_config {
        string id PK "settings"
        map admins "email, role, addedAt"
        array adminEmails
        date updatedAt
    }
    builderslog_stats {
        string slug PK
        int totalViews
        map dailyViews "날짜별 조회수"
    }
```

`admin_config`와 `builderslog_stats`는 다른 컬렉션과 연결되지 않는다. `subscribers`도 회원 계정과 연결되지 않으며, 이메일 해시를 문서 ID로 쓴다.

### 2-1. 컬렉션 일람

| 컬렉션 | 문서 ID | 용도 | 쓰는 곳 | 클라이언트 직접 접근 |
| :--- | :--- | :--- | :--- | :--- |
| `pacenotes` | `uid` | 사용자별 PaceNote 루트·프로필 | `pacenote-api.mjs` | 차단(기본 규칙) |
| `pacenotes/{uid}/days` | `YYYY-MM-DD` | 일자별 궤도·회고 | `pacenote-api.mjs` | 차단(기본 규칙) |
| `pacenotes/{uid}/weeks` | ISO 주차 | 전환 이전 주 단위 데이터(레거시) | 없음(읽기 전용 보존) | 차단(기본 규칙) |
| `config/pacenote_daily_pool` | 고정 | PaceNote 추천 풀 | `admin-api.mjs`, 파이프라인 | 차단(기본 규칙) |
| `study_progress` | `uid` | 학습 완료일·스트릭 | `study-api.mjs` | 본인만 읽기·쓰기 |
| `study_content` | `YYYY-MM-DD` | 일자별 학습 콘텐츠 | 파이프라인, `admin-api.mjs` | 공개 읽기, 쓰기 차단 |
| `daily_signals` | `YYYY-MM-DD` | 일자별 시그널 | 파이프라인, `admin-api.mjs` | 차단 |
| `daily_signal_candidates` | `YYYY-MM-DD` | 그날 채점된 후보 전체(선정 탈락분 포함) — 선정 규칙 비교·dry-run용. 개인정보 없음 | 파이프라인(`CandidatePoolService` → `DailyRepository.saveDailySignalCandidates`) | 차단(기본 규칙) |
| `subscribers` | 이메일 해시 | 뉴스레터 구독자 | `pipeline/src/lib/subscribers.mjs` | 차단 |
| `email_logs` | `daily-YYYY-MM-DD` | 발송 이력·중복 발송 방지 락 | `MailService.mjs` | 차단 |
| `failed_emails` | 자동 생성 | 발송 실패 내역 | `MailService.mjs` | 차단(기본 규칙) |
| `admin_config` | `settings` | 관리자 목록·역할 | `admin-api.mjs` | 차단 |
| `builderslog_stats` | 글 slug | Builder's Log 조회수 | `server.mjs`(`src/data/contentViews.mjs` — 모르는 slug 는 404, SEC-1210-05) | 차단(기본 규칙) |
| `plannersview_stats` | 글 slug | Planner's View 조회수 | 〃 | 차단(기본 규칙) |
| `pacenotes/{uid}/diary_decisions` | 자동 id(20자) | **다이어리 결정 기록(개인 기록)** — 한 사람 300건 상한, 처리방침 시행일(2026-12-17)부터 저장, 지우면 예약된 다시 묻기도 함께 지움 | `diary-decisions-api.mjs`, 메일 다시 묻기 `pipeline/src/lib/diary-revisit.mjs` | 차단(기본 규칙) |
| `job_runs` | `{잡}__{YYYY-MM-DD}` | 파이프라인 잡 실행 이력(성공·기본값 대체 표시) — 어드민 대시보드 | `pipeline/src/lib/job-run.mjs` | 차단(기본 규칙) |
| `ai_usage` | `{제공자}__{YYYY-MM-DD}` | AI 호출 수(gemini·groq·anthropic, 그 밖은 other) | `pipeline/src/lib/ai-usage.mjs` | 차단(기본 규칙) |
| `worklog_items` | 무작위 20자 | 작업 일지 항목·상태 이력(history)·붙은 보고서 | `src/data/worklogStore.mjs`, `ci/worklog.mjs`, 어드민 | 차단 |
| `worklog_deploys` · `worklog_alerts` | — | 규칙에만 있고 지금 코드는 쓰지 않는다(`worklogModel.mjs` 주석) | 없음 | 차단 |
| `admin_reports` | 무작위 20자 | 내부 보고서 원문(HTML) — 올린 본문은 고치지 않는다 | `report-store.mjs`, `ci/report.mjs` | 차단 |
| `admin_report_groups` | 무작위 20자 | 보고서 묶음(판 목록·승인 기록) | 〃 | 차단(기본 규칙) |
| `admin_pages/operating_model` · `…/history/v{N}` | 고정 · 판 번호 | 운영 체계 본문과 이전 판 | `opmodel-store.mjs` | 차단 |
| `token_usage_daily` | `YYYY-MM-DD` | 세션 역할별 토큰 사용량 | `token-usage-store.mjs`, `ci/token-usage.mjs` | 차단 |
| `session_reset` | `current` | 세션 비우기 상태(Mac `status.json` 과 같은 모양) | `src/data/sessionReset.mjs`, `ci/session-reset.mjs` | 차단 |

서버의 Admin SDK는 Security Rules를 우회한다. "차단"은 클라이언트 SDK에 대한 규칙이다. "기본 규칙"은 `firestore.rules`에 전용 규칙이 없어 전체 차단 규칙이 적용된다는 뜻이다.

### 2-2. 내장 타입 `Task`

`days`와 `weeks`의 `currentPace`, `recommendedPace`는 별도 컬렉션이 아니라 문서 안의 배열이다. 필드는 `id`, `title`, `category`, `color`, `completed`, `completedAt`이며 정본은 [데이터 계약 v2 §2.1](../data_contract_v2.md)이다.

### 2-3. Firestore 밖의 데이터

- **사용자 계정**: Firebase Auth가 보관한다. `uid`는 Auth에서 발급된다.
- **일일 피드**: GCS `daily/{date}.json`에도 저장된다. 피드 형상은 [데이터 계약 v2 §1](../data_contract_v2.md)을 따른다.

### 2-4. 시그널·학습 콘텐츠 필드 (2026-12-05 추가)

| 위치 | 필드 | 내용 | 근거 코드 |
| :--- | :--- | :--- | :--- |
| `daily_signals.articles[]` (후보 풀 `articles[]`도 같음) | `scores.R` | 독자 적합 1~5. Gemini 응답이 없거나 1~5 정수가 아니면 3으로 채운다. `totalScore`(6항목 합)에는 더하지 않는다 | `lib/gemini.mjs` `withReaderFit`, `lib/scoring.mjs` |
| 〃 | `rImputed` | `true`면 R을 모델이 주지 않아 3으로 채운 것(스코어링 실패 폴백분 포함). 있을 때만 기록 | 〃 |
| `daily_signal_candidates.articles[]` | `weightedScore` · `gatePassed` · `selected` · `isDmPick` | 가중 점수(관문 탈락분은 `null`) · R 관문 통과 · 최종 선정 · DM 픽 여부 | `CandidatePoolService.buildCandidatePoolDoc` |
| `daily_signal_candidates` | `curationV2` · `gateFellBack` | 그날 v2 규칙으로 골랐는지 · 관문 통과 0개로 v1로 되돌렸는지 | 〃 |
| `daily_signal_candidates` | `expireAt` | 저장 시각 + 90일(Timestamp). Firestore TTL 정책이 켜져야 실제로 지워진다(§4) | 〃 |
| `study_content` | `prompt_title` | AI Prompt 카드 제목(목표 24자, 최대 32자에서 말줄임). 못 쓰는 값이면 `null` — 메일·웹은 `explanation`으로 대신한다 | `study-composer.mjs`, `lib/prompt-title.mjs` |

R·`prompt_title`은 2026-12-05 배포 이후 생성분부터 들어간다. 그 이전 문서에는 없다(읽는 쪽은 R 없음 = 3, `prompt_title` 없음 = `explanation`으로 처리).

## 3. Waymark ERD (구현 — 베타, 종료 정리 예정)

2026-11 에 서버(`waymark-api.mjs`, `/api/waymark`)가 구현돼 베타로 운영 중이다. 이름은 [waymarkModel.mjs](../../src/data/waymarkModel.mjs), 접근은 [firestore.rules](../../firestore.rules)(모두 클라이언트 차단, 서버 경유). 종료 정리(정리 절차서 WL:zfK92gdUMWacO2ReohRK)에서 지울 범위는 그 절차서가 정본이다. 아래 관계도는 설계 기준이며 구현과 필드 단위로는 다시 대조하지 않았다(2026-12-23).

```mermaid
erDiagram
    waymark_users ||--o{ waymark_decisions : "uid"
    waymark_decisions ||--o{ messages : "서브컬렉션"
    waymark_decisions ||--o{ waymark_events : "decisionId"
    waymark_decisions |o..o{ waymark_stories : "sourceDecisionId"
    waymark_users ||--o{ waymark_stories : "authorUid"
    waymark_stories ||--o| waymark_stories_public : "승인 시 복제, authorUid 제외"
    waymark_stories ||--o{ waymark_feedback : "uid_storyId"
    waymark_users ||--o{ waymark_feedback : "uid_storyId"
    waymark_users ||--o{ waymark_notifications : "추정"
    waymark_stories ||--o{ waymark_moderation : "추정"
    waymark_users ||--o| waymark_ai_usage : "uid"
```

`waymark_notifications`와 `waymark_moderation`의 관계는 컬렉션 이름과 용도로 추정했다. 현재 설계 문서에 필드가 적혀 있지 않다.

## 4. 알려진 불일치·부채

| 항목 | 현황 | 영향 |
| :--- | :--- | :--- |
| Waymark 설계 불일치 | [system_architecture §3·§8](../waymark/system_architecture.md)은 `decisions`, `decisionEvents` 이름과 클라이언트 접근을 전제한다. 모델 파일과 rules는 `waymark_*` 이름과 서버 경유만 허용한다. | 구현 전에 정본을 정해야 한다. |
| `failed_emails` 재시도 미구현 | 코드 주석은 "재시도 큐"라고 하지만, 기록만 하고 읽는 코드가 없다. | 실패 메일이 자동으로 재발송되지 않는다. |
| `daily_signal_candidates` TTL 미활성 | 문서마다 `expireAt`이 들어가지만 Firestore TTL 정책(콘솔 작업)을 켜기 전에는 지워지지 않는다 — [task_backlog 6-6](task_backlog.md) | 90일 보존이 실제로 집행되지 않는다. 별도 파기 잡은 만들지 않는다 |
| 컬렉션 이름 분산 | `pacenotes`, `config`, `builderslog_stats`는 `COLLECTIONS` 상수에 없고 문자열로 직접 쓰인다. | 이름 변경이나 전수 조사 시 누락될 수 있다. |

## 5. 갱신 규칙

컬렉션을 추가·개명·삭제하거나 컬렉션 간 참조를 바꾸는 변경은 이 문서를 함께 갱신한다. 새 컬렉션을 추가할 때는 `firestore.rules`의 규칙 필요 여부도 함께 확인한다.

## 관련 문서

- [전체 아키텍처 개요](architecture_overview.md)
- [인증·권한 아키텍처](authentication_architecture.md)
- [데이터 계약 v2](../data_contract_v2.md)
- [Waymark 시스템 아키텍처](../waymark/system_architecture.md)
