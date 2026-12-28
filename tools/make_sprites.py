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


class Look:
    def __init__(self, **k):
        self.coat, self.trim, self.pants, self.hair = COAT, TRIM, PANTS, HAIR
        self.scarf, self.sheath, self.sock = SCARF, SHEATH, SOCK
        self.__dict__.update(k)


L = Look()


def leg(f, hip, foot, far, toe=0):
    pal = (L.pants[1], L.pants[1], L.pants[0]) if far else L.pants
    ankle = add(foot, (-0.5, -2.2))
    knee, ankle = joint(hip, ankle, 6.2, 6, -1)
    f.capsule(add(ankle, (0, 0.6)), add(ankle, rot((2.6, 1.1), toe)), 1.15, 1.05, L.sock, True)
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

    ribbon(f, add(neck, (-1.5, 0.5)), scarf[0], scarf[2], scarf[1], scarf[3], 1.7, 1.1, L.scarf)
    # 칼집은 몸 뒤, 손잡이만 앞으로 나온다
    mouth, d = up(1.2, 3.2), rot((-1, 0), -sheath)
    f.capsule(mouth, add(mouth, (d[0] * 17, d[1] * 17)), 0.95, 0.85, L.sheath)
    leg(f, add(hip, (0.8, 0)), far, True, toes[1])
    # 먼 팔
    s2 = up(6.4, 1.2)
    e2, w2 = joint(s2, hand2, 4.6, 4.4, 1)
    f.capsule(s2, e2, 1.8, 1.7, (L.coat[1],) * 3)
    f.capsule(e2, w2, 1.7, 1.9, (L.coat[1],) * 3)
    f.capsule(w2, w2, 1.2, 1.2, SKIN)
    leg(f, add(hip, (-0.6, 0)), near, False, toes[0])
    # 겉옷 자락과 몸통
    tip = add(up(-0.5, -2), rot((-7.5, 3.5), tail[0]))
    f.poly([up(2.6, -3), up(1.5, 3.4), up(-3.6, 3.2), up(-4.2, -1), tip], L.coat[0])
    f.poly([up(1.5, -3), up(-1, -1), up(-4.2, -1), tip], L.coat[1])
    f.capsule(up(1.4), up(6.2), 3.2, 3.5, L.coat, True)
    f.stroke(up(7.4, 2.2), up(2.4, 1.6), L.trim[0])
    f.capsule(up(1.5, -2.4), up(1.5, 2.6), 0.8, 0.8, L.trim)
    if blade is None or blade[2]:
        g = add(mouth, rot((0.8, 0), -sheath))
        f.dot(*add(mouth, rot((0.6, -1), -sheath)), GOLD)
        f.dot(*add(mouth, rot((0.6, 0.6), -sheath)), GOLD)
        if blade is None:
            f.stroke(g, add(mouth, rot((5.6, 0), -sheath)), INK)
            f.dot(*add(mouth, rot((3, 0), -sheath)), GOLD)
    # 머리: 뒤로 묶은 머리 → 뒤통수 → 얼굴 → 앞머리
    ribbon(f, at(-3.6, -2.6), scarf[0] * 0.8 + 8, 8 + scarf[2] * 0.12, scarf[1], scarf[3] + 1.2, 1.7, 0.7, L.hair)
    f.dot(*at(-4.4, -2.8), L.scarf[0])
    f.capsule(h, h, 5.1, 5.1, L.hair, True)
    for x, y, u, v in f.cells():
        lx, ly = rot((u - h[0], v - h[1]), -ht)
        if lx > -1.6 and ly > -2.2 and math.hypot(lx - 0.2, ly) < 5:
            f.px[(x, y)] = SKIN[1] if ly > 3.4 or lx < -0.8 else SKIN[0]
    f.poly([at(-2.4, -3), at(4.6, -3.2), at(5.6, -0.6), at(4, -1.6), at(3, -0.4), at(1.8, -1.6), at(0.2, 1), at(-1.6, -0.6)], L.hair[0])
    f.stroke(at(1.6, -4), at(3.2, -0.4), EDGE)           # 번개 맞은 흰 머리 한 가닥
    ex, ey = at(2.2, 0.9)                                # 눈: 세로 2칸, 노려볼 때는 가로로 찢는다
    f.dot(ex, ey, INK)
    f.dot(*((ex + 1, ey - 0.6) if fierce else (ex, ey + 1)), INK)
    # 목도리 앞
    f.capsule(add(neck, rot((-2, 0.3), lean)), add(neck, rot((2.4, 0.5), lean)), 1.55, 1.5, L.scarf, True)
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
    f.capsule(shoulder, e1, 2.1, 2, L.coat, True)
    f.capsule(e1, w1, 2, 2.3, L.coat, True)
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


