---
status: active
domain: Core
last_updated: 2026-12-17
version: v1.7
target_files:
  - server.mjs
  - admin-api.mjs
  - pacenote-api.mjs
  - diary-decisions-api.mjs
  - pipeline/src/lib/diary-revisit.mjs
  - cloudbuild.yaml
  - pipeline/src/lib/gemini.mjs
  - pipeline/src/lib/mailer.mjs
  - pipeline/src/lib/storage.mjs
  - pipeline/src/services/ScoringService.mjs
  - pipeline/src/lib/daily-email.mjs
---

# 환경변수·시크릿 레퍼런스 (Environment Reference)

> 운영자·신규 개발자가 **"이 시스템이 쓰는 모든 환경변수와 그 저장 위치"** 를 한 곳에서 파악하기 위한 단일 레퍼런스. 키 로테이션·새 환경 구성 시 본 문서를 기준으로 점검하세요.

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v1.7 | 2026-12-17 | §1에 다이어리 결정 기록 공개 플래그 `DIARY_DECISIONS_ENABLED`·`DIARY_DECISIONS_START` 등재. 데일리 메일 잡은 env를 읽지 않고 웹의 `/api/diary/status`로 같은 판정을 받는다(§2-1 아래 주) (WL:XnnsfVhm5demZxzhlzXM) | 웹 env, 파이프라인 |
| v1.6 | 2026-12-09 | §1-1 `connect-src`에 `api.anthropic.com`·`generativelanguage.googleapis.com` 추가 — Waymark BYOK 브라우저 직접 호출(SEC-1209-04, P1). 전역 적용 | server.mjs CSP |
| **v1.5** | 2026-12-05 | **`CURATION_V2` 등재 · `MAIL_V2_ENABLED`는 env가 아님을 명시 · `PURGE_DRY_RUN`(파기 단계, 기본 dry-run) · §1-1 웹 CSP 허용 도메인 신설** — CSP는 2026-12-05 GA4(`googletagmanager.com`·`*.google-analytics.com`·`*.analytics.google.com`·`www.google.com`)와 Pretendard(`cdn.jsdelivr.net`)를 추가했다. 이 문서는 그전까지 CSP를 다루지 않았다 | §1-1, §2-2 |
| **v1.4** | 2026-12-04 | **Buttondown 계정 토큰 Regenerate → 계정 삭제 완료** — 외부 계정 자체를 제거. 우리 인프라에는 7개월간 소비자가 없었지만 **Cloud Logging 에 토큰 값이 평문으로 남아 있었다**(30일 보존, ~2026-12-29 만료). 개별 로그 엔트리 삭제는 불가하고 스트림 삭제는 다른 진단을 함께 파괴하므로, **값을 무효화하는 것이 유일한 중화 수단**이었다. 서비스 영향 0. **함께 v1.3 정정: 소비자는 하나가 아니었다** — 아래 참조 | 외부 계정 |
| ~~**v1.3**~~ | 2026-11-30 | **`BUTTONDOWN_API_KEY` 폐기** — ~~유일 소비자~~ **마지막 소비자** `monitor.mjs` 은퇴. (v1.4 정정: 소비자는 둘이었다. `server.mjs` 가 `/v1/subscribers`·`/v1/emails` 를 **2026-04-29(`22df103`)까지** 호출했고, 그쪽은 평문 env 값을 써서 **정상 동작했다**. 깨져 있던 건 Secret Manager 값뿐이고 그 값의 소비자가 `monitor` 하나였다. 따라서 **외부 API 요청 로그의 경계는 04-21 이 아니라 04-29** 다 — 이 혼동이 실제로 오판을 한 번 만들었다.) 시크릿 값이 2026-04-21 생성 이래 깨져 있어(PowerShell `-NoNewline` 혼입) **7개월간 100% 실패**했고 그동안 문제가 없었다. Secret Manager 삭제 완료. 함께 발견: `prisignal-collector`·`prisignal-composer` 가 **쓰지도 않으면서 주입만 받고** 있었고, 웹 서비스는 **평문 env 값**으로 들고 있었다(secretRef 가 아니라) — 모두 제거 | monitor 은퇴 |
| v1.2 | 2026-11-27 | **용도 표기 정정** — `GEMINI_API_KEY`는 아티클 AI 윤문·완역이 아니라 범용 `POST /ai/translate`(PaceNote 미션 풀 다국어) 전용이 됐다. `GITHUB_TOKEN`도 소비자가 서비스 문서 저장 1곳. **두 시크릿 모두 계속 필요** — cloudbuild `--set-secrets` 변경 없음 | environment_reference §웹 |
| v1.0 | 2026-06-29 | 웹/파이프라인/로컬 env 전수 정리 최초 정의 (코드 `process.env` 실측 기반) | Operations |
| v1.1 | 2026-08-31 | **시크릿 저장 규칙 명문화** — 페이로드가 바이트 그대로 주입되므로 `echo` 저장 시 개행이 값에 섞인다(`GITHUB_TOKEN` 실측: 40B 토큰이 `토큰+공백+CRLF` 43B로 저장). `printf '%s'` 저장 지침 + 소비 측 `?.trim()` 방어 기록 | Operations, admin-api.mjs |

