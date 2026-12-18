# 저장소 사본(WL:BPWtl3Mv2tFh9fBl5lGV) — 그림 값 그대로, 도착 동작 묶음(class hs-*)만 붙임. 원본은 scenes.py 머리말
# BL · 과정 벽 → 도면 (WL:BPWtl3Mv2tFh9fBl5lGV)
import math, random, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scenes import f, mix, geom, svg_open, floor_edge, GOLD, OUT

def hs(i, body, cls='hs-a'):   # 도착 동작 묶음 — 단계 i(0.1s 간격), 바깥 g 라 그림의 transform 속성을 건드리지 않는다
    return f'<g class="{cls}" style="--i:{i}">{body}</g>'

def hand_line(R, x1, y1, x2, y2, bend=6, w=1.6, col='#3A3D44', op=1):
    mx, my = (x1+x2)/2+R.uniform(-bend, bend), (y1+y2)/2+R.uniform(-bend, bend)
    return f'<path d="M{f(x1)} {f(y1)} Q{f(mx)} {f(my)} {f(x2)} {f(y2)}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round" opacity="{op}"/>'

def arrow(R, x1, y1, x2, y2, col='#CFC9BC', w=1.8, bend=10):
    mx, my = (x1+x2)/2+R.uniform(-bend, bend), (y1+y2)/2+R.uniform(-bend, bend)
    ang = math.atan2(y2-my, x2-mx); L = 9
    a1 = (x2-L*math.cos(ang-.45), y2-L*math.sin(ang-.45)); a2 = (x2-L*math.cos(ang+.45), y2-L*math.sin(ang+.45))
    return (f'<path d="M{f(x1)} {f(y1)} Q{f(mx)} {f(my)} {f(x2)} {f(y2)}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round"/>'
            f'<path d="M{f(a1[0])} {f(a1[1])} L{f(x2)} {f(y2)} L{f(a2[0])} {f(a2[1])}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>')

def sketch(R, kind, s, ink):
    p = s*.16; q = s-2*p; o = []
    if kind == 'wire':
        o.append(f'<rect x="{f(p)}" y="{f(p)}" width="{f(q)}" height="{f(q*.62)}" fill="none" stroke="{ink}" stroke-width="1.5" rx="1"/>')
        o.append(hand_line(R, p, p, p+q, p+q*.62, 2, 1.2, ink)+hand_line(R, p+q, p, p, p+q*.62, 2, 1.2, ink))
        for i in range(2): o.append(hand_line(R, p, p+q*.8+i*7, p+q*(.9-.3*i), p+q*.8+i*7, 1, 1.4, ink))
    elif kind == 'flow':
        for x, y in [(p, p), (p+q*.6, p+q*.05), (p+q*.1, p+q*.62), (p+q*.64, p+q*.64)]:
            o.append(f'<rect x="{f(x)}" y="{f(y)}" width="{f(q*.3)}" height="{f(q*.26)}" fill="none" stroke="{ink}" stroke-width="1.4" rx="1.5"/>')
        o.append(hand_line(R, p+q*.3, p+q*.13, p+q*.6, p+q*.18, 3, 1.2, ink)+hand_line(R, p+q*.76, p+q*.33, p+q*.78, p+q*.62, 3, 1.2, ink)+hand_line(R, p+q*.15, p+q*.26, p+q*.25, p+q*.62, 3, 1.2, ink))
    elif kind == 'branch':
        o.append(f'<path d="M{f(p)} {f(p+q*.5)} C{f(p+q*.35)} {f(p+q*.5)} {f(p+q*.4)} {f(p+q*.15)} {f(p+q*.7)} {f(p+q*.18)} M{f(p+q*.32)} {f(p+q*.5)} C{f(p+q*.5)} {f(p+q*.5)} {f(p+q*.5)} {f(p+q*.82)} {f(p+q*.72)} {f(p+q*.8)}" fill="none" stroke="{ink}" stroke-width="1.4" stroke-linecap="round"/>')
        for y in (.12, .2, .74, .82): o.append(hand_line(R, p+q*.78, p+q*y, p+q, p+q*y, 1, 1.2, ink))
    elif kind == 'list':
        for i in range(5): o.append(hand_line(R, p, p+q*(.1+i*.19), p+q*R.uniform(.5, 1), p+q*(.1+i*.19), 1.5, 1.4, ink))
    elif kind == 'chart':
        o.append(hand_line(R, p, p+q, p+q, p+q, 1, 1.4, ink)+hand_line(R, p, p, p, p+q, 1, 1.4, ink))
        pts = [(p+q*i/5, p+q*(.85-.6*R.random())) for i in range(6)]
        o.append('<path d="M'+' L'.join(f'{f(x)} {f(y)}' for x, y in pts)+f'" fill="none" stroke="{ink}" stroke-width="1.4"/>')
    elif kind == 'screens':
        for i in range(2):
            x = p+i*q*.52
            o.append(f'<rect x="{f(x)}" y="{f(p+q*.05)}" width="{f(q*.44)}" height="{f(q*.8)}" fill="none" stroke="{ink}" stroke-width="1.4" rx="3"/>')
            o.append(hand_line(R, x+4, p+q*.25, x+q*.44-4, p+q*.25, 1, 1.2, ink)+hand_line(R, x+4, p+q*.4, x+q*.3, p+q*.4, 1, 1.2, ink))
    return ''.join(o)