def chain():
    """겨누기 2장 → 연달아 베기 3장 → 착지 1장 → 납도 2장"""
    end = slash()
    return [
        hero((-1, -10), 18, (-8, 0), (6.5, 0), (-6, -11), (5, -14), head=-6, scarf=(-6, 28, 14, 0), sheath=14, blade=(196, 17, True), fierce=True),
        hero((-2, -7.8), 38, (-11, 0), (6.5, 0), (-9, -10), (7, -11), head=-20, scarf=(18, 32, 16, 1.6), tail=(16, 0), sheath=4,
             blade=(184, 19, True), fierce=True),
        hero((0, -10), 50, (-13, -3), (8, -1), (12, -20), (0, -9), head=-28, scarf=(-10, 14, 24, 0.4), tail=(4, 0), sheath=4,
             blade=(62, 20, True), toes=(50, 0), fierce=True),
        hero((0, -8.6), 66, (-14, -3), (-6, -1), (15, -11), (2, -8), head=-36, scarf=(2, 9, 26, 1.6), tail=(14, 0), sheath=0,
             blade=(0, 21, True), toes=(55, 35), fierce=True),
        hero((0, -11), 44, (-12, -4), (7, -2), (13, -9), (0, -10), head=-24, scarf=(14, 14, 24, 2.8), tail=(20, 0), sheath=6,
             blade=(-38, 19, True), toes=(50, 10), fierce=True),
        hero((-1, -7), 30, (-12.5, 0), (10, 0), (13, -12), (-6, -8), head=-12, scarf=(16, 30, 18, 4), tail=(18, 0), sheath=8,
             blade=(24, 20, True), fierce=True),
        end[7], end[8],
    ]


def hurt():
    return [
        hero((-2, -11.5), -20, (-7, 0), (3, -1), (5, -20), (3, -19), head=-8, scarf=(-34, 30, 13, 1), tail=(-40, 0), sheath=24, toes=(0, -20), fierce=True),
        hero((-1, -6.2), 34, (-9.5, 0), (4.5, 0), (8.5, -1.5), (3, -6), head=18, scarf=(-40, 14, 12, 2), tail=(-20, 0), sheath=14, fierce=True),
    ]


def ure():
    """천둥지기 우레"""
    global L
    L = Look(coat=("#6d7f95", "#4a5a70", "#93a6ba"), trim=("#d9b45a", "#a3803a", "#f0d489"), pants=("#3a3340", "#28222e", "#544b5c"),
             hair=("#b9b7ae", "#85857f", "#e2e0d4"), scarf=("#e6e0c8", "#a9ab9d", "#fbf7e6"))
    out = [hero((0, -14.2 + b), 2, (-3.4, 0), (2.4, 0), (2.4, -11.5 + b), (3.4, -11.5 + b), scarf=(-30, 22, 12, i * 2), tail=(-30, 0))
           for i, b in enumerate((0, 0.5))]
    L = Look()
    return out


STRAW = ("#c9ab62", "#8d7340", "#ecd596")
WOOD = ("#5d4334", "#3d2b24", "#7d5f4a")
HEMP = ("#8f8a78", "#635f54", "#b3ad97")
RED, ROPE = SCARF, ("#d8c48a", "#a08a55", "#f3e6b8")


