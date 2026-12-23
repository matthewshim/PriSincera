---
status: active
domain: ReLearn
last_updated: 2026-12-23
version: v3.9
target_files:
  - src/App.jsx
  - src/pages/ReLearnLanding.jsx
  - src/pages/ReLearnLanding.css
  - src/pages/DailyView.jsx
  - src/pages/ReLearn.css
  - src/data/diaryBrand.mjs
  - src/components/relearn/DiaryAccount.jsx
  - src/components/relearn/DiaryHead.jsx
  - src/components/relearn/WeekRow.jsx
  - src/components/relearn/DiaryPanels.jsx
  - src/components/relearn/DiarySample.jsx
  - src/components/relearn/TodayLoop.jsx
  - src/components/relearn/OrbitSection.jsx
  - src/components/relearn/ReflectionSection.jsx
  - src/components/relearn/AddButton.jsx
  - src/components/relearn/CheckMark.jsx
  - src/components/relearn/ReLearnDiary.css
  - src/components/relearn/ReLearnApp.css
  - src/components/relearn/picks.js
  - src/components/relearn/prefs.js
  - src/components/relearn/diary.js
  - src/components/relearn/diaryExport.js
  - src/components/relearn/diaryExportMd.mjs
  - src/components/relearn/DiaryDecisions.jsx
  - diary-decisions-api.mjs
  - pipeline/src/lib/diary-revisit.mjs
  - src/components/relearn/funnel.js
  - src/components/relearn/DiaryBook.jsx
  - src/components/relearn/DiarySubnav.jsx
  - src/components/relearn/pageFlip.mjs
  - pipeline/src/lib/diaryPath.mjs
  - src/components/layout/Header.jsx
---

# ReLearn UI 구현 명세서 (UI Specification)

