# 저장소 사본(WL:BPWtl3Mv2tFh9fBl5lGV) — 그림 값 그대로, 도착 동작 묶음(class hs-*)만 붙임. 원본은 scenes.py 머리말
# Sylphio · B(제품 장면) · D(B + 소리→자막 흐름) · C(정령 은유) — WL:BPWtl3Mv2tFh9fBl5lGV
# 회의 창은 특정 회사 제품 모양을 쓰지 않는다(창 단추도 무채색). 화면 속 글자는 그림(aria-hidden).
import math, random, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scenes import f, mix, geom, svg_open, floor_edge, SAP, OUT

FONT = "'Pretendard Variable',Pretendard,-apple-system,BlinkMacSystemFont,sans-serif"
SRC = "We could ship the beta on Thursday."
DST = "목요일에 베타를 낼 수 있어요."

def person(x, y, w, h, hue_col, R):
    cx = x+w/2; hr = min(w, h)*.16; cy = y+h*.42
    return (f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="6" fill="{hue_col}"/>'
            f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(hr)}" fill="#000" opacity=".28"/>'
            f'<path d="M{f(cx-hr*2.1)} {f(y+h)} C{f(cx-hr*2)} {f(cy+hr*1.4)} {f(cx+hr*2)} {f(cy+hr*1.4)} {f(cx+hr*2.1)} {f(y+h)}Z" fill="#000" opacity=".28"/>')