class Doll(Frame):
    """기울고 뛰는 허수아비. 좌표는 똑바로 섰을 때 기준."""
    def __init__(self, w, h, ox, oy, lean=0, hop=0):
        super().__init__(w, h, ox, oy)
        self.lean, self.hop = lean, hop

    def at(self, x, y):
        return add(rot((x, y), self.lean), (0, -self.hop))

    def cap(self, a, b, ra, rb, pal, line=False):
        self.capsule(self.at(*a), self.at(*b), ra, rb, pal, line)

    def pol(self, pts, c, shade=None):
        self.poly([self.at(*p) for p in pts], c, shade)

    def lin(self, a, b, c):
        self.stroke(self.at(*a), self.at(*b), c)

    def oval(self, c, rx, ry, pal, line=False):
        cx, cy = self.at(*c)
        fill = {}
        for x, y, u, v in self.cells():
            p, q = rot((u - cx, v - cy), -self.lean)
            d = math.hypot(p / rx, q / ry)
            if d <= 1:
                s = (p / rx) * LIGHT[0] + (q / ry) * LIGHT[1]
                fill[(x, y)] = pal[1] if s < -0.5 else pal[2] if s > 0.62 else pal[0]
            elif line and math.hypot(p / (rx + 1), q / (ry + 1)) <= 1 and (x, y) in self.px:
                self.px[(x, y)] = INK
        self.px.update(fill)


def mask(f, x, y, pal, mark, k=1.0, angry=True):
    """탈. 오른쪽 앞을 보는 얼굴."""
    f.oval((x, y), 4.2 * k, 5.2 * k, pal, True)
    for sx in (-1.6, 1.9):
        f.lin((x + sx * k - 0.9, y - (1.6 if sx < 0 else 0.6) * k), (x + sx * k + 0.7, y - (0.6 if sx < 0 else 1.6) * k), INK)
    f.lin((x - 1.4 * k, y + 2.4 * k), (x + 2 * k, y + 2.4 * k), INK)
    f.dot(*f.at(x + 2.4 * k, y + 1.6 * k), INK)
    f.dot(*f.at(x + 0.4 * k, y - 3.6 * k), mark)
    f.dot(*f.at(x - 2.6 * k, y + 1 * k), mark)
    f.dot(*f.at(x + 3 * k, y + 0.8 * k), mark)


BONE = ("#f1ebd2", "#c4bfa8", "#fffbe8")
CRIMSON = ("#c23a2a", "#842420", "#e8644a")


def dollbody(f, robe=HEMP, hat=True):
    f.cap((0, -0.5), (0, -10), 1, 1.1, WOOD)
    f.cap((-9, -19), (9, -19), 0.9, 0.9, WOOD)
    f.pol([(-5.5, -21), (5.5, -21), (7.5, -7), (4, -8.6), (2, -6.4), (-1, -8.4), (-4, -6.2), (-7.5, -8)], robe[0])
    f.pol([(-5.5, -21), (-2, -21), (-3, -7.4), (-4, -6.2), (-7.5, -8)], robe[1])
    for sx in (-1, 1):
        f.pol([(sx * 5, -21), (sx * 9.5, -20.4), (sx * 9.8, -15), (sx * 5.5, -16)], robe[1] if sx < 0 else robe[0])
        for d in (-1, 0.4, 1.8):
            f.lin((sx * 9.6, -18), (sx * (12 - abs(d)), -17.4 + d * 1.5), STRAW[0 if d else 2])
    for x in (-5, -2, 1.5, 4.5):
        f.lin((x, -8), (x * 1.15, -4.6), STRAW[1 if x < 0 else 0])
    f.lin((-6.4, -13), (6.4, -13), ROPE[0])
    f.lin((3, -13), (4.2, -10), ROPE[1])
    f.cap((0, -22), (0.4, -26), 4.6, 4.6, STRAW, True)


