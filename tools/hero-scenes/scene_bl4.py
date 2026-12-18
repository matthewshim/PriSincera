# BL 과정 벽 — 새 폭 구간 장면(S·M·L) · WL:BPWtl3Mv2tFh9fBl5lGV (히어로 점검 2판 승인 12/18 "제안대로 진행")
# 저장소 사본(scene_bl.py, 도착 동작 표식 hs-* 포함)의 그림 함수를 그대로 쓰고 배치만 구간별로 정한다.
# 구간: S ≤599 → 600×520 · M 600–768 → 768×520 · L 769–1279 → 1280×600. 셋 다 왼쪽 고정(xMinYMax slice), 배율 1.
#   S: 360 폭 안에 주인공(카드 줄·도면)을 다 넣는다(가장 좁은 휴대폰에서도 잘리지 않게). 600까지는 흐린 배경 카드.
#   M: 600 폭 안에 주인공. 카드 줄 위끝 ≥ 380(휴대폰 주인공 띠 380–472, 글자 아래).
#   L: 카드 벽 왼끝 ≥ 628(1279에서 글자 블록 끝 600 + 24 이후 — 769–1279 어디서나 글자와 겹치지 않음).
# 1440·1920 은 지금 장면 그대로(scene_bl.py).
import math, random, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scenes import f, floor_edge, GOLD, svg_open
from scene_bl import card, arrow, drawing, hs, DEFS

