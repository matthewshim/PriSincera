---
status: active
domain: Sylphio
last_updated: 2026-12-29
version: v2.1
target_files:
  - src/pages/ApiKeyGuide.jsx
  - src/pages/ApiKeyGuide.css
  - src/components/byok/ByokGuideBody.jsx
  - src/components/layout/SylphioDocShell.jsx
---

# Sylphio API Key 연동 가이드

## Revision History

| Version | Date | Description | Impact Area |
| :--- | :--- | :--- | :--- |
| v1.0 | 2026-06-02 | 실피오 Pro 버전 API 키 가이드 매뉴얼 최초 정의 | docs/sylphio/ |
| v1.1 | 2026-06-16 | 영어/한국어 무료 지원 범위 현행화 및 API 호출 구조(요약 시 1회 호출) 최신화 | docs/sylphio/ |
| v1.2 | 2026-07-13 | 무료 일일 쿼터 현실화·정밀 회의록(오디오 업로드) 고지·Gemini 2.5/OpenAI 역할 구분 반영(라이브 정합) | src/pages/SylphioApiKeyGuide.jsx |
| v1.3 | 2026-08-05 | **UI 정합(콘텐츠 불변)** — 페이지를 표준 문서형 2단 레이아웃([design_system §9-11](../core/design_system.md))으로 전환: 폭 1200 활용·TOC 사이드바·본문 4단 중첩 박스 제거(플랫화). 히어로 태그라인을 랜딩 정본("듣는 순간 자막이 되는…")으로 정본화 | src/pages/SylphioApiKeyGuide.jsx, .css |
| v1.4 | 2026-11-15 | **웹 지면 디자인·문구 개정** ([guide_design_revision_plan](guide_design_revision_plan.md)) — 히어로는 그대로 두고 본문만 개정: Gemini·OpenAI를 순서(1·2)가 아닌 **선택지(Option A·B)**로 재구성하고 '하나만 발급하면 된다' 안내 추가, 콘텐츠 최종 확인일 표기, 과장 표현·톱니바퀴 이모지 제거(ko·en·ja). 요금·한도 수치는 **미재확인**(별도 사실 확인 과제) | src/pages/SylphioApiKeyGuide.jsx, .css, src/locales/*.json |
| v1.5 | 2026-11-15 | **앱 동작 정합(App Store 출시 전)** — 앱 연동 단계를 실제 화면으로 정정: 'AI 엔진 (BYOK)' 탭·실시간 통역 스위치·다국어 자동 감지는 존재하지 않음 → 'Pro 라이선스' 탭, 'AI 요약 보고서에 외부 전문 AI 엔진 사용 (BYOK)' 스위치, '유효성 검사'. 실시간 자막 번역은 API Key를 쓰지 않고 Apple 온디바이스 번역(Google 웹 번역은 옵트인 보조). Gemini 무료 등급 데이터 활용 고지 추가, Gemini 소개의 '비용 없이'를 'API 비용 없이'로(BYOK는 Pro 구매 필요). en·ja의 앱 UI 라벨은 번역 추정치 — 앱 현지화 라벨 확인 필요 | src/locales/*.json |
| v1.6 | 2026-11-15 | **앱 1.0 한국어 화면 전용 대응(앱 인수인계 K·3-1항)** — en·ja 앱 설정 단계(appStep2~5·7)·FAQ1의 화면 이름을 앱의 한국어 표기 그대로 적고 뜻을 괄호로 병기('Pro 라이선스'·'유효성 검사'·'대상 AI 모델 선택' 등), 정밀 회의록·정밀 재생성도 동일. en·ja 본문 상단에 화면 언어 안내(uiLangNotice). ko appStep5를 실제 화면('대상 AI 모델 선택', 모델 3종)으로 정정. 랜딩 가격 각주 아래 en·ja 화면 언어·무료 번역 범위 안내 추가(히어로 불변) | src/locales/*.json, src/pages/SylphioApiKeyGuide.jsx, src/pages/SylphioLanding.jsx |
| v1.7 | 2026-12-12 | **정밀 회의록 전송 설명 정정** — 녹음과 함께 자막도 전송되고, Google Gemini를 선택하고 녹음을 켜면 자동으로 전송·생성된다는 점을 개요와 Gemini 동작 특징에 반영. 다른 내용은 그대로 | docs/sylphio/, src/locales/*.json |
| v1.8 | 2026-12-14 | **버튼 이름 정정** — 앱에 없는 '정밀 재생성'을 실제 이름인 '정밀 재분석'으로 고치고, 누르는 자리('대화 기록')를 가이드 화면 문구(ko·en·ja)에도 적음 | docs/sylphio/, src/locales/*.json |
| v1.9 | 2026-12-18 | **1.0 완전 무료 정합** — 머리말 "Pro 라이선스 사용자들이"와 Part 3 안내의 "Pro 라이선스를 획득하거나"를 뺐다(12/12 오너 확정, 처리방침 2번과 같은 날 게시). 이력 줄의 Pro 언급은 기록이라 그대로. 같은 판에서 Part 3의 "무료 제공 범위 안내" 상자(기본 무료는 영어·한국어만)도 지웠다 — 무료화 1단계 병합 뒤에는 언어 제한이 없어 사실과 다르다 | docs/sylphio/ |
| v2.0 | 2026-12-23 | **앱 탭 이름 정합** — 앱 설정의 탭이 'Pro 라이선스'에서 'AI 연결'로 바뀌어 가이드 화면 3단계(ko·en·ja appStep3)를 고침(en·ja는 한국어 화면 이름에 뜻을 괄호로, v1.6 방식, WL:wLWrMA2YkFBE680s1uUk). 같은 판에서 Part 3 본문 3·4단계의 옛 이름('AI 엔진 (BYOK)' 탭·'AI PRO 실시간 통역 엔진 활성화' 스위치 — v1.5에서 없다고 확인한 이름)을 화면 문구와 같게 맞춤 | src/locales/, docs/sylphio/ |
| v2.1 | 2026-12-29 | **앱 스위치 이름 정합** — Part 3 4단계의 스위치 이름을 앱 글자 '회의록에 내 AI 키 사용 (BYOK)'로 고침(가이드 화면 appStep4 ko·en·ja와 같은 판, 3859e60 병합). content/sylphio-guide-ai-tab의 v1.9 줄(탭 이름 'AI 연결')은 v2.0과 같은 내용이라 v2.0에 합침 | docs/sylphio/, src/locales/ |

---

본 문서는 Sylphio(실피오) 사용자가 개인용 API Key를 연동하여 최고 품질의 **AI 회의 요약 보고서 및 Action Items(AI Executive Summary)** 기능을 최고 품질(Gemini, OpenAI)로 한계 없이 누릴 수 있도록 돕는 **AI 서비스별 API 키 발급 및 요금제 연동 기술 안내 매뉴얼**입니다.

> [!NOTE]
> **BYOK (Bring Your Own Key) 아키텍처의 장점**
> Sylphio는 사용자 개인이 소유한 API Key를 직접 입력하는 안전한 방식(BYOK)을 사용합니다. 모든 AI 처리는 중간 중개 서버를 전혀 거치지 않고 사용자의 기기와 AI 제공사의 보안 엔드포인트 간에만 이뤄집니다. 실시간 자막 요약 시에는 대화 텍스트가, Google Gemini를 선택하고 녹음을 켰다면 '정밀 회의록'을 위해 녹음된 오디오 파일(.m4a)과 자막이 사용자의 API Key로 Google에 자동 전송되며(보관된 기록으로 다시 만들 때도 같음), 저장된 키는 macOS의 최고 보안 금고인 **Secure Keychain**에 강력하게 암호화 보존됩니다.

---

## Part 1: Google Gemini API Key 발급 프로세스 (초강력 추천 / 무료 제공 가능)

Google Gemini는 뛰어난 번역 컨텍스트 이해도와 더불어 **압도적인 무료 혜택(Free Tier)**을 제공하여 Sylphio 사용 장벽을 극적으로 낮춰 줍니다.

### ❖ Step-by-Step 발급 절차
1. **Google AI Studio 접속**: 
   - 웹 브라우저를 열고 [Google AI Studio (aistudio.google.com)](https://aistudio.google.com/)에 접속하여 개인 구글 계정으로 로그인합니다.
2. **API Key 관리자 이동**:
   - 좌측 상단 사이드바 메뉴의 **`Get API key`** 버튼을 클릭합니다.
3. **API Key 생성**:
   - 화면 중앙의 **`Create API key`** 버튼을 클릭합니다.
   - 나타나는 팝업에서 **`Create API key in new project`** (또는 기존에 프로젝트가 있다면 기존 프로젝트 선택)를 클릭합니다.
4. **키 보관 및 복사**:
   - 생성 완료 즉시 제공되는 복사 버튼을 눌러 **`AIzaSy...`**로 시작하는 고유 API Key 문자열을 메모장 등에 안전하게 임시 보관합니다. (이 창을 닫으면 다시는 키를 확인하거나 복사할 수 없으므로 주의하십시오.)

### ❖ Gemini 요금제 정보 및 Free Tier 한도
* **무료 버전 (Free Tier)**: 
  - **비용**: 100% 무료
  - **지원 한도**: 모델별 분당 요청 수(RPM)와 함께, 무료 등급에는 일일 요청 한도(대략 하루 수십 회 수준)가 적용됩니다.
  - **동작 특징**: **[중요]** 실시간 자막 번역은 API Key 쿼터를 소모하지 않도록 무료 Google 번역 및 온디바이스 로컬 엔진으로 고정 작동합니다. 사용자 API Key는 ① 세션 종료 후 실시간 회의록 요약 생성, ② **정밀 회의록(녹음 오디오 재분석, Gemini 2.5 멀티모달)** 생성 시 호출됩니다. Google Gemini를 선택하고 녹음을 켰다면 정밀 회의록은 자동으로 만들어집니다. 특히 정밀 회의록은 오디오를 업로드하는 큰 호출이므로 무료 등급에서 하루에 여러 번 반복하면 일일 한도(429 RESOURCE_EXHAUSTED)에 도달할 수 있으며, 이 경우 한도가 회복된 뒤 '대화 기록'에서 **정밀 재분석**으로 다시 시도할 수 있습니다.
* **유료 버전 (Pay-as-you-go)**:
  - 분당 15회 이상의 초고속 다량 발화나 제한 없는 인식을 원할 경우 유료 종량제를 등록할 수 있습니다. 요금은 사용한 텍스트의 글자 수(Token) 단위로 매겨지며, 100만 토큰당 약 0.075달러(약 100원) 수준으로 상상을 초월할 만큼 저렴합니다.

---

## Part 2: OpenAI API Key 발급 프로세스 (고성능 통역 전문가용)

OpenAI의 GPT-4o-mini 엔진은 뛰어난 대화 요약 능력과 고속 응답성을 갖추어 회의록 텍스트 요약에 적합합니다. (녹음 오디오를 재분석하는 정밀 회의록은 Google Gemini 멀티모달 전용입니다.)

### ❖ Step-by-Step 발급 절차
1. **OpenAI API 플랫폼 접속**:
   - [OpenAI API Platform (platform.openai.com)](https://platform.openai.com/)에 접속하여 가입 후 로그인합니다.
2. **API Keys 메뉴 진입**:
   - 좌측 내비게이션 바에서 열쇠 모양 아이콘인 **`API keys`** 메뉴를 선택합니다.
3. **API Key 생성**:
   - 화면 우측 상단의 **`+ Create new secret key`** 버튼을 클릭합니다.
   - 키의 식별용 이름(예: `Sylphio`)을 작성한 뒤 **`Create secret key`**를 클릭합니다.
4. **키 즉시 저장**:
   - 화면에 표시되는 **`sk-proj-...`**로 시작하는 고유 비밀 키를 즉시 복사하여 안전한 곳에 백업합니다. (구글과 마찬가지로 팝업창을 닫은 이후에는 전체 비밀 키를 다시 볼 수 없습니다.)

### ❖ OpenAI 핵심 유의사항: 결제 크레딧 사전 충전 (Prerequisite)
* **신규 계정 발급 후 미동작 오류 해결**:
  - OpenAI는 구글과 달리 **무료 체험용 Credit이 만료되었거나 비어있을 경우, API Key를 생성하여 앱에 연동하더라도 인식을 개시하자마자 즉각 번역 에러(`429 You exceeded your current quota`)를 반환**하며 번역이 영구 묵살됩니다.
  - 이를 해결하기 위해 반드시 **크레딧 사전 충전(Pre-paid Billing)**을 완료해야 합니다:
    1. 좌측 메뉴의 **`Settings > Billing`**으로 이동합니다.
    2. **`Add to balance`** 또는 **`Payment methods`**를 클릭하고 해외 결제가 가능한 카드를 등록합니다.
    3. **최소 5달러($5)** 크레딧을 사전 충전해 둡니다.
* **요금제 정보 (GPT-4o-mini 기준)**:
  - **입력 토큰당 비용**: $0.150 / 1M tokens
  - **출력 토큰당 비용**: $0.600 / 1M tokens
  - **동작 특징**: **[중요]** 실시간 자막 번역은 무료 Google 번역 및 온디바이스 로컬 엔진으로 고정 작동하여 크레딧을 소모하지 않습니다. OpenAI API Key는 세션 종료 후 **회의록 텍스트 요약** 생성 시 호출됩니다. (녹음 오디오를 재분석하는 정밀 회의록은 Google Gemini 멀티모달 전용이며 OpenAI 키를 사용하지 않습니다.)

---

## Part 3: Sylphio 앱 내 API Key 최종 연동 가이드

1. macOS에 단독 설치된 **`Sylphio.app`**을 기동합니다.
2. 대기 화면 우측 상단의 **설정 기어 버튼**을 클릭하여 환경설정 창을 엽니다.
3. 좌측 탭 메뉴에서 **`AI 연결`**을 선택합니다.
4. **`회의록에 내 AI 키 사용 (BYOK)`** 스위치를 **ON(켬)** 상태로 전환합니다. 켜면 나타나는 전송 안내를 API Key 입력 전에 확인합니다.
5. 유저가 선호하는 AI 엔진 플랫폼(Google Gemini 또는 OpenAI)을 선택합니다.
6. 복사해 두었던 API Key 문자열을 마우스 우클릭하여 붙여넣기(`CMD + V`) 합니다.
7. **`API Key 연동 성공 및 활성화`** 표시를 확인한 뒤 설정창을 닫습니다.
8. 이제 대기 화면 상단 출발어 오버레이를 클릭하면 **`자동 감지 (Auto-Detect)`** 옵션의 제한이 정상 해제되어 선택할 수 있으며, 무료 기반의 실시간 다국어 번역과 연동된 API Key를 활용한 AI 퀄리티의 고품격 회의록 요약 보고서가 완벽 가동됩니다!

---

## Part 4: 긴급 장애 극복 및 트러블슈팅 (Troubleshooting)

### Q1. "설정에서 AI 번역을 활성화하세요" 또는 "번역 에러" 가 계속 발생합니다.
* **원인**: 입력하신 API Key 내부에 불필요한 공백 문자나 줄바꿈(`\n`)이 섞여 들어갔거나, 키 자체가 유효하지 않을 때 발생합니다.
* **해결법**: 키 입력란을 완전히 비운 후, 메모장에 키를 한 번 붙여넣어 공백이 없는지 확인하고 다시 한 번 복사하여 깨끗하게 입력해 주십시오.

### Q2. OpenAI Key를 넣었는데 계속 "Quota Exceeded" 에러가 뜹니다.
* **원인**: 사용 중인 OpenAI 플랫폼 계정에 사전 충전된 Balance(달러 크레딧)가 `0`인 상태이거나, 예전에 등록했던 카드 결제 정보가 만료되어 계정이 일시 잠금 상태일 때 발생합니다.
* **해결법**: [OpenAI Billing](https://platform.openai.com/settings/organization/billing/overview) 페이지로 이동하여 충전 잔액이 남아 있는지 재차 확인하시고 최소 5달러를 결제/충전해 두셔야 정상 가동됩니다.
