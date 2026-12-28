"""임시 도트를 그려 assets/ 에 저장한다.  실행: python3 tools/make_sprites.py  (pillow 필요)

포즈(관절 위치)만 적으면 몸을 1칸 단위로 칠하고 외곽선을 두른다.
AI로 뽑은 그림으로 바꾸면 이 파일은 더 필요 없다. 바꾸는 방법은 README 참고.
"""
import math
from pathlib import Path
from PIL import Image

ASSETS = Path(__file__).resolve().parent.parent / "assets"
W, H = 88, 52          # 프레임 한 칸의 크기
OX, OY = 40, 49        # 프레임 안에서 캐릭터가 땅을 딛는 점 (src/config.js 의 origin 과 같아야 한다)

INK = "#0a161c"
# (기본, 그늘, 빛)
COAT = ("#e6e0c8", "#a9ab9d", "#fbf7e6")
TRIM = ("#2f7f86", "#1f5a63", "#4fa6a8")
PANTS = ("#33505e", "#213744", "#4a6d7a")
HAIR = ("#24404e", "#162b36", "#47707c")
SKIN = ("#f0c49a", "#c98f6c", "#ffdcb5")
SCARF = ("#e5492d", "#a82a20", "#ff7a52")
SHEATH = ("#7a2a22", "#4d1a18", "#a8463a")
SOCK = ("#d8d4c0", "#8f9288", "#f2eedc")
STEEL, EDGE, GOLD = "#bfe3e6", "#ffffff", "#d9b45a"
LIGHT = (0.45, -0.89)


def rgba(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) + (255,)


class Frame:
    def __init__(self, w=W, h=H, ox=OX, oy=OY):
        self.w, self.h, self.ox, self.oy = w, h, ox, oy
        self.px = {}

    def cells(self):
        for y in range(self.h):
            for x in range(self.w):
                yield x, y, x + 0.5 - self.ox, y + 0.5 - self.oy

    def dot(self, x, y, c):
        self.px[(math.floor(x) + self.ox, math.floor(y) + self.oy)] = c

    def capsule(self, a, b, ra, rb, pal, line=False):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L2 = dx * dx + dy * dy or 1e-6
        fill, rim = {}, []
        for x, y, u, v in self.cells():
            t = max(0, min(1, ((u - a[0]) * dx + (v - a[1]) * dy) / L2))
            r = ra + (rb - ra) * t
            nx, ny = u - a[0] - dx * t, v - a[1] - dy * t
            d = math.hypot(nx, ny)
            if d <= r:
                s = (nx * LIGHT[0] + ny * LIGHT[1]) / max(r, 1e-6)
                fill[(x, y)] = pal[1] if s < -0.3 else pal[2] if s > 0.72 else pal[0]
            elif line and d <= r + 0.9 and (x, y) in self.px:
                rim.append((x, y))
        for k in rim:
            self.px[k] = INK
        self.px.update(fill)

    def poly(self, pts, c, shade=None):
        for x, y, u, v in self.cells():
            inside, j = False, len(pts) - 1
            for i in range(len(pts)):
                (xi, yi), (xj, yj) = pts[i], pts[j]
                if (yi > v) != (yj > v) and u < (xj - xi) * (v - yi) / (yj - yi) + xi:
                    inside = not inside
                j = i
            if inside:
                self.px[(x, y)] = shade if shade and (x + y) % 2 == 0 else c

    def stroke(self, a, b, c):
        n = int(max(abs(b[0] - a[0]), abs(b[1] - a[1])) * 1.5) + 1
        for i in range(n + 1):
            self.dot(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, c)

    def outline(self):
        edge = {(x + dx, y + dy) for (x, y) in self.px for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))}
        for k in edge - set(self.px):
            self.px[k] = INK

    def image(self):
        im = Image.new("RGBA", (self.w, self.h))
        for (x, y), c in self.px.items():
            if 0 <= x < self.w and 0 <= y < self.h:
                im.putpixel((x, y), rgba(c))
        return im


def rot(p, deg):
    a = math.radians(deg)
    return p[0] * math.cos(a) - p[1] * math.sin(a), p[0] * math.sin(a) + p[1] * math.cos(a)


def add(a, b):
    return a[0] + b[0], a[1] + b[1]


