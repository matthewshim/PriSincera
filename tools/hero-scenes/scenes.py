# 히어로 4단계 장면 생성기 — WL:BPWtl3Mv2tFh9fBl5lGV
# 원본: 디자이너 ~/PriSincera-ops/design/2026-12-18_hero_stage4/src(보고서 v2, 오너 승인 12/18). 저장소 사본은 그림 값을 바꾸지 않고
# 도착 동작용 묶음(class hs-*, --i 순서)만 붙인다. 실행: python3 tools/hero-scenes/scenes.py 등 → src/components/common/scenes/*.svg
# 장면은 직접 그린 SVG(참조 이미지는 분위기만). 출력: ../scenes/<지면>_<폭>.svg
# 공통 규칙: 높이 600/520, 바닥판 72/48(위끝 2px 서비스 색 25%), 초점 영역 = 컨테이너 왼쪽 + 640 이후(데스크톱)
import math, random, os, sys
OUT = os.environ.get('HERO_SCENES_OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'components', 'common', 'scenes')
os.makedirs(OUT, exist_ok=True)

def oklch(L, C, H):
    a = C*math.cos(H*math.pi/180); b = C*math.sin(H*math.pi/180)
    l = (L+0.3963377774*a+0.2158037573*b)**3; m = (L-0.1055613458*a-0.0638541728*b)**3; s = (L-0.0894841775*a-1.291485548*b)**3
    lin = [4.0767416621*l-3.3077115913*m+0.2309699292*s, -1.2684380046*l+2.6097574011*m-0.3413193965*s, -0.0041960863*l-0.7034186147*m+1.707614701*s]
    enc = lambda x: 1.055*x**(1/2.4)-0.055 if x > 0.0031308 else 12.92*x
    return '#%02X%02X%02X' % tuple(round(max(0, min(1, enc(x)))*255) for x in lin)

GOLD = '#E5B25D'; SAP = '#87A9EC'; CYAN = '#22D3EE'
def mix(c1, c2, t):
    a = [int(c1[i:i+2], 16) for i in (1, 3, 5)]; b = [int(c2[i:i+2], 16) for i in (1, 3, 5)]
    return '#%02X%02X%02X' % tuple(round(a[i]*t+b[i]*(1-t)) for i in range(3))
f = lambda v: ('%.1f' % v).rstrip('0').rstrip('.')

def geom(W, mob):
    H = 520 if mob else 600; FL = 48 if mob else 72; F = H-FL
    cl = 24 if mob else (W-1200)/2          # 컨테이너 왼쪽
    fx = 0 if mob else cl+640               # 초점 영역 시작
    return H, F, cl, fx

def svg_open(W, H, defs):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false"><defs>{defs}</defs>'

def floor_edge(W, F, color):
    return f'<rect x="0" y="{F}" width="{W}" height="2" fill="{mix(color, "#2A1F15", .25)}"/>'

# ───────────────────────── PV · 줌아웃 서재 ─────────────────────────
def pv(W, mob):
    H, F, cl, fx = geom(W, mob); R = random.Random(7)
    top = 34 if not mob else 40; rows = 4 if mob else 5
    pil = 26 if mob else 34; bay = 250 if mob else 292
    rowh = (F-14-top-30)/rows
    defs = f'''<linearGradient id="pvWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#160F0A"/><stop offset="1" stop-color="#0B0806"/></linearGradient>
<linearGradient id="pvBay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#20160E"/><stop offset=".55" stop-color="#140D08"/><stop offset="1" stop-color="#0D0805"/></linearGradient>
<linearGradient id="pvPil" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1E150D"/><stop offset=".18" stop-color="#4A3422"/><stop offset=".5" stop-color="#36261A"/><stop offset="1" stop-color="#1A120B"/></linearGradient>
<linearGradient id="pvRowShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".62"/><stop offset=".35" stop-color="#000" stop-opacity="0"/></linearGradient>
<linearGradient id="pvCone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE2B0" stop-opacity=".13"/><stop offset=".6" stop-color="#FFD39A" stop-opacity=".035"/><stop offset="1" stop-color="#FFD39A" stop-opacity="0"/></linearGradient>
<radialGradient id="pvPool" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#FFD29A" stop-opacity=".62"/><stop offset=".28" stop-color="#FFB870" stop-opacity=".2"/><stop offset="1" stop-color="#FFB870" stop-opacity="0"/></radialGradient>
<linearGradient id="pvSideL" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
<linearGradient id="pvSideR" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
<linearGradient id="pvDepth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".45" stop-color="#000" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient>
<radialGradient id="pvVig" cx=".62" cy=".35" r=".85"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
<linearGradient id="pvFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A2717"/><stop offset="1" stop-color="#1B120B"/></linearGradient>
<radialGradient id="pvFloorPool" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFCB8A" stop-opacity=".30"/><stop offset="1" stop-color="#FFCB8A" stop-opacity="0"/></radialGradient>
<filter id="pvBlur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.4"/></filter>
<filter id="pvCone2" x="-20%" y="-5%" width="140%" height="110%"><feGaussianBlur stdDeviation="14"/></filter>
<filter id="pvSoft"><feGaussianBlur stdDeviation="6"/></filter>
<clipPath id="pvFloorClip"><rect x="0" y="{F}" width="{W}" height="{H-F}"/></clipPath>'''
    hues = [22, 26, 30, 36, 42, 50, 62, 78, 150, 162, 228, 250, 265, 18]
    o = [svg_open(W, H, defs), f'<rect width="{W}" height="{H}" fill="url(#pvWall)"/>']
    # 서가 구획: 오른쪽 끝을 기준으로 맞춘다(초점 영역에 기둥이 고르게)
    x0 = (W - ((W//(bay+pil))+2)*(bay+pil)) / 2 - (bay+pil)/2
    bays = []; x = x0
    while x < W:
        bays.append(x); x += bay+pil
    o.append(f'<rect x="0" y="0" width="{W}" height="{top}" fill="#1A120B"/><rect x="0" y="{top-14}" width="{W}" height="14" fill="#2A1D12"/><rect x="0" y="{top-14}" width="{W}" height="1.5" fill="#6A4C30" opacity=".6"/><rect x="0" y="{top-4}" width="{W}" height="4" fill="#4D3624"/>')
    bottom_row = []
    for bi, bx in enumerate(bays):
        ix = bx+pil; iw = bay
        o.append(f'<rect x="{f(ix)}" y="{top}" width="{iw}" height="{F-top}" fill="url(#pvBay)"/>')
        for r in range(rows):
            ry = top+8+r*rowh; base = ry+rowh   # 책이 서는 선
            avail = rowh-16
            # 책 줄
            cx = ix+6; row = []
            while cx < ix+iw-8:
                k = R.random()
                if k < .035 and cx < ix+iw-80:      # 누운 책 더미
                    n = R.randint(2, 4); y = base
                    for j in range(n):
                        bw = R.uniform(44, 66); bh = R.uniform(7, 10); col = oklch(R.uniform(.28, .42), R.uniform(.03, .07), R.choice(hues))
                        row.append(f'<rect x="{f(cx+R.uniform(0,6))}" y="{f(y-bh)}" width="{f(bw)}" height="{f(bh)}" rx="1" fill="{col}"/><rect x="{f(cx)}" y="{f(y-bh)}" width="{f(bw)}" height="1" fill="#fff" opacity=".08"/>')
                        y -= bh
                    cx += 72; continue
                if k < .055:                       # 빈 틈
                    cx += R.uniform(8, 22); continue
                bw = R.choice([7, 8, 9, 10, 11, 12, 13, 15, 17]); bh = avail*R.uniform(.62, .97)
                L = R.uniform(.25, .44)*(1-.05*r); col = oklch(L, R.uniform(.03, .075), R.choice(hues))
                lean = 0
                if k > .97 and cx+bw+20 < ix+iw: lean = R.uniform(7, 13)
                g = [f'<rect x="0" y="{f(-bh)}" width="{bw}" height="{f(bh)}" rx="1.2" fill="{col}"/>',
                     f'<rect x="0" y="{f(-bh)}" width="1.2" height="{f(bh)}" fill="#fff" opacity=".10"/>',
                     f'<rect x="{f(bw-2)}" y="{f(-bh)}" width="2" height="{f(bh)}" fill="#000" opacity=".28"/>']
                if R.random() < .45:
                    band = GOLD if R.random() < .5 else mix(col, '#FFFFFF', .6)
                    for yy in (bh*.12, bh*.84):
                        g.append(f'<rect x="1" y="{f(-yy)}" width="{bw-2}" height="1.3" fill="{band}" opacity=".45"/>')
                if R.random() < .3:
                    g.append(f'<rect x="2" y="{f(-bh*.62)}" width="{bw-4}" height="{f(bh*.18)}" fill="#000" opacity=".22"/>')
                tr = f'translate({f(cx)} {f(base)})' + (f' rotate({f(lean)} {bw} 0)' if lean else '')
                row.append(f'<g transform="{tr}">{"".join(g)}</g>')
                cx += bw + (R.uniform(0, 1.2) if not lean else bh*math.sin(lean*math.pi/180)+2)
            o.extend(row)
            if r == rows-1: bottom_row.append(''.join(row))
            # 위 선반 그늘
            o.append(f'<rect x="{f(ix)}" y="{f(ry)}" width="{iw}" height="{f(rowh)}" fill="url(#pvRowShade)"/>')
            # 선반판(윗면·앞면)
            o.append(f'<rect x="{f(ix+iw*.2)}" y="{f(base)}" width="{f(iw*.6)}" height="3" fill="#C8955A" opacity="{f(.5-.08*r)}"/>')
            o.append(f'<rect x="{f(ix)}" y="{f(base)}" width="{iw}" height="3" fill="#5A4129" opacity=".75"/><rect x="{f(ix)}" y="{f(base+3)}" width="{iw}" height="{9 if not mob else 7}" fill="#2E2014"/><rect x="{f(ix)}" y="{f(base+3)}" width="{iw}" height="1" fill="#000" opacity=".4"/>')
        o.append(f'<rect x="{f(ix)}" y="{top}" width="22" height="{F-top}" fill="url(#pvSideL)"/><rect x="{f(ix+iw-22)}" y="{top}" width="22" height="{F-top}" fill="url(#pvSideR)"/>')
        # 기둥
        o.append(f'<rect x="{f(bx)}" y="{top}" width="{pil}" height="{F-top}" fill="url(#pvPil)"/><rect x="{f(bx+pil*.42)}" y="{top+18}" width="2" height="{F-top-40}" fill="#C99A62" opacity=".18"/><rect x="{f(bx+pil*.58)}" y="{top+18}" width="1" height="{F-top-40}" fill="#000" opacity=".35"/>')
        # 다운라이트: 기구·원뿔·빛 웅덩이
        cxl = ix+iw/2
        # 글자 쪽 칸(가운데가 초점 영역 왼쪽 끝보다 왼쪽)은 조명을 낮춘다 — 부제 대비 7.0 확보
        lo = (not mob) and cxl < fx-40
        op = ' opacity=".3"' if lo else ''
        o.append(f'<path d="M{f(cxl-7)} {top+2} L{f(cxl-iw*.62)} {F} L{f(cxl+iw*.62)} {F} L{f(cxl+7)} {top+2}Z" fill="url(#pvCone)" filter="url(#pvCone2)" style="mix-blend-mode:screen"{op}/>')
        o.append(f'<ellipse cx="{f(cxl)}" cy="{top+60}" rx="{f(iw*.62)}" ry="{f((F-top)*.78)}" fill="url(#pvPool)" style="mix-blend-mode:screen"{op}/>')
        o.append(f'<rect x="{f(cxl-12)}" y="{top-3}" width="24" height="4" rx="2" fill="#2B1E13"/><ellipse cx="{f(cxl)}" cy="{top+2}" rx="9" ry="2.4" fill="#FFF1D2"/><ellipse cx="{f(cxl)}" cy="{top+4}" rx="26" ry="7" fill="#FFE3B0" opacity=".35" filter="url(#pvSoft)"/>')
    o.append(f'<rect x="0" y="{top}" width="{W}" height="{F-top}" fill="url(#pvDepth)"/>')
    # 주간 표찰(놋쇠) — 초점 영역 가운데 칸, 둘째 선반 앞
    tx = (fx+300) if not mob else W*.62
    tb = min(bays, key=lambda b: abs(b+pil+bay/2-tx)); r = 1 if not mob else rows-1
    px = tb+pil+bay/2-34; py = top+8+(r+1)*rowh+1
    o.append(f'<g transform="translate({f(px)} {f(py)})"><rect x="1" y="2" width="68" height="17" rx="2" fill="#000" opacity=".5"/><rect width="68" height="17" rx="2" fill="#B08A4E"/><rect x="1.5" y="1.5" width="65" height="14" rx="1.5" fill="none" stroke="#6E532B" stroke-width="1"/><rect width="68" height="1" fill="#F3D9A0" opacity=".7"/>'
             f'<text x="34" y="12.4" text-anchor="middle" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="8.6" font-weight="700" letter-spacing="1.6" fill="#3A2A14">WEEKLY</text></g>')
    # 걸레받이
    o.append(f'<rect x="0" y="{F-12}" width="{W}" height="12" fill="#1F150D"/><rect x="0" y="{F-12}" width="{W}" height="1.5" fill="#5A4129" opacity=".7"/>')
    # 바닥: 원근 마루 + 반사
    o.append(f'<rect x="0" y="{F}" width="{W}" height="{H-F}" fill="url(#pvFloor)"/>')
    vx, vy = W*.62, F-900
    pl = []
    for i in range(-40, 80):
        xt = i*34
        if xt < -400 or xt > W+400: continue
        xb = vx+(xt-vx)*((H-vy)/(F-vy))
        pl.append(f'M{f(xt)} {F}L{f(xb)} {H}')
    o.append(f'<path d="{" ".join(pl)}" stroke="#000" stroke-opacity=".38" stroke-width="1"/>')
    for i in range(0, 60):    # 마루 이음매
        y = F+R.uniform(6, H-F-4); x1 = R.uniform(0, W)
        o.append(f'<rect x="{f(x1)}" y="{f(y)}" width="{f(R.uniform(1,1.4))}" height="{f(R.uniform(5,9))}" fill="#000" opacity=".3"/>')
    o.append(f'<g clip-path="url(#pvFloorClip)" opacity=".26" filter="url(#pvBlur)"><g transform="translate(0 {2*F-8}) scale(1 -1)">{"".join(bottom_row)}</g></g>')
    for bx in bays:
        o.append(f'<ellipse cx="{f(bx+pil+bay/2)}" cy="{F+10}" rx="{f(bay*.55)}" ry="{16 if not mob else 10}" fill="url(#pvFloorPool)" style="mix-blend-mode:screen"/>')
    o.append(f'<rect width="{W}" height="{H}" fill="url(#pvVig)"/>')
    o.append(floor_edge(W, F, GOLD))
    o.append('</svg>')
    return ''.join(o)

if __name__ == '__main__':
    for name, fn in [('pv', pv)]:
        for W, mob in [(1440, False), (1920, False)]:   # 390 은 v4 S·M·L 이 대신함(scene_pv4.py, WL:BPWtl3Mv2tFh9fBl5lGV)
            s = fn(W, mob); p = os.path.join(OUT, f'{name}_{W}.svg'); open(p, 'w').write(s); print(p, len(s))
