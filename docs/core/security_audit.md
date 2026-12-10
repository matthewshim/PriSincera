---
status: active
domain: Core
last_updated: 2026-12-10
version: v1.4
target_files:
  - server.mjs
  - admin-api.mjs
  - pacenote-api.mjs
  - .gitignore
  - .claude/settings.json
  - pipeline/src/lib/mailer.mjs
  - pipeline/src/collector.mjs
  - src/components/relearn/ReflectionSection.jsx
---

# 보안 취약점 점검 보고서 (Security Audit)

> **최초 작성일**: 2026-04-23  
> **최종 조치 및 업데이트**: 2026-12-10 (v1.4 목차·번호·링크 정리, 현행 코드와 다른 서술 교정, §14 종결 건)  
> **분석 및 조치 범위**: PriSincera 통합 웹 서비스(SPA 프론트엔드, Express `server.mjs`, admin/study/pacenote 라우터, Firestore 데이터 모델링, GCS 폴백 아키텍처, Gmail SMTP 발송 엔진, 데일리 스케줄러 파이프라인, CI/CD 빌드 파이프라인)  
> **분석 기준**: OWASP Top 10, CWE 주요 항목, 개인정보보호법(개망법) 지침, 웹 보안 모범 사례  

---

## 목차

1. [요약](#1-요약)
2. [인젝션 (Injection) 분석](#2-인젝션-injection-분석)
3. [XSS (Cross-Site Scripting) 방어 성과](#3-xss-cross-site-scripting-방어-성과)
4. [API 보안 및 데이터 보호](#4-api-보안-및-데이터-보호)
5. [서버 보안 및 보안 헤더 설정](#5-서버-보안-및-보안-헤더-설정)
6. [인프라 & 컨테이너 배포 보안](#6-인프라--컨테이너-배포-보안)
7. [데이터 보안 & 개인정보 보호 (PII)](#7-데이터-보안--개인정보-보호-pii)
8. [파이프라인 & 백그라운드 스케줄러 보안](#8-파이프라인--백그라운드-스케줄러-보안)
9. [보안 헤더 설정 검증](#9-보안-헤더-설정-검증)
10. [개선 완료 로드맵](#10-개선-완료-로드맵)
11. [2026-08-19 추가 점검 — 공개 저장소 전제 재검토 (v1.1)](#11-2026-08-19-추가-점검--공개-저장소-전제-재검토-v11)
12. [2026-08-31 추가 점검 — 로컬 자격증명 위생 (v1.2)](#12-2026-08-31-추가-점검--로컬-자격증명-위생-v12)
13. [2026-12-04 추가 점검 — 폐기 자격증명의 로그 잔재 (v1.3)](#13-2026-12-04-추가-점검--폐기-자격증명의-로그-잔재-v13)
14. [2026-12-09~10 점검 — 종결 건 (v1.4)](#14-2026-12-0910-점검--종결-건-v14)
- [부록 A. Pace Note (사색의 기록) 상세 보안 진단 (2026-05)](#부록-a-pace-note-사색의-기록-상세-보안-진단-2026-05)

---

## 1. 요약

> §1·§9·§10 은 2026-05-21 기준 스냅숏이다. 현재 구조는 [architecture_overview.md](architecture_overview.md) 를 본다.

### 아키텍처 진화 (2026-05 기준)

PriSincera는 과거 정적 SPA와 간단한 GCS JSON 읽기 전용 구조에서 탈피하여, **Express 백엔드 다중 라우터 아키텍처 및 Firestore(GCS Fallback) 상태 저장 시스템**으로 완전히 고도화되었습니다.

```
                  [ React SPA Frontend ]
                            │ (Firebase ID Token)
                            ▼
                  [ Express Server ]
     ┌──────────────────────┼──────────────────────┐
     ▼                      ▼                      ▼
[ Admin API Router ]   [ Study API Router ]   [ PaceNote Router ]
(Firebase Admin Auth)  (Authentication)       (Authentication)
     │                      │                      │
     ├──────────────────────┴──────────────────────┤
     ▼                                             ▼
[ Firestore Database ] ◄────────────────── [ GCS Storage Fallback ]
(subscribers, pacenotes,                     (daily_signals, index.json)
study_progress, email_logs)
     │
     ▼
[ Gmail SMTP Send Engine ] (Nodemailer자체 발송)
```

- **통합 상태 저장소**: 구독자 데이터, 학습 진행률(잔디), Pace Note 액션 플랜이 Firestore에서 중앙 집중식으로 관리됨
- **다중 라우터 라우팅**: `/admin/api`, `/api/study`, `/api/pacenote` 단위로 책임을 분리하고 최적의 미들웨어를 장착함
- **사용자 관리**: Firebase Client Auth 및 백엔드 Firebase Admin ID 토큰 검증 미들웨어를 통합 구축함

### 취약점 조치 결과 요약

2026-04 대비 2026-05 최신 업데이트를 거치며 **기존의 모든 취약점과 최근 발견된 신규 보안 위협 요소까지 100% 조치 완료**되었습니다.

| 등급 | 과거 취약점 개수 (04-29) | 현재 취약점 개수 (05-21) | 주요 조치 및 개선 내용 | 상태 |
|:----:|:-----------------------:|:-----------------------:|------------------------|:----:|
| **Critical** | 1 | **0** | XSS via innerHTML 제거 완료, **공개 디버그 PII 노출 엔드포인트 전면 영구 삭제 완료** | **Resolved** |
| **High** | 3 | **0** | CORS 와일드카드 제한, express-rate-limit 적용 완료, CSP 및 보안 헤더 세팅 완료 | **Resolved** |
| **Medium** | 5 | **0** | Helmet 적용 완료, Body 1kb제한 추가, Docker 비-root 적용, **Study API ReferenceError 해결, Firestore rules 매칭 경로 최적화, PaceNote 입력 검증 구축** | **Resolved** |
| **Low** | 4 | **1** | HSTS/Referrer-Policy 완료. (구독 폼에 개인정보 동의 UI 추가는 장기과제로 유지) | **Progress** |

---

## 2. 인젝션 (Injection) 분석

### 결론: **안전 (Secure)**

| 점검 항목 | 결과 | 상세 조치 사항 |
|-----------|------|----------------|
| **SQL Injection** | **해당 없음 (N/A)** | RDBMS를 일체 사용하지 않으며, SQL 쿼리가 조립되는 지점이 존재하지 않음. |
| **NoSQL / Firestore Injection** | **조치 완료 (Secure)** | 사용자 입력값(이메일, 태스크 타이틀 등)이 Firebase Admin SDK를 통해 구조화된 문서 및 속성으로 안전하게 저장되며 쿼리 파라미터 조작이 불가능함. |
| **Path Traversal / Slug Injection** | **조치 완료 (Secure)** | 조회수 기록 API(`/api/builderslog/:slug/view`·`/api/plannersview/:slug/view`)는 slug 를 **정규식**(`/^[a-zA-Z0-9-_]+$/`)과 **길이(100자)**로 검사하고, **발행 메타에 있는 slug 만** 기록한다(형식 오류 400, 없는 글 404). 임의의 문서 키 조작이나 비정상적인 파라미터 삽입 차단. |

---

## 3. XSS (Cross-Site Scripting) 방어 성과

### CRITICAL — `dangerouslySetInnerHTML` 관련
- **과거 문제**: 과거 `PriSignalIssue.jsx` 컴포넌트 등에서 Buttondown API 수신 HTML을 별도의 살균 검증 없이 렌더링하는 보안 위협 존재.
- **조치 사항 (Resolved)**: Daily Digest 서비스 통폐합 개편이 완료됨에 따라 관련 구버전 UI 모듈이 완전히 제거(Archived)되었습니다. 현재 React SPA 프론트엔드는 모든 데이터를 리액트 기본 JSX 바인딩(문자열 자동 이스케이프) 처리하여 XSS 시도가 원천적으로 차단됩니다.

### MEDIUM — 입력 데이터 길이 제한 및 인라인 방어
- **조치 사항 (Resolved)**: 사용자가 직접 작성하는 Pace Note의 custom task 추가 API(`POST /api/pacenote/add`)에 **100자 이하 길이 제한**을 강제하여 무분별하게 큰 페이로드가 유입되는 공격을 방제하고 데이터베이스 안전성을 확보했습니다.

---

## 4. API 보안 및 데이터 보호

### CRITICAL — 임시 디버깅 API를 통한 개인정보(PII) 유출
- **발견된 위협**: `/api/env-check`, `/api/temp-check-subs`, `/api/temp-logs`가 공개 노출되어 전체 구독자 이메일 목록(PII) 및 SMTP 설정 정보가 누구나 탈취 가능한 상태였음.
- **조치 사항 (Resolved)**: 해당 디버그 엔드포인트들은 **프로덕션 코드(`server.mjs`)에서 영구히 완전히 삭제**되었습니다. 구독자 관리 및 로그 확인이 필요한 어드민 기능은 엄격히 보호되는 어드민 전용 API(`/admin/api/subscribers`, `/admin/api/email/logs`)에서 Firebase JWT ID 토큰 검증 및 `super_admin`/`admin` 역할 대조 미들웨어를 거쳐서만 제공되도록 이중 보호 장치를 수립했습니다.

### HIGH — API 요청 제한 (Rate Limiting)
- **조치 사항 (Resolved)**: 전역 API 제한 및 특정 위험 노선에 대한 세부 Rate Limiting 레이아웃을 정밀하게 분리 배치했습니다.
  - 전역 API (`/api/`): 분당 최대 120회 (`apiLimiter`)
  - 구독/해지 API (`/api/subscribe`, `/api/unsubscribe`): 15분당 최대 5회 (`subscribeLimiter`)
  - 어드민 API (`/admin/api`): 15분당 최대 100회 (`adminLimiter`)

### HIGH — CORS 와일드카드 설정 해제
- **조치 사항 (Resolved)**: Express 레벨의 `cors` 미들웨어 적용을 완료하여 와일드카드(`*`) 허용 정책을 폐기하고, 오직 지정 오리진(`https://www.prisincera.com`)에서 송신되는 요청에 대해서만 응답하도록 제한했습니다. (구 Nginx 프록시 계층은 Express 단일 컨테이너 전환으로 소멸)

---

## 5. 서버 보안 및 보안 헤더 설정

### MEDIUM — Helmet 및 CSP 전면 도입
- **조치 사항 (Resolved)**: Express 웹서버에 `helmet` 미들웨어를 정밀 튜닝하여, 구식 및 취약 보안 헤더를 제거하고 모던 브라우저가 제공하는 웹 방벽 메커니즘을 온전히 연동했습니다.

정본은 [server.mjs](../../server.mjs) 의 `helmet({ … })` 호출이다. 코드 사본은 두지 않는다(2026-05 사본이 현행과 어긋나 있었다).

- CSP: `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`. 2026-05 이후 GA4(gtag), Pretendard(jsDelivr), Waymark BYOK 공급자 2곳이 정확한 호스트로 추가됐다.
- HSTS 1년(`includeSubDomains; preload`), `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `X-XSS-Protection` 은 보내지 않는다.

### MEDIUM — PriStudy Progress API ReferenceError 조치
- **발견된 버그**: `GET /api/study/progress` API 내에서 이메일 필드 유효성 자동 보정 시 `docRef` 변수 선언이 누락되어 `ReferenceError: docRef is not defined`가 발생하고 500 에러를 송출하던 문제.
- **조치 사항 (Resolved)**: `const docRef = db.collection(COLLECTIONS.STUDY_PROGRESS).doc(uid);` 변수를 정확히 바인딩하고 비동기 조작 코드를 안정적으로 수정 완료하여 API 안정성을 회복했습니다.

---

## 6. 인프라 & 컨테이너 배포 보안

### MEDIUM — Docker 비-root 사용자 실행 전환
- **조치 사항 (Resolved)**: 컨테이너 에스케이프 공격 시 호스트의 루트 권한 탈취를 막기 위해, 빌드 파이프라인 전반의 Docker 구동 방식을 비-루트(Non-Root) 계정 실행 구조로 완전히 전환했습니다.
  - **웹 서비스 (`Dockerfile`)**: `prisincera` 전용 시스템 계정(UID 1001) 및 그룹을 할당하고 `USER prisincera`로 Express 웹서버 실행.
  - **파이프라인 (`pipeline/Dockerfile`)**: 경량 Node 이미지 내 내장 계정인 `node`를 사용하여 `USER node`로 프로세스 실행.

### MEDIUM — GCP Secret Manager 연동
- **조치 사항 (Resolved)**: 민감한 외부 API 토큰(웹 서비스 배포 단계 `--set-secrets`: `GEMINI_API_KEY`, `GITHUB_TOKEN`, `GROQ_API_KEY`, `SMTP_PASS`)을 소스 코드나 단순 셸 환경 변수에 텍스트로 보관하지 않고, GCP Secret Manager와 통합하여 배포 시점에 런타임에 동적으로 주입되도록 보안성을 강화했습니다.

---

## 7. 데이터 보안 & 개인정보 보호 (PII)

### MEDIUM — Firestore Security Rules의 매칭 오류 교정
- **발견된 문제**: [firestore.rules](../../firestore.rules) 파일 내 `study_progress` 컬렉션 보안 매칭 범위 오류.
  - 기존: `match /study_progress/{userId}/{document=**}` (오직 하위 서브컬렉션만 권한 보호)
  - 실제 호출 경로: `/study_progress/{userId}` (유저 본인의 루트 도큐먼트)
- **조치 사항 (Resolved)**: 유효하지 않은 상기 시나리오를 식별하여, 보안 규칙의 유입 범위를 유저의 본인 진행 정보 문서 그 자체와 하위 전체 트리를 모두 완전 매칭하도록 보안 구조를 고쳐 쓰기 완료했습니다.

```javascript
// study_progress — 인증된 사용자만 본인 데이터 접근
match /study_progress/{userId} {
  allow read, write: if request.auth != null && request.auth.uid == userId;
  match /{document=**} {
    allow read, write: if request.auth != null && request.auth.uid == userId;
  }
}
```

### LOW — 구독 폼 개인정보 수집 및 처리방침 동의
- **현재 상황**: 구독 신청 시 개인정보보호법에 규정된 동의 문구 및 개인정보 처리방침 안내 영역이 보완되는 것이 법률적으로 권장됩니다.
- **2026-12-10 확인**: 구독은 Google 로그인 뒤 버튼 한 번으로 바뀌었다(ReLearn 랜딩). 사이트 공통 개인정보 처리방침(`/privacy`)은 푸터에 있으나, 구독 지점의 동의 문구·처리방침 링크는 아직 없다.
- **향후 계획**: 차기 스프린트 UI 개선에 맞춰 동의 체크박스 혹은 하단 명시용 안내 링크(Privacy Policy)를 삽입하는 프론트엔드 업데이트를 추진할 예정입니다.

---

## 8. 파이프라인 & 백그라운드 스케줄러 보안

### 수집기 및 발송 자동화 파이프라인
- **데이터 흐름의 무결성**: 외부 RSS 피드를 수집하는 `collector.mjs` 및 `Study` 관련 로직은 정규식 기반의 데이터 클렌징 필터인 `cleanSummary()`를 거쳐 신뢰할 수 없는 임의의 원격 HTML 주입을 사전에 1차적으로 차단합니다.
- **해지 토큰 검증**: 이메일 하단의 해지 처리(Unsubscribe)는 예측 불가능한 `UNSUBSCRIBE_SECRET`과 사용자 이메일을 조화시킨 **HMAC-SHA256 해시 검증 모델**을 구축하여 타인의 메일을 악의적으로 구독 해지 처리하는 ID 도용 시도를 차단했습니다.
- **안전한 SMTP 관리**: 이메일 자동 발송 모듈(`mailer.mjs`)은 Gmail의 1회성 애플리케이션 보안 비밀번호를 사용하며, 외부 유출이 불가능하도록 보안 인프라 계정 환경 변수로 완전 격리 관리 중입니다.

---

## 9. 보안 헤더 설정 검증

조치 전후의 웹서버 보안 정책 탑재 수준을 최종 비교 검증한 테이블입니다.

| 보안 헤더 | 조치 이전 (04-23) | 조치 이후 및 현재 (05-21) | 평가 |
|:---|:---:|:---:|:---:|
| `X-Content-Type-Options` | `nosniff` | `nosniff` | 안전 |
| `X-Frame-Options` | `DENY` | `SAMEORIGIN` (helmet 기본값) | 외부 도메인 클릭재킹 방지 (동일 오리진 임베드만 허용) |
| `X-XSS-Protection` | `1; mode=block` | `false` (Deprecated) | CSP 최적 적용 및 충돌 배제 |
| `Content-Security-Policy` | 미설정 | strict CSP 정의 완료 | 외부 악성 스크립트 실행 불가 |
| `Strict-Transport-Security` | 미설정 | `max-age=31536000; includeSubDomains; preload` | HTTPS 연결 보장 |
| `Referrer-Policy` | 미설정 | `strict-origin-when-cross-origin` | 정보 누수 차단 |
| `Cross-Origin-Opener-Policy` | 미설정 | `same-origin-allow-popups` | 연동 팝업 보안 최적화 |

2026-12-10 라이브 응답(HEAD) 재확인: 위 표의 6개 헤더가 설정돼 있고, `X-XSS-Protection` 은 보내지 않는다.

---

## 10. 개선 완료 로드맵

모든 보안 개선 프로젝트는 체계적인 로드맵에 따라 **모두 성공적으로 수행 완료**되었습니다.

```
       Phase 1: 즉시 보안 결함 제거 (완료)
       ┌──────────────────────────────────────────────┐
       │ - DOMPurify 및 XSS 차단 아키텍처 (React 대체) │
       │ - express-rate-limit 적용 완료               │
       │ - Express Request Body 및 이메일 서버측 검증   │
       └──────────────────────┬───────────────────────┘
                              ▼
       Phase 2: 서버 및 인프라 보안 최적화 (완료)
       ┌──────────────────────────────────────────────┐
       │ - Helmet 및 Strict CSP 설정 안착            │
       │ - CORS 정책 강화 (특정 도메인 단일 바인딩)     │
       │ - Docker Web/Pipeline 컨테이너 Non-Root 전환  │
       └──────────────────────┬───────────────────────┘
                              ▼
       Phase 3: 상태 저장 및 기밀 유출 차단 고도화 (완료)
       ┌──────────────────────────────────────────────┐
       │ - 민감한 디버그 API (PII 누수) 제거 완수     │
       │ - GCP Secret Manager 및 GCP 런타임 보안 전환  │
       │ - PriStudy API ReferenceError 결함 완벽 해결   │
       │ - Firestore rules 도큐먼트 보호 규칙 교정     │
       │ - PaceNote 입력 페이로드 길이 상한 도입       │
       └──────────────────────────────────────────────┘
```

*본 2차 보안 취약점 진단 및 조치 보고서는 2026년 5월 21일 기준의 최신 코드베이스 정밀 정적 분석과 보안 위협 전면 제거 작업을 통해 작성 및 인증되었습니다.*

---

## 11. 2026-08-19 추가 점검 — 공개 저장소 전제 재검토 (v1.1)

Candela([security_spec](security_spec.md)) 도입 검토 과정에서, **저장소가 public이라는 전제**로 기존 구조를 재점검했다. 콘텐츠 사이트로서는 감수 가능하던 항목들이 브로커 자격증명이 로컬에 놓이는 순간 위험 등급이 달라지므로, Candela 착수 **이전에** 4건을 선반영했다.

> `github.com/matthewshim/PriSincera` — 비인증 GitHub API 200 응답으로 public 확인. **public 저장소는 push된 순간 캐시·포크·아카이브에 남아 force push로도 회수되지 않는다. "커밋 전 차단"만이 유효한 방어다.**

### 11-1. 적용 완료

| # | 항목 | 조치 | 대상 |
| :--- | :--- | :--- | :--- |
| 1 | AI 에이전트 무인 push | 이후 정책 변경 — 현행 상태는 내부 관리 | `.claude/settings.json` |
| 2 | 시크릿 스캐너 사각 | `/docs/save`·`/builderslog/publish`가 `DOC_SECRET_PATTERNS` **단일 집합 공유**. fine-grained PAT·AWS AKIA·**증권 종합계좌번호(8-2)** 추가. 고유 접두어가 없는 브로커 키는 "키 이름 = 긴 문자열" 대입 패턴으로 탐지. `DOC_PATH_DENYLIST` 신설 | `admin-api.mjs` |
| 3 | `.claude/` 미차단 | `.gitignore` 등재(내부 경로·GCP 빌드 ID·트리거 UUID 노출 차단). `.env` → `.env.*` 와일드카드 확장, `*.key`·`*.pem`·`*secret*.json`·`serviceAccount*.json` 추가 | `.gitignore` |
| 4 | rate limit 무력화 | Cloud Run 프록시로 인해 `req.ip`가 전부 프록시 IP로 잡혀 **IP별이 아닌 전역 단일 버킷**으로 동작하던 문제 → `app.set('trust proxy', 1)` (홉 수 고정으로 `X-Forwarded-For` 위조 우회 차단) | `server.mjs` |

### 11-2. 잔여 항목 (Candela M4 시점 재검토)

*   ~~`.claude/settings.json`의 `Bash(node -e ' *)`·`Bash(npm i *)` 허용~~ — **해소.**
*   ~~`nginx.conf`~~ — **2026-08-19 삭제 완료.** Dockerfile이 COPY하지 않는 미사용 파일이었으나 CSP가 없고 `/api/subscribe`의 "인증 없는 프록시 + API 키 주입" 패턴을 담고 있었다. 코드·빌드 참조 0건 확인 후 제거(git 히스토리에 보존). 해당 **패턴 자체의 금지**는 [security_spec N-2](security_spec.md)로 존치한다.

### 11-3. 재확인된 양호 항목

helmet CSP + HSTS preload · CORS origin 고정 · `router.use(requireAdmin)` 전역 적용 · Firebase ID 토큰 + Firestore 화이트리스트 + `super_admin` 역할 분리 · `adminApp` 세션 물리 격리 · Firestore **기본 deny**(신규 컬렉션 자동 차단) · `isDocPathSafe` 경로 화이트리스트 · 컨테이너 non-root 실행 · 소스 내 하드코딩 시크릿 0건.

> `VITE_FIREBASE_API_KEY`는 클라이언트 번들에 실리지만 Firebase 웹 apiKey는 설계상 공개 식별자이므로 유출이 아니다. 실제 보호는 Firestore rules와 서버 화이트리스트가 담당한다 — **현행 유지.**

---

## 12. 2026-08-31 추가 점검 — 로컬 자격증명 위생 (v1.2)

Planner's View 섹션 배포 중 `git remote -v` 출력에서 발견. **커밋된 시크릿이 아니라 로컬 개발 환경의 시크릿**이라는 점에서 기존 방어선의 사각이다.

### 12-1. `.git/config` 원격 URL에 PAT 평문 노출 — 조치 완료

| 항목 | 내용 |
| :--- | :--- |
| **발견** | `origin` 원격 URL에 토큰이 평문으로 들어가 있었다 |
| **노출 범위** | 워킹트리·**전체 커밋 이력에 없음**(`git log --all -S` 확인). public 저장소로 나간 적 없음 — 로컬 파일과 작업 세션 로그에 한정 |
| **왜 안 걸렸나** | 시크릿 스캐너 3중 훅(§11)은 **커밋되는 파일**을 검사한다. `.git/config`는 추적 대상이 아니므로 **설계상 검사 범위 밖** |
| **영향 판정** | 지문 대조로 다른 토큰임을 확인 |
| **조치** | ① 원격 URL에서 토큰 제거(Keychain 인증으로 전환, 실제 푸시로 검증) ② **GitHub Credential Revocation API**(`POST /credentials/revoke`, 비인증)로 폐기 → 이후 해당 토큰 401 확인 |

> **교훈**: 자격증명을 URL에 임베드하지 않는다. macOS는 `credential.helper=osxkeychain`이 이미 전역 설정돼 있어 URL에 토큰을 넣을 이유가 없다. 노출된 PAT는 웹 UI 없이도 Credential Revocation API로 즉시 폐기할 수 있다.

### 12-2. `GITHUB_TOKEN` 시크릿 값에 개행 혼입 — 조치 완료

- **발견**: 저장값 끝에 공백과 개행이 섞여 있었다. `echo`로 저장할 때 딸려 들어간 것으로 추정.
- **위험**: Authorization 헤더에 CR/LF는 들어갈 수 없다. Node `http` 모듈이었다면 `ERR_INVALID_CHAR`로 거부됐을 것(실측 확인). 현재는 Octokit v22의 fetch(undici)가 헤더 값 앞뒤 공백을 정규화해준 덕에 동작 중이었다 — **전송 계층 구현에 의존한 우연한 생존**.
- **조치**: 공백 제거 버전 2 생성(지문 동일 확인), `admin-api.mjs` 5곳 `?.trim()` 방어, [environment_reference v1.1](environment_reference.md)에 `printf '%s'` 저장 규칙 명문화.

### 12-3. 잔여

- 로컬 개발 환경 점검 체크리스트(원격 URL·`.env*`·에디터 설정)의 온보딩 편입 여부 — [task_backlog 13-3](task_backlog.md)
- ~~다른 저장소 `.git/config`의 동일 PAT 잔존 가능성 — [task_backlog 13-4](task_backlog.md)~~ — **종결.**


---

## 13. 2026-12-04 추가 점검 — 폐기 자격증명의 로그 잔재 (v1.3)

### 13-1. `BUTTONDOWN_API_KEY` — 코드에서 지웠지만 로그에 남아 있었다

[environment_reference v1.3](environment_reference.md) 에서 2026-11-30 에 이 키를 "폐기" 처리했습니다. Secret Manager 삭제, Cloud Run env 전량 제거, `.env.local` 부재, git 이력 clean(추적된 건 `--set-secrets` 의 secretRef 뿐, `.env` 는 한 번도 추적되지 않음) — **우리 인프라에는 값이 남지 않았습니다.**

남아 있던 곳은 **Cloud Logging** 이었습니다. 깨진 토큰을 헤더에 넣으려다 실패한 `monitor` 잡의 에러 메시지가 **토큰 값을 평문으로 포함한 채** `run.googleapis.com/stderr` 에 적혀 있었고, 30일 보존이라 2026-11-29 분까지가 **~2026-12-29 까지 살아 있었습니다.**

| 항목 | 내용 |
| :--- | :--- |
| **노출 범위** | Cloud Logging 열람 권한자. 외부 공개 아님 |
| **왜 로그 삭제로 못 끝내나** | GCP 는 **개별 로그 엔트리 삭제를 지원하지 않는다**. 스트림(`stderr`) 단위 삭제는 가능하지만 다른 모든 진단을 함께 파괴한다 |
| **조치** | **2026-12-04 Buttondown 대시보드에서 Regenerate key** — 값을 무효화해 잔재를 중화. 소비자가 0 이므로 서비스 영향 0 |

> **교훈**: 시크릿은 **코드·시크릿 저장소·런타임 env 세 곳에서 지워도 끝이 아니다.** 실패한 인증 시도가 값을 로그로 밀어낸다. 로그는 추후 삭제가 사실상 불가하므로, **값의 무효화(로테이션)가 삭제의 대체 수단**이다. 폐기 체크리스트에 "로그 잔재 조회 → 발견 시 발급처에서 로테이션" 을 포함한다.

### 13-2. 부수 확인 — 소비자 수를 잘못 세면 로그 판독이 틀어진다

v1.3 조사 중 "시크릿이 2026-04-21 생성 이래 깨져 있었으니 **그 이후 API 요청 기록이 있으면 우리가 아니다**" 라는 판정 기준을 세웠는데, **틀렸습니다.** 실제로 2026-04-29 자 요청 기록이 있었고 그것은 우리 것이었습니다.

원인은 **키 출처가 둘, 소비자가 둘이었다는 사실을 하나로 센 것**입니다.

| 소비자 | 키 출처 | 상태 | 마지막 호출 |
| :--- | :--- | :--- | :--- |
| `monitor` 잡 | Secret Manager (2026-04-21 생성, `-NoNewline` 혼입) | 깨짐 → 100% 실패 | 없음 (전송 전 클라이언트에서 실패) |
| `server.mjs` (구독 폼·아카이브 프록시) | **Cloud Run 평문 env 값** | **정상** | **2026-04-29** (`22df103` 이 호출부 3곳 삭제) |

따라서 올바른 경계는 **04-29** 입니다. 04-29 및 그 이전 요청은 우리 트래픽입니다.

> **교훈**: "이 자격증명은 깨져 있었다" 는 **그 값의 소비자에 대해서만** 참이다. 같은 이름의 환경변수가 서비스마다 **다른 경로로 주입**될 수 있으므로(secretRef vs 평문 env), 침해 판정의 시간 경계는 시크릿 생성일이 아니라 **호출부가 코드에서 제거된 날**로 잡는다.

### 13-3. 잔여

- ~~Buttondown 계정 자체의 삭제~~ → **2026-12-04 계정 삭제 완료.** 외부 의존성 및 보안 잔여 0. 레포 쪽 잔재(템플릿 파일 2개·죽은 이관 스크립트·주석 4곳)도 함께 제거

---

## 14. 2026-12-09~10 점검 — 종결 건 (v1.4)

- SEC-1209-04 · Medium · Waymark BYOK · 조치 완료(2026-12-10)
- SEC-1209-05 · Medium · 어드민 API · 조치 완료(2026-12-10)
- SEC-1209-06 · Low · 어드민 API · 조치 완료(2026-12-10)
- SEC-1209-07 · Low · 어드민 API · 조치 완료(2026-12-10)
- SEC-1210-01 · High · 관리자 계정 · 조치 완료(2026-12-10)
- SEC-1210-04 · Medium · 구독 API · 조치 완료(2026-12-10)
- SEC-1210-05 · Low · 조회수 API · 조치 완료(2026-12-10)
- SEC-1210-06 · Low · 학습·페이스노트 API · 조치 완료(2026-12-10)
- SEC-1210-07 · Low · Waymark 넛지 메일 · 조치 완료(2026-12-10)

---

## 부록 A. Pace Note (사색의 기록) 상세 보안 진단 (2026-05)

Pace Note 내 **'사색의 기록(Captain's Log, 주간 회고)'** 텍스트 박스 영역 및 백엔드 저장 API(`/api/pacenote/diary`)에 대한 SQL Injection, NoSQL Injection, XSS, 그리고 자원 소모 공격 관점에서의 종합 보안 안정성을 정밀 검증하고 분석한 결과보고서입니다.

### A.1 요약 및 안전성 판정
* **최종 보안 평정**: **Green (매우 안전 - 보안 결함 및 취약점 없음)**
* **핵심 판정 이유**: 
  - 관계형 DB가 아닌 **Cloud Firestore (NoSQL)**를 사용하므로 SQL 주입은 논리적으로 불가능함.
  - 전송 데이터에 대한 문자열 타입 검사와 1,000자 길이 엄격 검증(Server-side Validation)이 이중으로 보호함.
  - 리액트 자체의 **XSS 이스케이프 이중 래퍼** 및 **Bearer Token 기반의 헤더 인증(CSRF 원천 차단)**이 적용되어 전방위적 공격을 모두 방어함.
* 2026-12 입력 상한 보강(SEC-1210-06·Low, 조치 완료)

### A.2 공격 벡터별 심층 진단 결과

#### 1) SQL Injection (SQL 인젝션)
* **취약점 개요**: 사용자가 입력창에 악의적인 SQL 구문(예: `' OR '1'='1`)을 삽입하여 데이터베이스의 데이터를 임의로 조작하거나 권한을 탈취하는 공격.
* **진단 결과**: **완벽하게 안전함 (SQL Injection 불가)**
* **상세 분석**:
  - 본 애플리케이션의 영속성 저장소는 MySQL이나 Oracle 같은 RDBMS가 아닌 구글의 **Cloud Firestore (NoSQL Document DB)**를 채택하고 있습니다.
  - SQL 엔진이나 파서 자체가 백엔드 내부 및 데이터베이스에 존재하지 않으므로 SQL 주입 공격은 구조적으로 완전 무력화됩니다.
  - 또한 DB 호출은 문자열 파싱 쿼리가 아닌, Firebase Admin SDK의 전용 객체 지향 메서드(`db.collection().doc().update()`)만을 사용하여 실행되므로 데이터 조작의 사각지대가 없습니다.

#### 2) NoSQL Injection (NoSQL 인젝션)
* **취약점 개요**: MongoDB 등에서 악의적인 JSON 객체 페이로드(예: `{"$gt": ""}`)를 전송하여 인증을 우회하거나 타인의 데이터를 조회/변조하는 공격.
* **진단 결과**: **매우 안전함 (NoSQL Injection 불가)**
* **상세 분석**:
  - `pacenote-api.mjs` 백엔드 컨트롤러 단은 `statement`가 문자열이 아니면 저장 전에 400으로 거절합니다(2026-12 보강).
    ```javascript
    if (statement != null && !isString(statement)) return res.status(400).json({ error: 'statement must be a string' });
    ```
  - 따라서 공격자가 JSON 객체 타입(예: `{ "$gt": "" }`)을 요청 본문으로 전송하면 Firestore 쓰기에 닿기 전에 거절됩니다.
  - 통과한 문자열만 `trim()` 뒤 Admin SDK의 필드 값으로 저장되므로 쿼리 연산자로 해석될 여지가 없습니다.

#### 3) Stored XSS (저장형 크로스 사이트 스크립팅)
* **취약점 개요**: 악성 스크립트 코드(예: `<script>alert('XSS')</script>`)를 텍스트 박스에 주입하여 DB에 저장한 뒤, 다른 사용자나 본인이 해당 내용을 열람할 때 브라우저에서 스크립트가 임의 실행되도록 만드는 공격.
* **진단 결과**: **완벽하게 안전함 (Stored XSS 불가)**
* **상세 분석**:
  - **React 자동 이스케이프**: React는 `{diaryText}`와 같이 JSX 중괄호 속에 동적으로 문자열을 바인딩할 때, 렌더링 엔진 내부에서 모든 문자열 특수기호를 HTML Entity로 자동 변환(Escape)하여 **단순 텍스트 노드(Text Node)로만 화면에 출력**합니다.
  - 렌더링 영역(구 `PaceNoteDashboard.jsx`, 현 리런 복기 스테이지 `ReflectionSection.jsx`)을 보면 데이터가 직접 노출됩니다.
    ```javascript
    <p className="log-text">{diaryText}</p>
    ```
  - 따라서, 사용자가 작성한 글 내에 `<script>` 태그나 `onload`, `onerror` 핸들러가 포함되어 있더라도 HTML 태그로써 브라우저에 의해 파싱되지 않고 그대로 안전하게 화면에 글자(Plain Text)로 표기될 뿐입니다.
  - 마크다운 포트폴리오 내보내기(`.md`)의 텍스트 박스 렌더링 역시 단순 HTML 태그가 아닌 React `<textarea value={generateMarkdownPortfolio()} readOnly />` 형식의 내부에 격리되어 렌더링되므로 프론트엔드 레벨에서의 스크립트 트리거 위협은 0%입니다.

#### 4) CSRF (크로스 사이트 요청 위조) 및 권한 탈취
* **취약점 개요**: 타 사이트에서 위조된 스크립트를 통해 로그인한 사용자의 브라우저 세션을 이용해 임의로 회고 데이터를 임의 조작하거나 삭제하는 공격.
* **진단 결과**: **완벽하게 안전함 (CSRF 불가)**
* **상세 분석**:
  - 회고 저장 API인 `/api/pacenote/diary`는 쿠키(Cookie) 기반의 암묵적 세션 검증이 아닌, 헤더 기반 **Firebase ID Token 검증 방식 (`verifyUser` 미들웨어)**을 사용합니다.
  - 공격자가 타 사이트에서 임의의 이미지 태그나 iframe을 통해 요청을 강제 전송하더라도, 요청 헤더(`Authorization: Bearer <Token>`) 내부에 유효한 Firebase JWT 토큰이 실려있지 않으면 백엔드 단에서 `401 Unauthorized`로 차단되므로 CSRF 공격 시도가 원천 봉쇄됩니다.

#### 5) 대용량 페이로드 / 버퍼 오버플로우 DoS 공격
* **취약점 개요**: 비정상적으로 거대한 크기의 텍스트(예: 수백 메가바이트)를 일시에 전송하여 서버의 가용량을 고갈시키거나 데이터베이스의 저장 한도를 초과하게 해 먹통으로 만드는 서비스 거부 공격.
* **진단 결과**: **완벽하게 안전함 (DoS 방어)**
* **상세 분석**:
  - 백엔드 `pacenote-api.mjs`에 엄밀한 글자 수 바운더리 체크 코드가 서버 레벨에서 강제 집행되고 있습니다:
    ```javascript
    if (statement && statement.length > 1000) {
      return res.status(400).json({ error: 'Diary entry must be 1000 characters or less' });
    }
    ```
  - 1000자가 초과되는 즉시 Firestore DB 쓰기나 무거운 연산을 거치지 않고 HTTP 응답 코드로 바로 거부 처리(Early Return)하므로, 불필요한 자원 낭비 및 메모리 고갈 공격이 완벽하게 방지되고 있습니다.