---

## 0. 두 개의 실행 환경

| 플레인 | 런타임 | 코드 | env 주입 경로 |
| :--- | :--- | :--- | :--- |
| **웹 서비스** | Cloud Run Service `prisincera-web` | `server.mjs` + `*-api.mjs` | `cloudbuild.yaml`의 `--set-secrets` + Cloud Run 서비스 env |
| **배치 파이프라인** | Cloud Run Jobs (6종) | `pipeline/src/*` | 각 Job의 env / Secret (콘솔·`gcloud run jobs update`) |

> **로컬 개발**은 `.env`(gitignore) 또는 셸 env로 주입. Cloud Run에서는 ADC(Application Default Credentials)가 자동이라 `GOOGLE_APPLICATION_CREDENTIALS`가 불필요하지만, 로컬에서는 서비스 계정 키 경로를 지정해야 GCS/Firestore에 접근됩니다.

---

## 1. 웹 서비스 (`prisincera-web`)

| 변수 | 용도 | 저장 위치 | 비고 |
| :--- | :--- | :--- | :--- |
| `PORT` | 리슨 포트 | Cloud Run 자동 주입 | 기본 `8080` ([server.mjs:25](../../server.mjs#L25)) |
| `GCS_BUCKET` | 정적 피드 버킷명 | Cloud Run env | 기본 `prisincera-prisignal-data` |
| `GEMINI_API_KEY` | Admin 범용 AI 완역 `POST /ai/translate` (PaceNote 미션 풀 다국어 입력) | **Secret Manager** | cloudbuild `--set-secrets GEMINI_API_KEY=`**`GEMINI_ADMIN_API_KEY`**`:latest`확정 |
| `GITHUB_TOKEN` | 서비스 문서 Git-less 원격 커밋(GitHub API — `/docs/save`) | **Secret Manager** `GITHUB_TOKEN:latest` | cloudbuild `--set-secrets`확정 |
| `UNSUBSCRIBE_SECRET` | 구독 해지 HMAC 토큰 검증 | Cloud Run env/Secret | [server.mjs:630](../../server.mjs#L630) |
| `GCP_PROJECT_ID` | Firestore·Job 제어 프로젝트 | Cloud Run env | 기본 `prisincera` ([admin-api.mjs:545](../../admin-api.mjs#L545)) |
| `RUN_REGION` | Admin "지금 생성"이 Job 실행 시 리전 | Cloud Run env | 기본 `asia-northeast3` |
| `CF_ZONE_ID` | Cloudflare 캐시 퍼지 존 ID | Cloud Run env/Secret | 선택 · **현재 미설정**(CDN 미사용, 코드 no-op — [admin-api.mjs:42](../../admin-api.mjs#L42)) |
| `CF_API_TOKEN` | Cloudflare API 토큰 | Cloud Run env/Secret | 선택 · **현재 미설정**(no-op) |
| `DIARY_DECISIONS_ENABLED` | 다이어리 결정 기록 적기·쪽지·메일 다시 묻기 공개 플래그 | Cloud Run env | 참 값일 때만 열림. 목록·지우기·내보내기는 꺼져도 열려 있다([diary-decisions-api.mjs](../../diary-decisions-api.mjs) `decisionsOpen`) |
| `DIARY_DECISIONS_START` | 공개 시작일(KST `YYYY-MM-DD`) | Cloud Run env | 없으면 `2026-12-17`(처리방침 시행일). 두 값이 다 맞아야 열린다 |
| `CDN_BASE_URL` | 캐시 퍼지 대상 베이스 URL | Cloud Run env | 선택 · **현재 미설정**. GCS 직접 서빙(CDN 없음) |
| ~~`BUTTONDOWN_API_KEY`~~ | **폐기 (2026-11-30 은퇴 · 2026-12-04 토큰 Regenerate 후 계정 삭제)** | — | 마지막 소비자 `monitor.mjs` 은퇴와 함께 제거. Secret Manager 값이 2026-04-21 생성 이래 깨져 있어(그 값의 소비자는 `monitor` 하나) **7개월간 100% 실패**했고 그동안 아무 문제가 없었다. 웹 서비스가 쓰던 평문 env 값은 멀쩡했고 2026-04-29 까지 실제로 호출했다 |

### 1-1. 웹 CSP 허용 도메인 (`server.mjs` helmet, 2026-12-09 기준)

env가 아니라 코드에 있지만, 외부 스크립트·폰트·분석 도구를 붙일 때 함께 바꿔야 하므로 여기에 둔다. **와일드카드 `https:`와 `'unsafe-eval'`은 쓰지 않는다.**

| 지시어 | 허용 | 추가분(날짜 없는 것은 2026-12-05) |
| :--- | :--- | :--- |
| `default-src` | `'self'` | — |
| `script-src` | `'self'` · `apis.google.com` · `www.gstatic.com` · `www.googletagmanager.com` | `www.googletagmanager.com`(GA4 gtag) |
| `style-src` | `'self'` · `'unsafe-inline'` · `fonts.googleapis.com` · `cdn.jsdelivr.net` | `cdn.jsdelivr.net`(Pretendard) |
| `font-src` | `'self'` · `fonts.gstatic.com` · `cdn.jsdelivr.net` | `cdn.jsdelivr.net` |
| `img-src` | `'self'` · `data:` · `https:` | — |
| `connect-src` | `'self'` · `identitytoolkit.googleapis.com` · `securetoken.googleapis.com` · `*.google-analytics.com` · `*.analytics.google.com` · `www.googletagmanager.com` · `www.google.com` · `api.anthropic.com` · `generativelanguage.googleapis.com` | 2026-12-05 GA4 4개(`www.google.com`은 `/g/collect` 전송용) · 2026-12-09 Waymark BYOK 2개(SEC-1209-04). BYOK 2개는 `/waymark` 한정이 아니라 전역 — 다른 지면에서 클라이언트 라우팅으로 들어와도 같은 CSP 를 받아야 한다 |
| `frame-src` | `'self'` · `*.firebaseapp.com` · `prisincera.firebaseapp.com` | — |
| `object-src` · `base-uri` | `'none'` · `'self'` | — |

GA4 gtag(2026-05)와 Pretendard CDN은 2026-04 CSP보다 나중에 들어와 **2026-12-05까지 차단되고 있었다** — GA4는 수집되지 않았고 본문 폰트는 시스템 폰트로 대체됐다. GA4 측정 ID는 `VITE_GA_MEASUREMENT_ID`(빌드 시 env, 없으면 코드 기본값)로 정한다(`src/components/common/GoogleAnalytics.jsx`).

## 2. 배치 파이프라인 (Cloud Run Jobs)

| 변수 | 용도 | 저장 위치 | 비고 |
| :--- | :--- | :--- | :--- |
| `GCS_BUCKET` | GCS 읽기/쓰기 버킷 | Job env | [storage.mjs:9](../../pipeline/src/lib/storage.mjs#L9) |
| `GCP_PROJECT_ID` | Firestore 프로젝트 | Job env | [firestore.mjs](../../pipeline/src/lib/firestore.mjs) |
| `GEMINI_API_KEY` | Gemini 생성 호출 | **Secret Manager** | 무료 티어 키 — [gemini.mjs:14](../../pipeline/src/lib/gemini.mjs#L14), 할당량은 [api_usage_analysis](api_usage_analysis.md) |
| `SMTP_HOST` | 메일 발송 서버 | Job env | Gmail SMTP ([mailer.mjs](../../pipeline/src/lib/mailer.mjs)) |
| `SMTP_PORT` | 메일 포트 | Job env | |
| `SMTP_USER` | 발신 계정 | Job env/Secret | |
| `SMTP_PASS` | 앱 비밀번호 | **Secret** | Gmail App Password |
| `SMTP_FROM_NAME` | 표시 발신자명 | Job env | |
| `SMTP_FROM_EMAIL` | 발신 주소 | Job env | 미설정 시 `SMTP_USER` 사용 |
| `UNSUBSCRIBE_SECRET` | 구독 HMAC 서명 | **Secret** | 웹과 **동일 값**이어야 토큰 검증 일치 |
| ~~`BUTTONDOWN_API_KEY`~~ | **폐기 (2026-12-04 계정 삭제)** | — | — |

### 2-1. 실행 단위 오버라이드 플래그 (수동 재실행용)

| 변수 | 잡 | 효과 |
| :--- | :--- | :--- |
| `TARGET_DATE` | composer · tech-composer | 특정 날짜(YYYY-MM-DD) 기준으로 재생성 ([composer.mjs:30](../../pipeline/src/composer.mjs#L30)) |
| `FORCE_SCORE` | composer | 이미 스코어링된 날도 강제 재스코어 |
| `FORCE_DISPATCH` | composer | 발송 락 무시하고 강제 재발송 중복 발송 주의 |

> 사용법은 [operations_runbook](operations_runbook.md) §2 참조.

> 데일리 메일의 결정 다시 묻기 상자는 잡 env가 아니라 웹 `GET https://www.prisincera.com/api/diary/status`(10초 제한)의 `decisions === true`로만 켜진다. 못 받거나 거짓이면 상자 없이 B-3 전과 같은 메일이 나간다([diary-revisit.mjs](../../pipeline/src/lib/diary-revisit.mjs) `fetchDecisionsOpen`).

### 2-2. 기능 플래그 (ReLearn 개편, 2026-12-05)

| 변수 | 잡 | 현재 | 효과 |
| :--- | :--- | :--- | :--- |
| `CURATION_V2` | `prisignal-composer` (Job env) | **미설정(꺼짐)** | `'true'`(대소문자·앞뒤 공백 무시)일 때만 큐레이션 v2 — R 관문·카테고리 1~3·총 5~10. 호출 시점에 읽는다([ScoringService.mjs](../../pipeline/src/services/ScoringService.mjs) `isCurationV2`). 켜기·끄기는 [operations_runbook §3-1](operations_runbook.md) |
| ~~`MAIL_V2_ENABLED`~~ | — | — | **env가 아니다.** [daily-email.mjs](../../pipeline/src/lib/daily-email.mjs)의 코드 상수(현재 `true`). gcloud 없이 커밋 한 줄로 켜고 되돌리기 위해서다. env로 넣어도 아무 효과가 없다 |
| `PURGE_DRY_RUN` | `pacenote-composer` 잡 env ([purge.mjs](../../pipeline/src/lib/purge.mjs) `isPurgeDryRun`) | 미설정 = **dry-run**(대상 건수만 로그) | 정확히 `'false'`일 때만 실제 파기. 1회 상한 500건. 2026-12-05 dry-run 배포 → **2026-12-08 21:23 KST `false`로 켜짐**(오너 승인). 되돌리기는 `--remove-env-vars PURGE_DRY_RUN` |

## 3. 로컬 개발

| 변수 | 용도 |
| :--- | :--- |
| `GOOGLE_APPLICATION_CREDENTIALS` | 서비스 계정 키(JSON) 경로 — 로컬에서 GCS/Firestore ADC 인증. **Cloud Run에서는 불필요**(자동 ADC) |
| `GCS_BUCKET` / `GEMINI_API_KEY` 등 | 위 표와 동일하게 로컬 `.env`로 주입 |

---

## 4. 시크릿 이름 매핑 (Secret Manager → env)

| Secret Manager 시크릿 | 주입 env | 사용처 |
| :--- | :--- | :--- |
| `GEMINI_ADMIN_API_KEY` | `GEMINI_API_KEY` | 웹(admin AI), 파이프라인(생성) |
| `GITHUB_TOKEN` | `GITHUB_TOKEN` | 웹(Builder's Log 커밋) |

> **저장 시**: 시크릿 페이로드는 **바이트 그대로** 환경변수에 주입됩니다. `echo`로 값을 넣으면 개행이 딸려 들어가
> `GITHUB_TOKEN`이 `토큰+개행`이 됩니다(2026-08-31 점검: 40바이트 토큰이 `토큰+공백+CRLF` 43바이트로 저장돼 있었음).
> Authorization 헤더에는 CR/LF가 들어갈 수 없으므로 전송 계층에 따라 인증이 깨집니다
> (Octokit v22의 fetch 계층은 헤더 값 앞뒤 공백을 정규화해 넘어가지만, 그 동작에 기대면 안 됩니다).
> 반드시 개행 없이 저장하세요: `printf '%s' "$TOKEN" | gcloud secrets versions add GITHUB_TOKEN --data-file=-`
> 소비 측(`admin-api.mjs`)에도 `?.trim()` 방어를 두었지만, 저장을 바르게 하는 것이 1차 방어선입니다.
>
> **로테이션 시**: 새 Secret 버전을 추가(`gcloud secrets versions add`)한 뒤, `--set-secrets`가 `:latest`를 참조하므로 **웹은 다음 배포(또는 새 리비전)부터** 반영됩니다. 즉시 반영하려면 Cloud Run 서비스/잡을 재배포하세요.

## 5. 더 읽을 것
- 운영 대응 절차: [operations_runbook](operations_runbook.md)
- 배포·인프라: [development_guide](development_guide.md)
- AI 비용·할당량: [api_usage_analysis](api_usage_analysis.md)
- 인증 흐름: [authentication_architecture](authentication_architecture.md)