def card(R, x, y, s, kind, state='keep', rot=None):
    rot = R.uniform(-3.5, 3.5) if rot is None else rot
    paper = {'keep': '#E2DED4', 'drop': '#C9C5BB', 'pick': '#F1CC4B'}[state]
    ink = {'keep': '#41444B', 'drop': '#5A5C62', 'pick': '#3B3522'}[state]
    o = [f'<g transform="translate({f(x)} {f(y)}) rotate({f(rot)} {f(s/2)} {f(s/2)})"' + (' opacity=".6"' if state == 'drop' else '') + '>']
    o.append(f'<rect x="3" y="7" width="{f(s)}" height="{f(s)}" fill="#000" opacity=".6" filter="url(#blShadow)"/>')
    o.append(f'<rect width="{f(s)}" height="{f(s)}" fill="{paper}"/>')
    o.append(f'<rect width="{f(s)}" height="{f(s*.14)}" fill="#000" opacity=".05"/>')
    o.append(f'<path d="M{f(s)} {f(s-12)} L{f(s-12)} {f(s)} L{f(s)} {f(s)}Z" fill="#000" opacity=".09"/>')
    o.append(sketch(R, kind, s, ink))
    if state == 'drop':
        o.append('<g class="hs-x">'+hand_line(R, s*.1, s*.1, s*.9, s*.9, 4, 2.4, '#A8432E')+hand_line(R, s*.9, s*.12, s*.12, s*.88, 4, 2.4, '#A8432E')+'</g>')
    if R.random() < .45 or state == 'pick':
        o.append(f'<rect x="{f(s*.32)}" y="-7" width="{f(s*.36)}" height="13" fill="#F4EFE2" opacity=".42" transform="rotate({f(R.uniform(-6, 6))} {f(s*.5)} 0)"/>')
    o.append('</g>')
    return ''.join(o)