> Thinker's Diary(주소·코드 이름은 ReLearn) 화면의 **출하 기준(as-shipped)** 명세. 다이어리 4판 1단계(B-1, WL:XnnsfVhm5demZxzhlzXM, main 병합 bc26979) 코드 기준으로 다시 썼다. 인계 정본은 디자이너 `handoff_v4b.md`(+ addendum, addendum_b, addendum_d), 계획은 다이어리 4판 계획서 v1.3(운영 폴더). 기획·로드맵은 [product_strategy](product_strategy.md), 백엔드 루프는 [growth_loop_plan](../pacenote/growth_loop_plan.md), 색은 [design_system §9-18](../core/design_system.md) 참조.

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v1.0 | 2026-07-15 | Phase B~D 출하분 화면 명세 최초 작성 (3-stage·뷰 전환·레일 2뎁스·4채널·퍼널) | ReLearn UI |
| v1.1 | 2026-07-22 | §8 아카이브 상세 UI 재편 명세 신설 — 훑어보기 기본·브리핑 히어로·스티키 채널 내비·시그널 이원화 | ReLearnDaily |
| v1.2 | 2026-07-22 | §8 헤더 히어로 정합 — §9-1 표준 히어로(·`.rl-hero` 재사용) 적용, 이전/다음 pill → 주간 달력 스트립(`DailyWeekStrip`) 교체, 서브카피 갱신 | ReLearnDaily, DailyWeekStrip |
| v1.3 | 2026-07-22 | §8 헤더 뒤로가기 `← ReLearn` → 위치 경로 브레드크럼 `ReLearn › 아카이브` — 리런 내 상주 화면에서의 동어반복 해소(오너 QA 환류) | ReLearnDaily |
| v1.4 | 2026-07-27 | **일자축 통일 Phase 2** — ReLearn.jsx+ReLearnDaily.jsx → 단일 `DailyView.jsx` 수렴(오늘/과거 동일 골격), 시간 네비(DailyWeekStrip) 오늘 뷰 상시화, `기록` 탭 → `TimeOverview`(날짜 칩 인덱스+주 단위 기록), 오늘 날짜 아카이브 URL → `/relearn` 수렴 | DailyView, TimeOverview |
| v1.6 | 2026-08-02 | **본문 실물 정합** — §1 화면구조·§2·§5·§6·§8을 교재/일기장 구조로 전면 정정(구 3-stage·오늘\|기록 탭·스테이지 레일·훑어보기/정독 서술 제거). Revision만 갱신돼 있던 본문 스테일 해소 | ReLearn UI |
| v1.5 | 2026-07-27 | **교재/일기장 분리 재편(오너 환류)** — 본문=배움 콘텐츠 통일 렌더, 실행·복기=DiaryDock(본문 2분할 우측 컬럼 span 8/4·모바일 하단 도크), `오늘\|기록` 탭·TimeOverview·3-stage 스택 폐지, Learn/Run/ReflectStage·RecordsView 소거 | DailyView, DiaryDock |
| **v2.0** | 2026-12-05 | **UX 개편 2~6단계 반영 — 본문 전면 재작성.** 라우트 분리(`/relearn` 소개 랜딩 `ReLearnLanding` · `/relearn/today` 앱 `DailyView`, noindex), 앱 헤더(`AppHeader`)·Today's Picks(`TodayPicks`)·Deep Dive 채널 탭·Today's Run 패널(`TodayLoop`), 딥링크 `?add=`·`?level=senior`·`#deep`, E1 용어(Add to Run · Today's Run · Run → ReLearn → Run Log, 채널 이름 영어), 색 §9-18. **폐지**: DiaryDock(→ TodayLoop), LoopReport(삭제), 교재 책갈피 탭·'일기장 궤도에 추가' 브리지, 루프 닫힘 푸터, '궤도·일기장' 화면 용어. target_files를 현존 파일로 교체 | ReLearn UI 전반 |
| **v3.0** | 2026-12-16 | **다이어리 4판 1단계(B-1) 반영 — 본문 전면 재작성** (WL:XnnsfVhm5demZxzhlzXM). 이름 Thinker's Diary(`DIARY_NAME`), 펼친 책 한 장(읽는 면 날짜 머리·인덱스 탭 4개·겹친 패널 / 쓰는 면 요일 행·할 일·오늘 기록), 계정 메뉴 줄 순서·내보내기 이동, 쓰는 면 찾기 칸, <1024 하단 바·시트, 소개 견본 `DiarySample`, 색 §9-18 v7.31(완료 체크 cyan 획). **폐지**: Today's Picks·Deep Dive·Today's Run 패널·Run Log·앱 헤더 날짜 칩/달력/이번 달 배지·추천 모달·`#deep` 스크롤, E1 레이블(Add to Run 등). target_files를 현존 파일로 교체 | ReLearn UI 전반 |
| **v3.1** | 2026-12-16 | **오너 수정 5건 반영** (WL:eNNSkssuZsahc4vG6As9). 표지 폭 `min(1200px, 100vw−64px)`(GNB와 같은 좌우 32)·요약/배울 점 전 폭 2줄, 앱 머리 줄 삭제(화면 읽기용 h1 유지), 설정 단추를 탭 열 아래(<1024는 날짜 줄 끝)로 옮김(`AppHeader`→`DiaryAccount`), 날짜 머리·요일 행 아래 1px 구분선(위아래 16, 첫 탭 윗변 정렬, <1024 없음), 할 일 제목 "{탭 이름}: {내용}"(익히기·읽기·써보기·말하기) · 말하기 "×3"은 탭 안내 줄로. 이미 저장된 할 일은 옮기지 않음 | ReLearn 다이어리 |
| **v3.2** | 2026-12-16 | **요일 줄 오너 수정 2건** (WL:rySy9NyRIMSN2FaZj4f0, 디자이너 구조안 v1). 요일 칸에 날짜 숫자(두 줄, 표시는 숫자에만 — "칸 전체 굵기"를 대신함), "오늘로"를 리본 자리 점선 꼬리표에서 요일 줄 끝 글자 단추로(<1024 날짜 줄), en 화면 글자 "Today"·낭독 이름 키 신설 | ReLearn 다이어리 |
| **v3.3** | 2026-12-17 | **다이어리 4판 B-3 반영** (WL:XnnsfVhm5demZxzhlzXM, 계획 v1.4). §2-7 신설: 다시 볼 날 '날짜 고르기'(내일~365일), 계정 메뉴 "메일로 다시 묻지 않기"(구독자만), 데일리 메일 다시 묻기 상자, `.md` 내보내기 '결정 모음'(위기 기록도 원문·표시 없음, PD 12/17), 공개 열림 상태 `/api/diary/status`·소개 견본 쪽지. §2 지난 날짜 비로그인은 C안(≥1024 두 면·제본·요일 칸 유지, 쓰기 칸만 뺌 — "읽는 면만"을 대신함). §4에 상태·내보내기 경로 | ReLearn 다이어리, 메일 |
| **v3.8** | 2026-12-23 | **문서 점검 반영(WL:OjHT84EFKNwbV4dwFO1S 가③)** — §1 라우트를 지금 주소로(`/thinkers-diary`·`/thinkers-diary/today`·`/thinkers-diary/daily/:date`, 정본 `pipeline/src/lib/diaryPath.mjs`), 옛 `/relearn`·`/daily`·`/pacenote` 301, 지난 날짜 noindex·사이트맵 제외(WL:K5KxHnCD1YJOVJORGXTN). target_files 에 DiaryBook·DiarySubnav·pageFlip·diaryPath 추가 | ReLearn 다이어리 |
| **v3.9** | 2026-12-23 | **하단 바 숨김·시트 초점 반영(WL:PAB1CLbrlCzvwUK2cznC, 문서 영향 후속)** — §6 <1024 행에 768 이하 하단 바 숨김 조건(Jw8P)과 히어로 단추 초점(PWJ2), §7에 시트 Esc·덮개 닫힘 뒤 초점 복귀(gBGj). 코드는 12c8b70·5c1c5f4 에서 이미 병합됨 | §6, §7 |
| **v3.7** | 2026-12-21 | **휴대폰 히어로 — 책이 글자 뒤 배경**(WL:vCC7eFgKJkJz8EDrgk0w, 오너 12/21). 소개·오늘·지난 날짜 세 화면의 768 이하 장면을 글자 뒤로 크게 펼친 책으로 바꿉니다(오른쪽 고정, 넓을수록 왼쪽 면이 더 보임). 높이 520과 제목·문구·단추 자리는 그대로이고, 단추 바탕에만 어둠 58%를 한 겹 깝니다. 값은 design_system §9-1 v7.39. | ReLearn 다이어리 히어로 |
| **v3.6** | 2026-12-18 | **히어로 4단계 — 소개 화면 맨 위 공통 히어로(look dy), 첫 장 = 머리말, 소개↔오늘 쪽 넘김 없앰(WL:BPWtl3Mv2tFh9fBl5lGV, 오너 12/18 「시안 좋다」, report_hero_stage4_v2 4·7장)**. 히어로(0–600, 390 은 0–520)에 책 이름 h1·문구 두 줄·로그인 CTA(동작·문구 그대로, 승인 항목 A3) — v3.5 의 속표지(연도·책 이름 h1·문구·CTA, 쪽 i)를 대신함. 장면은 "하루 한 줄이 쌓인다" 손글씨, 사이트 언어(ko·en·ja)별 한 벌, 오늘 줄만 도착 때 왼쪽→오른쪽으로 써진다(clip-path, --duration-slow 1회, 펜·빛점은 끝 상태). 책은 히어로 아래 664(390 584)부터, 소개 화면 머리 줄에는 책 이름 없이 메뉴만(`DiaryBook name={false}`). 첫 펼침면 = 머리말: 왼쪽 연도·문제 제기 한 문장(장 제목 h2 `#dyChPreface`, 쪽 i) \| 오른쪽 풀어 쓴 두 문단(ii). 탭 키 `cover` → `preface`. 화면이 직접 붙이던 `body.hero-ready`와 heroMarkup 시험 H1 예외는 되돌림(공통 히어로가 붙인다). 하위 메뉴 "소개 · 오늘"은 평범한 링크 — v3.5 의 소개↔오늘 쪽 넘김을 대신함(소개 화면만 히어로가 있어 두 화면의 책 위치가 다르다). 쪽 넘김은 주간 줄 날짜 바꿈에만 남는다. v3.5 의 `--dy-l-*` 보류는 이것으로 닫는다. 장 탭은 3개(머리말·견본·시작) — v3.5 의 4개(메일·시작 따로)를 대신함(QC-1218-04, 디자이너 판정 12/18 14:28): 메일(iii)·시작(iv)은 한 펼침면이라 "시작" 탭이 그 펼침면 머리(`#dyChMail`)로 가고 책 끝까지가 시작 장, 쪽 번호·순서는 그대로. 탭 누름은 줄임 설정에서 즉시(`instant`) | ReLearnLanding, DiaryBook, DiarySubnav, pageFlip, SectionHero |
| **v3.5** | 2026-12-18 | **책 안 v2 — 소개·오늘이 같은 책 한 권(WL:LoRs2aBcftha3qfIxDhY, 오너 12/17 승인, report_diary_inbook_v2 · 인터랙션 설계 v3 7장 · 디자이너 12/18 배치 ①~⑥ + 보탬 4건)**. `DiaryBook` = 책상·표지 판(머리 줄까지)·머리 줄(책 이름·오늘 문구 1행·하위 메뉴)·쪽(`.dy-page[data-pg]`). v3.4 의 메뉴 자리 "히어로 아래 칸"을 대신함 — 머리 줄 오른쪽 끝(1440 메뉴 y 101–145·오른쪽 끝 x 1288, 책 이름 x 216, 펼침면 149부터). 소개 화면은 공통 히어로를 쓰지 않는다. 장 = 속표지(연도·책 이름 h1·문구 두 줄·로그인 CTA, 쪽 i) \| 문제 공감(ii) → 견본(설명 3개 띠 + DiarySample 겉표지 없이, 쪽 번호 없음) → 메일(iii) \| 시작(iv), 펼침면 사이에만 넘긴 쪽 단면 띠 14. 왼쪽 장 탭(sticky, 지금 장 `aria-current`, 탭 누른 장은 사용자가 직접 스크롤할 때까지 고정 — 메일·시작 제목 높이가 같아서), 장 제목 scroll-margin = GNB 53 + xl + 머리 줄 64 + md(1440 제목 위끝 165), 390 은 머리 줄 아래 가로 탭 44·쪽 세로 쌓기. 쪽 넘김: 누름 → 위끝 instant → View Transition 안 교체 → 새 쪽만 0.3s·24px(소개→오늘 오른쪽에서, 오늘→소개 왼쪽에서, 주간 줄 날짜 바꿈은 읽는 칸·쓰는 칸만), reduced-motion·미지원 즉시, 초점은 누른 메뉴·날짜 칸. 맨 위 값은 `--dy-l-*` 변수로 보류(히어로 4단계 WL:BPWtl3Mv2tFh9fBl5lGV). 탭 이름은 머리말·견본·메일·시작 / Preface·Sample·Mail·Start / まえがき·見本·メール·はじめる(CM 권장, PD 12/18 확정 — 초안 "속표지/Title/扉"를 대신함: 4단계에서 이름이 공통 히어로로 올라가면 첫 장에는 "왜 이 다이어리인가" 글만 남는다), 견본 꼬리표 견본/Sample/見本("예시"를 대신함 — 같은 장 이름 하나로). 견본에는 인덱스 탭이 없다(장 탭은 책에 한 줄, 디자이너 12/18) | DiaryBook, ReLearnLanding, DailyView, DiarySubnav, WeekRow, pageFlip |
| **v3.4** | 2026-12-17 | **D1 1부 — 하위 메뉴 "소개 · 오늘"(WL:LoRs2aBcftha3qfIxDhY, 오너 "D1 권장안대로 진행해")**. 소개 화면 히어로 아래 칸, 서브카피 아래 위 간격 24에 `DiarySubnav`: 링크 두 개(소개 `/thinkers-diary` · 오늘 `/thinkers-diary/today`), 글자 15(`--dy-f2`), 누르는 높이 44, 현재 칸 T1+2px 밑줄·`aria-current="page"`, 나머지 T2, 가운뎃점 aria-hidden. 비로그인 로그인 CTA는 메뉴 아래(+68). 오늘 화면의 히어로·메뉴 자리는 히어로 아이덴티티 개편의 오너 결정 뒤에 붙인다. 주소는 `/thinkers-diary…`(WL:hBOB7D93kV4rYUY1Unv1) | ReLearnLanding, DiarySubnav |

---

## 1. 라우트와 진입

| 경로 | 컴포넌트 | 역할 | 색인 |
| :--- | :--- | :--- | :--- |
| `/thinkers-diary` | `ReLearnLanding` | 소개 화면 — 히어로, 공감, 다이어리 한 쪽 견본(`DiarySample`), 메일, 닫는 CTA | canonical 정본 주소, 사이트맵 0.9 |
| `/thinkers-diary/today` | `DailyView` | 오늘의 다이어리(앱) | **noindex**, 사이트맵 제외 |
| `/thinkers-diary/daily/:date` | `DailyView` | 지난 날짜 | **noindex**, 사이트맵 제외(WL:K5KxHnCD1YJOVJORGXTN — 매일 바뀌는 얇은 지면이라 색인에서 뺌) |

- 주소 정본은 `pipeline/src/lib/diaryPath.mjs`(`DIARY_BASE`·`DIARY_TODAY`·`diaryDaily()`)이고 코드 이름(컴포넌트·CSS `relearn`)은 그대로다. 2026-12-17 주소 이전(WL:hBOB7D93kV4rYUY1Unv1) 뒤 옛 `/relearn`·`/relearn/…`는 서버 301로 같은 하위 경로의 `/thinkers-diary/…`(쿼리 원문 유지), 옛 `/daily/:date`는 `/thinkers-diary/daily/:date`, `/daily`·`/pacenote`는 `/thinkers-diary`로 간다(server.mjs 다이어리 옛 주소 301 구간). 클라이언트의 `/signal/*`·`/study/*`는 `/thinkers-diary`로 보낸다(App.jsx `<Navigate replace>`).
- 오늘 날짜의 `/thinkers-diary/daily/:date`와 형식이 틀린 날짜는 클라이언트에서 `/thinkers-diary/today`로 보낸다(`<Navigate replace>`).
- **표시 이름**은 `src/data/diaryBrand.mjs`의 `DIARY_NAME`(Thinker's Diary) 하나에서 읽는다. 메일 쪽 사본(`pipeline/src/lib/email-template.mjs`)은 시험이 같은 값인지 확인한다.
- **GNB**(`Header.jsx`): 비로그인은 `/thinkers-diary`, 로그인은 `/thinkers-diary/today`. 활성 표시와 `relearn-theme`은 `isDiaryPath()`(`/thinkers-diary` 아래 전체, 낱말 경계까지).
- **소개 화면 견본**: 앱 부품(`dy-cover`·`dy-spread`·인덱스 탭·요일 행·할 일·기록)을 그대로 쓰는 1단계 견본이다. 공개 API(`/api/daily/{오늘}`·Junior 트랙 피드)로 그린다. 누를 수 있는 것은 탭, 앱으로 가는 제목 링크, 아래 "오늘의 다이어리를 열기" 한 줄뿐이다. 쓰는 면 할 일 3개는 트랙 추천 카드의 `action_challenge.tasks[].text`, 없으면 `landing.sample.tasks`. 요일 행은 그림(aria-hidden)이고 체크 수(보는 날까지 최대 3)를 숨은 문장 `landing.sample.weekHint`로 읽힌다(0이면 문장을 뺀다).
- SEO 세부는 [seo_meta_standard](../core/seo_meta_standard.md) §5. og 이미지는 `/thinkers-diary`·`/thinkers-diary/today` 모두 `og-diary.png`.

## 2. 앱 화면 구조 (`DailyView`, 펼친 책 한 장)

```
DailyView (/thinkers-diary/today · /thinkers-diary/daily/:date)
├─ h1(화면 읽기용) — 오늘 "{이름} — 오늘의 세션" / 지난 날짜 "{날짜}의 배움"
├─ dy-desk > dy-cover > dy-spread — 그림(종이·제본·리본, aria-hidden) 위에 격자 칸
│   ├─ 읽는 면(왼쪽)
│   │   ├─ dy-c-date  DiaryHead — 날짜 숫자 · 요일 · 연월(그림, aria-hidden), <1024는 오른쪽 끝에 설정 단추
│   │   └─ dy-c-read  DiaryPanels — 탭 열(인덱스 탭 4개 + 맨 아래 설정 단추) + 패널 4개(한 칸에 겹침)
│   └─ 쓰는 면(오른쪽)
│       ├─ dy-c-week  WeekRow — ‹ 월 … 일 › 오늘로(요일 위·날짜 숫자 아래 두 줄)
│       └─ dy-c-write TodayLoop — 할 일(OrbitSection) → 오늘 기록(ReflectionSection)
├─ 지난 날짜: 리본 없음. "오늘로"는 요일 줄 끝(<1024 날짜 줄 오른쪽·설정 단추 왼쪽)
└─ 토스트(담기 결과 · 딥링크 대기 안내, 비로그인이면 로그인 단추)
```

- 지난 날짜 + 비로그인(`solo`): ≥1024는 펼친 두 면·제본·요일 칸을 그대로 그리고 쓰기 칸(`dy-c-write`)만 뺀다. 오른쪽 면은 빈 종이(리본·글 없음). <1024는 그대로(C안, 디자이너 solo 구조안 v1, PD 12/17 — 옛 "읽는 면만 한 장"을 대신함).
- 담기 상태(중복 방지·진행 중·실패)는 셸(`DailyView`) 하나가 가진다. 패널·딥링크가 같은 상태를 본다.
- 3판의 Today's Picks 띠, Deep Dive 구역, Today's Run 패널, 앱 헤더 날짜 칩·달력 팝오버·이번 달 배지, Run Log(7일 점·회고 수·완료율)는 없다. 3판 대비 빠진 것과 근거는 B-1 보고서 부록(운영 폴더 `b1_removed_vs_v3_v3.md`)에 있다.

### 2-1. 계정 메뉴 (`DiaryAccount`)

앱 머리 줄은 없다(v3.1). 설정 단추(톱니 아이콘, `aria-haspopup=dialog`)가 ≥1024에서는 탭 열 맨 아래(탭과 최소 24px), <1024에서는 날짜 줄 오른쪽 끝(44×44)에 있다. 비로그인에게는 그리지 않는다. GA 로그인 출처 `app_header`는 사라졌다. 대화상자 안 아이콘은 없다.

대화상자 줄 순서(addendum_b 3장): 이메일 → 데일리 메일(구독/구독 중) → 구독 해지(메뉴 안 확인 바, `confirm()` 없음) → 메일로 다시 묻지 않기(체크, 공개 열림·구독 중일 때만. 비구독이면 안내 한 줄, §2-7) → 구분선 → 내 기록 `.md` 내보내기(기록이 없으면 숨김) → 로그아웃. 대화상자 폭 300px.

### 2-2. 읽는 면 — 인덱스 탭과 패널 (`DiaryPanels`)

| 탭(키) | 패널 머리 | 추천 | 목록 | 담기(오늘만) |
| :--- | :--- | :--- | :--- | :--- |
| 익히기(`track`, **기본**) | Tech Track · 수준 메뉴 Junior–Mid / Senior–Lead | 고른 수준 피드에서 관심 도메인 1위 카드, 없으면 첫 카드. kicker "실습 n단계" | 같은 피드의 다음 3건(제목만, 추천 id 제외 — 결함 27) | 추천 카드 "담기" → 실습 단계가 할 일로("익히기: {단계}") |
| 읽기(`signal`) | IT Signal | `sortSignal` 1위 + 에디터 코멘트(금색 좌측선) | 2~5위, 나머지는 "다른 기사 n개 보기"로 10개씩 | 추천·목록 행마다. 할 일 제목 "읽기: {기사 제목}" |
| 써보기(`prompt`) | AI Prompt | 제목(`prompt_title`, 없으면 `explanation`) → 해설(제목과 같으면 생략) → 프롬프트 상자(복사) → 쓰는 때(`business_context_prompt`) → "변수 n개" 접힘 표 | — | 추천. 할 일 제목 "써보기: {제목}" |
| 말하기(`jp`) | Business Japanese | 문장·후리가나 줄·발음·번역 | 어휘 표(읽을 수 있는 어휘는 "듣기" 글자 단추) | 추천. 할 일 제목 "말하기: {문장}", "소리 내어 세 번" 안내는 패널 안 한 줄 |

- **겹친 패널**: 4개를 한 grid 칸에 겹쳐 두고 안 고른 패널은 `visibility:hidden` + `inert`. 책 높이가 그날 가장 긴 탭에 맞춰져 탭을 바꿔도 흔들리지 않는다. `display:none`은 쓰지 않는다(높이가 빠진다). 요청은 늘지 않는다 — 4패널 측정(B-1 보고서 1장): 요소 495(3판 664), 탭 전환 때 추가 요청 0.
- 탭에는 점·개수·아이콘이 없다. 고른 탭은 탭 테두리 색(§2-6)으로 알린다. 데이터가 있는 채널만 탭이 된다.
- 탭은 `role="tablist"`, 좌우 화살표·Home·End. 고른 채널은 `localStorage` `rl.channel`, 트랙 수준은 `rl.track`(`prefs.js`).
- 줄 수: 추천 제목 2줄. 요약·학습 포인트·목록 제목은 ≥1280에서 1줄, 그 아래 2줄.
- 바깥 링크는 숨은 "(새 창)"을 붙인다.
- **시그널 정렬**(`picks.sortSignal`, 메일 v2와 같은 규칙): DM Pick 우선 → `weightedScore` 내림차순 → `publishedAt` 최신(시각 없는 날짜는 UTC 자정) → 제목 사전순.

### 2-3. 요일 행 (`WeekRow`)

- ‹ 월 화 수 목 금 토 일 › 오늘로 — 3판 앱 헤더의 날짜 칩·주간 팝오버를 대신한다.
- 칸은 두 줄: 요일(print-3) 위, 날짜 숫자(print-2, tabular-nums, 월 없이) 아래. 숫자는 그림이고 이름은 aria-label "12월 14일 월요일…". 오늘·보는 날 표시(print·600)는 숫자에만, 보는 날 밑줄은 숫자 아래(top 37). 줄 높이 52(<1024도 52).
- "오늘로"(`ToToday`, 글자 단추): 보는 날이 오늘이 아니거나 다른 주를 펼쳤을 때 보인다. 누르면 `/thinkers-diary/today`, 오늘을 보며 다른 주를 펼친 때는 이번 주로(초점은 오늘 칸). ≥1024는 › 오른쪽 끝에 늘 자리를 잡아 두고 오늘 화면에서는 숨긴다(visibility·aria-hidden·tabindex −1, 칸이 흔들리지 않게). <1024는 날짜 줄 오른쪽·설정 단추 왼쪽(높이 44). 화살표 이동 묶음 밖, Tab 한 번. 낭독 이름 `relearn.app.toTodayAria`(en "Go to today"). 펼친 주(offset)는 셸(`DailyView`)이 가진다.
- 보는 날 = 숫자 밑줄·굵기(`aria-current=date`), 오늘 = 숫자 굵기, 앞으로 올 날과 발행본이 없는 날 = 흐림·누를 수 없음.
- 할 일을 끝낸 날(로그인만) = cyan 체크. 색만으로 알리지 않게 이름에도 넣는다.
- Tab 한 번에 들어가고 좌우 화살표로 움직인다(roving tabindex), Home/End. 이동은 GA `relearn_daily_jump{zone:'week_row'}`.

### 2-4. 쓰는 면 (`TodayLoop`)

위에서부터 할 일 → 오늘 기록(남는 높이 전부). 쪽지와 바닥 줄은 2단계(`DIARY_DECISIONS_ENABLED`)에서만 그린다.

| 상태 | 할 일 (`OrbitSection`) | 오늘 기록 (`ReflectionSection`) |
| :--- | :--- | :--- |
| 로그인 · 오늘 | 남은 할 일 → 직접 추가 줄("+" · 입력 · 글이 있을 때만 "추가" · "추천에서 찾기") → 끝낸 할 일 접힘 → 뺀 할 일 | 자동저장·1000자. 빈 날은 첫 줄 흐린 안내. 첫 완료 직후 방금 끝낸 할 일을 인용하는 넛지 자리표시 |
| 비로그인 · 오늘 | 흐린 예시 + 로그인 상자 | 흐린 예시 |
| 지난 날짜(로그인) | 그날 끝낸 할 일, 읽기 전용(`GET /api/pacenote/day/:date`, 없으면 그 주 기록) | 그날 기록, 읽기 전용 |
| 지난 날짜(비로그인) | 쓰는 면 없음(solo) | |

- **추천에서 찾기**: 쓰는 면 안 찾기 칸(`div.dy-osearch[role=dialog]`) — 입력에 바로 초점, 결과는 단추 목록(최대 높이 216px), Esc로 닫고 단추로 초점을 돌린다, 바깥 누름으로 닫힌다. 3판의 추천 모달·추천 접힘·관심 근거 글은 없다.
- 완료 체크는 칸을 채우지 않는 cyan 획 + cyan 취소선 + `aria-checked`(§2-6).
- 기록 칸에 줄 배경은 없다(4판 1차 육안에서 삭제).

### 2-5. 딥링크 (메일 v2가 쓰는 형식 — 고정)

| 파라미터 | 동작 |
| :--- | :--- |
| `?add=track:{cardId}` · `?add=signal` · `?add=prompt` · `?add=jp` | 오늘 화면에서만. 로그인 상태면 데이터 로드 후 바로 담고 토스트. 비로그인은 `sessionStorage` `rl.pendingAdd`에 두고 로그인 뒤 이어 담는다. 이미 담겼으면 다시 담지 않는다. 형식은 `DEEP_LINK_RE`로 검증 |
| `?level=senior` | 트랙 수준을 Senior–Lead로 열고 `rl.track`에 저장 |
| `#deep` | 4판에서는 따로 처리하지 않는다. 책 한 장이 첫 화면이라 그대로 맨 위에 연다. 메일 읽기 구역의 "나머지 n개는 Deep Dive에서 →"(`email-template.mjs` 352·358행) 링크가 아직 `#deep`을 붙이고, 그 글도 3판 이름 "Deep Dive"다(B-1 뒤 발견, 백로그) |

- 처리 후 `add`·`level`만 `history.replaceState`로 지운다(utm·해시는 남김). 라우터 navigate를 쓰지 않는 이유는 페이지뷰가 한 번 더 집계되기 때문이다.
- 딥링크 카드가 받은 피드에 없으면 받지 않은 수준의 피드를 한 번 받아 찾는다(`findCard`).
- 앱 안에서만 쓰는 키 `sig:{articleId}`(읽기 탭 개별 기사)는 로그인 뒤 이어 담기에는 쓰이지만 딥링크로는 받지 않는다.

### 2-6. 색 (design_system §9-18 v7.31, §1-3-1 '다이어리 그림')

- **cyan = 나의 것**: 담기·담음, 완료 체크 획과 취소선, 오늘 기록 글, 요일 행 체크, 직접 추가·찾기 칸 글자, 책 안 포커스 링.
- **gold = 로그인 · 에디터 코멘트**: 로그인 단추·안내, 읽기 추천의 에디터 코멘트 좌측선. 책 안의 금색은 코멘트 선 하나.
- **green은 책 안에서 쓰지 않는다**(§1-4 예외). 책 밖(계정 대화상자 "구독 중")은 그대로.
- **그림**: 표지·종이·여백선·제본·리본은 `--dy-*` 토큰. 인덱스 탭 테두리 4색(`--dy-t-learn/read/try/speak`)은 채널 구분 한 뜻으로 탭 안쪽 3px 선에만.
- 아이콘·칩·배지는 책 안에 없다(12/15 규칙). 보라 계열 미사용.

### 2-7. 결정 기록 — 다시 묻기·메일·내보내기 (B-3)

공개 열림 = 서버 `decisionsOpen()`(`DIARY_DECISIONS_ENABLED` 참 + KST 오늘 ≥ `DIARY_DECISIONS_START`, 기본 2026-12-17). 화면에서 숨기는 것은 보조이고 저장은 서버가 막는다.

- **다시 볼 날**(`DiaryDecisions`): 칩 1주·2주·1달·날짜 고르기. 날짜 고르기는 `input type=date`(min 내일, max 오늘+365, KST, 높이 28 · <1024 44). 날짜 없이 고르면 적기 단추가 꺼지고 `relearn.dec.errPick`. 서버 `revisitDateFrom`이 같은 범위를 다시 검증한다(`REVISIT_PICK='pick'`, `PICK_MAX_DAYS=365`).
- **메일로 다시 묻지 않기**(`DiaryAccount`): `PATCH /api/pacenote/decisions/me/mail-revisit {value:boolean}` → `pacenotes/{uid}.settings.noMailRevisit`. 저장 중·저장됨·실패(다시 시도) 상태, 실패하면 체크를 되돌린다. profile 응답의 `settings.noMailRevisit`로 그린다.
- **데일리 메일 다시 묻기 상자**(`email-template.mjs` `revisitSection`, 수집은 `pipeline/src/lib/diary-revisit.mjs`): 잡이 `/api/diary/status`가 참일 때만 모은다. 수신자 이메일 → 인증 확인된 계정 uid → 오늘이 다시 볼 날이고 기다리는 중인 결정. 한 사람 3줄까지, 넘치면 단추가 "나머지 n개와 함께…". 줄은 40코드포인트에서 자른다(처리방침 4항). 위치는 워드마크 바로 아래, 단추 하나 → `/relearn/today?utm_campaign=revisit`. 이유는 싣지 않고, 제목·미리보기 글에도 결정 글을 넣지 않는다. 줄이 없는 수신자는 상자 없이 B-3 전과 바이트가 같다(`ci/fixtures/dailyEmailV2_noRevisit.html`). 보낸 사람의 결정에만 `mailedOn`을 적어 같은 날 다시 싣지 않는다.
- **위기 기록과 메일**: 메일에 싣지 않고 안내문도 없다. 위기만 있으면 상자 없음(줄 0과 같은 HTML). 건수·넘침 n에서도 뺀다. 메일 때문에 상태가 바뀌지 않는다(ISO 조건 (a)~(d)).
- **내보내기 '결정 모음'**: `GET /api/pacenote/decisions/export` — 토큰 uid 것만, no-store, 쓰기 0, 로그는 경로·코드뿐. 위기 기록도 원문 그대로이고 위기 표시(`crisis`)·안내문·순서 구분이 없다(본인 기기로 받는 본인 사본, PD 12/17 판정·ISO 동의). 화면용 응답(목록·쪽지·적기·답)은 위기 원문을 여전히 싣지 않는다.
- **소개 견본**(`DiarySample`): 공개 열림일 때만 쪽지·바닥 줄 견본(`is-sample`, 누를 수 없음). <1024에서는 쪽지 견본을 뺀다.

## 3. 용어 (로케일 `relearn.*`)

| 개념 | 화면 표기(ko) | 비고 |
| :--- | :--- | :--- |
| 서비스 이름 | Thinker's Diary | `DIARY_NAME` 하나. 3개 언어 같은 표기 |
| 탭 | 익히기 · 읽기 · 써보기 · 말하기 | `relearn.dy.tab.*`. 패널 머리는 채널 이름 영어(Tech Track · IT Signal · AI Prompt · Business Japanese) |
| 담기 단추 | 담기 · 담음 | en Add · Added, ja 追加 · 追加済み |
| 직접 추가 | 할 일 직접 추가 · 추가 | 추가 단추는 글이 있을 때만 |
| 트랙 수준 | Junior–Mid · Senior–Lead | |

- 3판 레이블(Add to Run · Today's Run · Run → ReLearn → Run Log · Today's Picks · Deep Dive)은 화면에서 없어졌다.
- 알려진 남은 것: 담는 중 표기 `relearn.app.btn.adding`이 3개 언어 모두 "Adding…"이다(B-1 뒤 발견, 백로그).

## 4. 데이터 페치

- 셸이 한 번 받아 하위로 넘긴다: `/api/daily/{date}`(공개), `/api/daily/{date}/track/{고른 수준}`(고른 수준 하나만, 받은 날짜·수준은 다시 받지 않음), `/api/daily/index`(요일 행), `/api/pacenote/profile`(로그인 — 관심 도메인·내보내기 여부), `/api/subscribe/check`(계정 메뉴).
- 첫 화면 트랙 요청은 1번이다(B-1 보고서 1장, 5회 측정).
- 사용자 할 일·기록은 `usePaceNoteData`(웹 REST ↔ 데스크톱 IPC 단일 계약). 지난 날짜 기록은 `TodayLoop`이 `GET /api/pacenote/day/:date`로 조회한다.
- 할 일 제목은 서버 `/add` 제한과 같은 100자(UTF-16 length)로 코드포인트 단위로 자른다(`clipTitle`).
- `.md` 내보내기는 계정 메뉴의 `diaryExport.js`(본문은 순수 함수 `diaryExportMd.mjs`). 누를 때 `GET /api/pacenote/decisions/export`를 받아 '결정 모음'을 붙인다. 못 받으면 결정 없이 내보낸다.
- 공개 열림 상태: `GET /api/diary/status` → `{ decisions: true|false }`(인증 없음, no-store). 소개 견본과 데일리 메일 잡이 읽는다.

## 5. GA4 퍼널 ([funnel.js](../../src/components/relearn/funnel.js))

| 이벤트 | 시점 | 파라미터 |
| :--- | :--- | :--- |
| `relearn_learn_view` | 오늘 화면 진입 | — |
| `relearn_orbit_add` | 담기 성공(이름은 퍼널 연속성 때문에 유지) | `source: track\|signal\|prompt\|jp\|custom\|recommend` |
| `relearn_complete_toggle` | 완료 토글 | — |
| `relearn_reflect_save` | 기록 저장 | — |
| 보조 | `relearn_pick_add{channel,source}` · `relearn_reflect_nudge{done,total}` · `relearn_channel_select{channel}`(소개 견본은 `source:'landing_preview'`) · `relearn_daily_jump{zone:'week_row'}` · `relearn_learn_expand{block: prompt_params\|todo_done}` · `relearn_export_records` · `relearn_orbit_exclude` · `relearn_orbit_restore` · `relearn_subscribe{source: app_menu\|landing}` · `relearn_login_cta{source}` · `relearn_landing_cta{cta: preview\|mail\|closing}` | |

- 3판의 `relearn_daily_jump` zone `app_header`·`week_strip`은 `week_row` 하나로 합쳤다.

## 6. 반응형

| 폭 | 모양 |
| :--- | :--- |
| ≥1280 | 펼친 책(읽는 면 + 쓰는 면). 읽는 면 요약·목록 1줄. **책 아래 끝이 첫 화면 900 안**(B-1 7일 표 0/7 초과, 최대 878) |
| 1024–1279 | 같은 펼친 책, 표지 폭 `100vw − 48px`, 칸 여백·날짜 숫자 한 단계 작게 |
| <1024 | 한 면씩. 읽는 면 위에 날짜·요일 행, 탭은 가로 한 줄(44px, 고른 탭 밑 3px). 쓰는 면은 하단 바(표지 색 + 작은 리본, 64px)를 누르면 아래에서 올라오는 시트(위 150px까지). 페이지 끝 푸터는 바 높이만큼 여백. **768 이하**는 히어로 단추가 보이는 동안 하단 바를 아래로 내려 숨긴다(장 탭 줄을 덮지 않게). 한 번 담았거나 시트를 연 동안은 보인다(WL:Jw8P9SqcQdx1RKs3aAy4). 히어로 「오늘의 한 줄 적기」는 시트를 연 뒤 기록 칸으로 초점을 옮기고, 초점이 옮겨 가지 않으면 쓰는 면까지 스크롤만 한다(WL:PWJ2nIaWVSs6BY7s46zZ) |

- 소개 견본은 ≥1280에서 1024–1279 규칙을 쓰고(표지 1136×672), <1024에서는 읽는 면 → 쓰는 면을 세로로 둔다(390 표지 358×814, 학습 포인트·목록은 숨김).

## 7. 접근성·모션

- 날짜 머리·요일 행 그림은 aria-hidden이고 h1·요일 단추 이름이 같은 정보를 읽힌다.
- 탭 `tablist`/`tab`/`tabpanel` + 키보드 이동, 안 고른 패널은 `inert`.
- 계정 대화상자·수준 메뉴·찾기 칸은 Esc·바깥 누름으로 닫히고 초점을 연 단추로 돌린다. 토스트 `role="status"`.
- <1024 쓰는 면 시트도 Esc·덮개 누름으로 닫히면 초점을 연 단추(하단 바 또는 히어로 단추)로 돌린다. 연 단추가 화면에 없으면 하단 바로, 바도 숨어 있으면 옮기지 않는다. 닫힐 때 초점이 시트 안·덮개·body 에 있을 때만 옮긴다(날짜 탭으로 닫힌 경우는 그대로)(WL:gBGjZNmo3x3hsr7CQ5fr).
- 일본어 화면은 `line-break: strict`, 기록 글은 `word-break: auto-phrase`(지원 안 하는 브라우저는 normal).
- 모션 축소는 전역 `prefers-reduced-motion` 규칙(`src/styles/index.css`)과 `ReLearnDiary.css` 끝의 축소 규칙(새 줄 바탕·하단 바 강조 끔)을 따른다.

## 8. 지난 날짜 `/thinkers-diary/daily/:date`

- 오늘과 같은 책 한 장. 다른 점: 화면 읽기용 제목 "{날짜}의 배움", 담기·직접 추가·리본 없음, 요일 줄 "오늘로", 쓰는 면은 읽기 전용(비로그인은 쓰는 면 없음).
- 메타는 `server.mjs`가 날짜별로 만들고 `useSEO`도 날짜 메타를 쓴다. robots 는 `noindex, follow`이고 사이트맵에 넣지 않는다(WL:K5KxHnCD1YJOVJORGXTN, seoMeta `noindex`). 날짜 이동은 요일 행 ‹ › 와 요일 단추.