def straw():
    """들판에 서 있는 탈 쓴 허수아비. 공격하지 않는다."""
    f = Doll(48, 48, 24, 45)
    dollbody(f)
    mask(f, 1.4, -24.6, BONE, RED[0])
    f.pol([(-8.5, -28), (0, -34.5), (9, -28)], STRAW[0], STRAW[1])
    f.lin((-9, -28), (9.4, -28), STRAW[2])
    f.outline()
    return [f.image()]


def sickle(f, x, y, deg):
    v, n = rot((1, 0), -deg), rot((0, -1), -deg)
    p = lambda a, b: (x + v[0] * a + n[0] * b, y + v[1] * a + n[1] * b)
    f.lin(p(-3, 0), p(6, 0), WOOD[2])
    for i in range(9):
        t = i / 8 * 2.5
        q = p(6 + 4.6 * math.sin(t), 4.6 * (1 - math.cos(t)) * -1)
        f.dot(*f.at(*q), EDGE if i % 3 else STEEL)
        f.dot(*f.at(q[0] - v[0], q[1] - v[1]), STEEL)


def walker():
    out = []
    for lean, hop, deg, smear in ((2, 0, 50, 0), (8, 3.4, 58, 0), (3, 5, 50, 0), (-4, 1.6, 44, 0), (-20, 0, 118, 0), (-24, 1, 128, 0), (26, 0, -28, 1), (14, 0, -40, 0)):
        f = Doll(56, 52, 26, 49, lean, hop)
        dollbody(f)
        mask(f, 1.8, -24.6, BONE, RED[0])
        f.pol([(-8.5, -28), (0, -34.5), (9, -28)], STRAW[1], WOOD[2])
        f.lin((-9, -28), (9.4, -28), STRAW[0])
        if smear:
            for i in range(22):
                t = math.radians(-70 + i * 5.4)
                for r_ in (15, 16, 17 if 5 < i < 19 else 16):
                    f.dot(4 + math.cos(t) * r_, -16 + math.sin(t) * r_, EDGE if r_ == 16 else STEEL)
        sickle(f, 11, -18, deg)
        f.outline()
        out.append(f.image())
    return out


def archer():
    out = []
    for lean, pull in ((0, 0), (-3, 0.45), (-5, 1), (5, -0.3)):
        f = Doll(56, 52, 26, 49, lean)
        dollbody(f, ("#5b4a58", "#3e323f", "#7a6676"))
        mask(f, 1.8, -24.6, CRIMSON, "#f0d489")
        for i, x in enumerate((-4, -1.5, 1.5)):
            f.lin((x, -29), (x - 5 + i, -36 + i), ("#d9b45a", "#e6e0c8", "#d9b45a")[i])
        cx, top, bot = 12, -27, -8
        for i in range(25):
            t = -1 + i / 12
            f.dot(*f.at(cx + 3.4 * (1 - t * t), -17.5 + t * 9.6), WOOD[2] if abs(t) > 0.3 else RED[0])
            f.dot(*f.at(cx + 1 + 3.2 * (1 - t * t), -17.5 + t * 9.6), WOOD[0])
        s = (cx - 9 * max(0, pull), -17.5)
        f.lin((cx, top), s, BONE[0])
        f.lin((cx, bot), s, BONE[0])
        if pull > 0:
            f.lin(s, (s[0] + 14, s[1]), STRAW[2])
            f.lin((s[0] + 14, s[1]), (s[0] + 16, s[1]), EDGE)
        f.outline()
        out.append(f.image())
    return out


