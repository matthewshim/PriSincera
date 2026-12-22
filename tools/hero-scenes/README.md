# 히어로 장면 생성기 (WL:BPWtl3Mv2tFh9fBl5lGV, 히어로 4단계)

디자이너(BX & UX Designer) 생성 스크립트 사본. 그림 값은 바꾸지 않고 도착 동작용 class `hs-*` 표식만 더했다.
출력은 `src/components/common/scenes/`(환경 변수 `HERO_SCENES_OUT` 으로 바꿀 수 있다). 네트워크 호출 없음.

| 꼴 | 만드는 법 | 출력 |
|---|---|---|
| PV 서재 | `python3 tools/hero-scenes/scenes.py`(1440·1920) → `scene_pv4.py`(S·M·L, 디자이너 전달본 `deliver_scenes_pv_20261218` gen, sha 3135df82) → `pv/pv_{S,M,L,1440,1920}.svg` → `node tools/hero-scenes/raster-pv.mjs`(sharp, AVIF·WebP, 용량 한도 넘으면 실패) | `public/hero/pv_{S,M,L,1440,1920}.{avif,webp}` |
| BL 과정 벽 | `python3 tools/hero-scenes/scene_bl.py`(1440·1920) → `scene_bl4.py`(S·M·L, 디자이너 전달본 `deliver_scenes_bl_sy_20261218` gen, sha fbcef6f7) | `bl_{S,M,L,1440,1920}.svg` |
| Sylphio D안 | `python3 tools/hero-scenes/scene_sy.py` → `scene_sy4.py`(S·M·L, 1440·1920 은 자막 크기 바꾼 판으로 덮어씀, sha 76be6ad0) — **이 순서로** | `sy_d_{S,M,L,1440,1920}.svg` |
| 다이어리 | 디자이너 전달본 `2026-12-20_diary_hero_single/scenes_v6`(v6 '펼친 한 권', 시안 보고서 2판)을 **바이트 그대로** 복사, 파일 이름 `dy6_` → `dy_` 만 바꿈(ISO SEC-1220-05 H1 — 해시가 전달본과 같아야 한다). 도착 동작 표식은 전달본의 `class="dy-today"` 를 CSS 가 `.section-hero-scene .dy-today` 로 잡는다(복사 때 `hs-dy-today` 로 바꾸던 dy4 방식을 대신함). dy4 `deliver_dy4_v2_20261218` 을 대신함(WL:81mELE9cVgzvJAT7tefd). 휴대폰 S·M·Sn 7장은 `2026-12-22_diary_hero_mobile/deliver_mobile_v10_20261221`(책이 글자 뒤 배경, 이름까지 바이트 그대로, 해시는 전달본 SHA256SUMS, 맞춤 방식 xMaxYMax — WL:vCC7eFgKJkJz8EDrgk0w. `scenes_v7` 가운데 맞춤을 대신함), L·1440·1920 9장은 v6 그대로 | `dy_{ko,en,ja}_{S,M,L,1440,1920}.svg` + `dy_ja_Sn.svg` |

다이어리 손글씨는 글꼴 윤곽이라 생성에 글꼴 파일이 필요하다. 글꼴은 저장소에 넣지 않으므로(ISO SEC-1218-05 C6) 생성 스크립트(scene_dy3.py)도 여기 두지 않는다 — 다시 만들 때는 디자이너에게 요청한다.

폭 구간은 꼴마다 `src/components/common/heroBands.mjs` 가 정한다. 네 지면 모두 v4(≤599 S · 600–768 M · 769–1279 L · 1280–1899 1440 · ≥1900 1920, 다이어리 ja 389 미만 Sn). PV 래스터 <picture> 도 같은 표를 쓰고, S·M·L 은 왼쪽 아래 고정이다. BL·Sylphio·PV 다섯 벌은 위 순서로 다시 만들면 저장소 파일과 바이트 단위로 같다(12/18 확인, PV 는 래스터까지). 옛 390 출력은 뺐다.