def drawing(x, y, w, h, rot=-2.5):
    g = [f'<g transform="translate({f(x)} {f(y)}) rotate({f(rot)} 0 {f(h)})">',
         f'<rect x="6" y="10" width="{f(w)}" height="{f(h)}" fill="#000" opacity=".6" filter="url(#blShadow)"/>',
         f'<rect width="{f(w)}" height="{f(h)}" fill="#0C1220"/>']
    for i in range(1, int(w//20)+1): g.append(f'<rect x="{i*20}" y="0" width="1" height="{f(h)}" fill="{GOLD}" opacity=".10"/>')
    for i in range(1, int(h//20)+1): g.append(f'<rect x="0" y="{i*20}" width="{f(w)}" height="1" fill="{GOLD}" opacity=".10"/>')
    g.append(f'<rect x="8" y="8" width="{f(w-16)}" height="{f(h-16)}" fill="none" stroke="{GOLD}" stroke-opacity=".55" stroke-width="1"/>')
    g.append(f'<path d="M{f(w*.12)} {f(h*.22)} H{f(w*.62)} V{f(h*.68)} H{f(w*.12)}Z M{f(w*.36)} {f(h*.22)} V{f(h*.5)} M{f(w*.12)} {f(h*.46)} H{f(w*.36)} M{f(w*.48)} {f(h*.68)} V{f(h*.56)}" fill="none" stroke="#DCE6F5" stroke-opacity=".75" stroke-width="1.3"/>')
    g.append(f'<path d="M{f(w*.12)} {f(h*.14)} H{f(w*.62)} M{f(w*.12)} {f(h*.11)} V{f(h*.17)} M{f(w*.62)} {f(h*.11)} V{f(h*.17)}" stroke="{GOLD}" stroke-opacity=".75" stroke-width="1"/>')
    g.append(f'<rect x="{f(w*.68)}" y="{f(h*.66)}" width="{f(w*.26)}" height="{f(h*.24)}" fill="none" stroke="{GOLD}" stroke-opacity=".7"/>')
    g.append(f'<rect x="{f(w*.68)}" y="{f(h*.75)}" width="{f(w*.26)}" height="1" fill="{GOLD}" opacity=".7"/>')
    g.append(f'<rect x="{f(w*.7)}" y="{f(h*.69)}" width="{f(w*.14)}" height="1.6" fill="{GOLD}" opacity=".7"/>')
    for i in range(2): g.append(f'<rect x="{f(w*.7)}" y="{f(h*.8+i*6)}" width="{f(w*.2-i*10)}" height="1.3" fill="{GOLD}" opacity=".5"/>')
    g.append('</g>')
    return ''.join(g)

DEFS = '''<linearGradient id="blWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1B1F27"/><stop offset="1" stop-color="#0F1218"/></linearGradient>
<radialGradient id="blLight" cx=".74" cy=".02" r=".8"><stop offset="0" stop-color="#FFF2DC" stop-opacity=".17"/><stop offset=".6" stop-color="#FFF2DC" stop-opacity=".03"/><stop offset="1" stop-color="#FFF2DC" stop-opacity="0"/></radialGradient>
<filter id="blShadow" x="-20%" y="-20%" width="150%" height="150%"><feGaussianBlur stdDeviation="4"/></filter>
<filter id="blNoise" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0"/></filter>
<linearGradient id="blBench" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A2A1C"/><stop offset="1" stop-color="#1A120B"/></linearGradient>
<radialGradient id="blPick" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#F1CC4B" stop-opacity=".26"/><stop offset="1" stop-color="#F1CC4B" stop-opacity="0"/></radialGradient>'''

def bl(W, mob):
    H, F, cl, fx = geom(W, mob); R = random.Random(11)
    o = [svg_open(W, H, DEFS), f'<rect width="{W}" height="{H}" fill="url(#blWall)"/><rect width="{W}" height="{F}" filter="url(#blNoise)"/><rect width="{W}" height="{H}" fill="url(#blLight)"/>']
    if not mob:
        s = 80; gx = 122; gy = 132
        x0 = fx-20; y0 = 94
        cells = [(0, 0, 'wire', 'drop'), (0, 1, 'list', 'keep'), (1, 1, 'flow', 'keep'), (1, 0, 'branch', 'keep'), (1, 2, 'wire', 'drop'),
                 (2, 1, 'wire', 'keep'), (2, 0, 'wire', 'drop'), (2, 2, 'screens', 'keep'), (3, 2, 'chart', 'drop'), (3, 0, 'list', 'drop'),
                 (3, 1, 'wire', 'pick')]
        pos = {(c, r): (x0+c*gx+R.uniform(-7, 7), y0+r*gy+R.uniform(-7, 7)) for c, r, _, _ in cells}
        drops = {(c, r) for c, r, _, st in cells if st == 'drop'}
        edges = [((0, 1), (0, 0)), ((0, 1), (1, 1)), ((1, 1), (1, 0)), ((1, 1), (1, 2)), ((1, 1), (2, 1)), ((1, 0), (2, 0)),
                 ((2, 1), (2, 2)), ((2, 2), (3, 2)), ((2, 0), (3, 0)), ((2, 1), (3, 1))]
        step = {(0, 1): 0, (0, 0): 1, (1, 1): 1, (1, 0): 2, (1, 2): 2, (2, 1): 2, (2, 0): 3, (2, 2): 3, (3, 1): 3, (3, 0): 4, (3, 2): 4}
        px, py = pos[(3, 1)]
        o.append(hs(5, f'<ellipse cx="{f(px+s/2)}" cy="{f(py+s/2)}" rx="130" ry="120" fill="url(#blPick)"/>', 'hs-pick'))
        for a, b in edges:
            (ax, ay), (bx, by) = pos[a], pos[b]
            cxa, cya, cxb, cyb = ax+s/2, ay+s/2, bx+s/2, by+s/2
            dx, dy = cxb-cxa, cyb-cya; d = math.hypot(dx, dy); ux, uy = dx/d, dy/d; m = s*.64
            o.append(hs(step[b], f'<g opacity="{.5 if b in drops else .95}">'+arrow(R, cxa+ux*m, cya+uy*m, cxb-ux*m, cyb-uy*m)+'</g>'))
        for c, r, k, st in sorted(cells, key=lambda t: (t[3] == 'pick', t[0])):
            x, y = pos[(c, r)]
            o.append(hs(step[(c, r)], card(R, x, y, s*(1.1 if st == 'pick' else 1), k, st)))
        dw, dh = 222, 162; dx0 = min(px+s+70, W-dw-34); dy0 = F-dh-4
        o.append(hs(6, arrow(R, px+s*1.12, py+s*.62, dx0+18, dy0+26, col='#E5B25D', w=2.2, bend=16)+drawing(dx0, dy0, dw, dh, rot=-3)))
    else:
        for x, yy, k in [(214, 96, 'list'), (300, 150, 'wire'), (236, 210, 'branch'), (318, 268, 'chart'), (262, 330, 'flow')]:
            o.append('<g opacity=".32">'+card(R, x, yy, 50, k, 'keep')+'</g>')
        s = 52; gx = 72; y = F-s-28; x0 = 18
        seq = [('list', 'keep'), ('wire', 'drop'), ('flow', 'keep'), ('wire', 'pick')]
        xs = [x0+i*gx for i in range(len(seq))]
        o.append(hs(4, f'<ellipse cx="{f(xs[3]+s/2)}" cy="{f(y+s/2)}" rx="70" ry="60" fill="url(#blPick)"/>', 'hs-pick'))
        for i in range(len(seq)-1):
            o.append(hs(i+1, f'<g opacity="{.5 if seq[i+1][1] == "drop" else .95}">'+arrow(R, xs[i]+s+2, y+s/2, xs[i+1]-3, y+s/2, bend=5, w=1.5)+'</g>'))
        for i, (k, st) in enumerate(seq):
            o.append(hs(i, card(R, xs[i], y, s*(1.08 if st == 'pick' else 1), k, st)))
        o.append(hs(5, arrow(R, xs[3]+s*1.1, y+s*.5, W-92, F-60, col='#E5B25D', w=1.8, bend=6)+drawing(W-94, F-80, 84, 74, rot=-3)))
    o.append(f'<rect x="0" y="{F}" width="{W}" height="{H-F}" fill="url(#blBench)"/>')
    o.append(f'<rect x="0" y="{F+2}" width="{W}" height="{8 if not mob else 6}" fill="#4A3725"/><rect x="0" y="{F+10 if not mob else F+8}" width="{W}" height="1" fill="#000" opacity=".5"/>')
    if not mob:
        bx = fx+30
        o.append(f'<g transform="translate({f(bx)} {F+3}) rotate(-2)"><rect width="150" height="5" rx="1" fill="#C8B89A"/><rect width="150" height="1" fill="#fff" opacity=".3"/>'
                 + ''.join(f'<rect x="{6+i*9}" y="0" width=".8" height="{3 if i % 2 else 4}" fill="#3A3226"/>' for i in range(16)) + '</g>')
        o.append(f'<g transform="translate({f(bx+190)} {F+5}) rotate(2)"><rect width="110" height="4" rx="2" fill="#D9A441"/><path d="M110 0 L120 2 L110 4Z" fill="#E8D2B0"/><path d="M117 1.4 L120 2 L117 2.6Z" fill="#333"/></g>')
    o.append(floor_edge(W, F, GOLD))
    o.append('</svg>')
    return ''.join(o)

if __name__ == '__main__':
    for W, mob in [(1440, False), (1920, False)]:   # 390 은 v4 S·M 이 대신함(scene_*4.py, WL:BPWtl3Mv2tFh9fBl5lGV)
        s = bl(W, mob); p = os.path.join(OUT, f'bl_{W}.svg'); open(p, 'w').write(s); print(p, len(s))