def heavy():
    """장승. 비바람에 바랜 통나무라 세 번 베어야 쓰러진다."""
    LOG = ("#a8a08c", "#736c5c", "#cdc6b0")
    out = []
    for lean, hop, up in ((0, 0, 0), (5, 1.6, 0), (-4, 0.6, 0), (-13, 0, 1), (18, 0, -1)):
        f = Doll(88, 72, 40, 69, lean, hop)
        club = {0: ((14, -17), (22, -31)), 1: ((10, -34), (2, -54)), -1: ((17, -15), (30, -7))}[up]
        for x in (-7, -3, 2, 6):                             # 뿌리
            f.cap((x * 0.7, -5), (x * 1.35, -0.8), 2, 1.3, LOG, True)
        f.cap((-8, -26), (-15, -20), 2, 1.4, WOOD)
        f.cap((-15, -20), (-14, -14), 1.4, 1, WOOD)
        f.pol([(-9, -50), (10, -50), (10.6, -28), (9.4, -4), (-8.4, -4), (-9.6, -28)], LOG[0])
        f.pol([(-9, -50), (-4.6, -50), (-5.4, -28), (-4.6, -4), (-8.4, -4), (-9.6, -28)], LOG[1])
        f.pol([(7.6, -50), (10, -50), (10.6, -28), (9.4, -4), (7.2, -4), (8, -28)], LOG[2])
        for x, y0, y1 in ((-7, -46, -30), (-2.6, -24, -6), (6.4, -22, -8), (-6.4, -22, -9), (8.6, -45, -36)):
            f.lin((x, y0), (x, y1), LOG[1] if x > -5 else "#574f42")
        f.pol([(-1.4, -22), (5, -22), (5, -5), (-1.4, -5)], BONE[0])         # 글씨를 적은 자리
        for y in (-20, -16, -12, -8):
            f.lin((0, y), (3.6, y), INK)
            f.lin((1.8, y - 1), (1.8, y + 1.6), INK)
        f.cap((-9, -25.6), (10, -25.6), 1.3, 1.3, ROPE, True)
        # 사모: 양옆으로 뿔이 뻗은 벼슬아치 모자
        f.cap((-10, -49.6), (11, -49.6), 1.6, 1.6, ("#2a3238", "#171d22", "#46525a"), True)
        f.pol([(-7, -50), (8.4, -50), (6.6, -57), (-3, -58.4), (-6.4, -55)], "#2a3238", "#1f262b")
        for a, b in (((-8, -53), (-17, -51.6)), ((8, -53), (18, -51.6))):
            f.cap(a, b, 1, 2, ("#2a3238", "#171d22", "#46525a"))
        for sx in (-3.4, 4.8):                               # 왕방울 눈
            f.oval((sx, -42.4), 3.3, 3.3, BONE, True)
            f.oval((sx + 0.7, -42), 1.3, 1.5, (INK,) * 3)
        f.cap((-6.6, -47), (-0.6, -45.6), 1, 1.2, CRIMSON)
        f.cap((8.2, -47), (2.4, -45.6), 1, 1.2, CRIMSON)
        f.pol([(0.2, -42), (1.8, -42), (4.2, -35.4), (-2, -35.4)], LOG[2], LOG[0])
        f.lin((-2, -35.2), (4.2, -35.2), INK)
        f.pol([(-5.6, -33.6), (7.8, -33.6), (6.6, -28.6), (-4.4, -28.6)], INK)
        for x in (-4.4, -2, 0.4, 2.8, 5.2):
            f.pol([(x, -33.4), (x + 1.8, -33.4), (x + 0.9, -30.6)], BONE[0])
            f.dot(*f.at(x + 1.2, -29.4), BONE[1])
        f.cap((8.6, -27), club[0], 2.4, 1.8, WOOD, True)
        f.cap(club[0], club[1], 2.4, 4.2, WOOD, True)
        for t in (0.45, 0.8):
            f.dot(*f.at(club[0][0] + (club[1][0] - club[0][0]) * t, club[0][1] + (club[1][1] - club[0][1]) * t), WOOD[2])
        f.outline()
        out.append(f.image())
    return out


