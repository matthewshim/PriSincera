---
status: active
domain: ReLearn
last_updated: 2026-12-05
version: v2.0
target_files:
  - src/App.jsx
  - src/pages/ReLearnLanding.jsx
  - src/pages/DailyView.jsx
  - src/pages/ReLearn.css
  - src/pages/ReLearnDaily.css
  - src/pages/ReLearnLanding.css
  - src/components/relearn/AppHeader.jsx
  - src/components/relearn/TodayPicks.jsx
  - src/components/relearn/TodayLoop.jsx
  - src/components/relearn/AddButton.jsx
  - src/components/relearn/OrbitSection.jsx
  - src/components/relearn/ReflectionSection.jsx
  - src/components/relearn/ReLearnApp.css
  - src/components/relearn/picks.js
  - src/components/relearn/prefs.js
  - src/components/relearn/funnel.js
  - src/components/daily/TrackSignalFeed.jsx
  - src/components/daily/SignalSection.jsx
  - src/components/daily/PromptSection.jsx
  - src/components/daily/JapaneseSection.jsx
  - src/components/layout/Header.jsx
---

# ReLearn UI 구현 명세서 (UI Specification)

> ReLearn 화면의 **출하 기준(as-shipped)** 명세. 2026-12-05 UX 개편(추진계획서 [ux_overhaul_plan](ux_overhaul_plan.html) v1.7.1) 2~6단계 배포 후 코드 기준으로 다시 썼다. 기획·로드맵은 [product_strategy](product_strategy.md), 백엔드 루프는 [growth_loop_plan](../pacenote/growth_loop_plan.md), 색은 [design_system §9-18](../core/design_system.md) 참조.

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

---

## 1. 라우트와 진입

| 경로 | 컴포넌트 | 역할 | 색인 |
| :--- | :--- | :--- | :--- |
| `/relearn` | `ReLearnLanding` | 소개 랜딩 — 히어로 + 공감 · 루프 원리 · 오늘의 미리보기 · 루프 예시 · 메일 · 닫는 CTA | canonical 정본 주소, 사이트맵 0.9 |
| `/relearn/today` | `DailyView` | 오늘의 앱(세션) | **noindex**, 사이트맵 제외 |
| `/relearn/daily/:date` | `DailyView` | 지난 날짜 아카이브 | 자기참조 canonical, 사이트맵 0.7 |

- 오늘 날짜의 `/relearn/daily/:date`와 날짜 형식이 틀린 파라미터는 클라이언트에서 `/relearn/today`로 이동한다(`<Navigate replace>`). 구 `/daily/:date`는 서버 301로 `/relearn/daily/:date`, `/signal/*`·`/study/*`는 `/relearn`.
- **GNB**(`Header.jsx`): ReLearn 링크는 비로그인이면 `/relearn`, 로그인이면 `/relearn/today`. 활성 표시와 `relearn-theme`은 `/relearn` 접두 전체에 적용된다.
- **랜딩**: 히어로는 구 오늘 화면의 마크업·클래스·CSS·로케일 키를 그대로 옮겼다. 히어로 CTA로 로그인에 성공하면 `/relearn/today`로 이동한다. 로그인 사용자도 랜딩을 그대로 본다(자동 이동 없음). 오늘의 미리보기는 공개 API(`/api/daily/{오늘}`·트랙 피드)에서 채널별 1개씩 보여 준다.
- SEO 세부는 [seo_meta_standard](../core/seo_meta_standard.md) §5 참조.

## 2. 앱 화면 구조 (`DailyView`, 위 → 아래)