def laptop(W, H, F, sx, sw, mob, flow=False):
    R = random.Random(3)
    sh = sw*.625; sy = F-(10 if mob else 14)-sh
    b = 8 if mob else 12; dx, dy, dw, dh = sx+b, sy+b, sw-2*b, sh-2*b
    o = []
    # 화면 빛이 벽과 책상에 번짐
    o.append(f'<ellipse cx="{f(sx+sw/2)}" cy="{f(sy+sh/2)}" rx="{f(sw*.95)}" ry="{f(sh*.95)}" fill="url(#syGlow)"/>')
    o.append(f'<ellipse cx="{f(sx+sw/2)}" cy="{F+8}" rx="{f(sw*.7)}" ry="{f(22 if not mob else 12)}" fill="url(#syDeskGlow)"/>')
    o.append(f'<rect x="{f(sx)}" y="{f(sy)}" width="{f(sw)}" height="{f(sh)}" rx="{14 if not mob else 9}" fill="#0A0B0F" stroke="#2C313C" stroke-width="1"/>')
    o.append(f'<rect x="{f(dx)}" y="{f(dy)}" width="{f(dw)}" height="{f(dh)}" rx="3" fill="#12141B"/>')
    tb = 18 if not mob else 11
    o.append(f'<rect x="{f(dx)}" y="{f(dy)}" width="{f(dw)}" height="{tb}" fill="#1A1D26"/>')
    for i in range(3): o.append(f'<circle cx="{f(dx+10+i*(12 if not mob else 8))}" cy="{f(dy+tb/2)}" r="{3.4 if not mob else 2.2}" fill="#3A3F4B"/>')
    # 2×2 참가자
    g = 6 if not mob else 4; gx0 = dx+g; gy0 = dy+tb+g; tw = (dw-3*g)/2; th = (dh-tb-3*g)/2
    cols = ['#2B3A4E', '#3B3346', '#2F4038', '#463A2E']
    for i in range(4):
        x = gx0+(i % 2)*(tw+g); y = gy0+(i//2)*(th+g)
        o.append(person(x, y, tw, th, cols[i], R))
    o.append(f'<rect x="{f(gx0)}" y="{f(gy0)}" width="{f(tw)}" height="{f(th)}" rx="6" fill="none" stroke="{SAP}" stroke-width="{2 if not mob else 1.4}"/>')
    # 화자 파장(타일 안)
    if flow:
        n = 22 if not mob else 12; bw = 2.4 if not mob else 1.6
        o.append('<g class="hs-sy-wave">')   # 도착 동작: 화자 파장
        for i in range(n):
            a = abs(math.sin(i*.55)*math.cos(i*.17))*(th*.22)+2
            o.append(f'<rect x="{f(gx0+tw*.18+i*(tw*.64/n))}" y="{f(gy0+th*.84-a/2)}" width="{bw}" height="{f(a)}" rx="1" fill="{SAP}" opacity=".85"/>')
        o.append('</g>')
    # Sylphio 자막 오버레이
    ow = dw*.84; oh = sw*66/600; ox = dx+(dw-ow)/2; oy = dy+dh-oh-(14 if not mob else 8)
    o.append(f'<rect x="{f(ox)}" y="{f(oy+4)}" width="{f(ow)}" height="{f(oh)}" rx="{12 if not mob else 8}" fill="#000" opacity=".5" filter="url(#syBlur)"/>')
    o.append(f'<rect x="{f(ox)}" y="{f(oy)}" width="{f(ow)}" height="{f(oh)}" rx="{12 if not mob else 8}" fill="#090B13" fill-opacity=".9" stroke="{SAP}" stroke-opacity=".4"/>')
    m = sw*20/600
    o.append(f'<circle cx="{f(ox+m)}" cy="{f(oy+oh/2)}" r="{f(sw*7/600)}" fill="none" stroke="{SAP}" stroke-width="1.5"/>')
    for i, hh in enumerate([4, 8, 5] if not mob else [3, 5, 3]):
        o.append(f'<rect x="{f(ox+m-3.5+i*3 if not mob else ox+m-2.4+i*2)}" y="{f(oy+oh/2-hh/2)}" width="{1.6 if not mob else 1.1}" height="{hh}" fill="{SAP}"/>')
    fs1, fs2 = sw*13/600, sw*16/600
    tx = ox+m*2.1
    o.append('<g class="hs-sy-sub">')   # 도착 동작: 자막 두 줄(흐름이 오버레이에 닿은 뒤)
    o.append(f'<text x="{f(tx)}" y="{f(oy+oh*.40)}" font-family="{FONT}" font-size="{fs1}" fill="#C9CCD3">{SRC}</text>')
    o.append(f'<text x="{f(tx)}" y="{f(oy+oh*.78)}" font-family="{FONT}" font-size="{fs2}" font-weight="600" fill="{SAP}">{DST}</text>')
    o.append('</g>')
    # 소리 → 자막 흐름(D)
    if flow:
        x1, y1 = gx0+tw*.5, gy0+th*.95; x2, y2 = ox+ow*.3, oy-2
        cx1, cy1 = x1+tw*.4, y1+th*.35
        n = 26 if not mob else 14
        o.append('<g class="hs-sy-flow">')   # 도착 동작: 파장 → 오버레이로 흘러듦
        for i in range(n):
            t = i/(n-1)
            px = (1-t)**2*x1+2*(1-t)*t*cx1+t*t*x2; py = (1-t)**2*y1+2*(1-t)*t*cy1+t*t*y2
            a = (abs(math.sin(i*.7))*(14 if not mob else 8)+3)*(1-t*.6)
            o.append(f'<rect x="{f(px)}" y="{f(py-a/2)}" width="{2 if not mob else 1.4}" height="{f(a)}" rx="1" fill="{SAP}" opacity="{f(.75-.45*t)}"/>')
        o.append('</g>')
    # 받침
    o.append(f'<path d="M{f(sx-sw*.06)} {f(F)} L{f(sx+sw*1.06)} {f(F)} L{f(sx+sw*1.02)} {f(F-(10 if mob else 14))} L{f(sx-sw*.02)} {f(F-(10 if mob else 14))}Z" fill="#2A2E37"/>')
    o.append(f'<rect x="{f(sx-sw*.02)}" y="{f(F-(10 if mob else 14))}" width="{f(sw*1.04)}" height="1.5" fill="#5A6172"/>')
    o.append(f'<rect x="{f(sx+sw*.42)}" y="{f(F-3)}" width="{f(sw*.16)}" height="3" rx="1.5" fill="#1A1D24"/>')
    return ''.join(o)

DEFS = f'''<linearGradient id="syWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A0C14"/><stop offset="1" stop-color="#06070B"/></linearGradient>
<radialGradient id="syGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{SAP}" stop-opacity=".16"/><stop offset="1" stop-color="{SAP}" stop-opacity="0"/></radialGradient>
<radialGradient id="syDeskGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{SAP}" stop-opacity=".22"/><stop offset="1" stop-color="{SAP}" stop-opacity="0"/></radialGradient>
<linearGradient id="syDesk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1A1C22"/><stop offset="1" stop-color="#0C0D11"/></linearGradient>
<filter id="syBlur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="syGlowF" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
<linearGradient id="syRibbon" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{SAP}" stop-opacity="0"/><stop offset=".35" stop-color="{SAP}" stop-opacity=".9"/><stop offset="1" stop-color="#F2F6FF"/></linearGradient>
<linearGradient id="syNight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05070E"/><stop offset="1" stop-color="#0D1324"/></linearGradient>'''

def desk(W, H, F):
    return (f'<rect x="0" y="{F}" width="{W}" height="{H-F}" fill="url(#syDesk)"/>'
            f'<rect x="0" y="{F+2}" width="{W}" height="6" fill="#23262E"/>')

def sy_b(W, mob, flow=False):
    H, F, cl, fx = geom(W, mob)
    sw = 600 if not mob else 136; sx = (W-(W-1200)/2-sw-10) if not mob else W-24-sw
    o = [svg_open(W, H, DEFS), f'<rect width="{W}" height="{H}" fill="url(#syWall)"/>', desk(W, H, F), laptop(W, H, F, sx, sw, mob, flow)]
    if not mob:   # 찻잔
        cx = sx-150
        o.append(f'<ellipse cx="{f(cx+22)}" cy="{F+4}" rx="34" ry="5" fill="#000" opacity=".5"/><rect x="{f(cx)}" y="{F-46}" width="44" height="46" rx="5" fill="#2A2D35"/><rect x="{f(cx)}" y="{F-46}" width="44" height="3" rx="1.5" fill="#3D414C"/><path d="M{f(cx+44)} {F-36} q16 2 14 14 q-2 10 -14 10" fill="none" stroke="#2A2D35" stroke-width="5"/>')
    o.append(floor_edge(W, F, SAP).replace('#2A1F15', '#1A1C22'))
    o.append('</svg>'); return ''.join(o)

def sy_d(W, mob): return sy_b(W, mob, flow=True)

def sy_c(W, mob):
    H, F, cl, fx = geom(W, mob); R = random.Random(5)
    o = [svg_open(W, H, DEFS), f'<rect width="{W}" height="{H}" fill="url(#syNight)"/>']
    for i in range(70 if not mob else 26):
        o.append(f'<circle cx="{f(R.uniform(0, W))}" cy="{f(R.uniform(0, F*.6))}" r="{f(R.uniform(.4, 1.1))}" fill="#DDE6FF" opacity="{f(R.uniform(.15, .5))}"/>')
    # 파장 들판
    cy = F*.62 if not mob else F*.78; n = int(W/7.5); amp = 120 if not mob else 60
    for i in range(n):
        x = i*7.5; a = abs(math.sin(i*.21)*math.cos(i*.057))*amp+3
        op = .10+.14*max(0, (x-fx*.8)/W)
        o.append(f'<rect x="{f(x)}" y="{f(cy-a/2)}" width="3" height="{f(a)}" rx="1.5" fill="{SAP}" opacity="{f(op)}"/>')
    # 빛 줄기
    x0 = W*.25 if not mob else -20; x3 = W-((W-1200)/2 if not mob else 24)
    p = f'M{f(x0)} {f(cy+40)} C{f(W*.45)} {f(cy-140 if not mob else cy-60)} {f(W*.6)} {f(cy+110 if not mob else cy+40)} {f(x3-200 if not mob else x3-120)} {f(cy-30 if not mob else cy-20)}'
    o.append(f'<path d="{p}" fill="none" stroke="url(#syRibbon)" stroke-width="10" opacity=".5" filter="url(#syGlowF)"/>')
    o.append(f'<path id="syPath" d="{p}" fill="none" stroke="url(#syRibbon)" stroke-width="2.6"/>')
    glyphs = "가 あ e 自 ㅁ s 들 か 音 t 字"
    o.append(f'<text font-family="{FONT}" font-size="{14 if not mob else 9}" fill="#C9D7F7" opacity=".55" letter-spacing="10"><textPath href="#syPath" startOffset="30%">{glyphs}</textPath></text>')
    # 줄기 끝에 남는 자막 한 줄
    tx = x3-196 if not mob else x3-150; ty = cy-60 if not mob else F-34
    o.append(f'<text x="{f(tx)}" y="{f(ty)}" font-family="{FONT}" font-size="{15 if not mob else 10}" fill="#C9CCD3" opacity=".8">{SRC}</text>')
    o.append(f'<text x="{f(tx)}" y="{f(ty+(24 if not mob else 15))}" font-family="{FONT}" font-size="{18 if not mob else 11}" font-weight="600" fill="{SAP}">{DST}</text>')
    # 물 바닥(반사)
    o.append(f'<rect x="0" y="{F}" width="{W}" height="{H-F}" fill="#070A14"/>')
    o.append(f'<g opacity=".25" filter="url(#syBlur)"><path d="{p}" transform="translate(0 {f(2*F+30)}) scale(1 -1)" fill="none" stroke="url(#syRibbon)" stroke-width="6"/></g>')
    for i in range(6 if not mob else 4):
        y = F+8+i*(10 if not mob else 7)
        o.append(f'<rect x="{f(R.uniform(fx*.6, W*.7))}" y="{y}" width="{f(R.uniform(60, 220))}" height="1" fill="{SAP}" opacity=".18"/>')
    o.append(floor_edge(W, F, SAP).replace('#2A1F15', '#070A14'))
    o.append('</svg>'); return ''.join(o)

if __name__ == '__main__':
    for name, fn in [('sy_d', sy_d)]:   # 오너 승인 D 안만(B·C 는 시안 비교용)
        for W, mob in [(1440, False), (1920, False)]:   # 390 은 v4 S·M 이 대신함(scene_*4.py, WL:BPWtl3Mv2tFh9fBl5lGV)
            s = fn(W, mob); p = os.path.join(OUT, f'{name}_{W}.svg'); open(p, 'w').write(s); print(p, len(s))