def joint(a, b, l1, l2, side):
    """두 마디(허벅지+정강이, 위팔+아래팔)의 가운데 관절과 닿을 수 있는 끝점."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    d = math.hypot(dx, dy) or 1e-6
    if d > l1 + l2 - 0.01:
        k = (l1 + l2 - 0.01) / d
        dx, dy, d = dx * k, dy * k, l1 + l2 - 0.01
    m = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    h = math.sqrt(max(0, l1 * l1 - m * m)) * side
    return (a[0] + dx / d * m - dy / d * h, a[1] + dy / d * m + dx / d * h), (a[0] + dx, a[1] + dy)


def ribbon(f, start, deg, length, amp, phase, r0, r1, pal):
    """바람에 날리는 띠. deg 는 뒤쪽 수평이 0, 위로 갈수록 +."""
    p, n = start, max(3, round(length / 2.2))
    for i in range(n):
        a = math.radians(180 + deg + amp * (i / n) * math.sin(phase - i * 0.95))
        q = (p[0] + math.cos(a) * length / n, p[1] + math.sin(a) * length / n)
        k = i / n
        f.capsule(p, q, r0 + (r1 - r0) * k, r0 + (r1 - r0) * k, pal)
        p = q


def leg(f, hip, foot, far, toe=0):
    pal = (PANTS[1], PANTS[1], PANTS[0]) if far else PANTS
    ankle = add(foot, (-0.5, -2.2))
    knee, ankle = joint(hip, ankle, 6.2, 6, -1)
    f.capsule(add(ankle, (0, 0.6)), add(ankle, rot((2.6, 1.1), toe)), 1.15, 1.05, SOCK, True)
    f.capsule(hip, knee, 3.1, 2.9, pal, True)
    f.capsule(knee, add(ankle, (0, -1.2)), 2.8, 2.7, pal)


def hero(hip, lean, near, far, hand, hand2, head=0, scarf=(0, 25, 13, 0), tail=(-20, 0), blade=None,
         sheath=18, toes=(0, 0), fierce=False):
    f = Frame()
    up = lambda d, x=0: add(hip, rot((x, -d), lean))
    neck, shoulder, chest = up(8.2), up(6.6, 0.4), up(5)
    h = add(neck, rot((1.2, -4.6), lean * 0.45 + head))
    ht = lean * 0.25 + head
    at = lambda x, y: add(h, rot((x, y), ht))

    ribbon(f, add(neck, (-1.5, 0.5)), scarf[0], scarf[2], scarf[1], scarf[3], 1.7, 1.1, SCARF)
    # 칼집은 몸 뒤, 손잡이만 앞으로 나온다
    mouth, d = up(1.2, 3.2), rot((-1, 0), -sheath)
    f.capsule(mouth, add(mouth, (d[0] * 17, d[1] * 17)), 0.95, 0.85, SHEATH)
    leg(f, add(hip, (0.8, 0)), far, True, toes[1])
    # 먼 팔
    s2 = up(6.4, 1.2)
    e2, w2 = joint(s2, hand2, 4.6, 4.4, 1)
    f.capsule(s2, e2, 1.8, 1.7, (COAT[1],) * 3)
    f.capsule(e2, w2, 1.7, 1.9, (COAT[1],) * 3)
    f.capsule(w2, w2, 1.2, 1.2, SKIN)
    leg(f, add(hip, (-0.6, 0)), near, False, toes[0])
    # 겉옷 자락과 몸통
    tip = add(up(-0.5, -2), rot((-7.5, 3.5), tail[0]))
    f.poly([up(2.6, -3), up(1.5, 3.4), up(-3.6, 3.2), up(-4.2, -1), tip], COAT[0])
    f.poly([up(1.5, -3), up(-1, -1), up(-4.2, -1), tip], COAT[1])
    f.capsule(up(1.4), up(6.2), 3.2, 3.5, COAT, True)
    f.stroke(up(7.4, 2.2), up(2.4, 1.6), TRIM[0])
    f.capsule(up(1.5, -2.4), up(1.5, 2.6), 0.8, 0.8, TRIM)
    if blade is None or blade[2]:
        g = add(mouth, rot((0.8, 0), -sheath))
        f.dot(*add(mouth, rot((0.6, -1), -sheath)), GOLD)
        f.dot(*add(mouth, rot((0.6, 0.6), -sheath)), GOLD)
        if blade is None:
            f.stroke(g, add(mouth, rot((5.6, 0), -sheath)), INK)
            f.dot(*add(mouth, rot((3, 0), -sheath)), GOLD)
    # 머리: 뒤로 묶은 머리 → 뒤통수 → 얼굴 → 앞머리
    ribbon(f, at(-3.6, -2.6), scarf[0] * 0.8 + 8, 8 + scarf[2] * 0.12, scarf[1], scarf[3] + 1.2, 1.7, 0.7, HAIR)
    f.dot(*at(-4.4, -2.8), SCARF[0])
    f.capsule(h, h, 5.1, 5.1, HAIR, True)
    for x, y, u, v in f.cells():
        lx, ly = rot((u - h[0], v - h[1]), -ht)
        if lx > -1.6 and ly > -2.2 and math.hypot(lx - 0.2, ly) < 5:
            f.px[(x, y)] = SKIN[1] if ly > 3.4 or lx < -0.8 else SKIN[0]
    f.poly([at(-2.4, -3), at(4.6, -3.2), at(5.6, -0.6), at(4, -1.6), at(3, -0.4), at(1.8, -1.6), at(0.2, 1), at(-1.6, -0.6)], HAIR[0])
    f.stroke(at(1.6, -4), at(3.2, -0.4), EDGE)           # 번개 맞은 흰 머리 한 가닥
    ex, ey = at(2.2, 0.9)                                # 눈: 세로 2칸, 노려볼 때는 가로로 찢는다
    f.dot(ex, ey, INK)
    f.dot(*((ex + 1, ey - 0.6) if fierce else (ex, ey + 1)), INK)
    # 목도리 앞
    f.capsule(add(neck, rot((-2, 0.3), lean)), add(neck, rot((2.4, 0.5), lean)), 1.55, 1.5, SCARF, True)
    # 칼과 가까운 팔
    e1, w1 = joint(shoulder, hand, 4.7, 4.5, 1)
    def draw_blade():
        ang, length, _ = blade
        v = rot((1, 0), -ang)
        n = rot((0, 1), -ang)
        tipb = add(w1, (v[0] * (length + 2), v[1] * (length + 2)))
        base = add(w1, (v[0] * 2.5, v[1] * 2.5))
        f.stroke(add(base, n), add(tipb, (n[0] - v[0] * 3, n[1] - v[1] * 3)), STEEL)
        f.stroke(base, tipb, EDGE)
        f.stroke(add(w1, (-v[0] * 3, -v[1] * 3)), base, INK)
        f.dot(*add(base, n), GOLD)
        f.dot(*add(base, (-n[0], -n[1])), GOLD)
    inward = blade and 90 < blade[0] < 270               # 칼집으로 되돌리는 칼은 팔 앞에 보인다
    if blade and not inward:
        draw_blade()
    f.capsule(shoulder, e1, 2.1, 2, COAT, True)
    f.capsule(e1, w1, 2, 2.3, COAT, True)
    if inward:
        draw_blade()
    f.capsule(add(w1, (-0.2, 0.2)), w1, 1.3, 1.3, SKIN)
    f.outline()
    return f.image()


def idle():
    out = []
    for i in range(4):
        b = (0, 0.6, 1, 0.5)[i]
        out.append(hero((0, -14.2 + b * 0.4), 3, (-3.8, 0), (2.6, 0), (5, -14 + b * 0.6), (3.6, -12.9 + b * 0.5),
                        head=b, scarf=(-22, 26, 13, i * math.pi / 2), tail=(-28 + i % 2 * 5, 0)))
    return out


def run():
    out = []
    for i in range(8):
        p = i / 8 * math.tau
        foot = lambda q: (-8.2 * math.cos(q) + 0.5, -max(0, 5.4 * math.sin(q) + 1.8 * math.sin(2 * q)))
        toe = lambda q: 35 * max(0, math.sin(q)) * (1 if math.cos(q) > 0 else -0.3)
        bob = -0.9 * math.cos(2 * p - 0.6)
        hip = (0.5, -12.9 + bob)
        s = math.cos(p)
        out.append(hero(hip, 24, foot(p), foot(p + math.pi), (4 + 6.5 * s, -15 + bob - 1.5 * abs(s)), (4.5, -12.2 + bob),
                        head=-6, scarf=(4, 24, 17, -p * 2), tail=(6 + 6 * math.sin(2 * p), 0), sheath=10,
                        toes=(toe(p), toe(p + math.pi))))
    return out


def slash():
    """웅크리기 3장 → 돌진 2장 → 베기 2장 → 납도 2장"""
    return [
        hero((-1, -9.8), 24, (-8, 0), (6.5, 0), (5.5, -10.5), (4, -9.5), head=-8, scarf=(-10, 25, 13, 0), fierce=True),
        hero((-2, -8), 42, (-10.5, 0), (6, 0), (5.6, -9), (3.5, -8), head=-20, scarf=(8, 28, 14, 1.4), tail=(5, 0), sheath=4, fierce=True),
        hero((-3, -7), 54, (-12, 0), (5, 0), (5.4, -8), (3, -7), head=-28, scarf=(30, 34, 16, 2.6), tail=(22, 0), sheath=-4, fierce=True),
        hero((-2, -8.6), 66, (-14, -2.5), (-9.5, -0.4), (8, -9), (5, -8.5), head=-36, scarf=(3, 9, 26, 0.6), tail=(14, 0), sheath=-2,
             toes=(50, 30), fierce=True),
        hero((0, -8.4), 58, (-13, -1), (9.5, 0), (10, -9.5), (4, -8), head=-32, scarf=(1, 8, 27, 1.8), tail=(12, 0), sheath=0,
             blade=(-4, 11, True), toes=(45, 0), fierce=True),
        hero((1, -8.2), 40, (-11.5, 0), (11, 0), (15, -14.5), (0, -8), head=-20, scarf=(-4, 16, 23, 2.8), tail=(10, 0), sheath=8,
             blade=(12, 20, True), fierce=True),
        hero((1, -8.4), 32, (-11, 0), (11, 0), (12.5, -21), (0.5, -8.4), head=-14, scarf=(-12, 26, 18, 4), tail=(0, 0), sheath=10,
             blade=(52, 20, True), fierce=True),
        hero((0, -9.4), 16, (-9, 0), (8.5, 0), (13, -17.5), (4.4, -10.4), head=2, scarf=(-20, 26, 15, 5), tail=(-14, 0), sheath=22,
             blade=(216, 9, True)),
        hero((0, -12), 9, (-6, 0), (6, 0), (5.2, -12.8), (3.8, -11.4), head=6, scarf=(-26, 22, 13, 6), tail=(-26, 0), sheath=20),
    ]


STRAW = ("#c9ab62", "#8d7340", "#ecd596")
WOOD = ("#5d4334", "#3d2b24", "#7d5f4a")


def target():
    """짚단 표적: 0 온전 / 1 잘린 밑동 / 2 잘려 나간 윗부분 / 3 쓰러진 윗부분"""
    def whole():
        f = Frame(40, 40, 20, 37)
        f.capsule((-6.5, -0.8), (6.5, -0.8), 1, 1, WOOD)
        f.capsule((0, -1), (0, -8), 1.4, 1.4, WOOD)
        f.capsule((0, -9), (0, -26), 4.6, 4.4, STRAW)
        for i, x in enumerate((-3, -1, 1, 3)):              # 짚 결
            for y in range(-29, -5):
                if (y * 3 + i * 5) % 7 < 2:
                    f.dot(x, y, STRAW[1] if i % 2 else STRAW[2])
        for y in (-12, -22):
            f.stroke((-4.6, y), (4.4, y), SCARF[1])
            f.stroke((-3, y - 1), (3, y - 1), SCARF[0])
        for x in (-4, -2, 0, 2, 3):                           # 풀린 짚 끝
            f.stroke((x, -30), (x * 1.5, -33 + abs(x) % 3), STRAW[0])
        return f

    def part(keep):
        f, g = whole(), Frame(40, 40, 20, 37)
        g.px = {(x, y): c for (x, y), c in f.px.items() if keep(x - 20 + 0.5, y - 37 + 0.5)}
        return g

    cut = lambda x, y: y > -16 - x * 0.75
    a, b, c = whole(), part(cut), part(lambda x, y: not cut(x, y))
    for (x, y) in list(b.px):                                # 잘린 단면
        if (x, y - 1) not in b.px and y < 26:
            b.px[(x, y)] = STRAW[2]
    d = Frame(40, 40, 20, 37)
    d.px = {(20 + (y - 17), 32 - (x - 20)): col for (x, y), col in c.px.items()}
    out = []
    for f in (a, b, c, d):
        f.outline()
        out.append(f.image())
    return out


def strip(frames):
    w, h = frames[0].size
    s = Image.new("RGBA", (w * len(frames), h))
    for i, fr in enumerate(frames):
        s.paste(fr, (i * w, 0))
    return s


if __name__ == "__main__":
    ASSETS.mkdir(exist_ok=True)
    for name, frames in {"hero_idle": idle(), "hero_run": run(), "hero_slash": slash(), "target": target()}.items():
        strip(frames).save(ASSETS / f"{name}.png", optimize=True)
        print(f"{name}.png  {len(frames)}장  {frames[0].size[0]}x{frames[0].size[1]}칸")