```
DailyView (/relearn/today · /relearn/daily/:date)
├─ AppHeader — 높이 56px 한 줄(≤768px은 두 줄·비고정)
│    ReLearn 워드마크 · ‹ 날짜 칩 › (누르면 주간 달력 팝오버 = DailyWeekStrip) · 이번 달 실천 배지 · 계정 메뉴
│    계정 메뉴: 메일 구독/해지(메뉴 안 확인 바, confirm() 없음) · 로그아웃. 비로그인은 배지·메뉴 대신 gold 로그인 버튼
├─ 본문 2열(≥1024px: 본문 + 380px 우측 열 sticky) — 지난 날짜 + 비로그인은 우측 열 없이 1열(solo)
│   ├─ 왼쪽
│   │   ├─ Today's Picks (TodayPicks) — 채널별 대표 1장씩 최대 4장
│   │   └─ Deep Dive (#deep) — 채널 탭(Tech Track · IT Signal · AI Prompt · Business Japanese)
│   └─ 오른쪽: Today's Run (TodayLoop) — ① Run → ② ReLearn → ③ Run Log 를 한 패널에 동시 노출
└─ 토스트(담기 결과 · 딥링크 대기 안내, 비로그인이면 로그인 버튼 포함)
```

담기 상태(중복 방지·진행 중·실패)와 동작은 셸(`DailyView`) 하나가 소유한다. 픽 띠·Deep Dive·딥링크가 같은 상태를 봐야 같은 항목이 두 번 담기지 않는다.

### 2-1. Today's Picks (`TodayPicks`)

| 채널 | 대표 고르는 법 | 버튼 |
| :--- | :--- | :--- |
| Tech Track | Junior–Mid 피드에서 관심 도메인(`profile.domainAffinity`) 1위 카드, 없으면 첫 카드 | `Add all N` (실습 단계 N개를 Run에 담음 — `add-orbit`) |
| IT Signal | DM 1순위(정렬 규칙 §2-2) | `Add to Run` |
| AI Prompt | 그날 프롬프트. 제목은 `study.prompt_title`, 없으면 `explanation` | `Add to Run` |
| Business Japanese | 그날 문장(후리가나 괄호 제거 표시) | `Add to Run` |

- 담은 카드는 `Added`로 바뀐다. 4장이 모두 추천이므로 배지는 무채색(§9-18).
- 지난 날짜는 제목이 `Picks of the Day`이고 담기 대신 해당 채널 Deep Dive로 이동한다. **담기는 오늘만.**
- 데이터는 셸이 받은 공개 API 응답(`/api/daily/{date}` · `/api/daily/{date}/track/junior`)을 그대로 쓴다. 신규 API 없음.

### 2-2. Deep Dive — 채널 탭 (`#deep`)

| 탭 | 컴포넌트 | 내용 | 담기(오늘만) |
| :--- | :--- | :--- | :--- |
| Tech Track (**기본**) | `TrackSignalFeed` | 카드 기본 접힘(제목·요약 2줄·태그 2개), 학습 포인트·실습 단계는 펼쳐서. 수준 세그먼트 Junior–Mid · Senior–Lead | 카드별 `Add all N` |
| IT Signal | `SignalSection` | 대표 3개(DM Pick, 에디터 코멘트 gold) + 나머지 한 줄 행(카테고리·제목·한국어 요약·출처), 카테고리 필터, 첫 노출 10개 후 "더 보기" | 대표 카드 `Add to Run`, 행마다 아이콘 버튼. 할 일 제목은 "읽기: {기사 제목}" |
| AI Prompt | `PromptSection` | 프롬프트·설명·파라미터 | 패널 헤더 `Add to Run` |
| Business Japanese | `JapaneseSection` | 문장·후리가나 줄·발음·번역·어휘. 음성 재생과 본문 표시 모두 읽기 괄호를 제거 | 패널 헤더 `Add to Run` |

- 데이터가 있는 채널만 탭으로 나온다. 탭에 개수 배지(트랙 카드 수, 시그널은 최대 10).
- 탭은 `role="tablist"`, 좌우 화살표·Home·End로 이동한다. 선택한 채널은 `localStorage` `rl.channel`, 트랙 수준은 `rl.track`에 기억한다(`prefs.js`).
- **시그널 정렬**(`picks.sortSignal`, 메일 v2와 같은 규칙): DM Pick 우선 → `weightedScore` 내림차순 → `publishedAt` 최신(시각 없는 날짜는 UTC 자정) → 제목 사전순.

