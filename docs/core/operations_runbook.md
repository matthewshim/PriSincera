---
status: active
domain: Core
last_updated: 2026-12-23
version: v1.17
target_files:
  - cloudbuild.yaml
  - pipeline/src/collector.mjs
  - pipeline/src/composer.mjs
  - pipeline/src/services/ScoringService.mjs
  - pipeline/src/services/MailService.mjs
  - pipeline/src/lib/daily-email.mjs
  - pipeline/src/tech-composer.mjs
  - pipeline/src/lib/gemini.mjs
  - admin-api.mjs
  - ci/worklog.mjs
  - ci/report.mjs
  - ci/reportImport.mjs
  - report-store.mjs
  - ci/token-usage.mjs
  - ci/session-reset.mjs
  - ci/session-reset-install.mjs
---

# 운영 런북 (Operations Runbook)

> **데이터 플레인(배치 파이프라인·GCS·Firestore·Gemini) 장애 시 무엇을 보고 어떻게 복구하는가.** 웹 서비스(사이트 다운·DNS·SSL·롤백) 대응은 [development_guide](development_guide.md) §13을, 환경변수·시크릿은 [environment_reference](environment_reference.md)를 참조하세요.

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| **v1.17** | 2026-12-23 | **§2-4 머지 게이트 읽기 토큰 교체** (WL:sV1JSoMIvnmcIYAlGW96) — Secret Manager `merge-gate-github-read` 새 버전 추가·옛 버전 disable·음성 시험. 값은 오너가 콘솔에서 직접, 어느 세션도 값을 읽지 않음 | §2-4 |
| **v1.16** | 2026-12-23 | **§2-2 `report.mjs check` 승인 대기 경고** (WL:hThGPpUxRIAa1MctmLwv) — 표지 「오너 승인 원문:」 메모가 있는데 pending 인 묶음을 한 줄씩(읽기만, 본문 출력 없음). 표지 없는 옛 꼴은 못 잡는 한계 | §2-2 |
| v1.15 | 2026-12-22 | **§2-3 세션 비우기 관리 신설** (WL:zSwvW700vJXZqPfqX2ca) — Mac 에서 10분마다 세션 길이를 재고 알리는 프로그램(`ci/session-reset.mjs`)의 설치·끄기·켜기, 시험 모드, 남는 파일, 올리기 실패 이유, 끄는 시간 | ci/session-reset.mjs, ci/session-reset-install.mjs |
| v1.14 | 2026-12-17 | §3 "데일리 메일에 결정 다시 묻기 상자가 안 보임" 신설 — 공개 열림 상태(`/api/diary/status`)부터 보고, 상자가 없어도 정상인 경우와 원문을 열지 않는 원칙 (WL:XnnsfVhm5demZxzhlzXM) | §3 |
| **v1.13** | 2026-12-15 | **§2-2 보고서 = 문서와 판** — 같은 질문에 답하는 보고서는 한 문서(묶음)의 1판·2판…으로 올린다. 새 문서는 `put … --new "제목" --category … --kind … --status …`, 새 판은 `put … --group <묶음 id> --note "바뀐 것"`, 승인 기록은 `approve <묶음 id> --ver N`. 보고서는 올린 작업에만 붙고, 새 작업을 등록할 때는 붙일 수 없다. 작업 일지의 보고 문서는 최대 30개 | ci/report.mjs, Admin |
| **v1.12** | 2026-12-14 | **§1-1 일정 변경 신설** — Cloud Scheduler의 시각을 바꾸면 대시보드의 예정 시각(`jobSchedule.mjs`)도 함께 고친다. §1의 일정을 2026-12-14 확인값으로 정정 | Operations, Admin |
| **v1.11** | 2026-12-13 | **§2-2 담당별 토큰 사용량 올리기** — `ci/token-usage.mjs collect` → 확인 → `push`, 하루 한 번 | ci/token-usage.mjs |
| **v1.10** | 2026-12-11 | **§2-2 보고 문서 칸 = 내부 보고서 id** — 보고서 HTML은 `ci/report.mjs put`으로 어드민 저장소(admin_reports)에 저장하면 작업 일지 칸에 `{라벨, id, 종류}`가 함께 붙고, 어드민 안 뷰어로 열린다. 기존 보고서를 붙일 때는 `report <id> --add "라벨\|<보고서 id 20자>[\|종류]"`. claude.ai 주소 칸은 이관(12건)을 마치고 지웠다 — 주소를 넣으면 400 | Operations, Admin |
| v1.9 | 2026-12-10 | **§2-2 작업 일지 날짜 이월·서식 문자** — `status <id> - --date YYYY-MM-DD`로 예정일을 옮기면 history에 날짜 이전값→새값이 남는다(같은 날짜면 기록 없음, 어드민 상세 「날짜 변경」). 어드민 화면은 지난 날짜인데 예정·진행인 항목에 「지난 날짜」·날짜 칸 「지남 N」 표시. 제목·담당·메모·라벨에 보이지 않는 서식 문자(방향 바꿈·폭 없는 문자 등)는 400 | Operations, Admin |
| v1.8 | 2026-12-10 | **§2-2 작업 일지 보고 문서 칸** — `ci/worklog.mjs report <id> --add "라벨\|https://claude.ai/artifact/<id>" / --remove <URL\|라벨>`(상태 전이 없이 칸만 고침, history에 이전값→새값). claude.ai 아티팩트 주소만, 최대 10개 | Operations, Admin |
| v1.7 | 2026-12-08 | **매일 밤 실제 파기 켜짐**(21:23, 되돌리기 `--remove-env-vars PURGE_DRY_RUN`, 1회 실행 방법) · **오너 확인은 PD 경유**(원문 인용 = 승인) · 작업 일지 기록 규칙(QC 대상 아닌 항목은 자체 검증 + PD 확인으로 `qc_passed`) · **§2-2 작업 일지·운영 체계 CLI 신설** — `ci/worklog.mjs`(등록·상태 전이·조회, 아침 점검 첫 항목 `list --qa`)와 `ci/opmodel.mjs`(운영 체계 문서 갱신·이력). 인증은 gcloud ADC | Operations, Admin |
| v1.6 | 2026-12-08 | **§3-1 로컬 서버·프로세스 규칙 신설** — 프로세스 종료는 자기 PID·자기 포트만, 패턴 kill(`pkill -f`·`killall`) 금지, 세션별 포트 대역(QC 47xx · 운영 49xx · 개발 55xx). 2026-12-08 패턴 kill이 다른 세션의 로컬 서버를 함께 종료시킨 일 반영 | Operations, Local |
| v1.5 | 2026-12-07 | **§3-1 배포 금지 시간대 정정·글 배포 창 추가** — 자정 금지 구간을 "00:00 전후"에서 23:30–00:30으로 명시(`pacenote-composer` UTC 15:00 = KST 00:00). 월요일 08:30 이후 글(Planner's View·Builder's Log) 배포 가능, main 푸시는 잡 6개 이미지 교체를 동반하므로 배포 뒤 이미지 태그 확인 | Operations, Publishing |
| v1.4 | 2026-12-05 | **§3-1 ReLearn 개편 플래그·롤백 신설** — `CURATION_V2`(잡 env, 현재 off) 켜기·끄기, `MAIL_V2_ENABLED`(코드 상수, 현재 true) 롤백, 저하 사유 코드 3종(`curation_v2_gate_empty`·`mail_v2_render_fallback`·`mail_render_abort`) 대응, 4·5단계 코드 되돌리기 명령, 배포 금지 시간대. 개인정보 파기 잡은 예정으로만 표기 | Operations, ReLearn |
| **v1.3** | 2026-11-30 | **"주간 monitor 경보" 절차 폐지** — `prisignal-monitor` 은퇴. 경보가 **한 번도 울린 적이 없으므로** 이 절차는 존재한 적이 없는 절차였다(G2 `job_runs` 실측: 7개월 100% 실패). 발송·파이프라인 이상은 어드민 대시보드 Q1(잡 6종 × 14일 격자)이 더 넓게 보여준다 | monitor 은퇴 |
| v1.0 | 2026-06-29 | 파이프라인 잡 운영·시나리오별 복구 절차 최초 정의 | Operations |
| v1.1 | 2026-08-02 | **§4-b 비용 통제·결제 안전장치 신설**(min-instances 0·예산 가드레일·킬스위치·조직 정책 주의) + 중복 스케줄러 `prisignal-compose-weekly` 제거 반영 | Operations, Billing |
| v1.2 | 2026-08-19 | **§3 Gemini 503(모델 과부하) 시나리오 신설** — 429(할당량)와 분리. 2026-08-19 트랙 피드 전량 누락 사고 반영: `callGemini` 503 전용 장기 재시도 예산(`overloadMaxMs`) + `tech-composer` 트랙 독립 실패 처리 도입 | Operations, Pipeline |