def lantern():
    """청사초롱. 떠 있으며 연속 베기의 디딤돌이 된다."""
    out = []
    for glow in (0, 1):
        f = Doll(28, 36, 14, 18)
        f.lin((0, -13), (0, -9), WOOD[2])
        f.cap((-3.4, -9), (3.4, -9), 1, 1, WOOD)
        f.pol([(-6, -8), (6, -8), (7, -1), (-7, -1)], CRIMSON[2 if glow else 0], CRIMSON[0])
        f.pol([(-7, -1), (7, -1), (6, 7), (-6, 7)], "#4f93b8" if glow else "#3b7599", "#3b7599")
        f.oval((0, -0.6), 3.6 + glow * 0.6, 4.6 + glow * 0.6, ("#ffe9a8", "#ffd66e", "#fffbe8"))
        f.lin((-2.4, -1.6), (-0.8, -0.8), INK)
        f.lin((2.2, -1.6), (0.8, -0.8), INK)
        f.lin((-1, 1.6), (1, 1.6), INK)
        f.cap((-3.4, 7.6), (3.4, 7.6), 1, 1, WOOD)
        for x in (-2, 0, 2):
            f.lin((x, 9), (x + glow * 0.6, 13 - abs(x)), RED[0 if x else 2])
        f.outline()
        out.append(f.image())
    return out


GILT = ("#d9a83f", "#94682a", "#f7d780")


def boss():
    """천둥탈: 대기 2 / 치켜들기 / 내려치기 / 부르기 / 비틀거림"""
    out = []
    for i, (lean, hop, la, ra, eye) in enumerate((
            (0, 0, (-30, -30), (31, -30), 1), (0, 1, (-31, -28), (32, -28), 1), (-5, 1, (-24, -74), (26, -78), 1),
            (9, -2, (-10, -14), (38, -16), 1), (0, 2, (-41, -58), (42, -60), 1), (-13, -3, (-24, -16), (22, -17), 0))):
        f = Doll(128, 108, 60, 104, lean, hop)
        arm = lambda sh, h: (f.cap(sh, ((sh[0] + h[0]) / 2 + (4 if h[0] > 0 else -4), (sh[1] + h[1]) / 2 - 4), 4.4, 3.8, WOOD, True),
                             f.cap(((sh[0] + h[0]) / 2 + (4 if h[0] > 0 else -4), (sh[1] + h[1]) / 2 - 4), h, 3.8, 3.2, WOOD, True),
                             [f.cap(h, (h[0] + dx, h[1] + dy), 1.7, 0.7, WOOD, True) for dx, dy in ((5 if h[0] > 0 else -5, -4), (7 if h[0] > 0 else -7, 1), (3 if h[0] > 0 else -3, 6))])
        arm((-12, -52), la)
        # 짚 도롱이: 층층이 겹친 짚
        for k, (y, w0, w1) in enumerate(((-4, 19, 26), (-18, 16, 23), (-32, 12, 19), (-45, 8, 14.5))):
            pal = STRAW if k % 2 else ("#b3934f", "#7a6236", "#d9bd78")
            f.pol([(-w0, y - 16), (w0, y - 16), (w1, y)] + [(w1 - (j + 1) * w1 * 2 / 13, y + (2.6 if j % 2 else -1.6)) for j in range(12)] + [(-w1, y)], pal[0])
            for j in range(-int(w1) + 2, int(w1), 3):
                x0 = j * w0 / w1
                f.lin((x0, y - 13), (j, y - 1), pal[1] if j < 4 or j % 2 else pal[2])
            f.lin((-w0, y - 15.5), (w0, y - 15.5), INK)
        f.cap((-9, -58), (9, -58), 2.6, 2.6, ROPE, True)
        for x in (-7, 0, 7):
            f.pol([(x - 1.6, -57), (x + 1.6, -57), (x + 2.4, -51), (x - 0.4, -50)], BONE[0])
        # 큰 탈
        for sx in (-1, 1):
            f.cap((sx * 9, -80), (sx * 15, -88), 3, 2.1, BONE, True)
            f.cap((sx * 15, -88), (sx * 13, -96), 2.1, 0.7, BONE)
        for j in range(-12, 13, 3):
            f.lin((j, -82), (j * 1.5, -91 - (j % 2) * 3), "#23181c")
        f.oval((1, -71), 14.5, 15, GILT, True)
        for sx in (-6, 7.5):
            f.oval((sx, -74), 4.2, 3.4, (INK,) * 3)
            if eye:
                f.oval((sx + 0.6, -74), 2, 1.7, ("#b6f3f5", "#57c4cc", "#ffffff"))
            else:
                f.lin((sx - 2, -75.5), (sx + 2, -72.5), GILT[2])
                f.lin((sx + 2, -75.5), (sx - 2, -72.5), GILT[2])
        f.cap((-11, -79), (-3, -77.4), 1.3, 1.6, CRIMSON)
        f.cap((13, -79), (5, -77.4), 1.3, 1.6, CRIMSON)
        f.oval((1.2, -68.5), 3.4, 3, ("#e0b450", "#94682a", "#ffe9a8"), True)
        f.pol([(-8.5, -64.5), (10.5, -64.5), (7.5, -58.8), (-5.5, -58.8)], INK)
        for x in (-7, -4, -1, 2, 5, 8):
            f.lin((x, -64), (x, -62.6), BONE[0])
        for x in (-5, 7):
            f.lin((x, -59.4), (x, -63), BONE[2])
        for sx in (-10, 12):
            f.oval((sx, -68), 1.7, 1.7, CRIMSON)
        arm((13, -52), ra)
        f.outline()
        out.append(f.image())
    return out


