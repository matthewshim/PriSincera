# Sylphio D안 — 새 폭 구간 장면(S·M·L·1440·1920) · WL:BPWtl3Mv2tFh9fBl5lGV
# 오너 승인(12/18 "제안대로 진행"): 휴대폰은 자막 띠를 당긴 구도. 자막은 읽힘 기준(다이어리 오늘 줄과 같은 기준)을 넘는다.
#   읽힘 기준(Pretendard): 영어 x-height ≥ 8px(x 비율 .53 → 15.1px 이상), 한글 몸 높이 ≥ 14px(몸 비율 .872 → 16.1px 이상)
#   → 영어 15.5px(x 8.2) · 한글 16.5px(몸 14.4). 장면은 배율 1이라 그린 크기가 화면 크기다.
# 구간: S ≤599 → 600×520 · M 600–768 → 768×520(둘 다 왼쪽 고정, 자막 띠 가까이 보기)
#       L 769–1279 → 1280×600 왼쪽 고정: 창을 글자 끝 + 24(x 624) 오른쪽에, 769 에서 들어가는 크기(폭 140)
#       1440·1920 → 지금 배치 그대로, 자막만 영어 13→15.5 · 한글 16→16.5
# 도착 동작 표식: L·1440·1920 은 scene_sy.py 그대로(hs-sy-wave · hs-sy-flow · hs-sy-sub).
# S·M 은 hs-sy-wave(오버레이 마이크 막대) · hs-sy-sub 만 — 화자 칸 파장·흐름선은 글자 뒤라 뺐다(전달 README 4절 ②–④).
# 실행 순서: scene_sy.py 다음에 이 파일(1440·1920 을 자막 크기 바꾼 판으로 덮어쓴다).
import math, random, os, sys, inspect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scene_sy
from scene_sy import person, DEFS, desk, FONT, SRC, DST
from scenes import f, svg_open, floor_edge, SAP, geom

