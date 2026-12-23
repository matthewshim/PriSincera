---
status: active
domain: Core
last_updated: 2026-12-23
version: v3.3
target_files:
  - server.mjs
  - src/data/staticCache.mjs
  - Dockerfile
  - cloudbuild.yaml
  - package.json
---

# 개발·운영 가이드 (Development Guide)

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v3.3 | 2026-12-23 | §6-2 prebuild 검사 수를 5종에서 6종으로 바로잡고, Cloud Build(.git 없음)에서 문서 검사 2종이 어떻게 도는지 적음(WL:RRmsVPSb7M4xNETDOiwy) | §6-2 |
| v3.2 | 2026-12-23 | §4-4 머지 순서 표에 「문서 영향」 메모(WL:nUuxPa81wOuxtHcqfDmS)와 머지 본문 `WL:` 하나 규칙 추가 — 함께 담기: OjHT84EFKNwbV4dwFO1S | §4-4 |
| **v3.1** | 2026-12-23 | **문서 점검 반영(WL:OjHT84EFKNwbV4dwFO1S 가③)** — §4-4·4-5 를 지금 규칙으로(작업 브랜치·WL id·관문 B·PD `--no-ff` 병합·merge gate, 경로 지정 `git add`, force push 금지), §7-6 Cloud Build 13스텝·`min-instances 0`·웹 시크릿 5개, §8·§13 배포·되돌림을 병합 경로로, §14 Git 표 정리·삭제된 LB 리소스 명령 제거·Firebase `hosting:disable` 경고. 게이트·훅 부분은 ISO 확인 대상 | §4·§7·§8·§13·§14 |
| v3.0 | 2026-12-22 | §11 파이프라인 서비스 계정 3곳을 자리표시자로 바꿈(공개 저장소 식별자 정리, WL:WWNPaaSMkuXQGJbieUwN) | 문서 |
| **v2.9** | 2026-12-17 | **다이어리 주소 갱신** — 디렉터리 구조 주석의 지면 주소를 `/thinkers-diary`로(옛 `/relearn`은 301, WL:hBOB7D93kV4rYUY1Unv1) | §디렉터리 |
| **v2.8** | 2026-12-14 | **§5-4 신설 — 시험 중 바깥 연결 막기.** 시험이 운영에 닿지 않게 하는 방법과 새 모듈·새 시험을 만들 때 할 일 | pipeline/src/lib/test-net-block.mjs, ci/testNetBlock.test.mjs |
| v2.7 | 2026-12-10 | **§6-3 수동 배포 사용 중지** — merge gate(Cloud Build 첫 스텝) 도입. `gcloud builds submit --tag`·새 이미지 `gcloud run deploy` 는 문을 거치지 않으므로 쓰지 않고, 긴급 시 §8-2 방법 1(트래픽 전환)으로 대응. 명령어 표 2행 갱신 | cloudbuild.yaml, ci/merge-gate.mjs |
| v2.6 | 2026-12-10 | **§7-4 캐시 정책 현행화(QC-1210-01)** — 1년 immutable은 Vite 해시 산출물(`assets/<이름>-<8자>.js·css`)만, 해시 없는 js·css(예: `firebase-messaging-sw.js`)는 `no-cache`(ETag 재검증), 해시 없는 텍스트(txt·md·json·webmanifest·xml·html)는 5분. 판정은 `src/data/staticCache.mjs`. 오디오 1년 행은 코드와 달라 정정(기본 1일) | server.mjs, src/data/staticCache.mjs |
| v2.5 | 2026-11-30 | **monitor 잡 제거** — 디렉터리 설명·잡 일람·`prisignal-monitor` 항목 삭제 | monitor 은퇴 |
| v1.0 | 2026-04-30 | GCP Cloud Run 배포, CI/CD 및 DNS 관리 가이드 최초 구축 | Infrastructure |
| v1.1 | 2026-05-21 | 도메인 중심(DDD) 폴더 구조 개편에 따른 표준 프론트매터 및 개정 내역 주입 | Documentation |
| v1.2 | 2026-06-09 | Cloud Run Jobs 관리 및 CI/CD IAM 권한 위임(actAs) 설정 가이드 추가 | cloudbuild.yaml, Infrastructure |
| v1.3 | 2026-06-10 | PriStudy Composer 스케줄 시간 변경(04:00 -> 07:30 KST) 및 재시도 옵션 반영 | Infrastructure, scheduler |
| **v2.0** | **2026-06-29** | **아키텍처 현행화: Nginx 정적 서빙 → Node(Express) `server.mjs` 컨테이너 전환 반영. 디렉토리맵·Dockerfile·API 라우트·Cloud Build 11스텝·잡 6종(tech-composer 포함) 전면 갱신. 운영 런북/환경변수 레퍼런스 분리** | server.mjs, Dockerfile, cloudbuild.yaml |
| v2.1 | 2026-07-22 | **리런 통합·실측 정합** — 디렉토리맵을 ReLearn 페이지 체제로 갱신, 유령 `builderslog-api.mjs` 참조 제거(server.mjs 인라인+admin-api로 정정), §7-4/7-5를 nginx.conf → server.mjs(express.static·helmet) 실값으로 교체, 잔여 Nginx 표기 정리 | §2, §3, §7 |
| v2.2 | 2026-08-19 | §4-7 신설 — 머신 이동 시 시크릿 훅 활성화(진입점 4중화: SessionStart·PreToolUse·prepare·post-merge) + `git pull`로 따라오지 않는 항목 표 | package.json, .githooks, .claude/settings.json |
| v2.3 | 2026-08-19 | 레거시 `nginx.conf` 삭제 반영 — 디렉토리맵을 `.githooks`·`ci`·`.gitattributes` 체제로 갱신, §7-3 표기 정리 | §3, §7 |
| v2.4 | 2026-08-31 | **디렉터리 구조 현행화** — `src/lib/`(toc.js) 신설, `styles/markdown-body.css`(문서형 본문 조판 공용) 등재, `PlannersView.jsx`·`plannersViewMeta.json` 추가 | §디렉터리 구조 |

> **v2.0 중요 변경**: 프로덕션 Cloud Run 컨테이너는 더 이상 **Nginx 정적 서버가 아니라 Node.js(Express) `server.mjs`** 입니다. 정적 `dist/` 서빙 + API 라우터 마운트(`/api/*`, `/admin/api/*`)를 한 프로세스가 담당합니다. 리포지토리에 남아 있던 레거시 `nginx.conf`는 **2026-08-19 삭제**되었습니다(미사용 + CSP 부재 + 인증 없는 프록시 키 주입 패턴 보유 — [security_spec §3-9](security_spec.md)).

> **최종 업데이트**: 2026-06-29  
> **작성 배경**: PriSincera 웹사이트의 소스 버전 관리(Git/GitHub), GCP Cloud Run 배포,  
> CI/CD 파이프라인, 커스텀 도메인 연결까지의 전체 개발 운영 프로세스를 기록합니다.

---

## 목차