### 2-3. Today's Run 패널 (`TodayLoop`)

| 상태 | ① Run | ② ReLearn | ③ Run Log |
| :--- | :--- | :--- | :--- |
| 로그인 · 오늘 | 체크리스트(`OrbitSection` — 완료 토글, 직접 추가, 추천에서 찾기, Run에서 빼기/복원) | 한 줄 회고(`ReflectionSection`, 자동저장·1000자). 첫 완료 전에는 잠금 안내 | 이번 달 N일 · 최근 7일 점 · 회고 수 · `.md` 내보내기 |
| 첫 완료 직후 | — | ②가 강조되고 안내 문구가 방금 끝낸 할 일을 인용(`relearn_reflect_nudge`) | — |
| 비로그인 · 오늘 | 세 단계를 예시로 흐리게 채우고 그 위에 로그인 CTA 하나 | 〃 | 요약 수치 숨김 |
| 지난 날짜(로그인) | 그날 완료한 할 일, 읽기 전용 | 그날의 회고, 읽기 전용 | — |
| 지난 날짜(비로그인) | 패널 없음(solo) | | |

### 2-4. 딥링크 (메일 v2가 쓰는 형식 — 고정)

| 파라미터 | 동작 |
| :--- | :--- |
| `?add=track:{cardId}` · `?add=signal` · `?add=prompt` · `?add=jp` | 오늘 화면에서만. 로그인 상태면 데이터 로드 후 바로 담고 토스트. 비로그인은 `sessionStorage` `rl.pendingAdd`에 두고 로그인 뒤 이어 담는다. 이미 담겼으면 다시 담지 않는다. 형식은 `DEEP_LINK_RE`로 검증 |
| `?level=senior` | 트랙 수준을 Senior–Lead로 열고 `rl.track`에 저장, 채널은 Tech Track |
| `#deep` | 데이터 로드 뒤 Deep Dive로 스크롤 |

- 처리 후 `add`·`level`만 `history.replaceState`로 지운다(utm·해시는 남김). 라우터 navigate를 쓰지 않는 이유는 페이지뷰가 한 번 더 집계되기 때문이다.
- 앱 안에서만 쓰는 키 `sig:{articleId}`(시그널 개별 기사)는 로그인 뒤 이어 담기에는 쓰이지만 딥링크로는 받지 않는다.

## 3. 용어 (E1, 로케일 `relearn.*`)

레이블은 3개 언어 공통 영어, 문장은 각 언어로 쓴다.

| 개념 | 화면 표기 |
| :--- | :--- |
| 담기 버튼 | `Add to Run` · 트랙 `Add all {n}` · 완료 `Added` · 진행 `Adding…` |
| 오늘 할 일 패널 | `Today's Run` |
| 루프 3단계 | `Run` → `ReLearn` → `Run Log` |
| 구역 제목 | `Today's Picks`(지난 날짜 `Picks of the Day`) · `Deep Dive` |
| 채널 | `Tech Track` · `IT Signal` · `AI Prompt` · `Business Japanese` (좁은 탭: Track · Signal · Prompt · Japanese) |
| 트랙 수준 | `Junior–Mid` · `Senior–Lead` |

## 4. 색 (design_system §9-18)

- **cyan(`--accent-relearn`) = 나의 것**: 담기 버튼, Today's Run 패널(4.5% 존 배경, 지금 할 단계 6% 강조), 선택 상태, "내 관심". 원색은 점·선에만, 면은 틴트 사다리.
- **gold = DM이 고른 것 · 로그인**: 시그널 DM Pick, 에디터 코멘트(gold 4.5% 면 + 좌측선), 로그인 버튼·안내.
- **green = 완료**: 완료 체크 한 곳.
- 오늘의 픽 배지·채널 배지·도메인 배지는 무채색. **보라 계열은 ReLearn 지면에 쓰지 않는다**(AI Prompt·Business Japanese 패널 라벤더는 5단계에서 제거).