---

## 0. 시스템 경계 한눈에

```
[새벽 배치] Cloud Run Jobs ──생성──► GCS(daily/*.json) + Firestore ──읽기──► [웹] server.mjs API ──► 사용자
                                          ▲
                                    Gemini(무료 티어)
```
- **읽기 장애**(사용자에게 콘텐츠가 안 보임)의 90%는 **전날 밤 배치 잡 실패**가 원인 → 잡 로그부터 확인.
- 웹 컨테이너는 멀쩡한데 콘텐츠만 비면 → 데이터 플레인 문제(이 문서). 사이트 자체가 안 뜨면 → 웹 문제([development_guide](development_guide.md) §13).

## 1. 파이프라인 잡 목록

| Job (Cloud Run) | 스크립트 | 타임아웃 | 재시도 | 역할 |
| :--- | :--- | :--- | :--- | :--- |
| `prisignal-collector` | `src/collector.mjs` | 300s | 2 | RSS 수집 |
| `prisignal-composer` | `src/composer.mjs` | 1800s | 0 | 스코어링·DM픽·이메일·GCS 배포 |
| `pristudy-composer` | `src/study-composer.mjs` | 1800s | 0 | 어학(Language Dojo) 생성 |
| `tech-composer` | `src/tech-composer.mjs` | 1800s | 0 | 수준별 테크 트랙 하이브리드 피드 |
| `pacenote-composer` | `src/pacenote-composer.mjs` | 1800s | 0 | PaceNote 추천 궤도 풀 갱신 |