1. [프로젝트 개요](#1-프로젝트-개요)
2. [기술 스택](#2-기술-스택)
3. [프로젝트 디렉토리 구조](#3-프로젝트-디렉토리-구조)
4. [Git 버전 관리](#4-git-버전-관리)
5. [개발 환경 설정](#5-개발-환경-설정)
6. [개발 워크플로우](#6-개발-워크플로우)
7. [GCP Cloud Run 설정](#7-gcp-cloud-run-설정)
8. [빌드 & 배포 프로세스](#8-빌드--배포-프로세스)
9. [커스텀 도메인 & DNS 설정](#9-커스텀-도메인--dns-설정)
10. [DNS 트러블슈팅](#10-dns-트러블슈팅)
11. [SSL 인증서](#11-ssl-인증서)
12. [유지보수 & 점검](#12-유지보수--점검)
13. [긴급 상황 대응](#13-긴급-상황-대응)
14. [명령어 레퍼런스](#14-명령어-레퍼런스)

---

## 1. 프로젝트 개요

```
[GitHub 소스 저장소]  ←→  [로컬 개발 환경]
        │ push to main
        ▼
[Cloud Build]  ── trigger ──→  Docker 이미지 빌드
        │                           │
        │                    Artifact Registry 푸시
        │                           │
        ▼                           ▼
[Cloud Run]  ←── Deploy ── [Artifact Registry]
        ▲  (Node/Express 컨테이너 — server.mjs)
        │  rewrite "**"
[Firebase Hosting]  (무료 호스팅 · 자동 SSL)
        ▲
        │
prisincera.com / www.prisincera.com (커스텀 도메인 · 사용자 진입)
```

| 항목 | 값 |
|------|-----|
| **프로젝트명** | PriSincera |
| **GCP 프로젝트 ID** | `prisincera` |
| **GCP 리전** | `asia-northeast3` (서울) |
| **Cloud Run 서비스** | `prisincera-web` |
| **Cloud Run URL** | https://prisincera-web-1094711522476.asia-northeast3.run.app |
| **호스팅 진입** | **Firebase Hosting** (`prisincera.web.app`) → rewrite → Cloud Run |
| **커스텀 도메인** | https://www.prisincera.com (Firebase Hosting 자동 SSL) |
| **리다이렉트** | `prisincera.com` → `www.prisincera.com` (server.mjs 301) |
| **인프라 정본** | [infrastructure_2026-09.md](infrastructure_2026-09.md) — LB→Firebase 전환·삭제 리소스 |
| **GitHub 저장소** | https://github.com/matthewshim/PriSincera.git |
| **기본 브랜치** | `main` |
| **로컬 프로젝트 경로** | `d:\prisincera\www` |

---

## 2. 기술 스택

| 카테고리 | 기술 | 버전 | 용도 |
|----------|------|------|------|
| **프론트엔드** | React | 19.1.x | UI 프레임워크 |
| **라우팅** | React Router DOM | 7.5.x | SPA 클라이언트 라우팅 |
| **빌드** | Vite | 6.3.x | 빌드 도구 & 개발 서버 |
| **웹 서버** | **Express** | **5.1.x** | **`server.mjs` — 정적 `dist/` 서빙 + API 라우터 마운트** |
| **API 모듈** | `pacenote-api` · `admin-api` · `study-api` | — | 라우터 단위 분리 (server.mjs가 마운트; Builder's Log 조회수는 server.mjs 인라인, 발행은 admin-api) |
| **DB / 정적** | Firestore · GCS | — | 사용자 데이터(Firestore) + 정적 피드(GCS `daily/*.json`) |
| **AI** | Gemini (`@google/genai`) | — | 콘텐츠 생성·커밋 매칭. 무료 티어 ([api_usage_analysis](api_usage_analysis.md)) |
| **호스팅** | GCP Cloud Run | — | **Node(Express) 컨테이너** 서빙 (~~Nginx 아님~~) |
| **CI/CD** | Cloud Build | — | 자동 빌드 & 배포 (web + 파이프라인 잡) |
| **이미지 저장** | Artifact Registry | — | Docker 이미지 저장 (`web`, `pipeline`) |
| **호스팅 진입** | **Firebase Hosting** | — | 무료 호스팅 + rewrite→Cloud Run + 자동 SSL (2026-09 LB 대체) |
| **버전 관리** | Git + GitHub | — | 소스 코드 버전 관리 |
| **런타임** | Node.js | 20 (alpine) | 빌드 & 프로덕션 서버 런타임 |

---

## 3. 프로젝트 디렉토리 구조

```
d:\prisincera\www\
│
├── src/                        # ── React 소스 코드 ──
│   ├── App.jsx                 # 루트 컴포넌트 (React Router — lazy 라우트)
│   ├── main.jsx                # 엔트리 포인트
│   ├── components/             # 재사용 UI (layout, daily, admin, pacenote, relearn …)
│   ├── hooks/                  # 커스텀 React 훅 (usePaceNoteData 등)
│   ├── data/                   # 빌드 시 번들되는 정적 데이터 (buildersLogMeta.json, plannersViewMeta.json, seoMeta.mjs 등)
│   ├── lib/                    # 프레임워크 비의존 순수 유틸 (toc.js — 문서형 페이지 공용 목차 생성)
│   ├── pages/                  # 페이지 컴포넌트
│   │   ├── Home.jsx            #   메인 랜딩
│   │   ├── ReLearn.jsx         #   /thinkers-diary (배움·실행·복기 통합 루프 — 구 /daily·/pacenote 승계)
│   │   ├── ReLearnDaily.jsx    #   /thinkers-diary/daily/:date (다이제스트 아카이브 상세)
│   │   ├── BuildersLog.jsx / BuildersLogDetail.jsx # /builders-log (목록 + 상세)
│   │   ├── PlannersView.jsx    #   /planners-view (뷰 중심 — 루트=최신 글, :slug=퍼머링크, 목록 없음)
│   │   ├── AdminDashboard.jsx  #   /admin (콘텐츠·구독·서비스 문서 등)
│   │   └── Sylphio*.jsx        #   /sylphio 랜딩·API 키 가이드
│   └── styles/                 # 글로벌 CSS (+ markdown-body.css — 문서형 페이지 본문 조판 공용)
│
├── server.mjs                  # ★ 프로덕션 웹 서버(Express): dist 서빙 + API 마운트 + GCS 프록시
│                               #   (+ /api/builderslog/:slug/view 조회수 인라인, 구 /daily·/pacenote 301)
├── pacenote-api.mjs            # /api/pacenote/* 라우터 (Firebase Auth)
├── admin-api.mjs               # /admin/api/* 라우터 (관리자 — Builder's Log 발행 포함)
├── study-api.mjs               # /api/study/* 어학(Language Dojo) 라우터
│
├── pipeline/                   # ── 배치 파이프라인 (Cloud Run Jobs) ──
│   ├── src/                    #   잡 진입점: collector·composer·study-composer·
│   │   │                       #              tech-composer·pacenote-composer
│   │   ├── lib/                #   코어 (rss, gemini, storage, firestore, mailer, subscribers)
│   │   ├── templates/          #   AI 프롬프트 템플릿 (tech-prompt.txt 등)
│   │   └── tests/              #   단위/통합 테스트
│   ├── config/                 #   소스 설정 (sources.json, tech-sources.json)
│   ├── Dockerfile              #   파이프라인 이미지 빌드
│   └── setup-infra.sh          #   인프라 셋업 스크립트
│
├── docs/                       # ── 프로젝트 문서 허브 (Admin > 서비스 문서) ──
├── public/                     # ── 정적 에셋 (content/logs 마크다운 포함) ──
├── dist/                       # ── Vite 빌드 출력 (gitignore) ──
│
├── index.html                  # Vite 진입 HTML
├── vite.config.js              # Vite 설정
├── package.json                # 의존성 + scripts(dev/build/preview/start)
├── Dockerfile                  # 멀티스테이지 빌드 (Node 빌드 → Node 서버 `server.mjs`)
├── .githooks/                  # git 훅 (pre-commit·commit-msg·pre-push·post-merge) — core.hooksPath로 활성
├── ci/                         # 빌드 게이트·시크릿 스캐너·훅 설치 스크립트
├── .gitattributes              # 라인 엔딩 정규화 (훅은 eol=lf 강제)
├── cloudbuild.yaml             # Cloud Build CI/CD (merge gate + web + 파이프라인 잡, 13스텝)
└── .dockerignore               # Docker 빌드 컨텍스트 제외 (docs/*.md는 예외 포함)
```

---

## 4. Git 버전 관리

### 4-1. 저장소 정보

| 항목 | 값 |
|------|-----|
| **원격 저장소** | `origin` → `https://github.com/matthewshim/PriSincera.git` |
| **기본 브랜치** | `main` |
| **호스팅** | GitHub (Public) |

### 4-2. `.gitignore` 정책

Git에서 관리하지 않는(추적 제외) 파일과 그 이유:

| 패턴 | 대상 | 제외 이유 |
|------|------|-----------|
| `node_modules/` | npm 패키지 | `npm install`로 복원 가능. 용량 방대 |
| `dist/` | Vite 빌드 결과물 | `npm run build`로 언제든 재생성 |
| `.firebase/` | Firebase 배포 캐시 | 로컬 상태 파일, 공유 불필요 |
| `.firebaserc` | Firebase 프로젝트 연결 | 환경마다 다를 수 있으므로 수동 설정 |
| `.env` / `.env.*` | 환경 변수 | API 키 등 민감 정보 포함 가능 |
| `.vscode/` / `.idea/` | 에디터 설정 | 개인 개발 환경 설정 |
| `scripts/` | 개발 도구 스크립트 | 내부 개발용, 배포 불필요 |
| `sound/` | 사운드 원본 파일 | 용량 큼, `public/audio/`에 배포용 복사본 존재 |
| `*.log` | 로그 파일 | 디버그 용도, 공유 불필요 |

### 4-3. 커밋 컨벤션

[Conventional Commits](https://www.conventionalcommits.org/) 형식을 따릅니다.

#### 커밋 메시지 형식

```
<type>: <subject>
```

#### 타입 목록

| 타입 | 용도 | 예시 |
|------|------|------|
| `feat` | 새로운 기능 추가 | `feat: add zodiac constellation starfield` |
| `fix` | 버그 수정 | `fix: resolve mobile nav overlap` |
| `style` | 디자인/CSS 변경 (로직 변경 없음) | `style: update hero gradient colors` |
| `refactor` | 코드 구조 개선 (기능 변경 없음) | `refactor: extract starfield into custom hook` |
| `docs` | 문서 추가/수정 | `docs: add Firebase deployment guide` |
| `chore` | 설정, 빌드, 패키지 등 | `chore: update vite to 6.3.x` |
| `perf` | 성능 최적화 | `perf: lazy-load constellation data` |

#### 커밋 이력 (최근)

```
36d9217 feat: redesign BGM/constellation toggles with Celestial Controls UI
630d980 feat: PriSincera website initial release - React + Vite SPA with
        Star Prism CI, zodiac constellation starfield, BGM, Firebase Hosting
```

### 4-4. 브랜치 전략 — 작업 브랜치 → 관문 → PD 병합

main 에 직접 커밋·푸시하지 않는다. main 의 first-parent 는 **머지 커밋만** 있어야 하고, Cloud Build 첫 스텝(merge gate, [security_spec §3-10](security_spec.md))이 직접 커밋과 보안 판정 없는 머지를 막는다(fail-closed — 그 빌드의 배포가 멈춘다).

```
main ──●─────────────●──────────●──   (머지 커밋만, PD 가 --no-ff)
        \           /  \        /
  fix/x  ●──●──●───┘    ●──●───┘     (작업 브랜치, 커밋마다 WL id)
```

| 단계 | 누가 | 할 일 |
| :--- | :--- | :--- |
| 1 | 지시 | PD 지시 첫 줄에 `WL:<20자 id>`(작업 일지). id 가 없으면 착수하지 않는다 |
| 2 | 담당 | `origin/main` 에서 브랜치(`feat/*`·`fix/*`·`docs/*`), 커밋 본문에 `WL:<id>`(함께 담은 일은 `함께 담기: WL:<id>`) |
| 3 | 담당 | 푸시 → ISO 관문 B 요청. 판정 줄 `보안: 통과 SEC-MMDD-NN @<40자 sha>` — 그 뒤 커밋을 더하면 판정은 무효 |
| 4 | 담당 | 작업 일지 메모에 판정 줄을 남긴다(메모 하나에 줄 하나, `@sha` 뒤 마침표 금지). 문서에 닿는 변경이면 따로 `문서 영향: docs/<경로>.md, …` 또는 `문서 영향: 없음(<사유>)` 메모를 하나 더 남긴다 |
| 5 | PD | `git merge --no-ff`, 머지 본문에 WL id 하나 + 판정 줄. 함께 담은 id 는 `WL:` 없이 적는다(`WL:` 가 둘이면 `multi_wl` 로 차단). 푸시하면 Cloud Build 가 돈다 |

- 판정 메모 형식은 `ci/merge-gate.mjs` 가 정본이다(로컬 pre-push 는 형식만, Cloud Build 는 작업 일지까지 대조).
- 「문서 영향」 메모는 판정과 무관한 경고다(2026-12-23~, 2주 관찰). 빌드 로그에 영향 후보 문서와 「미기재」·「형식 오류」·「기재됨」이 찍힌다 — 형식·동작은 [security_spec §3-10](security_spec.md).
- 운영 체계 정본은 어드민 「운영 체계」. 이 절은 개발자가 따라 할 순서만 적는다.

### 4-5. 일상 Git 운영

#### 시작 — 최신 main 에서 브랜치

```bash
git fetch origin
git switch -c fix/<무엇> origin/main
```

#### 커밋 — 경로를 지정해 스테이징

```bash
git status
git add src/components/hero/HeroSection.jsx docs/core/design_system.md   # 경로 지정만
git commit                                                              # 본문에 WL:<id>
git push -u origin fix/<무엇>
```

- `git add .`·`git add -A`·`git add -u`·`git commit -a` 는 쓰지 않는다 — `.env.local`·심볼릭 링크·다른 작업이 섞인다.
- 커밋·푸시 훅(`.githooks` — secret-scan, pre-push 의 merge-gate 형식 검사)을 `--no-verify` 로 건너뛰지 않는다. 훅을 끄는 `core.hooksPath` 변경도 하지 않는다.
- `--force`·`--force-with-lease` 로 푸시하지 않는다. 고칠 것이 있으면 **새 커밋**을 더한다(관문 판정은 다시 받는다).

#### 실수로 커밋한 경우 — 아직 푸시 전

```bash
git reset --soft HEAD~1                  # 커밋만 취소, 변경은 유지
git restore src/components/hero/HeroSection.jsx   # 파일 변경 취소
```

푸시한 뒤에는 되돌리는 **새 커밋**(`git revert <hash>`)을 같은 브랜치에 더한다.

#### main 이 앞서 나간 경우 — 충돌

```bash
git fetch origin
git merge origin/main        # 작업 브랜치에서 합친다(리베이스·force push 대신)
# 충돌 파일을 고친 뒤 경로를 지정해 add → git commit
```

PD 는 병합 직전에 `git merge-tree` 로 충돌을 다시 본다. 순서가 정해진 여러 브랜치는 PD 가 정한 순서대로 병합한다.

### 4-6. 새 환경에서 프로젝트 클론

```bash
# 1. 저장소 클론
git clone https://github.com/matthewshim/PriSincera.git
cd PriSincera

# 2. 의존성 설치
npm install

# 3. .firebaserc 생성 (gitignore 대상이므로 수동 생성)
echo '{ "projects": { "default": "prisincera" } }' > .firebaserc

# 4. Firebase CLI 로그인
firebase login
firebase use prisincera

# 5. 개발 서버 실행으로 정상 동작 확인
npm run dev
```

### 4-7. 머신을 옮길 때 — 시크릿 훅 활성화 (자동)

Windows 데스크톱 ↔ macOS 노트북을 git으로 동기화하는 구조의 핵심 함정과 그 대응이다.

> **`git pull`만으로는 시크릿 스캐너가 켜지지 않는다.**
> `.githooks/` 파일은 따라오지만, 이를 가리키는 `core.hooksPath`는 **git config라서 클론마다 로컬**이다.
> 실측 확인: 갓 클론한 저장소에서 시크릿이 담긴 커밋이 **차단 없이 생성됐다.**

이 최초 활성화를 사람 기억에 맡기지 않도록 진입점을 넷으로 겹쳐 두었다. 전부 `ci/install-hooks.mjs`를 호출하며, 이미 활성이면 아무 출력 없이 통과한다(멱등).

| 진입점 | 시점 | 설정 위치 |
| :--- | :--- | :--- |
| **Claude Code SessionStart** | 세션 시작 시마다 | `.claude/settings.json` — **git으로 이동** |
| **Claude Code PreToolUse** | `git commit`·`git push` 직전. 활성화 실패 시 **툴 호출을 차단** | `.claude/settings.json` |
| `npm install` (`prepare`) | 의존성 설치 시 | `package.json` |
| `.githooks/post-merge` | `git pull` 이후 (이미 활성인 경우의 자가 치유·신규 훅 chmod) | 저장소 |

`.claude/settings.json`이 git으로 따라온다는 점이 핵심이다. 맥에서 `git pull` 후 Claude Code 세션만 열면 훅이 알아서 켜진다.

**남은 구멍 하나**: Claude Code를 쓰지 않고 **순수 터미널에서 `npm` 명령 없이 바로 `git commit`** 하는 경우. 이때는 훅이 비활성일 수 있다. 백스톱은 `npm run build`의 prebuild 게이트(hooksPath 미설정 시 ERROR)이지만, 빌드 전에 이미 커밋된 것은 검사를 받지 않는다. 터미널 작업을 시작할 때는 `npm run prepare` 한 번을 습관으로 둔다.

```bash
git config --get core.hooksPath   # .githooks 이면 정상
npm run prepare                    # 수동 활성화
```

`git pull`로 따라오지 않는 것들:

| 항목 | 조치 |
| :--- | :--- |
| `core.hooksPath` (훅 활성화) | `npm install` — 위 참조 |
| `node_modules/` | `npm install` |
| `.env` | 수동 생성 (현재 `VITE_FIREBASE_API_KEY` 1건) |
| `.firebaserc` | §4-6 3단계 |
| `.claude/settings.local.json` | 머신별 누적 규칙 — 재생성됨(초기엔 권한 프롬프트가 늘어난다). 공유 정책은 `.claude/settings.json`이 담당하므로 deny 규칙·경로 제한은 따라온다 |
| 커밋하지 않은 작업 | git이 동기화 수단이므로 **커밋해야 넘어간다** |

---

## 5. 개발 환경 설정

### 5-1. 필수 도구

| 도구 | 설치 방법 | 용도 |
|------|-----------|------|
| **Node.js** (LTS) | https://nodejs.org | JS 런타임, npm 패키지 매니저 |
| **Git** | https://git-scm.com | 버전 관리 |
| **Firebase CLI** | `npm install -g firebase-tools` | Firebase 배포 |
| **VS Code** (권장) | https://code.visualstudio.com | 코드 에디터 |

### 5-2. 개발 서버 실행

```bash
npm run dev
```

- **로컬 URL**: http://localhost:3000
- Vite HMR(Hot Module Replacement)로 코드 수정 시 즉시 반영
- `vite.config.js`에서 `port: 3000`, `open: true` 설정

### 5-3. npm 스크립트

| 스크립트 | 명령어 | 설명 |
|----------|--------|------|
| `dev` | `npm run dev` | Vite 개발 서버 실행 (HMR, localhost:3000) |
| `build` | `npm run build` | 프로덕션 빌드 → `dist/` 생성 |
| `preview` | `npm run preview` | 빌드 결과물 로컬 프리뷰 |
| `start` | `npm start` | **프로덕션 서버 기동 (`node server.mjs`) — 빌드 후 dist 서빙 + API** |

### 5-4. 시험과 운영 연결

시험은 이 컴퓨터 밖으로 연결하지 않는다. 막힌 연결이 있으면 코드가 오류를 삼켜도 그 시험 파일은 실패한다.

```bash
npm test                              # 전체
node --test ci/views.test.mjs         # 파일 하나
```

- 파일 이름 없이 `node --test`만 치지 않는다. 손으로 쓰는 옛 점검 파일(`test-*.mjs`)까지 실행되며, 그 가운데 막기가 걸리지 않는 것이 있다.
- **막는 곳:** `pipeline/src/lib/test-net-block.mjs`. Firestore, 로그인, 저장소, GA4, Gemini, 메일, GitHub이 모두 막힌다. `127.0.0.1`과 `localhost`는 쓸 수 있다.
- **켜지는 때:** 시험을 돌릴 때만 켜진다. 운영 서버, 배포 잡, `ci/worklog.mjs` 같은 운영 도구에서는 켜지지 않는다. Cloud Run 안에서는 다른 조건이 맞아도 켜지지 않는다.
- **실패했을 때:** 마지막 줄의 `[test-net-block]`이 연결하려던 주소를 알려 준다. 그 조회에 가짜를 넘긴다.
- **새 서버·파이프라인 모듈이 밖으로 나갈 때, 새 시험이 `fetch`나 소켓을 쓸 때:** 파일의 첫 import로 `test-net-block.mjs`를 부른다. 빠뜨리면 `ci/testNetBlock.test.mjs`가 파일 이름을 알려 주며 실패한다.
- **막지 못하는 것:** 시험이 부른 외부 프로그램(`curl` 등)과 따로 만든 worker 안의 연결은 막지 못한다. 시험에서 쓰지 않는다.

---

## 6. 개발 워크플로우

### 6-1. 전체 흐름도

```
코드 수정 → 로컬 시험(npm test · npm run build) → 작업 브랜치 커밋·푸시(WL id)
   → ISO 관문 B(판정 줄) → 작업 일지 메모 → PD 가 main 에 --no-ff 병합·푸시
   → Cloud Build(Step -1 merge gate → 웹·파이프라인) → Cloud Run
```

> main 푸시는 PD 만 한다. 담당 세션의 푸시는 작업 브랜치까지다(§4-4).

### 6-2. 표준 작업 순서

```bash
# ① 최신 main 에서 브랜치
git fetch origin && git switch -c fix/<무엇> origin/main

# ② 코드 수정 & 로컬 시험
npm run dev            # 화면 확인
npm test               # ci/*.test.mjs (바깥 연결은 막힌다 — §5-4)
npm run build          # prebuild 검사 6종 포함(문서 검사 2종은 Cloud Build 에서 doc-staleness 건너뜀·doc-integrity 경고)

# ③ 경로를 지정해 커밋(본문에 WL:<id>)
git add <바꾼 파일들>
git commit

# ④ 작업 브랜치 푸시 → 관문 B 요청 → PD 병합
git push -u origin fix/<무엇>
```

> PD 병합 뒤 약 **3~4분** 이면 Cloud Build 가 끝나고 배포된다. 빌드가 실제로 돌았는지부터 [Cloud Build 콘솔](https://console.cloud.google.com/cloud-build/builds?project=prisincera)에서 본다(웹훅이 조용히 안 터진 적이 있다).

### 6-3. 수동 배포 — 사용하지 않는다 (merge gate 도입 후)

main 배포는 Cloud Build 트리거만 거친다. 트리거의 첫 스텝([security_spec §3-10](security_spec.md))이 보안 판정 없는 머지와 직접 커밋을 막는다(fail-closed).

- `gcloud builds submit --tag …` 로 만든 이미지나 새 이미지를 `gcloud run deploy` 로 올리는 수동 배포는 **이 문을 거치지 않으므로 쓰지 않는다.**
- `--tag` 없이 `gcloud builds submit` 으로 `cloudbuild.yaml` 을 수동 제출하면 커밋 SHA 가 없어 첫 스텝에서 차단된다.
- 긴급 시에는 [§8-2](#82-롤백-이전-배포-버전으로-복원) 방법 1(이전 리비전으로 트래픽 전환)로 대응한다.

---

## 7. GCP Cloud Run 설정

### 7-1. 인프라 구성

| 구성 요소 | 리소스명 | 설명 |
|----------|---------|------|
| **Cloud Run 서비스** | `prisincera-web` | Node(Express) `server.mjs` 컨테이너 (포트 8080) |
| **Artifact Registry** | `prisincera-images` | Docker 이미지 저장소 |
| **Cloud Build 트리거** | `deploy-to-cloud-run` | GitHub main 푸시 시 웹 서비스 자동 빌드 |
| **Cloud Build 트리거** | `deploy-pipeline` | GitHub main 푸시 시 파이프라인 이미지 빌드 |
| **호스팅 진입** | Firebase Hosting (사이트 `prisincera`) | rewrite `**` → Cloud Run + 커스텀 도메인/자동 SSL (2026-09 LB 대체) |
| **Network Endpoint Group** | `prisincera-neg` | LB 삭제로 미연결 상태(비용 없음, 정리 무방) |

> **2026-09-03 LB 방식 폐지**: `prisincera-backend`·`prisincera-urlmap`·`prisincera-https-proxy`·고정 IP `prisincera-ip`(136.110.131.58)·SSL 인증서 `prisincera-cert`/`-cert-v2`는 **모두 삭제**되었습니다. 재생성·재참조 금지 — [infrastructure_2026-09 §3](infrastructure_2026-09.md).

### 7-2. Dockerfile (멀티스테이지 빌드)

```dockerfile
# ── Stage 1: Vite SPA 빌드 ──
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --production=false
COPY . .
ARG VITE_FIREBASE_API_KEY
ENV VITE_FIREBASE_API_KEY=${VITE_FIREBASE_API_KEY}
RUN npm run build

# ── Stage 2: Node(Express) 프로덕션 서버 ──
FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY server.mjs admin-api.mjs study-api.mjs pacenote-api.mjs ./
COPY pipeline/ ./pipeline/
COPY src/data/ ./src/data/
COPY public/content/ ./public/content/
COPY package*.json ./
RUN npm ci --omit=dev && npm install --prefix pipeline --omit=dev && npm cache clean --force
RUN addgroup -g 1001 -S nodejs && adduser -S prisincera -u 1001 -G nodejs
USER prisincera                 # 비루트 실행
EXPOSE 8080
CMD ["node", "server.mjs"]      # ← Nginx 아님: Express 서버가 dist 서빙 + API 마운트
```

> Stage 2가 `server.mjs`와 API 모듈, `pipeline/`(서버에서 일부 lib 재사용), 번들 데이터(`src/data/`)·블로그 마크다운(`public/content/`)을 함께 복사한다는 점에 유의. `VITE_FIREBASE_API_KEY`는 빌드 인자로 주입됩니다.

### 7-3. SPA 서빙 (server.mjs)

> 과거에는 Nginx가 정적 서빙을 담당했으나, **현재는 `server.mjs`(Express)가 SPA 폴백·압축·API를 모두 처리**합니다. 레거시 `nginx.conf`는 2026-08-19 삭제되었습니다(git 히스토리에 보존).

| 책임 | 구현 (server.mjs) | 설명 |
|------|------|------|
| 포트 | `process.env.PORT` (기본 8080) | Cloud Run 주입 |
| SPA 폴백 | `express.static(dist)` + `*` → `index.html` | 클라이언트 라우팅 폴백 |
| 압축 | `compression` 미들웨어 | 텍스트 리소스 gzip |
| 보안 헤더 | `helmet` | CSP/XFO 등 |
| API | `/api/*`, `/admin/api/*` 라우터 마운트 | 아래 §7-3a |

### 7-3a. API 라우트 (server.mjs 마운트 — 2026-06-29 현행)

| 경로 (prefix) | 라우터 모듈 | 인증 | 용도 |
|------|------|------|------|
| `/api/daily/*` | server.mjs 내장 | — | 데일리 피드 GCS 프록시(`:date`, `index`), 트랙 피드(junior/senior) |
| `/api/pacenote/*` | `pacenote-api.mjs` | Firebase idToken | 주차 데이터·실행 궤도 CRUD, **성장 프로파일 `/profile`**(추천 개인화·루프 리포트) |
| `/admin/api/*` | `admin-api.mjs` | 관리자 | 콘텐츠 생성 트리거·구독·통계·잡 실행, **서비스 문서 수정·이력 `/docs/save`·`/docs/history`** |
| `POST /api/builderslog/:slug/view` | server.mjs 내장 | — | Builder's Log 조회수 증분 (발행·통계는 `/admin/api/builderslog/*`) |
| `/api/study/*` (별칭 `/api/pristudy/*`) | `study-api.mjs` | 조회 공개 / 진행은 Firebase idToken | 어학(Language Dojo) 콘텐츠·학습 진행 |
| `POST /api/subscribe` | server.mjs | — | 이메일 구독 |
| `GET /api/unsubscribe` | server.mjs | HMAC | `UNSUBSCRIBE_SECRET` 토큰 검증 후 해지 |

> 전체 환경변수·시크릿은 [environment_reference](environment_reference.md), 인증 흐름은 [authentication_architecture](authentication_architecture.md) 참조.

### 7-4. 캐시 정책 (server.mjs `express.static`)

| 대상 | Cache-Control | TTL | 비고 |
|------|---------------|-----|------|
| 해시 산출물 `assets/<이름>-<8자>.js·css` | `public, max-age=31536000, immutable` | 1년 | Vite 해시 파일명 → 변경 시 새 URL |
| 해시 없는 JS·CSS (예: `firebase-messaging-sw.js`) | `no-cache` | 매번 재검증 | 이름이 그대로라 ETag로 304 |
| 해시 없는 텍스트 (`robots.txt`·`llms.txt`·`content/**/*.md`·`*.webmanifest`·json·xml·검증·조각 html) | `public, max-age=300` | 5분 | 배포 뒤 5분 안에 새 내용 |
| 이미지 | `public, max-age=86400` | 1일 | 로고 등 변경 가능성 고려 |
| 그 밖 (폰트·오디오 등) | `public, max-age=86400` | 1일 | express.static `maxAge` 기본값 |
| `index.html`·SPA 폴백 HTML | `no-cache, no-store, must-revalidate` | — | 경로별 옛 번들 고착 방지 |

판정 정본은 `src/data/staticCache.mjs`(`index.html` 분기만 server.mjs). 테스트는 `npm run test:static-cache`.

### 7-5. 보안 헤더 (server.mjs `helmet`)

| 헤더 | 값 | 용도 |
|------|-----|------|
| `X-Content-Type-Options` | `nosniff` | MIME 타입 스니핑 방지 |
| `X-Frame-Options` | `SAMEORIGIN` (helmet 기본값) | 외부 도메인 클릭재킹 방지 |
| `X-XSS-Protection` | 미방출 (`xssFilter: false` — Deprecated, CSP로 대체) | 구식 필터 충돌 배제 |
| `Content-Security-Policy` | helmet CSP 지시어 (server.mjs L58–76) | 외부 악성 스크립트 차단 |

### 7-6. Cloud Build 파이프라인 (`cloudbuild.yaml`)

```
main 머지 푸시 → Cloud Build 트리거 (cloudbuild.yaml, 총 13스텝 — 2026-12-23 기준)
  ├── Step -1: merge gate — first-parent 머지마다 작업 일지 보안 판정 대조, 실패면 이후 전부 중단
  [Part 1] 웹 (prisincera-web)
  ├── Step 0: npm audit --audit-level=critical (lockfile 만, 경고만 — 빌드를 막지 않음)
  ├── Step 1: web Docker 이미지 빌드 (VITE_FIREBASE_API_KEY 주입)
  ├── Step 2: Artifact Registry 푸시 (SHA + latest)
  ├── Step 3: Cloud Run 배포 + --set-secrets 5개
  │          (GEMINI_API_KEY←GEMINI_ADMIN_API_KEY, GITHUB_TOKEN, GROQ_API_KEY, SMTP_PASS, UNSUBSCRIBE_SECRET)
  └── Step 3b: waymark-nudge 잡 이미지 갱신
  [Part 2] 파이프라인 (Cloud Run Jobs)
  ├── Step 4~5: pipeline 이미지 빌드 & 푸시
  └── Step 6·7·9·10·11: jobs update ×5
        prisignal-collector · prisignal-composer
        pristudy-composer · pacenote-composer · tech-composer
```

> **잡 갱신은 빌드 후반** — 코드 변경 후 잡을 수동 실행하려면 **Cloud Build SUCCESS를 먼저 확인**하세요(옛 이미지로 돌 수 있음). 잡 운영은 [operations_runbook](operations_runbook.md). 스텝 번호는 `cloudbuild.yaml` 주석이 정본이다(Step 8 은 비어 있다).

Cloud Run 배포 설정(`cloudbuild.yaml` Step 3):

| 설정 | 값 | 설명 |
|------|-----|------|
| `min-instances` | `0` | 요청이 없으면 0으로 — 콜드 스타트를 감수하고 비용을 줄인다 |
| `max-instances` | `5` | 최대 스케일 |
| `memory` · `cpu` | `512Mi` · `1` | 인스턴스 자원 |
| `concurrency` | `80` | 인스턴스당 동시 요청 수 |

### 7-7. Cloud Run Jobs 및 IAM 서비스 계정 권한 (2026-06-09 추가)

PriSignal의 데일리 수집 및 메일 발송 파이프라인 등 배치성 백그라운드 작업들은 별도의 **Cloud Run Jobs**로 실행되며, Cloud Scheduler를 통해 스케줄링됩니다.

#### 1) 대상 Job 리스트 (cloudbuild.yaml Step 6~11 — 총 6종)
- `prisignal-collector` (`src/collector.mjs`): RSS 피드 수집. timeout 300s / retry 2.
- `prisignal-composer` (`src/composer.mjs`): 스코어링·DM픽·뉴스레터 발송·GCS 배포. timeout 1800s / retry 0.
- `pristudy-composer` (`src/study-composer.mjs`): 어학(Language Dojo) 문장·프롬프트 생성. 1800s / retry 0.
- **`tech-composer`** (`src/tech-composer.mjs`): 수준별 테크 트랙 하이브리드 피드(주니어/시니어). 1800s / retry 0.
- `pacenote-composer` (`src/pacenote-composer.mjs`): PaceNote 추천 궤도 풀 갱신. 1800s / retry 0.

> **스케줄(KST)은 Cloud Scheduler에서 관리**(리포지토리에 cron 정의 없음). 기준 시각은 [architecture_overview](architecture_overview.md) §4, 잡 수동 재실행·장애 복구는 [operations_runbook](operations_runbook.md) 참조.

#### 2) 서비스 계정 및 최소 권한
모든 Job은 최소 권한 원칙에 따라 커스텀 파이프라인 서비스 계정(`<PIPELINE_SA>@<PROJECT_ID>.iam.gserviceaccount.com`)을 할당받아 실행됩니다.

#### 3) CI/CD 배포를 위한 필수 IAM 권한 (중요)
Cloud Build 파이프라인(`cloudbuild.yaml`)에서 `gcloud run jobs update` 명령어를 통해 배치 Job들을 자동으로 갱신(Update)하려면, **Cloud Build 실행 계정이 대상 Job의 서비스 계정을 대신해 동작할 수 있는 권한**이 사전에 바인딩되어 있어야 합니다.
- **필수 역할**: Service Account User (`roles/iam.serviceAccountUser`)
- **대상**: 배치 Job 전용 서비스 계정 (`<PIPELINE_SA>@<PROJECT_ID>.iam.gserviceaccount.com`)
- **구성원**: 기본 Compute Engine 서비스 계정 (예: `[PROJECT_NUMBER]-compute@developer.gserviceaccount.com` 또는 활성 Cloud Build 서비스 계정)

이 권한이 누락되면 Cloud Build 시 아래와 같은 `PERMISSION_DENIED` 오류가 발생하여 파이프라인 전체 배포가 차단됩니다.
> `PERMISSION_DENIED: Permission 'iam.serviceaccounts.actAs' denied on service account...`

**해결 및 예방 명령어 (CLI):**
```bash
gcloud iam service-accounts add-iam-policy-binding \
  <PIPELINE_SA>@<PROJECT_ID>.iam.gserviceaccount.com \
  --member="serviceAccount:[PROJECT_NUMBER]-compute@developer.gserviceaccount.com" \
  --role="roles/iam.serviceAccountUser"
```

#### 4) 웹 서비스 계정 — Firebase Auth 관리 권한 (필수)
Admin > 관리자 추가/수정/삭제는 `admin-api.mjs`가 Firebase Admin SDK로 **Auth 사용자를 CRUD**(`createUser`/`updateUser`/`deleteUser`)합니다. `prisincera-web`이 실행되는 서비스 계정에 **`roles/firebaseauth.admin`** 이 없으면 로그인은 되지만 관리자 생성이 `insufficient permission`으로 실패합니다.
- **필수 역할**: Firebase Authentication Admin (`roles/firebaseauth.admin`)
- **대상 구성원**: `prisincera-web`의 실행 서비스 계정(미지정 시 기본 Compute SA `[PROJECT_NUMBER]-compute@developer.gserviceaccount.com`)

```bash
# 웹 서비스 SA 확인 (빈 값이면 기본 Compute SA)
SA=$(gcloud run services describe prisincera-web --region asia-northeast3 \
     --format='value(spec.template.spec.serviceAccountName)')
gcloud projects add-iam-policy-binding prisincera \
  --member="serviceAccount:${SA:-[PROJECT_NUMBER]-compute@developer.gserviceaccount.com}" \
  --role="roles/firebaseauth.admin"
```
> 재배포 불필요(1~2분 내 반영). 코드는 이 오류를 감지해 안내 메시지로 치환합니다(`authPermissionHint`). 장애 대응 절차는 [operations_runbook](operations_runbook.md) §3.

---

## 8. 빌드 & 배포 프로세스

### 8-1. 일상 배포 (자동)

PD 가 작업 브랜치를 main 에 `--no-ff` 로 병합해 푸시하면 Cloud Build 가 돈다(§4-4). 담당 세션이 main 에 직접 푸시하지 않는다.

Cloud Build가 자동으로:
1. Docker 이미지 빌드 (~2분)
2. Artifact Registry에 푸시
3. Cloud Run에 새 리비전 배포 (~30초)

배포 상태 확인:
- [Cloud Build 콘솔](https://console.cloud.google.com/cloud-build/builds?project=prisincera)
- [Cloud Run 콘솔](https://console.cloud.google.com/run/detail/asia-northeast3/prisincera-web/revisions?project=prisincera)

### 8-2. 롤백 (이전 배포 버전으로 복원)

**방법 1 — Cloud Run 콘솔 (GUI)**
1. [Cloud Run 콘솔](https://console.cloud.google.com/run/detail/asia-northeast3/prisincera-web/revisions?project=prisincera)
2. 이전 리비전 → **"트래픽 관리"** → 100% 라우팅

**방법 2 — CLI (이미지 태그 기반)**
```bash
# 이전 이미지로 즉시 롤백
gcloud run deploy prisincera-web \
    --image asia-northeast3-docker.pkg.dev/prisincera/prisincera-images/web:<이전_SHA> \
    --region asia-northeast3
```

**방법 3 — 되돌리는 브랜치를 병합**
```bash
git switch -c fix/revert-<무엇> origin/main
git revert -m 1 <머지 커밋>          # 머지를 되돌릴 때는 -m 1
git push -u origin fix/revert-<무엇> # → 관문 B → PD 병합(§4-4)
```
merge gate 의 롤백 예외는 [security_spec §3-10](security_spec.md)이 정한다. 급하면 방법 1(트래픽 전환)을 먼저 쓴다.

---

## 9. 커스텀 도메인 & DNS 설정

### 9-1. 도메인 정보

| 항목 | 값 |
|------|-----|
| **도메인** | `prisincera.com` / `www.prisincera.com` |
| **정식(canonical) URL** | `https://www.prisincera.com` |
| **등록 업체** | Squarespace (구 Google Domains) |
| **DNS 관리** | Google Cloud DNS (`prisincera-zone`) |
| **연결 방식** | **Firebase Hosting rewrite → Cloud Run** (2026-09 전환, [infrastructure_2026-09](infrastructure_2026-09.md)) |
| **리다이렉트** | `prisincera.com` → `www.prisincera.com` (server.mjs 301) |

### 9-2. Firebase Hosting을 통한 도메인 연결 (2026-09 전환)

Cloud Run `asia-northeast3`(서울) 리전은 직접 도메인 매핑이 미지원이라, 과거에는 Global HTTPS Load Balancer를 썼으나 **LB 최소 시간요금(월 ~₩28,000)** 때문에 **무료 Firebase Hosting rewrite로 전환**했습니다(2026-09-03). 상세·삭제 리소스는 [infrastructure_2026-09](infrastructure_2026-09.md).

```
prisincera.com (A 199.36.158.100 = Firebase Hosting)
    → [server.mjs가 www로 301 리다이렉트]
    → www.prisincera.com (CNAME prisincera.web.app)
    → Firebase Hosting (사이트 ID: prisincera)
    → rewrite "**" → Cloud Run (prisincera-web, asia-northeast3)
```

- Firebase Hosting 설정은 Cloud Shell `~/fbhosting/`에서 `firebase deploy --only hosting --project prisincera`로 배포. `firebase.json`의 rewrite(`** → prisincera-web`)를 반드시 유지하고, `public/`은 **비워 둡니다**(정적 파일 투입 시 Cloud Run 앱이 가려짐).
- www는 **직접 서빙(리디렉션 아님)**. Firebase에서 www를 apex로 리디렉션하면 앱의 canonical(→www)과 충돌해 **무한 루프**가 됩니다(§infrastructure 4.3).

### 9-3. DNS 레코드 설정

#### Apex 도메인 (`prisincera.com`)

| 타입 | 호스트 | 값 | TTL |
|:----:|--------|-----|:---:|
| TXT | `@` | `hosting-site=prisincera` | 300 |
| A | `@` | `199.36.158.100` (Firebase Hosting) | 300 |

#### WWW 서브도메인 (`www.prisincera.com`)

| 타입 | 호스트 | 값 | TTL |
|:----:|--------|-----|:---:|
| CNAME | `www` | `prisincera.web.app.` | 300 |

> A 레코드를 `136.110.131.58`(해제된 옛 LB IP)로 되돌리지 말 것. TXT `hosting-site=prisincera`는 Firebase 소유권 확인용 — 삭제 금지.

> DNS는 **Google Cloud DNS** (`prisincera-zone`)에서 관리됩니다.  
> Squarespace DNS UI가 아닌 `gcloud dns record-sets` 명령어로 변경해야 합니다.

#### Google 레코드

| 타입 | 호스트 | 값 | TTL |
|:----:|--------|-----|:---:|
| MX | `@` | `smtp.google.com` (우선순위 1) | 1시간 |

---

## 10. DNS 트러블슈팅

### 10-1. Cloud DNS 주의사항

| 문제 | 원인 | 해결 |
|------|------|------|
| **Squarespace 변경 미반영** | 네임서버가 Google Cloud DNS를 사용 | `gcloud dns record-sets` 명령어로 변경 |
| **CNAME + A 공존 불가** | DNS 표준: 같은 호스트에 CNAME과 A 동시 불가 | Apex(`@`)는 A(199.36.158.100), `www`는 CNAME(prisincera.web.app) |
| **전파 지연** | DNS 레코드 변경 후 전파에 시간 소요 | TTL 300초(5분), 일반적으로 즉시 반영 |
| **네임서버 불일치** | 외부 네임서버 사용 중일 수 있음 | `ns1~ns4.squarespace.com` 확인 |

### 10-2. DNS 전파 확인

```bash
# A 레코드 확인
nslookup prisincera.com

# Google DNS로 확인
nslookup prisincera.com 8.8.8.8

# 레코드 타입별 확인
nslookup -type=A prisincera.com
nslookup -type=CNAME www.prisincera.com
nslookup -type=TXT prisincera.com
```

**온라인 도구:**
- [DNS Checker](https://dnschecker.org) — 글로벌 전파 상태
- [whatsmydns](https://www.whatsmydns.net) — 지역별 DNS 확인

### 10-3. 자주 발생하는 문제

| 증상 | 원인 | 해결 |
|------|------|------|
| 소유권 확인 실패 | TXT 레코드 미전파 또는 오타 | `nslookup -type=TXT`로 확인, 정확한 값 재입력 |
| DNS 레코드 미감지 | 기존 레코드 충돌 | 기존 A 레코드 삭제 → GCP IP만 남김 |
| ERR_CONNECTION_REFUSED | A 레코드 불일치 | apex A=`199.36.158.100`, www CNAME=`prisincera.web.app` 확인 |
| CSS/JS 깨짐 | Docker 빌드 실패 | Cloud Build 로그 확인 |
| 502 Bad Gateway | Cloud Run 응답 실패 | Cloud Run 로그 확인, server.mjs 기동 오류 점검 |

---

## 11. SSL 인증서

**Firebase Hosting이 커스텀 도메인 SSL 인증서를 자동 발급/갱신**합니다(2026-09 전환). 과거 LB용 Google 관리 인증서(`prisincera-cert`, `prisincera-cert-v2`)와 `gcloud compute ssl-certificates` 명령은 **더 이상 유효하지 않습니다**(인증서·LB 삭제됨).

- 상태 확인: **Firebase Console → Hosting → 사이트 `prisincera` → 도메인 목록** (도메인별 "연결됨/SSL 정상" 표시).
- 도메인 추가 직후 인증서 프로비저닝에 수 분~시간 소요. DNS(A/CNAME)가 Firebase를 정확히 가리키면 자동 발급.
- 별도의 수동 인증서 관리는 필요 없습니다.

---

## 12. 유지보수 & 점검

### 12-1. 정기 점검 체크리스트

| 주기 | 점검 항목 | 방법 |
|------|-----------|------|
| **수시** | 사이트 접속 정상 여부 | 브라우저에서 https://prisincera.com 확인 |
| **수시** | Git 동기화 상태 | `git status`, `git log --oneline -3` |
| **월 1회** | GCP 사용량 & 비용 | [GCP 결제 콘솔](https://console.cloud.google.com/billing) |
| **월 1회** | Cloud Run 로그 확인 | [Cloud Run 로그](https://console.cloud.google.com/run/detail/asia-northeast3/prisincera-web/logs?project=prisincera) |
| **월 1회** | npm 보안 취약점 | `npm audit` |
| **분기 1회** | npm 패키지 업데이트 | `npm outdated` → `npm update` |
| **분기 1회** | gcloud CLI 업데이트 | `gcloud components update` |
| **분기 1회** | DNS 레코드 정상 여부 | `nslookup prisincera.com` |
| **분기 1회** | SSL/도메인 상태 | Firebase Console → Hosting → 사이트 `prisincera` → 도메인 목록 |
| **연 1회** | 도메인 갱신 확인 | Squarespace 대시보드에서 자동갱신/결제 확인 |

### 12-2. 패키지 업데이트

```bash
# 업데이트 가능한 패키지 확인
npm outdated

# 호환 범위 내 업데이트
npm update

# 메이저 업데이트 (주의: 호환성 확인 필요)
npm install react@latest react-dom@latest
```

업데이트 후 반드시 `npm run dev`로 로컬 테스트를 수행합니다.

---

## 13. 긴급 상황 대응

### 사이트 접속 불가

```
1. 계층별 분기 진단
   a. https://prisincera.web.app (Firebase 기본 URL)
      ├─ 정상 → 커스텀 도메인/DNS 문제 (아래 b)
      └─ 불가 → Firebase rewrite 또는 Cloud Run 문제 (아래 c)
   b. nslookup prisincera.com → A=199.36.158.100 / www CNAME=prisincera.web.app 확인.
      Firebase Console → Hosting → 도메인 목록에서 SSL·연결 상태 확인.
   c. Cloud Run URL 직접 접속:
      https://prisincera-web-1094711522476.asia-northeast3.run.app
      ├─ 정상 → Firebase rewrite 설정(firebase.json) 점검
      └─ 불가 → Cloud Run 로그 확인 → gcloud run deploy 재시도
```

### 잘못된 코드 배포

```bash
# 방법 1: Cloud Run 콘솔에서 이전 리비전으로 롤백
# 방법 2: 이전 Docker 이미지로 즉시 롤백
gcloud run deploy prisincera-web \
    --image asia-northeast3-docker.pkg.dev/prisincera/prisincera-images/web:<이전_SHA> \
    --region asia-northeast3

# 방법 3: 되돌리는 브랜치를 만들어 병합 경로로(§8-2 방법 3)
```

### Git 푸시 충돌

작업 브랜치에서 `git fetch origin && git merge origin/main` 으로 합치고, 충돌 파일을 고친 뒤 경로를 지정해 커밋한다(§4-5). 리베이스 뒤 force push 는 하지 않는다.

### 도메인 만료 방지

- Squarespace 대시보드에서 **자동 갱신** 활성화
- 결제 수단 유효성 주기적 확인
- 만료일 알림 설정 권장

---

## 14. 명령어 레퍼런스

### Git

| 명령어 | 설명 |
|--------|------|
| `git status` | 현재 변경 상태 확인 |
| `git fetch origin` · `git switch -c fix/x origin/main` | 최신 main 에서 작업 브랜치 |
| `git add <경로>` | 지정한 파일만 스테이징(`.`·`-A`·`-u` 쓰지 않음) |
| `git commit` | 커밋 — 본문에 `WL:<id>` |
| `git push -u origin fix/x` | 작업 브랜치 푸시(main 직접 푸시·force push 하지 않음) |
| `git log --oneline --first-parent origin/main -10` | main 의 최근 머지 확인 |
| `git diff` | 수정 내용 비교 |
| `git reset --soft HEAD~1` | 푸시 전 마지막 커밋 취소 (변경 유지) |
| `git revert <hash>` | 되돌리는 새 커밋 (이력 보존) |

- `git stash` 는 다른 worktree·세션과 스택을 같이 쓴다. 꼭 써야 하면 `git stash push -m <고유 이름>` 뒤 `git stash apply <sha>` 로 되살린다(`pop` 쓰지 않음).

### npm

| 명령어 | 설명 |
|--------|------|
| `npm install` | 의존성 설치 |
| `npm run dev` | 개발 서버 (localhost:3000) |
| `npm run build` | 프로덕션 빌드 → `dist/` |
| `npm run preview` | 빌드 결과물 미리보기 |
| `npm audit` | 보안 취약점 점검 |
| `npm outdated` | 업데이트 가능 패키지 확인 |

### GCP (gcloud)

| 명령어 | 설명 |
|--------|------|
| `gcloud auth login` | GCP 로그인 |
| `gcloud config set project prisincera` | 프로젝트 설정 |
| `gcloud run services list` | Cloud Run 서비스 목록 |
| `gcloud run deploy prisincera-web --image <TAG>` | 이전 이미지로 롤백할 때만(§8-2) — 새 이미지 수동 배포는 쓰지 않음(§6-3) |
| `gcloud run revisions list --service=prisincera-web` | 리비전 이력 |
| `gcloud builds list --limit=5` | 최근 빌드 이력 |
| `gcloud builds submit --tag <TAG>` | 사용하지 않음 — merge gate 를 거치지 않는다(§6-3) |

### Firebase Hosting (도메인 앞단, §9-2)

| 명령어 | 설명 |
|--------|------|
| `firebase deploy --only hosting --project prisincera` | rewrite 설정 배포(Cloud Shell `~/fbhosting/`) |

> `firebase hosting:disable` 은 쓰지 않는다 — 2026-09 부터 도메인이 Firebase Hosting 을 거쳐 Cloud Run 으로 가므로, 끄면 사이트 전체가 내려간다. SSL 상태는 Firebase Console 에서 본다(§11). 옛 LB 리소스(`prisincera-cert`·`prisincera-ip`)는 삭제됐다.

---

> **이 문서는 프로젝트의 개발 환경 또는 인프라 변경 시 업데이트해야 합니다.**  
> Git 브랜치 전략 변경, GCP 설정 변경, 도메인 이전, 빌드 도구 변경 등이 발생하면 이 문서에 반영하세요.

*최종 업데이트: 2026-12-23*
