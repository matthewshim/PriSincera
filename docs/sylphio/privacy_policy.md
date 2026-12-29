---
status: active
domain: Sylphio
last_updated: 2026-12-29
version: v2.0
target_files:
  - src/pages/LegalCenter.jsx
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/data/seoMeta.mjs
---

# Sylphio 개인정보 처리방침 (Privacy)

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v1.0 | 2026-06-02 | 실피오 App Store 심사 및 신뢰 보장을 위한 Zero-Data 개인정보 처리방침 정의 | docs/sylphio/ |
| v1.1 | 2026-07-13 | 하이브리드 STT·정밀 회의록 오디오 업로드·로컬 녹음(.m4a) 저장/동의/삭제·화면 녹화 권한 고지 반영(라이브 정합) | src/pages/SylphioPrivacy.jsx |
| v1.2 | 2026-08-05 | **UI 정합(콘텐츠 불변)** — 페이지를 표준 문서형 2단 레이아웃([design_system §9-11](../core/design_system.md))으로 전환: 폭 1200 활용·TOC 사이드바·외곽 글래스 박스 제거(플랫 프로스). 히어로 태그라인을 랜딩 정본으로 정본화 | src/pages/SylphioPrivacy.jsx, .css |
| v1.3 | 2026-11-15 | **App Store 출시 전 정합화** — 앱 정본(`sylphio_mac/docs/Sylphio_PrivacyPolicy.md`, 2026-11-15 개정판) 10개 섹션 구조로 전면 교체(ko·en·ja). '데이터 무수집' 표현 폐기 → '개발사 서버 무수집'으로 범위 축소. 신규 고지: Google 웹 번역(옵트인), 로컬 Whisper 모델 다운로드, BYOK 3조건·Gemini Files API 48시간, 무료 등급 데이터 활용, 인앱 결제, 아동, 사용자 권리, 방침 변경. 문의처 matthew.shim@prisincera.com. 시행일은 출시일 확정 후 추가 | src/locales/*.json, src/data/seoMeta.mjs |
| v1.4 | 2026-11-15 | 앱 정본 15:51 갱신 반영 — 4항(Google 웹 번역) 사용 조건을 '온디바이스 번역을 쓸 수 없거나 **실패했을 때**'로, 예시에 'Apple 번역이 지원하지 않는 언어 조합' 추가(ko·en·ja). en은 정본 영문판대로 예시 괄호 신설 | src/locales/*.json |
| v1.5 | 2026-12-12 | **AI 전송 고지·진단 로그 문구 개정** (오너 승인 2026-12-12, ko·en·ja) — 5항에 전송 조건과 자동 전송(Google Gemini 선택 + 녹음 켬), 자막 동반 전송, 보관 기록으로 다시 만들 때의 전송을 명시하고 중복된 전송 경로 문장을 삭제. 2항 로컬 정밀 회의록 조건을 'Google Gemini로 만들지 않을 때'로, 진단 로그를 '대화 내용·기기 이름 미기록, 이번·직전 실행분만 보관'으로 변경. 소개 페이지·API 키 가이드의 전송 설명도 함께 맞춤. 최종 수정일·시행일은 게시일에 맞춰 별도 커밋 | src/locales/*.json, src/data/legalDates.mjs |
| v1.6 | 2026-12-18 | **정본 7-3·커밋 1 반영(1번, 시행일은 무료화 병합일에 2번과 함께)** — 4항(Google 웹 번역) 삭제·뒤 항 번호 당김(10→9개 섹션), 3항 번역 문장의 macOS 조건 삭제, Apple 번역 사용·성능 정보 문장 추가(ISO SEC-1218-12, 오너 "권장대로" 12/18). 가이드 geminiFreeDesc의 Google 웹 번역 괄호와 seoMeta /legal/sylphio 설명의 "Google 웹 번역"도 삭제. 유료(Pro) 표현은 무료화 병합일에 2번으로 고친다(ISO: 처리방침이 코드보다 앞서지 않게) | src/locales/*.json, src/data/legalDates.mjs, src/data/seoMeta.mjs |
| v1.7 | 2026-12-18 | **정본 커밋 2 반영(2번, 1.0 완전 무료)** — 3항 결제(Pro 구매·복원) 항목 삭제, 4항 제목 "Pro BYOK"→"BYOK", 4항 첫 문장의 "Pro에서" 삭제(ko·en·ja). 정본 laneA/privacy-cc5h 54e38065 대조. 게시·시행일은 처리방침에 영향을 주는 마지막 앱 병합 뒤 한 번 | src/locales/*.json |
| v1.8 | 2026-12-18 | **정본 db10582 반영(BYOK 동의·Gemini 무료 등급 사람 검토)** — 4항 첫 문장에 전송 동의와 "동의는 업체마다 따로", 참고 문장에 "사람이 검토할 수도" 추가(ko·en은 정본 글자 그대로, ja는 웹 번역). 정본 sha256 e20bab16…b1384 | src/locales/*.json |
| v1.9 | 2026-12-18 | **정본 4865012 반영(크래시 보고)** — 3항에 크래시 보고 항목 추가(ko·en은 정본 글자 그대로, ja는 웹 번역, 오너 "권장대로" 12/18). 4항 "회의록 요약" 문장도 정본 글자로 맞춤(40d9793). 정본 sha256 6375b37a…0e41c | src/locales/*.json |
| v2.0 | 2026-12-29 | **정본 56bc9e1(정본 커밋 3) 반영 — 시행·최종 수정 2026-12-30, 4항 동의 철회·App Store 라벨** — 4항 첫 항목 뒤에 동의 철회 문단, 4항 끝에 App Store 라벨 문단(ko·en은 정본 글자 그대로, ja는 ISO 통과 번역본 cm/20261221_sylphio_privacy_two/privacy_two_sentences_v1.md, SEC-1221-14, PD 12/29). intro 최종 수정일을 2026-12-30으로(ko·en·ja), ko·en intro에 개정 사유(2026-12-30) 한 줄을 정본 글자 그대로, `legalDates.mjs` sylphio 시행일 2026-12-30. 개정 사유 문장은 오너 승인 전이라 승인 뒤 병합(PD). 정본 sha256 c819b1c3…8caf4 | src/locales/*.json, src/data/legalDates.mjs |

---

## 정본과 반영 위치

- **정본(단일 진실 원천):** `sylphio_mac/docs/Sylphio_PrivacyPolicy.md` — 앱 내 방침·App Store Connect 개인정보 라벨과 글자 단위로 같아야 한다. 웹은 이 문서를 따르며, 문구를 바꿀 때는 정본을 먼저 고친다.
- **웹 반영본:** `src/locales/{ko,en,ja}.json`의 `sylphio.privacy` (`intro` + `sections[{title, content?, bullets?}]`). 렌더링은 `SylphioPrivacy.jsx` + `SylphioDocShell`이 하며 섹션 수가 바뀌어도 코드 변경이 필요 없다.
- **섹션 구성(9):** 핵심 원칙 · 기기 안에서 처리·저장되는 데이터 · Apple이 처리하는 데이터 · 선택 기능: BYOK · 로컬 음성 인식 모델 다운로드 · 아동 · 사용자의 권리 · 방침 변경 · 문의.
- **로케일 차이:** 아동 연령은 정본대로 ko `만 14세`, en·ja `13 (14 in Korea)`. 일본어판은 정본에 원문이 없어 한국어판을 번역했다(원어민 검토 권장).
- **시행일:** 정본의 `[출시일]`이 확정되면 `intro` 마지막 줄에 추가한다. 그 전까지 `intro`에는 최종 수정일만 적고, 약관 센터의 시행일은 `src/data/legalDates.mjs`의 값을 쓴다. 개정할 때는 두 곳을 게시일로 함께 바꾼다.
- **히어로(제목·태그라인·다운로드 버튼·요구사항)는 수정 금지 영역**이라 본문만 바꿨다.