> 타임아웃·재시도는 `cloudbuild.yaml` 실측값. **스케줄(KST)은 Cloud Scheduler에서 관리**(리포지토리에 없음) — 기준값은 [architecture_overview](architecture_overview.md) §4, 정확한 cron은 [Cloud Scheduler 콘솔](https://console.cloud.google.com/cloudscheduler?project=prisincera)에서 확인.
>
> **스케줄러 현황(2026-12-14 확인, 한국 시각)**: pacenote 00:00 · collector 06:00 · tech 06:45 · study 07:30 · composer 08:00 — 매일 1회. Waymark 넛지(`waymark-nudge`)는 매시. 대시보드 「자동화 실행」이 보는 것은 이 6종이다.

### 1-1. 일정 변경

Cloud Scheduler의 시각을 바꾸거나 잡을 더하고 뺄 때는 아래를 한 작업으로 묶는다. 대시보드는 예정 시각에서 10분이 지나도 기록이 없으면 "오늘 기록 없음"으로 알리므로, 코드를 고치지 않으면 멀쩡한 잡이 주황으로 보이거나 멈춘 잡을 늦게 안다.

1. Cloud Scheduler에서 시각을 바꾼다(Service Operator).
2. `src/components/admin/dashboard/jobSchedule.mjs`의 `JOB_TIMES`를 같은 시각으로 고친다. 매시 도는 일은 `hourly: true`를 둔다. 제한 시간이 30분보다 길어지면 `STUCK_MIN`도 고친다.
3. `ci/dashboardJobs.test.mjs`를 새 시각에 맞추고 시험을 돌린다.
4. 이 문서 §1의 일정과 [architecture_overview](architecture_overview.md) §4를 고친다.
5. 배포한 날 대시보드에서 그 잡의 「오늘」 칸을 확인한다.

## 2. 잡 수동 운영 (gcloud)

```bash
gcloud config set project prisincera   # 1회

# (a) 즉시 1회 실행
gcloud run jobs execute tech-composer --region asia-northeast3

# (b) 실행 이력·상태 확인
gcloud run jobs executions list --job tech-composer --region asia-northeast3 --limit 5

# (c) 특정 실행 로그 보기
gcloud run jobs executions describe <EXECUTION_NAME> --region asia-northeast3
#   또는 Cloud Logging 콘솔에서 resource.labels.job_name="tech-composer" 필터
```

### 2-1. 과거 날짜로 재생성 (TARGET_DATE)
`composer`·`tech-composer`는 `TARGET_DATE` env로 특정 날짜를 재생성할 수 있습니다. 가장 안전한 절차는 **env 주입 → 실행 → env 원복**:

```bash
gcloud run jobs update tech-composer --region asia-northeast3 \
    --update-env-vars TARGET_DATE=2026-06-28
gcloud run jobs execute tech-composer --region asia-northeast3
# 완료 후 반드시 원복 (다음 정기 실행이 과거 날짜로 돌지 않도록)
gcloud run jobs update tech-composer --region asia-northeast3 \
    --remove-env-vars TARGET_DATE
```

> 잡 이미지가 옛 버전일 수 있으니, 코드 변경 직후라면 **Cloud Build 배포(SUCCESS)가 끝난 뒤** 실행하세요(`jobs update`는 빌드 후반 단계).

### 2-2. 작업 일지·운영 체계 CLI (2026-12-08)

레포 루트에서 실행한다. 인증은 **gcloud ADC**(`gcloud auth application-default login`) — 어드민 토큰은 필요 없다. 사용자 토큰(`gcloud auth login`)과 따로 만료되므로 `실패: … invalid_rapt`가 나오면 ADC 재인증. 출력이 `오류: …`면 400·409·413(값·전이·크기), `실패: …`면 인증·연결 문제.

**작업 일지** (`ci/worklog.mjs`, Firestore `worklog_items`) — 기록자는 `WORKLOG_BY`(없으면 `$USER`), history에 `cli:<이름>`으로 남는다. 이름은 역할 이름으로 쓴다(예: `WORKLOG_BY="Service Operator"`).

```bash
# 아침 점검 첫 항목 — 육안 QA 대기 목록. 끝에 "# 오너 이슈 N건 — PD 에 전달: <id…>" 가 있으면 그 id를 PD에 전달
node ci/worklog.mjs list --qa

# 등록 — 출력 "등록: <id> (…)" 의 id를 이후 status에 쓴다
node ci/worklog.mjs add --date YYYY-MM-DD [--slot HH:mm|오전|오후|야간] --title "…" \
  --kind bug|feature|content|deps|security|ops --product relearn|waymark|sylphio|pv|bl|site|admin|pipeline \
  --grade P0|P1|P2|P3 --owner "<역할 이름>" [--branch …] [--sha …] [--status planned|in_progress] \
  [--screen "라벨|https://www.prisincera.com/경로"]   # 최대 10개, prisincera.com 주소만

# 배포·QC 반영 (MVP 기간엔 자동 연결 없음 — 손으로)
node ci/worklog.mjs status <id> deployed --sha <머지SHA> --revision <리비전> --deployed-at <ISO+09:00>
node ci/worklog.mjs status <id> qc_passed --note "PD QA 통과"      # PD 지시가 있을 때만
node ci/worklog.mjs status <id> rolled_back --note "사유"
node ci/worklog.mjs status <id> - --note "메모만"                   # '-' = 상태 유지, 필드만 변경
node ci/worklog.mjs status <id> - --delete                          # 소프트 삭제
node ci/worklog.mjs status <id> - --date YYYY-MM-DD                 # 예정일 이월 — history에 날짜 이전값→새값
node ci/worklog.mjs status <id> - --owner "BX & UX Designer"       # 담당 변경 — history에 담당 이전값→새값

# 보고서 — 문서(묶음) 하나에 판이 쌓인다. 같은 질문의 새 답이면 새 판, 정할 것이 새로 생기면 새 문서
# 올리면 검사 → 본문 저장 → 묶음에 판 추가 → 작업 일지에 "제목 (N판)" 붙이기를 한 트랜잭션으로 한다. 올린 본문은 고치지 않는다
# 분류: sylphio writing site admin biz · 종류: plan res mock sec ops copy(문안) other · 상태: pending(승인 대기) ref(참고)
node ci/report.mjs put <file.html> --wl <작업일지 id> --new "제목" --category <분류> --kind <종류> --status pending|ref [--due YYYY-MM-DD] --not-sec
node ci/report.mjs put <file.html> --wl <작업일지 id> --group <묶음 id> --note "이 판에서 바뀐 것" [--due YYYY-MM-DD] --not-sec
#   보안 보고(--kind sec)는 --not-sec 대신 --iso-ok <본문 sha256>, 새 문서면 --iso-ok-title <제목 sha256>(ISO가 준다). --note 는 쓰지 않는다
#   승인했던 문서에 새 판이 오면 승인 대기로 돌아가고 전 기한은 지워진다(--due 를 주면 새 기한)
node ci/report.mjs approve <묶음 id> --ver N [--at YYYY-MM-DD]       # 오너 승인 기록. N 이 화면에 보이는 최신 판일 때만
node ci/report.mjs group <묶음 id> [--title "…"] [--category …] [--status pending|ref] [--due …]   # 종류는 못 바꾼다
node ci/report.mjs groups                                          # 묶음 목록
node ci/report.mjs check                                           # 묶음·보고서·작업 일지가 서로 맞는지(읽기만)
#   + 승인 대기 경고(WL:hThGPpUxRIAa1MctmLwv): 작업 일지 메모가 표지 「오너 승인 원문:」(앞에 MM/DD 가능)으로 시작하는데 그 작업의 묶음이 pending 이면
#     "묶음 id · WL · 승인 메모 날짜(KST)" 한 줄. approved·ref, 승인 메모보다 뒤에 올라온 판이 있는 묶음, 지운 작업은 건너뛴다. 메모 본문·제목은 내지 않는다
#     한계: 표지 없는 옛 꼴(「오너 승인」, 「오너 "…"으로」, 문장 중간의 표지)은 잡지 않는다 — 승인 메모는 꼭 표지로 시작해 적는다
node ci/report.mjs check <file.html>                               # 저장 없이 본문 검사만
# 판을 화면에서 빼려면 그 판을 올린 작업에서 뺀다(본문은 남고, 열면 "볼 수 없는 판입니다"). 다시 붙이면 같은 번호로 돌아온다
node ci/worklog.mjs report <id> --remove <보고서 id|라벨>             # 하나로 특정돼야 지운다
node ci/worklog.mjs report <id> --add "라벨|<보고서 id>[|종류]"         # 뺀 판을 다시 붙일 때 — 그 보고서를 올린 작업에만 붙는다

# 조회 — 탭 구분: id·날짜·시각·등급·종류·제품·상태·QA·담당·근거·리비전·제목
node ci/worklog.mjs list [--month YYYY-MM]
```

- 전이: planned → in_progress/deployed/on_hold · in_progress → planned/deployed/on_hold · deployed → in_progress/qc_passed/rolled_back · qc_passed → in_progress/rolled_back · owner_confirmed → rolled_back · on_hold, rolled_back → planned/in_progress. 잘못된 전이는 409.
- `owner_confirmed`는 CLI·API로 못 한다(403) — 오너가 어드민 화면에서 「통과」만.
- 오너 이슈는 상태를 바꾸지 않는다(qc_passed 유지, `ownerQa.state=issue`). 고친 뒤 PD 지시로 전이.
- **오너 확인은 PD가 받는다 (오너 2026-12-08)** — 운영 데이터 삭제·TTL·재발송·외부 발송을 포함해 오너 결정이 필요한 일은 PD에게 올린다. PD가 오너 원문을 그대로 인용해 전달하면 그것이 오너 승인이다. 세션은 오너에게 직접 묻지 않는다. 세션끼리 주고받은 말은 승인이 아니다. 정본은 어드민 「운영 체계」 5장.
- **기록 규정 (운영 체계 6-1, 오너 지시 2026-12-08) — 기록되지 않은 일은 하지 않은 일이다.** 등록 범위는 결과물을 바꾸는 모든 일(코드·배포·잡 env·데이터 삭제·운영 문서 개정·콘텐츠 발행·외부 설정 요청). 다음 날 이후 일도 지시 시점에 `planned`, 보류·기각도 사유와 함께 남긴다. 조회만 하는 점검은 항목이 아니라 해당 항목 메모로.
  - 문 1: PD 지시문 첫 줄에 `WL:<id>`. 운영(www-76)은 지시를 받으면 즉시 등록하고 id를 PD·담당 세션에 회신한다.
  - 문 2: main 머지 커밋 메시지에 `WL:<id>`. 운영은 배포 확인 때 머지 커밋의 id와 작업 일지를 대조하고, 없으면 그 자리에서 PD에 보고한다.
  - 문 3: 상태는 사실이 생긴 자리에서(착수→진행, 배포 확인→완료+실측, PD QA→qc_passed). 오너 결정·지적은 원문을 메모에.
  - **누락 대조(하루 두 번)**: 08:13 아침 점검(운영)·22:45 전후 마감(PD). 전날·당일 `git log --first-parent origin/main`의 머지 SHA, 잡·설정 변경(Cloud Audit Logs `Jobs.ReplaceJob` 중 Cloud Build SA가 아닌 것, `RunJob` 중 스케줄러가 아닌 것), `node ci/opmodel.mjs history`를 작업 일지와 맞춘다. 빠진 것은 그날 등록하고 "누락 N건 · 원인"을 보고에 붙인다. 묶음 머지 안의 하위 머지·QC 번호는 대표 항목 메모나 제목 `[QC-…]`로 연결.
  - 제목은 결과로, 지난 상태 문구("결정 대기" 등)는 상태가 바뀌면 제목에서 지운다.
  - 담당(owner) 칸은 역할 이름만 받는다: `Product Director`, `Full-stack Developer`, `Application Developer`, `Application Developer 2`, `BX & UX Designer`, `Service Operator`, `Quality Control Manager`, `Information Security Officer`, `Content Marketer`, `Business Manager`. 다른 값은 등록과 수정 모두 거절된다(400). 목록은 `src/data/worklogModel.mjs`의 `OWNERS`이고, 역할이 생기면 여기에 더한다. 담당은 한 명만 적고 공동 작성은 메모에 남긴다.
- **주간 개선 후보 등록 (운영 체계 7장, 오너 승인 2026-12-08)** — 매주 월요일 07:00 전, PD가 채택한 개선 후보(QC 일요일 밤 발굴 → PD 월 ~06:30 분류)만 작업 일지에 `planned`로 등록한다. 날짜·담당·등급은 PD가 정한 값, 메모에 출처(`QC 발굴 · 회차`)와 근거 링크를 적는다(**현재 CLI 한계**: 메모는 상태 전이 때만 history에 남는다 — `add`는 메모를 받지 않고, `status <id> planned --note`처럼 같은 상태로의 전이는 무시된다. `add --note` 지원 전까지의 처리는 PD 지시를 따른다). 보류·기각 후보는 등록하지 않는다. 첫 회차 2026-12-14(월).
- **기록 규칙 (PD 지시 2026-12-08)** — ① PD가 지시하면 `planned`로 등록한다. ② 배포를 확인하면 `deployed`로 바꾸고 머지 SHA·리비전·배포 시각을 Cloud Build 기록의 실측값으로 넣는다(배포 시각은 빌드 finishTime, 리비전은 그 빌드 창 안에 생긴 `prisincera-web-*`). 묶음 배포로 리비전이 같으면 같은 값을 넣는다. ③ PD QA 통보를 받으면 `qc_passed`로 올린다. 그 뒤 `owner_confirmed`는 오너만 누른다.
- **QC 대상 아닌 항목 (PD 판단 2026-12-09)** — 문서·운영(잡 env·데이터 처리 등) 항목은 담당 세션의 자체 검증 기록과 PD 확인이 둘 다 있을 때만 `qc_passed`로 올리고, 메모에 `QC 대상 아님 — 자체 검증 + PD 확인`과 근거를 적는다. 둘 중 하나라도 없으면 `deployed`로 둔다.
- **배포 없는 작업 (PD 지시 2026-12-09)** — 배포 없는 로컬·문서 작업도 `deployed`를 경유하고(전이 규칙상 `planned`→`qc_passed` 직행 불가, 409), 메모에 `배포 없음`을 적는다. sha·revision·deployedAt은 비워 둔다.
- buildId는 CLI·API가 받지 않는다 — `deployed` 전이의 `--note "build <id>"`에 남긴다.
- **한글 경로에서는 조용히 아무 일도 안 한다** — 직접 실행 판정(`import.meta.url === file://argv[1]`)이 퍼센트 인코딩 때문에 어긋나 출력 없이 exit 0. 결과 줄(`등록:`·`갱신:`·`# … N건`)이 안 보이면 ASCII 경로 worktree(node_modules 심볼릭 링크)에서 실행한다.
- 예정 내용·이슈 메모는 Firestore에만 둔다 — 레포·로그 파일·커밋에 옮겨 적지 않는다.

**운영 체계** (`ci/opmodel.mjs`, 어드민 「운영 체계」) — 갱신은 `OPMODEL_BY=www-76 node ci/opmodel.mjs put <file.html> [--note "…"]`. 이전 판은 자동으로 history에 보관(`history`로 확인), 현재 판은 `get`. script 태그가 든 HTML과 크기 초과는 거부된다. 원본 HTML은 레포에 커밋하지 않는다. 역할이 바뀌면 PD가 개정하고 운영이 반영한다.

**담당별 토큰 사용량** (`ci/token-usage.mjs`, 어드민 대시보드) — Service Operator가 하루 한 번, 세션 기록이 있는 Mac에서 손으로 실행한다.
```bash
node ci/token-usage.mjs collect   # 집계해 결과 파일만 만든다. 날짜별 합계가 나온다
node ci/token-usage.mjs push      # 합계를 확인한 뒤 올린다
```
- 설정 파일과 결과 파일은 `~/PriSincera-ops/token_usage/`(폴더 700, 파일 600)에 있다. **폴더 이름에 계정 이름이 들어 있으니 설정 내용을 레포·작업 일지·메시지에 옮기지 않는다.** 설정 모양은 `{ "folders": ["폴더 이름", …] }`이다.
- `저장된 값보다 줄어 올리지 않은 날짜`가 나오면 그 날짜의 세션 기록이 지워졌을 수 있다. 저장된 값은 그대로다. Product Director에게 알린다.
- `요금표에 없는 모델`이 나오면 아무것도 만들지 않고 멈춘다. 모델 이름과 건수를 개발에 알리면 공식 요금을 확인해 표에 더한다.
- `심볼릭 링크가 있어 멈췄습니다`가 나오면 링크를 풀어 읽지 말고 개발에 알린다.
- 계산 오류로 값을 줄여야 할 때만 `push --replace <날짜> --reason "<이유>"`를 쓴다. **Product Director의 지시가 있어야 한다.** 옛 값은 결과 폴더에 보관된다. 실행한 날짜와 이유를 작업 일지에 남긴다.
- 36시간 넘게 올리지 않으면 대시보드에 "갱신 안 됨"이 붙는다.

### 2-3. 세션 비우기 관리 (2026-12-22)

세션마다 대화 길이를 재서, 비우기 좋을 때와 급할 때 Mac 알림을 띄우고 대시보드 「세션 비우기」에 올린다(판정 규칙은 [admin_console_specification §10-5](admin_console_specification.md)). 이 Mac 의 사용자 LaunchAgent 두 개가 따로 돈다. sudo 는 쓰지 않는다.

| 일 | 언제 | 하는 것 | 네트워크 |
| :--- | :--- | :--- | :--- |
| `com.prisincera.session-reset.measure` | 매시 1·11·21·31·41·51분 | 세션 기록을 읽어 재고, 판정하고, 알림을 띄운다 | 없음 |
| `com.prisincera.session-reset.upload` | 매시 4·14·24·34·44·54분 | measure 가 남긴 값을 Firestore `session_reset/current` 하나에 덮어쓴다 | oauth2·firestore 두 곳만 |

**설치·끄기·켜기** (레포에서, Service Operator)
```bash
git fetch && node ci/session-reset-install.mjs plist <병합 sha 40자리>   # 설치할 plist 두 개를 출력만 한다
node ci/session-reset-install.mjs install <병합 sha 40자리>              # 고정 사본을 꺼내고 두 일을 켠다
node ci/session-reset-install.mjs off                                   # 끈다(파일은 그대로)
node ci/session-reset-install.mjs on                                    # 다시 켠다
node ci/session-reset-install.mjs status                                # 켜져 있는지, 어느 사본인지
```
- sha 는 origin/main 에 병합된 커밋만 받는다. 관문 B 판정을 받은 sha 만 설치한다. 다른 sha 로 바꾸는 것은 관문을 다시 거친다.
- 고정 사본은 `~/PriSincera-ops/session_reset/bin/<sha>/`(파일 444·폴더 555)이고, 꺼낸 파일의 sha256 은 `bin/<sha>.SHA256SUMS`에 있다. 실행은 이 사본과 `~/.local/node/bin/node`(plist 에는 홈을 펼친 절대 경로)로만 한다. 작업 폴더의 파일은 부르지 않는다.
- **끄는 시간**: 2026-12-22 19:45~그날 수동 QA 끝, 2026-12-26 13:40~30분 시험 끝. 앞에 `off`, 끝나면 `on`.
- 설치 조건: 관문 B 통과, 오너 승인 원문(10분마다 도는 프로그램 설치와 숫자 자동 올리기, 오너의 구글 로그인(ADC)을 사람 없이 쓰는 것을 아는 승인). 설치는 수동 QA 뒤에 한다(늦어도 22:30~23:00, 못 하면 12/23 08:30).
- 설치 뒤 확인(Service Operator): 실제 알림 한 번, 다음 실행에서 되풀이하지 않음, 보낸 앱 이름과 알림을 눌렀을 때 열리는 것을 보고 여기에 적는다. 알림은 `osascript`가 띄운다. macOS 는 보통 「스크립트 편집기」 이름으로 보이고, 누르면 스크립트 편집기가 열릴 수 있다(2026-12-22 개발 시점에는 화면으로 확인하지 못함).

**시험 모드** (QC)
```bash
node ci/session-reset.mjs measure --dry-run                                    # 실제 기록으로. 알림·파일 쓰기·올리기 없음, 띄울 글만 출력
node ci/session-reset.mjs measure --dry-run --home <가짜 홈> --state <빈 폴더> --now 2026-12-22T05:00:00.000Z
```
- `--home`·`--state`·`--now`는 `--dry-run`과 함께일 때만 받는다. `--state`를 주면 보냄 기록을 그 폴더에만 쓴다. 같은 명령을 두 번 돌리면 두 번째는 알리지 않는다.

**남는 파일** — `~/PriSincera-ops/session_reset/`(폴더 700, 파일 600, Mac 에만 있고 올리지 않는다)
- `status.json`: 역할 이름·길이·상태·시각 넷·자동 요약 횟수. 올리는 값과 같다.
- `sent.json`: 보낸 알림. 키는 `역할|대화 시작 시각`이고 세션 id 는 없다. 7일 지난 것은 지운다. 깨졌으면 `sent.broken-<시각>.json`으로 옮겨 두고(7일 뒤 지움) 그때 대상을 "보냄"으로 적어 다시 시작한다. 그 실행에서는 알리지 않는다.
- `upload_state.json`: 마지막 올리기 결과. 이유는 다섯 단어 중 하나(`auth`, `network`, `server`, `invalid`, `other`)와 시각뿐이다.
- `measure.log`, `upload.log`: 건수·시각·이유 한 단어만. 1MB 를 넘으면 비운다.

**대시보드에 "갱신 안 됨"이 뜰 때** — `upload.log`의 마지막 줄을 본다.
- `올리기 실패: auth`: 구글 로그인이 만료됐다. 오너께 `gcloud auth application-default login` 재로그인을 요청한다. 24시간 넘게 이어지면 Mac 알림 "숫자 올리기 멈춤(재로그인 필요)"이 한 번 뜬다. 측정과 알림은 그대로 돈다.
- `network`·`server`: 잠시 뒤 저절로 회복된다. 계속되면 개발에 알린다.
- `invalid`: measure 가 값을 남기지 못했다. `measure.log`를 본다.
- 로그가 아예 멈췄으면 Mac 이 잠자거나 꺼져 있었던 것이다. `status`로 켜져 있는지 본다.

**보안 확인 기록** — `session_reset` 컬렉션은 브라우저에서 읽고 쓸 수 없다. `firestore.rules`의 기본 거부(`match /{document=**} { allow read, write: if false; }`, 2026-04-29부터)에 걸리고, 전용 거부 줄도 더했다. 규칙 파일은 라이브에 따로 배포되지 않으므로(SEC-1214-23) 2026-12-22 에 라이브에서 익명 읽기를 시험했다: `GET …/documents/session_reset/current` → 403(문서가 없을 때 허용이면 404).

### 2-4. 머지 게이트 읽기 토큰 교체 (2026-12-23)

Cloud Build Step -1(머지 게이트)은 저장소를 clone 할 때 Secret Manager `merge-gate-github-read` 의 최신 버전을 읽기 전용 토큰으로 쓴다([security_spec §3-10](security_spec.md)). 토큰 만료(90일) 2주 전, 또는 노출이 의심되면 바로 교체한다.

1. **오너** — GitHub 에서 fine-grained 토큰을 새로 발급한다: 저장소 PriSincera 하나, Contents Read-only 하나, 만료 90일. 값은 대화창·메모·파일에 적지 않는다.
2. **오너** — Cloud 콘솔 Secret Manager 에서 `merge-gate-github-read` 에 **새 버전**으로 붙여 넣는다(빌드는 `versions/latest` 를 읽는다).
3. **Service Operator** — 다음 main 빌드의 Step -1 이 통과하는지 로그 첫 줄(`[merge-gate] 통과 …`)로 확인한다. 값은 읽지 않는다(`versions access` 금지).
4. **Service Operator** — 확인 뒤 옛 버전을 disable 한다(`gcloud secrets versions disable <번호> --secret=merge-gate-github-read`). 오너는 GitHub 에서 옛 토큰을 지운다.
5. 권한은 그 비밀 하나에만 둔다 — `gcloud secrets get-iam-policy merge-gate-github-read` 로 확인하고, 프로젝트 단위 secretAccessor 는 주지 않는다.

- 막혔을 때: 비밀이 없거나 권한이 없으면 빌드 전체가 스텝 시작 전에 실패한다. 값이 비면 Step -1 이 `token_missing`, 틀리면 `git_failed` 로 막힌다. 모두 fail-closed 이므로 배포가 멈춘다 — 새 버전을 넣고 빌드를 다시 돌린다.
- 음성 시험(첫 적용 때 한 번, 비공개 전환 전 필수): 일부러 틀린 값을 새 버전으로 잠깐 넣고 빌드 한 번 → `git_failed` 로 막히는지 본 뒤, 바른 값의 새 버전을 넣고 틀린 버전은 disable.

## 3. 시나리오별 대응

### 당일 데일리 피드가 안 보임 (`daily/${date}.json` 부재)
1. 확인: `https://www.prisincera.com/api/daily/<YYYY-MM-DD>` → 404/빈 응답?
2. 원인: 새벽 `collector`→`composer` 체인 실패. 잡 로그 확인(§2c).
3. 복구: **순서대로** 재실행
   ```bash
   gcloud run jobs execute prisignal-collector --region asia-northeast3   # 수집 먼저
   gcloud run jobs execute prisignal-composer  --region asia-northeast3   # 그다음 가공/배포
   ```
4. 이미 그날 이메일이 나갔다면 `FORCE_DISPATCH` 없이 실행(중복 발송 방지).

### 테크 트랙(주니어/시니어) 피드 누락
- `daily/junior_${date}.json` / `senior_${date}.json` 부재 → `tech-composer` 단독 재실행(§2a).
- Admin **콘텐츠 관리 > 테크 트랙 "지금 생성"**으로도 트리거 가능(아래 §3 Admin 항목).
- **한쪽 트랙만 있는 경우**(junior 200 / senior 404 등)는 정상 동작입니다. `tech-composer`는 트랙별로 독립 실패 처리하여 **성공한 트랙은 먼저 배포**하고, 부분 성공 시 실행을 `Failed`로 표면화합니다(가시성 목적). 재실행하면 두 트랙 모두 새로 생성됩니다.
- `gcloud run jobs execute`에 `--args`를 넘길 때 **스크립트 경로까지 함께** 지정해야 합니다(`--args`는 기본 인자를 통째로 대체). PowerShell에서는 따옴표 없는 쉼표 인자가 배열로 파싱되어 공백으로 합쳐지므로(`MODULE_NOT_FOUND`), 날짜 지정은 `--args` 대신 **§2-1 `TARGET_DATE` env 방식**을 쓰세요.

### Gemini 503 — 모델 과부하 (`high demand` / `Service Unavailable`)
- **429(할당량)와 다릅니다.** 429는 우리 쪽 사용량 문제, 503은 **구글 측 모델 용량 부족**이라 키를 바꿔도 소용없고 시간이 지나야 회복됩니다.
- 증상: 잡 로그에 `[503 Service Unavailable] This model is currently experiencing high demand.` 반복 후 `Container called exit(1)`.
- **재시도 정책**: `callGemini`는 짧은 지수 백오프(2^n초, 총 ~32초)로 모델 후보군을 순환합니다. 이 창은 수 분짜리 과부하 스파이크를 못 넘기므로, 호출부가 `opts.overloadMaxMs`(총 소요 시간 상한)를 주면 **전 모델 503일 때 30초→60초→120초→180초→300초 장기 대기 후 사이클을 재시도**합니다.
  - `tech-composer`는 트랙당 `overloadMaxMs = 700초`. 2트랙 최악 1400초 < 잡 타임아웃 1800초.
  - 기본값은 0(장기 재시도 없음)이라 다른 잡의 기존 동작은 변하지 않습니다. 필요 시 호출부에서 개별 opt-in.
- 대처: 위 정책으로도 실패하면 **30분~수 시간 뒤 수동 재실행**(§2a). 할당량 소진이 아니므로 재실행 자체는 안전합니다.
- 판별 팁: 같은 날 다른 잡(`composer` 스코어링 등)이 성공했다면 429가 아니라 503일 가능성이 높습니다.

### Gemini 할당량 소진 (429 / 생성 일부 누락)
- 무료 티어 = **모델당 20 requests/day**. 하루에 여러 잡(composer·study·tech·pacenote)이 호출하므로 재실행을 반복하면 소진됩니다.
- 증상: 잡 로그에 `429`/`RESOURCE_EXHAUSTED`, 카드 일부만 생성. 코드는 재시도 후 **중단**(전체 실패 아님) — [api_usage_analysis](api_usage_analysis.md).
- 대처: **익일 자정(PT) 자동 리셋**을 기다리거나, 급하면 `GEMINI_ADMIN_API_KEY` 시크릿에 **새 키 버전 추가** 후 잡 재배포([environment_reference](environment_reference.md) §4).
- 과금 안내가 떠도 무료 키면 실제 청구 없음(분석은 [api_usage_analysis](api_usage_analysis.md)).

### 이메일이 발송되지 않음
- `composer` 로그에서 SMTP 오류 확인 → `SMTP_*` 시크릿 점검([environment_reference](environment_reference.md) §2).
- 발송 락(Firestore)으로 인해 "이미 발송됨" 처리됐는데 실제 미발송이면, 원인 해결 후 `FORCE_DISPATCH=true`로 1회 재실행(중복 발송 위험 — 락 상태 먼저 확인).
- 로그에 `메일 렌더 실패(v2·v1)`가 있고 Q1에 `mail_render_abort`가 떴으면 락 없이 중단된 것이다 — §3-1 참조.

### 데일리 메일에 결정 다시 묻기 상자가 안 보임 (2026-12-17~)
- 잡 로그의 공개 열림 줄(열림/닫힘과 사유)부터 본다. 닫힘이면 웹 `GET /api/diary/status`가 `{"decisions":false}`이거나 응답을 못 받은 것이다 — 웹 env `DIARY_DECISIONS_ENABLED`·`DIARY_DECISIONS_START`([environment_reference](environment_reference.md) §1) 확인.
- 열림인데 상자가 없으면 정상일 수 있다: 오늘이 다시 볼 날인 기다리는 결정이 없거나, 본인이 "메일로 다시 묻지 않기"를 켰거나, 위기 기록뿐이거나, 같은 날 이미 실린 결정(`mailedOn`)이다. 잡 로그에는 건수만 남고 원문·주소는 없다. 결정 원문을 확인하려고 운영 데이터를 열지 않는다.
- 상자 장애가 메일 발송을 막지는 않는다(수집 오류는 빈 결과로 넘어간다).

### Admin "지금 생성"이 "실행 중…"에서 멈춤
- Admin은 Job을 트리거하고 폴링합니다. **하이브리드 생성은 수십 초~수 분** 걸릴 수 있어 폴링이 먼저 끝난 것처럼 보일 수 있음.
- 실제 상태는 `gcloud run jobs executions list --job tech-composer ...`로 확인. `Succeeded`면 정상 — 화면 새로고침.
- `Failed`면 해당 실행 로그에서 원인(대개 Gemini 429·503 또는 RSS 타임아웃) 확인. 503 장기 재시도가 걸리면 **트랙당 최대 ~12분**까지 늘어날 수 있으므로, 폴링이 끝나도 실행 중일 수 있습니다.

### ~~주간 monitor 경보~~ — 폐지 (2026-11-30)
`prisignal-monitor` 는 은퇴했다. **시크릿이 2026-04-21 생성 이래 깨져 있어 7개월간 100% 실패**했고(G2 `job_runs` 실측), 그동안 아무도 아쉬워하지 않았다 — 경보가 한 번도 울린 적이 없으므로 이 절차는 존재한 적이 없는 절차였다.

발송·파이프라인 이상은 이제 **어드민 대시보드 Q1**(잡 6종 × 14일 상태 격자)이 보여준다. 그쪽이 monitor 가 보던 것보다 넓다.

### 관리자 계정 생성/수정 실패 — "insufficient permission" (Firebase Auth IAM)
- **증상**: Admin > 관리자 추가 시 `Credential implementation provided to initializeApp() ... has insufficient permission to access the requested resource`.
- **원인**: `prisincera-web` Cloud Run 서비스 계정에 **Firebase Auth 관리 권한(`roles/firebaseauth.admin`)** 누락. 로그인(`verifyIdToken`, 공개키 검증)은 되지만 `createUser`/`updateUser`/`deleteUser`(Identity Toolkit Admin API)가 거부됨.
- **해결 (1회, 재배포 불필요·1~2분 반영)**:
  ```bash
  gcloud config set project prisincera
  SA=$(gcloud run services describe prisincera-web --region asia-northeast3 \
       --format='value(spec.template.spec.serviceAccountName)')
  # SA가 빈 값이면 기본 Compute SA: <PROJECT_NUMBER>-compute@developer.gserviceaccount.com
  gcloud projects add-iam-policy-binding prisincera \
    --member="serviceAccount:${SA:-<PROJECT_NUMBER>-compute@developer.gserviceaccount.com}" \
    --role="roles/firebaseauth.admin"
  ```
- 코드는 이 오류를 감지해 명확한 안내로 치환한다(`admin-api.mjs` `authPermissionHint`). 인프라 설정 근거는 [development_guide](development_guide.md) §7-7.

## 3-1. ReLearn 개편 플래그·롤백 (2026-12-05)

### 플래그

| 플래그 | 종류 | 현재 | 켜기 / 되돌리기 |
| :--- | :--- | :--- | :--- |
| `CURATION_V2` | `prisignal-composer` 잡 env (`'true'`일 때만 켜짐, `ScoringService.isCurationV2`) | **꺼짐**(미설정) | 켜기: `gcloud run jobs update prisignal-composer --region asia-northeast3 --update-env-vars CURATION_V2=true` · 끄기: `... --remove-env-vars CURATION_V2`. 다음 실행부터 적용되고 과거 발행분은 재채점하지 않는다. `cloudbuild.yaml`의 잡 갱신은 이미지·인자만 바꾸므로 배포해도 이 env는 유지된다 |
| `MAIL_V2_ENABLED` | **코드 상수**(`pipeline/src/lib/daily-email.mjs`, env 아님) | **true** (커밋 `355b45c`) | 되돌리기: 이 줄을 `false`로 바꾸는 한 줄 커밋 → main 푸시 → Cloud Build가 파이프라인 이미지를 갱신(빌드가 실제로 발화했는지 확인). `false`면 구독자 메일은 v1 템플릿 + 기존 제목 형식으로 나간다. 어드민 테스트 발송은 이 값과 무관하게 항상 v2 |

### 저하(degraded) 사유 코드

어드민 대시보드 Q1(`job_runs.degraded[].what`)에 뜬다. 잡 자체는 성공으로 끝난다.

| 코드 | 뜻 | 대응 |
| :--- | :--- | :--- |
| `curation_v2_gate_empty` | `CURATION_V2` 켜진 날 R 관문(R ≤ 2 탈락) 통과가 0개 → 그날만 v1 규칙으로 선정 | 그날 메일은 정상 발송됨. 반복되면 R 채점(스코어링 실패로 전부 기본값이 아닌지) 확인, 필요하면 `CURATION_V2` 끄기 |
| `mail_v2_render_fallback` | 메일 v2 렌더 실패(예외·빈 값) → v1 템플릿으로 발송 | 발송은 됨(제목은 이모지 없는 폴백 형식). composer 로그의 `[daily-email]` 오류로 원인 수정. 반복되면 `MAIL_V2_ENABLED=false` 커밋 |
| `mail_render_abort` | v2·v1 모두 렌더 실패 → **그날 발송 중단** | 중단은 Pending 락 생성 전에 일어나 락이 남지 않는다. 원인 수정·배포 후 `prisignal-composer`를 다시 실행하면 발송된다(KST 07:50 이전이면 `isTooEarly`로 막힘). `FORCE_DISPATCH`는 필요 없다 |

### 코드 되돌리기

| 대상 | 명령 |
| :--- | :--- |
| 4단계 — 오늘의 앱 재설계(앱 헤더·Today's Picks·TodayLoop·Deep Dive) | `git revert -m 1 031b234` |
| 5단계 — 용어·채널 영어화·보라 제거·모바일 교정 | `git revert -m 1 c2dddae` |

5단계는 4단계가 만든 파일(`ReLearnApp.css` 등)을 고쳤으므로, 4단계를 되돌릴 때는 5단계를 먼저 되돌린다. 2단계(큐레이션)·6단계(메일)는 위 플래그로 끈다.

### 배포 금지 시간대 (KST)

- **06:00–08:30**: collect 06:00 → tech 06:45 → study 07:30 → compose 08:00(메일 발송)이 이어진다. 배포가 잡 이미지를 바꾸면 체인 중간에 버전이 섞인다.
- **23:30–00:30**: `pacenote-composer`(추천 풀 갱신·파기 dry-run)가 00:00(UTC 15:00)에 실행된다.

### 글 배포 가능 시간 (KST)

- **월요일 08:30 이후** Planner's View·Builder's Log 글 배포 가능(주간 발행: 월 07:00 PD 보고 → 오너 승인 → 08:30 이후 배포).
- 글만 바꿔도 main 푸시는 `cloudbuild.yaml` 전체를 돌린다 — 웹(`prisincera-web`)과 함께 **잡 6개(파이프라인 5 + `waymark-nudge`) 이미지가 교체**된다. 배포 뒤 마지막에 끝난 빌드 기준으로 잡 이미지 태그가 모두 그 커밋인지 확인한다.
- 문서·글 수정은 따로 푸시하지 말고 묶어서 한 번에 배포한다(배포 시점은 PD가 정한다).

### 로컬 서버·프로세스 (세션 공통, 2026-12-08)

- 로컬 프로세스 종료는 **자기가 띄운 PID 또는 자기 포트**로만 한다: `kill <PID>` 또는 `lsof -ti tcp:<내 포트> | xargs kill`.
- **패턴 kill 금지** — `pkill -f "node server.mjs"`, `killall node` 등은 같은 기계에서 도는 다른 세션의 서버까지 죽인다.
- 포트 대역: QC 47xx · 운영 49xx · 개발 55xx. 대역 밖 포트를 쓰거나 남의 대역 프로세스를 건드리지 않는다.

### 개인정보 파기 단계 — dry-run 가동, 실제 파기는 예정

`pacenote-composer` 잡이 추천 풀 갱신의 성패와 무관하게 마지막에 파기 단계를 돈다([purge.mjs](../../pipeline/src/lib/purge.mjs) `composeThenPurge`·`runPurge`, 2026-12-05 배포). 대상: 해지 후 30일 지난 구독자 문서 삭제, 90일 지난 `email_logs`의 수신 주소(`results[].to`와 `error` 안의 주소) 제거, 90일 지난 `failed_emails` 삭제. 1회 쓰기 상한 500건, 시각 없는 문서는 건너뜀, 로그에는 건수만.
- 확인: 잡 로그의 `[purge][DRY-RUN] 대상 — 해지 구독자 N · 발송 이력 주소 N · 실패 기록 N` 줄. 실패하면 job_runs `degraded`에 `purge_failed`.
- **실제 파기 켜짐 (2026-12-08 21:23 KST, 잡 generation 367)**: `gcloud run jobs update pacenote-composer --region asia-northeast3 --update-env-vars PURGE_DRY_RUN=false`. 첫 실제 파기는 같은 날 21:10 1회 실행(`--args=src/purge-run.mjs --update-env-vars=PURGE_DRY_RUN=false`, `pacenote-composer-2g629`, 발송 이력 주소 129건). 매일 00:00 실행 로그는 `[purge] 대상 — …`·`[purge] 완료 — N건 처리`(`[DRY-RUN]` 표시 없음) — 아침 점검에서 건수를 본다.
- **되돌리기(즉시 dry-run 복귀)**: `gcloud run jobs update pacenote-composer --region asia-northeast3 --remove-env-vars PURGE_DRY_RUN`. 잡 env는 cloudbuild의 `jobs update --image`로 바뀌지 않는다(env 플래그를 넘기지 않음).
- **1회만 따로 돌릴 때**: `gcloud run jobs execute pacenote-composer --region asia-northeast3 --args=src/purge-run.mjs [--update-env-vars=PURGE_DRY_RUN=false] --wait` — execute 오버라이드는 그 실행에만 쓰이고 잡 spec을 바꾸지 않는다. execute에는 `--command` 오버라이드가 없다(`--args`·`--update-env-vars`·`--tasks`·`--task-timeout`만). 보존 기간 근거는 [privacy_data_lifecycle §6](privacy_data_lifecycle.md). `daily_signal_candidates`는 파기 잡이 아니라 Firestore TTL(`expireAt`)로 지운다 — TTL 정책 활성화는 [task_backlog 6-6](task_backlog.md)(미완료).

## 4. 데이터 보호 주의사항
- **Firestore 자동 백업이 구성돼 있지 않다면** 중요 컬렉션(`pacenotes`, `subscribers`)은 주기적 수동 export 권장:
  ```bash
  gcloud firestore export gs://prisincera-prisignal-data/backups/$(date +%F)
  ```
- GCS `daily/*.json`은 멱등 재생성 가능(원본 RSS+AI) — 단, 과거 날짜 RSS는 사라질 수 있어 완전 동일 복원은 보장되지 않음.
- 파괴적 작업(컬렉션 삭제, 버킷 prefix 삭제) 전 반드시 export.

## 4-b. 비용 통제 · 결제 안전장치 (2026-08-02)

> 저트래픽 대비 과도한 비용(상시 인스턴스)과 "결제 폭탄" 리스크를 3단으로 방어한다.

### 1차 — 상시 비용 제거
- `prisincera-web` **min-instances = 0** (유휴 시 scale-to-zero). 이전 `min=1`의 24시간 상시 과금이 비용 주범이었다. 저트래픽에선 무료 티어 내 **≈₩0**, 대가는 첫 요청 시 1~3초 콜드스타트.
  - 조정: `gcloud run services update prisincera-web --region asia-northeast3 --min-instances=N`
  - **`cloudbuild.yaml`도 `--min-instances 0`으로 정합**(2026-08-02) — 이게 없으면 다음 CI 배포가 min=1로 되돌린다.

### 2차 — 예산 경보
- 예산 **`prisincera-guardrail` ₩10,000**, 임계 **50/90/100%**(₩5,000·₩9,000·₩10,000) → **도메인 결제관리자** 이메일(외부 도메인 수신자는 조직 정책상 제외).
- 상한 조정: `gcloud billing budgets update <BUDGET_ID> --billing-account=012289-11137B-EC71FD --budget-amount=NKRW`

### 3차 — 무인 킬스위치 (예산 100% 도달 시 billing 자동 해제)
- **체인**: 예산 → Pub/Sub `billing-alerts` → Cloud Function **`billing-killswitch`**(SA `killswitch-sa`, 역할 `billing.projectManager`) → 프로젝트 billing 해제.
- `costAmount > budgetAmount`(100% 초과)일 때만 해제. 50/90% 임계는 무동작(경보만).
- **차단 시 서비스 다운**(비용 대신 다운타임을 택하는 상한). 정상 운영이 임계 근처에 가면 **예산액을 올릴 것**.
- 로그: `gcloud functions logs read billing-killswitch --region asia-northeast3` (또는 Cloud Logging `resource.labels.service_name="billing-killswitch"`).
- **안전 테스트(차단 없이 체인 확인)**: `gcloud pubsub topics publish billing-alerts --message='{"budgetDisplayName":"prisincera-guardrail","costAmount":1,"budgetAmount":10000,"currencyCode":"KRW"}'` → 로그에 `예산 이내 — 조치 없음`, billing 유지.

### 조직 정책 주의 (향후 인프라 작업 시 반드시 인지)
프로젝트는 조직 `prisincera.com`(customer `C013pho0g`) 소속이며 아래 **의도적 보안 정책**이 걸려 있다:
- **`iam.allowedPolicyMemberDomains`**(도메인 제한 공유) — Google 관리 SA·외부 아이덴티티에 IAM 부여 차단. 예산→Pub/Sub 연결도 이 벽에 막혀, **프로젝트 레벨 예외**(도메인 제한 일시 해제)를 걸어 연결 후 원복하는 방식으로 통과시켰다(기존 바인딩은 원복 후에도 생존).
- **`iam.disableServiceAccountKeyCreation`** — SA 키 발급 차단. GitHub Actions 등 외부 인증(키/WIF)이 막히는 원인 → **파이프라인 잡의 GH Actions 이관은 이 정책들로 보류**([migration/cloudflare_supabase_migration_plan](../migration/cloudflare_supabase_migration_plan.md) 참조).
- 완화가 필요하면 **조직관리자 권한으로 프로젝트 레벨 override → 작업 완료 즉시 원복**. 임시로 부여한 `orgpolicy.policyAdmin`도 회수할 것.

## 5. 웹 서비스 장애 / 롤백
- 사이트 다운·502·DNS·SSL·잘못된 배포 롤백 → [development_guide](development_guide.md) §13(긴급 상황 대응) · [infrastructure_2026-09](infrastructure_2026-09.md)(호스팅/DNS/SSL 현황) 참조.
- **비용 급증·결제 폭탄 우려** → §4-b(킬스위치·예산). 수동 즉시 차단: `gcloud billing projects unlink prisincera`(서비스 중단됨, 데이터는 유예기간 보존).

## 6. 빠른 링크
- [Cloud Run 잡 콘솔](https://console.cloud.google.com/run/jobs?project=prisincera)
- [Cloud Scheduler 콘솔](https://console.cloud.google.com/cloudscheduler?project=prisincera)
- [Cloud Logging](https://console.cloud.google.com/logs?project=prisincera)
- [Secret Manager](https://console.cloud.google.com/security/secret-manager?project=prisincera)
- [예산·알림 (Billing Budgets)](https://console.cloud.google.com/billing/012289-11137B-EC71FD/budgets)
- [Cloud Functions — billing-killswitch](https://console.cloud.google.com/functions/list?project=prisincera)