## 5. 데이터 페치

- 셸이 한 번 받아 하위로 넘긴다: `/api/daily/{date}`(공개), `/api/daily/{date}/track/junior`(픽·딥링크·Deep Dive 공용, Senior는 탭에서 필요할 때), `/api/daily/index`(날짜 칩·달력), `/api/pacenote/profile`(로그인 — 실천 배지·Run Log·관심 렌즈), `/api/subscribe/check`(계정 메뉴).
- 사용자 할 일·회고는 `usePaceNoteData`(웹 REST ↔ 데스크톱 IPC 단일 계약). 지난 날짜의 기록은 `TodayLoop`이 `GET /api/pacenote/day/:date`로 조회한다(일 단위가 없으면 그 주 기록으로 폴백).
- 할 일 제목은 서버 `/add` 제한과 같은 100자(UTF-16 length)로 코드포인트 단위로 자른다(`clipTitle`).

## 6. GA4 퍼널 ([funnel.js](../../src/components/relearn/funnel.js))

| 이벤트 | 시점 | 파라미터 |
| :--- | :--- | :--- |
| `relearn_learn_view` | 오늘 화면 진입 | — |
| `relearn_orbit_add` | 담기 성공(이름은 퍼널 연속성 때문에 유지) | `source: track\|signal\|prompt\|jp\|custom\|recommend` |
| `relearn_complete_toggle` | 완료 토글 | — |
| `relearn_reflect_save` | 회고 저장 | — |
| 보조 | `relearn_pick_add{channel,source}` · `relearn_reflect_nudge` · `relearn_landing_cta{cta}` · `relearn_channel_select{channel}` · `relearn_daily_jump{zone}` · `relearn_learn_expand{block}` · `relearn_export_records` · `relearn_orbit_exclude` · `relearn_orbit_restore` · `relearn_subscribe{source}` · `relearn_login_cta{source}` | |

GA4 수집은 2026-12-05 CSP 수정 이후 실제로 시작됐다([privacy_data_lifecycle](../core/privacy_data_lifecycle.md) §2).

## 7. 반응형

- **≥1024px**: 본문 + 380px 우측 열(sticky). Today's Run 패널은 열 안에서 스크롤.
- **<1024px**: 1열. Today's Run은 화면 하단 고정 바 → 누르면 시트(최대 70vh). 본문 하단·푸터에 바 높이만큼 여백(5단계 — 바가 푸터를 가리던 문제 교정). 픽은 2열.
- **≤768px**: 앱 헤더 두 줄·비고정, Deep Dive 탭은 짧은 이름. 320px에서 탭 넘침 없음(5단계 교정).

## 8. 접근성·모션
- Deep Dive 탭 `tablist`/`tab`/`tabpanel` + 키보드 이동, 팝오버(달력·계정)는 Esc·바깥 클릭으로 닫힘, 비로그인 담기 안내는 Esc로 닫힘, 토스트 `role="status"`. 모션 축소는 전역 `prefers-reduced-motion` 규칙(`src/styles/index.css`)을 따른다.

## 9. 지난 날짜 `/relearn/daily/:date`

- 오늘과 같은 `DailyView` 골격. 다른 점: 페이지 제목 "{date}의 배움", Picks of the Day(담기 없음), Deep Dive 담기 없음, Today's Run은 읽기 전용(비로그인은 패널 없음).
- 메타는 `server.mjs`가 날짜별로 만들고 `useSEO`도 날짜 메타를 쓴다(noindex 아님). 날짜 이동은 앱 헤더의 ‹ › 와 달력 팝오버.
