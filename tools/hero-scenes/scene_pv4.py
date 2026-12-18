# PV 줌아웃 서재 — 새 폭 구간 장면(S·M·L) · WL:BPWtl3Mv2tFh9fBl5lGV
# 저장소 사본 scenes.pv() 를 그대로 쓰고 세 값만 구간별로 바꾼다(그림 값은 그대로):
#   ① preserveAspectRatio 를 왼쪽 고정(xMinYMax slice)으로
#   ② 주간 표찰 위치 tx — 구간 가장 좁은 폭에서도 보이게(S: 360×.62 · M: 600×.62 · L: x 680–749, 칸 가운데 대신 TX 714 에 고정)
#   ③ 조명을 낮추는 글자 쪽 경계 fx — L 은 글자 블록 끝 600 + 24 = 624(지금은 컨테이너 왼쪽 + 640)
# 출력: pv_{S,M,L}.svg → raster_pv4.mjs 로 2배 해상도 AVIF·WebP.
import os, sys, inspect, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scenes

OUT = os.environ.get('HERO_SCENES_OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pv')
os.makedirs(OUT, exist_ok=True)

src = inspect.getsource(scenes.pv)
src = src.replace('def pv(W, mob):', 'def pv4(W, mob, TX=None, FX=None):')
a = 'H, F, cl, fx = geom(W, mob); R = random.Random(7)'
assert src.count(a) == 1
src = src.replace(a, a + '\n    if FX is not None: fx = FX')
b = "tx = (fx+300) if not mob else W*.62"
assert src.count(b) == 1
src = src.replace(b, "tx = TX if TX is not None else ((fx+300) if not mob else W*.62)")
c = "px = tb+pil+bay/2-34"
assert src.count(c) == 1
src = src.replace(c, "px = (TX-34) if (TX is not None and not mob) else tb+pil+bay/2-34")   # L: 표찰을 칸 가운데가 아닌 TX 에(769 에서도 보이게)
ns = dict(vars(scenes)); exec(src, ns); pv4 = ns['pv4']

BANDS = {'S': (600, True, 360*.62, None), 'M': (768, True, 600*.62, None), 'L': (1280, False, 714, 624)}

if __name__ == '__main__':
    for k, (W, mob, TX, FX) in BANDS.items():
        s = pv4(W, mob, TX, FX).replace('xMidYMax slice', 'xMinYMax slice')
        p = os.path.join(OUT, f'pv_{k}.svg'); open(p, 'w').write(s); print(p, len(s))