def props():
    """금줄 말뚝 / 벼락 맞은 나무"""
    post = Doll(40, 60, 20, 57)
    post.cap((0, -1), (0, -40), 2.2, 2, WOOD)
    post.cap((0, -41), (0, -43), 3, 2.4, ("#8a5f42", "#5e3e2d", "#b08058"), True)
    for y in (-12, -26):
        post.cap((-2.6, y), (2.8, y), 1.4, 1.4, ROPE, True)
    post.outline()
    tree = Doll(40, 60, 20, 57)
    tree.cap((-5, -0.5), (5, -0.5), 2, 2, WOOD)
    tree.cap((0, -2), (0.5, -20), 4.6, 3.6, ("#3b3338", "#241f25", "#5a4f55"), True)
    tree.cap((0, -18), (-6, -31), 2.8, 1, ("#3b3338", "#241f25", "#5a4f55"))
    tree.cap((1, -18), (6, -37), 2.8, 0.8, ("#3b3338", "#241f25", "#5a4f55"))
    tree.cap((5, -30), (11, -34), 1.2, 0.6, ("#3b3338", "#241f25", "#5a4f55"))
    for a, b in (((2, -36), (-1, -28)), ((-1, -28), (2.4, -22)), ((2.4, -22), (-1.4, -14)), ((-1.4, -14), (1.4, -8)), ((1.4, -8), (0, -2))):
        tree.lin(a, b, EDGE)
        tree.lin((a[0] + 1, a[1]), (b[0] + 1, b[1]), "#57c4cc")
    tree.outline()
    return [post.image(), tree.image()]


def strip(frames):
    w, h = frames[0].size
    s = Image.new("RGBA", (w * len(frames), h))
    for i, fr in enumerate(frames):
        s.paste(fr, (i * w, 0))
    return s


if __name__ == "__main__":
    ASSETS.mkdir(exist_ok=True)
    for name, frames in {
        "hero_idle": idle(), "hero_run": run(), "hero_slash": slash(), "hero_chain": chain(), "hero_hurt": hurt(), "ure": ure(),
        "foe_straw": straw(), "foe_walker": walker(), "foe_archer": archer(), "foe_heavy": heavy(), "foe_lantern": lantern(),
        "foe_boss": boss(), "props": props(),
    }.items():
        strip(frames).save(ASSETS / f"{name}.png", optimize=True)
        print(f"{name}.png  {len(frames)}장  {frames[0].size[0]}x{frames[0].size[1]}칸")