OUT = os.environ.get('HERO_SCENES_OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'components', 'common', 'scenes')
os.makedirs(OUT, exist_ok=True)
FS_EN, FS_KO = 15.5, 16.5

# ── 1440·1920: 지금 그림 + 자막 크기만 ──
src = inspect.getsource(scene_sy.laptop).replace('def laptop(', 'def laptop_xl(')
a = "fs1, fs2 = sw*13/600, sw*16/600"
assert src.count(a) == 1
src = src.replace(a, f"fs1, fs2 = ({FS_EN}, {FS_KO}) if not mob else (sw*13/600, sw*16/600)")
ns = dict(vars(scene_sy)); exec(src, ns); laptop_xl = ns['laptop_xl']

def sy_xl(W):
    H, F, cl, fx = geom(W, False)
    sw = 600; sx = W-(W-1200)/2-sw-10
    o = [svg_open(W, H, DEFS), f'<rect width="{W}" height="{H}" fill="url(#syWall)"/>', desk(W, H, F), laptop_xl(W, H, F, sx, sw, False, True)]
    cx = sx-150
    o.append(f'<ellipse cx="{f(cx+22)}" cy="{F+4}" rx="34" ry="5" fill="#000" opacity=".5"/><rect x="{f(cx)}" y="{F-46}" width="44" height="46" rx="5" fill="#2A2D35"/><rect x="{f(cx)}" y="{F-46}" width="44" height="3" rx="1.5" fill="#3D414C"/><path d="M{f(cx+44)} {F-36} q16 2 14 14 q-2 10 -14 10" fill="none" stroke="#2A2D35" stroke-width="5"/>')
    o.append(floor_edge(W, F, SAP).replace('#2A1F15', '#1A1C22'))
    o.append('</svg>')
    return ''.join(o), dict(win=[round(sx), round(F-14-sw*.625), round(sx+sw), F-14])

# ── L: 작은 창(769 에서 들어가는 크기) ──
def sy_l(W=1280, sx=624, sw=140):
    H, F = 600, 528
    o = [svg_open(W, H, DEFS).replace('xMidYMax slice', 'xMinYMax slice'), f'<rect width="{W}" height="{H}" fill="url(#syWall)"/>', desk(W, H, F),
         scene_sy.laptop(W, H, F, sx, sw, True, True)]
    cx = sx+sw+44   # 찻잔은 창 오른쪽(글자 쪽으로 가지 않게), 창 크기에 맞춰 0.45배
    o.append(f'<g transform="translate({f(cx)} {F}) scale(.45)"><ellipse cx="22" cy="4" rx="34" ry="5" fill="#000" opacity=".5"/><rect x="0" y="-46" width="44" height="46" rx="5" fill="#2A2D35"/><rect x="0" y="-46" width="44" height="3" rx="1.5" fill="#3D414C"/><path d="M44 -36 q16 2 14 14 q-2 10 -14 10" fill="none" stroke="#2A2D35" stroke-width="5"/></g>')
    o.append(floor_edge(W, F, SAP).replace('#2A1F15', '#1A1C22'))
    o.append('</svg>')
    return ''.join(o), dict(win=[sx, round(F-10-sw*.625), sx+sw, F-10])

# ── S·M: 자막 띠 가까이 보기 ──
def closeup(W, ox, ow):
    H, F = 520, 472; R = random.Random(3)
    sx, sy, sr = 8, 188, 16            # 화면(베젤) — 오른쪽은 화면 밖으로 이어진다
    b = 10; dx, dy = sx+b, sy+b; dw = W+60-dx; dh = F-12-dy
    o = [svg_open(W, H, DEFS).replace('xMidYMax slice', 'xMinYMax slice'), f'<rect width="{W}" height="{H}" fill="url(#syWall)"/>', desk(W, H, F)]
    o.append(f'<ellipse cx="{f(ox+ow*.45)}" cy="{f(sy+dh*.55)}" rx="{f(ow*1.05)}" ry="{f(dh*.8)}" fill="url(#syGlow)"/>')
    o.append(f'<ellipse cx="{f(ox+ow*.45)}" cy="{F+8}" rx="{f(ow*.8)}" ry="12" fill="url(#syDeskGlow)"/>')
    o.append(f'<rect x="{sx}" y="{sy}" width="{W+80}" height="{F-6-sy}" rx="{sr}" fill="#0A0B0F" stroke="#2C313C" stroke-width="1"/>')
    o.append(f'<rect x="{dx}" y="{dy}" width="{f(dw)}" height="{f(dh)}" rx="4" fill="#12141B"/>')
    # 참가자 칸(위는 글자 뒤 — 가림막 아래 배경)
    g = 8; th = 128; tw = 176; cols = ['#2B3A4E', '#3B3346', '#2F4038', '#463A2E', '#33384A']
    tiles = []
    for r in range(2):
        for c in range(int((dw)//(tw+g))+1):
            x = dx+g+c*(tw+g); y = dy+g+r*(th+g)
            if y > F-20: continue
            o.append(person(x, y, tw, th, cols[(r*3+c) % 5], R)); tiles.append((x, y))
    # 글자 뒤 칸은 배경으로 눌러 둔다(위 짙게 → 오버레이 위에서 0)
    o.append(f'<defs><linearGradient id="syFadeTop" gradientUnits="userSpaceOnUse" x1="0" y1="{sy}" x2="0" y2="{F-12-60-8}"><stop offset="0" stop-color="#07080C" stop-opacity=".9"/><stop offset="1" stop-color="#07080C" stop-opacity="0"/></linearGradient></defs>')
    o.append(f'<rect x="0" y="{sy}" width="{W+80}" height="{F-6-sy}" fill="url(#syFadeTop)"/>')
    # 자막 오버레이(주인공 — 글자 아래 띠 380–472 안)
    oh = 60; oy = F-12-oh
    o.append(f'<rect x="{f(ox)}" y="{f(oy+4)}" width="{f(ow)}" height="{oh}" rx="12" fill="#000" opacity=".55" filter="url(#syBlur)"/>')
    o.append(f'<rect x="{f(ox)}" y="{f(oy)}" width="{f(ow)}" height="{oh}" rx="12" fill="#090B13" fill-opacity=".94" stroke="{SAP}" stroke-opacity=".45"/>')
    mx = ox+20
    o.append(f'<circle cx="{f(mx)}" cy="{f(oy+oh/2)}" r="8" fill="none" stroke="{SAP}" stroke-width="1.5"/>')
    o.append('<g class="hs-sy-wave">')
    for i, hh in enumerate([4, 8, 5]):
        o.append(f'<rect x="{f(mx-3.5+i*3)}" y="{f(oy+oh/2-hh/2)}" width="1.6" height="{hh}" fill="{SAP}"/>')
    o.append('</g>')
    tx = ox+40
    o.append('<g class="hs-sy-sub">')
    o.append(f'<text x="{f(tx)}" y="{f(oy+24)}" font-family="{FONT}" font-size="{FS_EN}" fill="#C9CCD3">{SRC}</text>')
    o.append(f'<text x="{f(tx)}" y="{f(oy+47)}" font-family="{FONT}" font-size="{FS_KO}" font-weight="600" fill="{SAP}">{DST}</text>')
    o.append('</g>')
    o.append(floor_edge(W, F, SAP).replace('#2A1F15', '#1A1C22'))
    o.append('</svg>')
    return ''.join(o), dict(overlay=[round(ox), round(oy), round(ox+ow), round(oy+oh)], screen_top=sy, F=F)

def build():
    return {'S': closeup(600, 16, 336), 'M': closeup(768, 24, 372), 'L': sy_l(), '1440': sy_xl(1440), '1920': sy_xl(1920)}

if __name__ == '__main__':
    import json
    meta = {}
    for k, (s, box) in build().items():
        p = os.path.join(OUT, f'sy_d_{k}.svg'); open(p, 'w').write(s); meta[k] = dict(box, bytes=len(s)); print(p, len(s), box)
