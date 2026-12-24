"""Make assets/favicon.svg: a small patch of the pointillist painting.

    python3 scripts/make_favicon.py assets/favicon.svg 7

The last number is the random seed; try others for a different arrangement.
Colours are the first three in _data/palette.yml (vermilion, ultramarine, viridian).
"""
import random, math, colorsys, sys
random.seed(int(sys.argv[2]) if len(sys.argv) > 2 else 1884)
S = 64
def hx(c): return tuple(int(c[i:i+2],16)/255 for i in (1,3,5))
def tohex(rgb): return "#%02X%02X%02X" % tuple(max(0,min(255,round(v*255))) for v in rgb)
def vary(c, dh=0, dl=0, ds=0):
    h,l,s = colorsys.rgb_to_hls(*hx(c))
    return tohex(colorsys.hls_to_rgb((h+dh/360)%1, max(0,min(1,l+dl/100)), max(0,min(1,s*(1+ds)))))
GROUND = ["#EFD9A2","#F2C9A4","#EBB9A6","#E4C9DA","#CDC6E6","#BCD3E6","#C6E0D2","#D7E5B4"]
GROUND = [tohex(tuple(v+(c-v)*0.45 for v,c in zip(hx(g), hx("#F4EEE0")))) for g in GROUND]
flow = lambda x,y: -0.35 + 0.5*math.sin(x/19+0.7)*math.cos(y/23)
out = []
layer = [0]
def dab(x,y,rx,ry,rot,col,a=0.95):
    out.append((layer[0], col, f'<ellipse rx="{rx:.1f}" ry="{ry:.1f}" transform="translate({x:.1f} {y:.1f})rotate({math.degrees(rot):.0f})"/>'))
# ground: a full patch of pale dabs
step = 5.2
y = -2
while y < S+3:
    x = -2
    while x < S+3:
        px, py = x+random.uniform(-1.6,1.6), y+random.uniform(-1.6,1.6)
        zone = int((math.sin(px/17)+math.cos(py/13)+2)/4*len(GROUND)) % len(GROUND)
        dab(px,py,2.3+random.random()*0.8,1.4+random.random()*0.4,flow(px,py)+random.uniform(-.3,.3), "#FBF6E9" if random.random()<0.07 else GROUND[zone])
        x += step
    y += step
layer[0] = 1
# three loose islands, not symmetric
islands = [("#D9472B", 19, 20, 12.5, 10.0, 48), ("#2F4FA8", 46, 26, 11.5, 10.5, 44), ("#2E8B57", 30, 47, 12.5, 9.5, 46)]
for base, cx, cy, sx, sy, n in islands:
    fam = [vary(base,-14,-2), vary(base,-6,4), base, vary(base,8,-4), vary(base,14,5)]
    comp = vary(base,180,10,-0.3)
    for i in range(n):
        r = math.sqrt(random.random())
        t = random.random()*math.tau
        px, py = cx + math.cos(t)*r*sx, cy + math.sin(t)*r*sy
        roll = random.random()
        col =  vary(base,0,18,-0.3) if roll < 0.2 else random.choice(fam)
        dab(px,py,3.2+random.random()*1.4,1.9+random.random()*0.7,flow(px,py)+random.uniform(-.35,.35),col)
# a bridge of a few dabs between red and blue
for i in range(9):
    t = random.random()
    px, py = 20+(44-20)*t + random.uniform(-2,2), 20+(27-20)*t + random.uniform(-2.5,2.5)
    dab(px,py,2.8,1.7,flow(px,py),random.choice(["#D9472B","#2F4FA8", vary("#2F4FA8",-10,6)]))
# one dark paper brushstroke: broad head, tapered tail
def stroke(cx, cy, R, ang, col):
    pts = []
    for i in range(40):
        t = i/40*math.tau
        c, s = math.cos(t), math.sin(t)
        P = 2.7
        cx2 = math.copysign(abs(c)**(2/P), c); sy = math.copysign(abs(s)**(2/P), s)
        narrow = 1 - 0.3*1.5*(1-cx2)/2
        x = cx2*R*1.45*(1.12 if cx2 < 0 else 1); y = sy*R*0.7*narrow
        ca, sa = math.cos(ang), math.sin(ang)
        pts.append(f"{cx + x*ca - y*sa:.1f},{cy + x*sa + y*ca:.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="{col}"/>'
rim = stroke(33, 23, 7.4, -0.5, "#FBF6E9").replace('fill="#FBF6E9"', 'fill="#FBF6E9" fill-opacity="0.85"')
mark = stroke(33, 23, 6.2, -0.5, "#1E2A55")
from itertools import groupby
body = ""
for L in (0, 1):
    items = sorted([o for o in out if o[0] == L], key=lambda o: o[1])
    for col, grp in groupby(items, key=lambda o: o[1]):
        body += f'<g fill="{col}">' + "".join(o[2] for o in grp) + "</g>"
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}">
  <defs><clipPath id="c"><rect width="{S}" height="{S}" rx="13"/></clipPath></defs>
  <g clip-path="url(#c)">
  <rect width="{S}" height="{S}" fill="#EFEBE1"/>
  {body}
  {rim}{mark}
  </g>
</svg>
'''
open(sys.argv[1], "w").write(svg)
print(len(svg))