OUT = os.environ.get('HERO_SCENES_OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'components', 'common', 'scenes')
os.makedirs(OUT, exist_ok=True)

def svg_l(W, H):   # 왼쪽 고정
    return svg_open(W, H, DEFS).replace('xMidYMax slice', 'xMinYMax slice')

def bench(W, H, F, mob, bx=None):
    o = [f'<rect x="0" y="{F}" width="{W}" height="{H-F}" fill="url(#blBench)"/>',
         f'<rect x="0" y="{F+2}" width="{W}" height="{8 if not mob else 6}" fill="#4A3725"/><rect x="0" y="{F+10 if not mob else F+8}" width="{W}" height="1" fill="#000" opacity=".5"/>']
    if bx is not None:
        o.append(f'<g transform="translate({f(bx)} {F+3}) rotate(-2)"><rect width="150" height="5" rx="1" fill="#C8B89A"/><rect width="150" height="1" fill="#fff" opacity=".3"/>'
                 + ''.join(f'<rect x="{6+i*9}" y="0" width=".8" height="{3 if i % 2 else 4}" fill="#3A3226"/>' for i in range(16)) + '</g>')
        o.append(f'<g transform="translate({f(bx+190)} {F+5}) rotate(2)"><rect width="110" height="4" rx="2" fill="#D9A441"/><path d="M110 0 L120 2 L110 4Z" fill="#E8D2B0"/><path d="M117 1.4 L120 2 L117 2.6Z" fill="#333"/></g>')
    o.append(floor_edge(W, F, GOLD))
    return ''.join(o)

def mobile(W, s, gx, x0, dw, dh, bg, gapF=28, top=380):
    """한 줄 카드 흐름 → 도면. 주인공 x 범위 = x0 … 도면 오른끝."""
    H, F = 520, 472; R = random.Random(11)
    o = [svg_l(W, H), f'<rect width="{W}" height="{H}" fill="url(#blWall)"/><rect width="{W}" height="{F}" filter="url(#blNoise)"/><rect width="{W}" height="{H}" fill="url(#blLight)"/>']
    for x, yy, k in bg:
        o.append('<g opacity=".32">'+card(R, x, yy, 50, k, 'keep')+'</g>')
    y = F-s-gapF
    seq = [('list', 'keep'), ('wire', 'drop'), ('flow', 'keep'), ('wire', 'pick')]
    xs = [x0+i*gx for i in range(len(seq))]
    o.append(hs(4, f'<ellipse cx="{f(xs[3]+s/2)}" cy="{f(y+s/2)}" rx="{f(s*1.35)}" ry="{f(min(s*1.15, y+s/2-top))}" fill="url(#blPick)"/>', 'hs-pick'))  # 빛도 주인공 띠(380–472) 안
    for i in range(len(seq)-1):
        o.append(hs(i+1, f'<g opacity="{.5 if seq[i+1][1] == "drop" else .95}">'+arrow(R, xs[i]+s+2, y+s/2, xs[i+1]-3, y+s/2, bend=5, w=1.5)+'</g>'))
    for i, (k, st) in enumerate(seq):
        o.append(hs(i, card(R, xs[i], y, s*(1.08 if st == 'pick' else 1), k, st)))
    ddx = xs[3]+s*1.08+gx-s-4; ddy = F-dh-6
    o.append(hs(5, arrow(R, xs[3]+s*1.1, y+s*.5, ddx+6, ddy+dh*.3, col='#E5B25D', w=1.8, bend=6)+drawing(ddx, ddy, dw, dh, rot=-3)))
    o.append(bench(W, H, F, True))
    o.append('</svg>')
    box = dict(subj_x0=x0, subj_x1=round(ddx+dw+6), subj_y0=round(min(y, ddy)-8), F=F)
    return ''.join(o), box

def desktop_L(W=1280, x0=628, gx=100):
    H, F = 600, 528; R = random.Random(11); s = 64; gy = 118; y0 = 120
    o = [svg_l(W, H), f'<rect width="{W}" height="{H}" fill="url(#blWall)"/><rect width="{W}" height="{F}" filter="url(#blNoise)"/><rect width="{W}" height="{H}" fill="url(#blLight)"/>']
    cells = [(0, 0, 'wire', 'drop'), (0, 1, 'list', 'keep'), (1, 1, 'flow', 'keep'), (1, 0, 'branch', 'keep'), (1, 2, 'wire', 'drop'),
             (2, 1, 'wire', 'keep'), (2, 0, 'wire', 'drop'), (2, 2, 'screens', 'keep'), (3, 2, 'chart', 'drop'), (3, 0, 'list', 'drop'),
             (3, 1, 'wire', 'pick')]
    pos = {(c, r): (x0+c*gx+R.uniform(-5, 5), y0+r*gy+R.uniform(-7, 7)) for c, r, _, _ in cells}
    pos = {k: (max(x0, v[0]), v[1]) for k, v in pos.items()}   # 왼끝은 x0 밖으로 나가지 않는다
    drops = {(c, r) for c, r, _, st in cells if st == 'drop'}
    edges = [((0, 1), (0, 0)), ((0, 1), (1, 1)), ((1, 1), (1, 0)), ((1, 1), (1, 2)), ((1, 1), (2, 1)), ((1, 0), (2, 0)),
             ((2, 1), (2, 2)), ((2, 2), (3, 2)), ((2, 0), (3, 0)), ((2, 1), (3, 1))]
    step = {(0, 1): 0, (0, 0): 1, (1, 1): 1, (1, 0): 2, (1, 2): 2, (2, 1): 2, (2, 0): 3, (2, 2): 3, (3, 1): 3, (3, 0): 4, (3, 2): 4}
    px, py = pos[(3, 1)]
    o.append(hs(5, f'<ellipse cx="{f(px+s/2)}" cy="{f(py+s/2)}" rx="100" ry="92" fill="url(#blPick)"/>', 'hs-pick'))
    for a, b in edges:
        (ax, ay), (bx, by) = pos[a], pos[b]
        cxa, cya, cxb, cyb = ax+s/2, ay+s/2, bx+s/2, by+s/2
        dx, dy = cxb-cxa, cyb-cya; d = math.hypot(dx, dy); ux, uy = dx/d, dy/d; m = s*.64
        o.append(hs(step[b], f'<g opacity="{.5 if b in drops else .95}">'+arrow(R, cxa+ux*m, cya+uy*m, cxb-ux*m, cyb-uy*m)+'</g>'))
    for c, r, k, st in sorted(cells, key=lambda t: (t[3] == 'pick', t[0])):
        x, y = pos[(c, r)]
        o.append(hs(step[(c, r)], card(R, x, y, s*(1.1 if st == 'pick' else 1), k, st)))
    dw, dh = 200, 146; dx0 = W-dw-40; dy0 = F-dh-4
    o.append(hs(6, arrow(R, px+s*1.12, py+s*.62, dx0+18, dy0+26, col='#E5B25D', w=2.2, bend=16)+drawing(dx0, dy0, dw, dh, rot=-3)))
    o.append(bench(W, H, F, False, bx=x0+30))
    o.append('</svg>')
    return ''.join(o), dict(subj_x0=x0, subj_x1=W, F=F)

# 옅은 배경 카드는 아래끝이 280 위에만 둔다(글 상세에서 히어로가 늘면 가림막이 280 아래로 옅어진다)
BG_S = [(214, 96, 'list'), (300, 150, 'wire'), (236, 210, 'branch'),
        (430, 120, 'wire'), (520, 210, 'list')]
BG_M = [(330, 92, 'list'), (430, 150, 'wire'), (520, 96, 'branch'), (612, 170, 'chart'), (690, 110, 'flow')]

def build():
    out = {}
    out['S'] = mobile(600, s=50, gx=66, x0=18, dw=78, dh=70, bg=BG_S)
    out['M'] = mobile(768, s=62, gx=88, x0=24, dw=97, dh=80, bg=BG_M, gapF=22)
    out['L'] = desktop_L()
    return out

if __name__ == '__main__':
    import json
    meta = {}
    for k, (s, box) in build().items():
        p = os.path.join(OUT, f'bl_{k}.svg'); open(p, 'w').write(s); meta[k] = dict(box, bytes=len(s)); print(p, len(s), box)
