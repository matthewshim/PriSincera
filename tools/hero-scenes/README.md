# 히어로 장면 생성기 (WL:BPWtl3Mv2tFh9fBl5lGV, 히어로 4단계)

디자이너(BX & UX Designer) 생성 스크립트 사본. 그림 값은 바꾸지 않고 도착 동작용 class `hs-*` 표식만 더했다.
출력은 `src/components/common/scenes/`(환경 변수 `HERO_SCENES_OUT` 으로 바꿀 수 있다). 네트워크 호출 없음.

| 꼴 | 만드는 법 | 출력 |
|---|---|---|
| PV 서재 | `pv/pv_{1440,1920,390}.svg` → `node tools/hero-scenes/raster-pv.mjs`(sharp, AVIF·WebP, 용량 한도 넘으면 실패) | `public/hero/pv_*.{avif,webp}` |
| BL 과정 벽 | `python3 tools/hero-scenes/scene_bl.py` | `bl_*.svg` |
| Sylphio D안 | `python3 tools/hero-scenes/scene_sy.py` | `sy_d_*.svg` |
| 다이어리 | 디자이너 전달본 `deliver_dy3_20261218`(README sha 0ee4c987)을 그대로 복사, `class="dy-today"` → `hs-dy-today` 만 바꿈 | `dy_{ko,en,ja}_*.svg` |

다이어리 손글씨는 글꼴 윤곽이라 생성에 글꼴 파일이 필요하다. 글꼴은 저장소에 넣지 않으므로(ISO SEC-1218-05 C6) 생성 스크립트(scene_dy3.py)도 여기 두지 않는다 — 다시 만들 때는 디자이너에게 요청한다.
