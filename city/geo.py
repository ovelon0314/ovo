"""Mesh generation: everything in the city is built from numbers here, no downloaded assets."""
import math
import numpy as np

# material slots shared by every building mesh
WALL, TRIM, GLASS, METAL, ROOF, WOOD, SHOP, SPANDREL, CURTAIN, SIGN, GREEN, AWNING = range(12)
Z = np.array([0.0, 0.0, 1.0])


class Mesh:
    """Collects loose quads with a material, a random value per face and 0..1 UVs."""

    def __init__(self):
        self.q, self.m, self.r = [], [], []

    def quads(self, pts, mat, rnd=0.0):
        pts = np.asarray(pts, dtype=np.float32).reshape(-1, 4, 3)
        n = len(pts)
        if n == 0:
            return
        self.q.append(pts)
        self.m.append(np.full(n, mat, dtype=np.int32))
        self.r.append(np.broadcast_to(np.asarray(rnd, dtype=np.float32), (n,)).copy())

    def boxes(self, c, s, mat, rnd=0.0, rot=0.0, bottom=False):
        """c = centre of the base, s = full size. Both (n,3)."""
        c = np.atleast_2d(np.asarray(c, dtype=np.float32))
        s = np.broadcast_to(np.atleast_2d(np.asarray(s, dtype=np.float32)), c.shape)
        n = len(c)
        rot = np.broadcast_to(np.asarray(rot, dtype=np.float32), (n,))
        rnd = np.broadcast_to(np.asarray(rnd, dtype=np.float32), (n,))
        k = np.array([[-.5, -.5, 0], [.5, -.5, 0], [.5, .5, 0], [-.5, .5, 0],
                      [-.5, -.5, 1], [.5, -.5, 1], [.5, .5, 1], [-.5, .5, 1]], dtype=np.float32)
        p = k[None] * s[:, None]
        co, si = np.cos(rot)[:, None], np.sin(rot)[:, None]
        p = np.stack([p[..., 0] * co - p[..., 1] * si, p[..., 0] * si + p[..., 1] * co, p[..., 2]], -1) + c[:, None]
        faces = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]
        if bottom:
            faces.append((3, 2, 1, 0))
        for f in faces:
            self.quads(p[:, f], mat, rnd)

    def cyl(self, x, y, z, r0, r1, h, mat, n=16, rnd=0.0, cap=True):
        a = np.linspace(0, 2 * math.pi, n + 1)
        c, s = np.cos(a), np.sin(a)
        lo = np.stack([x + r0 * c, y + r0 * s, np.full(n + 1, z)], -1)
        hi = np.stack([x + r1 * c, y + r1 * s, np.full(n + 1, z + h)], -1)
        self.quads(np.stack([lo[:-1], lo[1:], hi[1:], hi[:-1]], 1), mat, rnd)
        if cap and r1 > .02:
            mid = np.broadcast_to(np.array([x, y, z + h]), (n, 3))
            self.quads(np.stack([mid, hi[:-1], hi[1:], mid], 1), mat, rnd)

    def arrays(self):
        return np.concatenate(self.q), np.concatenate(self.m), np.concatenate(self.r)


# ---------------------------------------------------------------- facades
class Face:
    """A vertical wall: o = lower left corner seen from outside, n = outward normal."""

    def __init__(self, mb, o, n, w, h):
        self.mb, self.o, self.n = mb, np.asarray(o, float), np.asarray(n, float)
        self.u = np.cross(Z, self.n)
        self.w, self.h = w, h

    def p(self, a, b, d=0.0):
        a, b, d = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float), np.asarray(d, float))
        return self.o + a[..., None] * self.u + b[..., None] * Z + d[..., None] * self.n

    def rect(self, a0, a1, b0, b1, d, mat, rnd=0.0):
        self.mb.quads(np.stack([self.p(a0, b0, d), self.p(a1, b0, d), self.p(a1, b1, d), self.p(a0, b1, d)], -2), mat, rnd)

    def bar(self, a0, a1, b0, b1, d0, d1, mat, rnd=0.0):
        """box standing proud of the wall, open at the back"""
        p = self.p
        Q = self.mb.quads
        self.rect(a0, a1, b0, b1, d1, mat, rnd)
        Q(np.stack([p(a0, b1, d1), p(a1, b1, d1), p(a1, b1, d0), p(a0, b1, d0)], -2), mat, rnd)
        Q(np.stack([p(a0, b0, d0), p(a1, b0, d0), p(a1, b0, d1), p(a0, b0, d1)], -2), mat, rnd)
        Q(np.stack([p(a0, b0, d0), p(a0, b0, d1), p(a0, b1, d1), p(a0, b1, d0)], -2), mat, rnd)
        Q(np.stack([p(a1, b0, d1), p(a1, b0, d0), p(a1, b1, d0), p(a1, b1, d1)], -2), mat, rnd)


def punched(f, rng, bay=3.0, floor=3.4, win=.48, sill=.9, head=2.7, depth=.28, ac=.12, pil=0, belts=(), density=1.0):
    """Masonry wall with recessed sash windows, sills, AC units, pilasters and belt courses."""
    nb, nf = max(1, round(f.w / bay)), max(1, round(f.h / floor))
    bw, fh = f.w / nb, f.h / nf
    sill, head = sill * fh / floor, head * fh / floor
    j = np.arange(nf)
    f.rect(0, np.full(nf, f.w), j * fh, j * fh + sill, 0, WALL)
    f.rect(0, np.full(nf, f.w), j * fh + head, (j + 1) * fh, 0, WALL)
    I, J = [x.ravel() for x in np.meshgrid(np.arange(nb), j)]
    a, b = I * bw, J * fh
    l = bw * (1 - win) / 2
    on = rng.random(len(I)) < density
    f.rect(a, a + l, b + sill, b + head, 0, WALL)
    f.rect(a + bw - l, a + bw, b + sill, b + head, 0, WALL)
    f.rect((a + l)[~on], (a + bw - l)[~on], (b + sill)[~on], (b + head)[~on], 0, WALL)
    a, b = a[on], b[on]
    x0, x1, y0, y1 = a + l, a + bw - l, b + sill, b + head
    p, Q = f.p, f.mb.quads
    Q(np.stack([p(x0, y0, 0), p(x0, y0, -depth), p(x0, y1, -depth), p(x0, y1, 0)], -2), WALL)
    Q(np.stack([p(x1, y0, -depth), p(x1, y0, 0), p(x1, y1, 0), p(x1, y1, -depth)], -2), WALL)
    Q(np.stack([p(x0, y1, -depth), p(x1, y1, -depth), p(x1, y1, 0), p(x0, y1, 0)], -2), WALL)
    r = rng.random(len(a))
    ym = (y0 + y1) / 2
    wide = bw * win > 1.9
    if wide:  # paired sashes
        xm = (x0 + x1) / 2
        for q0, q1 in ((x0, xm), (xm, x1)):
            f.rect(q0, q1, y0, ym, -depth, GLASS, r)
            f.rect(q0, q1, ym, y1, -depth + .05, GLASS, r)
    else:
        f.rect(x0, x1, y0, ym, -depth, GLASS, r)
        f.rect(x0, x1, ym, y1, -depth + .05, GLASS, r)
    f.bar(x0 - .12, x1 + .12, y0 - .16, y0, -depth, .1, TRIM)
    f.bar(x0 - .05, x1 + .05, y1, y1 + .22, 0, .05, TRIM)
    k = rng.random(len(a)) < ac
    f.bar(x0[k] + .15, x0[k] + .85, y0[k], y0[k] + .45, -depth, .35, METAL, .3)
    if pil:
        e = np.arange(0, nb + 1, pil) * bw
        f.bar(np.clip(e - .35, 0, f.w - .7), np.clip(e + .35, .7, f.w), 0, f.h, 0, .3, TRIM)
    for k in {k if k >= 0 else nf + k for k in belts}:  # a set: two belts in one place would render black
        z = k * fh
        if 0 <= z <= f.h:
            f.bar(-.3, f.w + .3, z - .25, z + .3, 0, .35, TRIM)


def curtain(f, rng, bay=1.5, floor=3.9, spandrel=.9, fin=.18, band=0, jitter=.012, mat=CURTAIN):
    """Glass curtain wall. Each pane is tilted by millimetres, which is what breaks up reflections."""
    nb, nf = max(1, round(f.w / bay)), max(1, round(f.h / floor))
    bw, fh = f.w / nb, f.h / nf
    I, J = [x.ravel() for x in np.meshgrid(np.arange(nb), np.arange(nf))]
    a, b = I * bw, J * fh
    d = rng.normal(0, jitter, (4, len(a)))
    p = f.p
    office = np.floor(I / 4) * 17.3 + J * 3.1 + rng.random() * 50
    r = np.modf(np.sin(office * 12.9898) * 43758.5453)[0] % 1.0
    r = np.where(rng.random(len(a)) < .25, rng.random(len(a)), r)
    mech = np.zeros(len(a), bool)
    if band:
        mech = (J % band) == band - 1
    v = ~mech
    f.mb.quads(np.stack([p(a, b + spandrel, d[0]), p(a + bw, b + spandrel, d[1]), p(a + bw, b + fh, d[2]), p(a, b + fh, d[3])], -2)[v], mat, r[v])
    f.rect(a[v], a[v] + bw, b[v], b[v] + spandrel, 0, SPANDREL)
    f.rect(a[mech], a[mech] + bw, b[mech], b[mech] + fh, -.3, METAL, .1)
    for t in np.linspace(.12, .88, 6):
        f.bar(a[mech], a[mech] + bw, b[mech] + fh * t, b[mech] + fh * t + .12, -.3, .02, METAL, .5)
    if fin:
        e = np.arange(nb + 1) * bw
        f.bar(e - .04, e + .04, 0, f.h, 0, fin, METAL, .7)


def grid(f, rng, bay=3.2, floor=3.6, frame=.55, deep=.6):
    """Modernist concrete egg-crate."""
    nb, nf = max(1, round(f.w / bay)), max(1, round(f.h / floor))
    bw, fh = f.w / nb, f.h / nf
    I, J = [x.ravel() for x in np.meshgrid(np.arange(nb), np.arange(nf))]
    a, b = I * bw, J * fh
    r = rng.random(len(a))
    for s in range(2):
        f.rect(a + s * bw / 2, a + (s + 1) * bw / 2, b, b + fh, -deep, GLASS, r)
    e = np.arange(nb + 1) * bw
    f.bar(np.clip(e - frame / 2, 0, None), np.clip(e + frame / 2, None, f.w), 0, f.h, -deep, 0, WALL)
    e = np.arange(nf + 1) * fh
    f.bar(0, f.w, np.clip(e - frame / 2, 0, None), np.clip(e + frame * .8, None, f.h), -deep, -.04, WALL)


def shops(f, rng, h, bay=5.5):
    nb = max(1, round(f.w / bay))
    bw = f.w / nb
    a = np.arange(nb) * bw
    r = rng.random(nb)
    f.rect(a + .3, a + bw - .3, .5, h - 1.3, -.5, SHOP, r)
    f.rect(a, a + bw, 0, .5, -.05, METAL, .2)
    f.rect(a, a + bw, h - 1.3, h, 0, TRIM)
    p = f.p
    f.mb.quads(np.stack([p(a + .3, h - 1.3, -.5), p(a + bw - .3, h - 1.3, -.5), p(a + bw - .3, h - 1.3, 0), p(a + .3, h - 1.3, 0)], -2), TRIM)
    e = np.arange(nb + 1) * bw
    f.bar(np.clip(e - .3, 0, None), np.clip(e + .3, None, f.w), 0, h, -.5, .08, TRIM)
    k = rng.random(nb) < .6
    f.bar(a[k] + .5, a[k] + bw - .5, h - 1.15, h - .35, 0, .18, SIGN, r[k])
    k = (rng.random(nb) < .45)
    x0, x1 = a[k] + .4, a[k] + bw - .4
    f.mb.quads(np.stack([p(x0, h - 2.3, 1.5), p(x1, h - 2.3, 1.5), p(x1, h - 1.35, .05), p(x0, h - 1.35, .05)], -2), AWNING, r[k])
    f.rect(x0, x1, h - 2.6, h - 2.3, 1.5, AWNING, r[k])


def fire_escape(f, floors, fh, a):
    for j in range(1, floors):
        z = 5 + (j - 1) * fh + .7
        f.bar(a, a + 3.4, z, z + .06, 0, 1.1, METAL, 0)
        f.bar(a, a + 3.4, z + .95, z + 1.0, 1.05, 1.1, METAL, 0)
        t = np.linspace(a, a + 3.35, 12)
        f.bar(t, t + .04, z, z + 1, 1.06, 1.1, METAL, 0)
        if j < floors - 1:
            s = np.linspace(0, 1, 11)[:-1]
            f.bar(a + .5 + s * 2.2, a + .8 + s * 2.2, z + s * fh, z + s * fh + .05, .35, .9, METAL, 0)


# ---------------------------------------------------------------- roofs
def water_tank(mb, x, y, z, s=1.0):
    leg = 2.6 * s
    for dx in (-1, 1):
        for dy in (-1, 1):
            mb.boxes([x + dx * 1.2 * s, y + dy * 1.2 * s, z], [.18, .18, leg], METAL, 0)
    mb.boxes([x, y, z + leg], [3.3 * s, 3.3 * s, .2], METAL, 0)
    mb.cyl(x, y, z + leg + .2, 1.75 * s, 1.65 * s, 3.6 * s, WOOD, 20)
    for t in np.linspace(.3, 3.3, 7):
        mb.cyl(x, y, z + leg + .2 + t * s, 1.79 * s, 1.79 * s, .05, METAL, 20, 0, False)
    mb.cyl(x, y, z + leg + .2 + 3.6 * s, 1.95 * s, .06, 1.3 * s, ROOF, 20)


def roof(mb, rng, x0, x1, y0, y1, z, kind, parapet=1.1):
    mb.quads([[(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]], ROOF)
    t = .35
    w, d, cx, cy = x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2
    if parapet:
        mb.boxes([[cx, y0 + t / 2, z], [cx, y1 - t / 2, z], [x0 + t / 2, cy, z], [x1 - t / 2, cy, z]],
                 [[w, t, parapet], [w, t, parapet], [t, d - 2 * t, parapet], [t, d - 2 * t, parapet]], WALL)
        mb.boxes([[cx, y0 + t / 2, z + parapet], [cx, y1 - t / 2, z + parapet], [x0 + t / 2, cy, z + parapet], [x1 - t / 2, cy, z + parapet]],
                 [[w + .2, t + .2, .12], [w + .2, t + .2, .12], [t + .2, d - 2 * t - .2, .12], [t + .2, d - 2 * t - .2, .12]], TRIM)
    if kind == 'bare' or w < 5 or d < 5:
        return
    nx, ny = max(1, int((w - 2) // 5)), max(1, int((d - 2) // 5))
    cells = [(x0 + 1 + (i + .5) * (w - 2) / nx, y0 + 1 + (j + .5) * (d - 2) / ny) for i in range(nx) for j in range(ny)]
    rng.shuffle(cells)
    cells = [tuple(c) for c in cells]

    def take():
        return cells.pop() if cells else None
    if kind == 'old':
        c = take()
        if c:
            mb.boxes([c[0], c[1], z], [3.6, 4.4, 3.4], WALL)
            mb.boxes([c[0], c[1], z + 3.4], [4.0, 4.8, .2], TRIM)
            mb.boxes([c[0], c[1] - 2.21, z], [1.0, .08, 2.1], METAL, .1)
        if w > 10 and (c := take()):
            mb.boxes([c[0], c[1], z], [3.9, 3.9, 2.2 if w > 16 else .4], WALL)
            water_tank(mb, c[0], c[1], z + (2.2 if w > 16 else .4), rng.uniform(.9, 1.15))
        n = max(2, int(len(cells) * .6))
    else:
        c = (cx, cy)
        mb.boxes([cx, cy, z], [w * .45, d * .4, 5.5], METAL, .55)
        for q in np.linspace(.4, 5.0, 12):
            mb.boxes([cx, cy, z + q], [w * .45 + .16, d * .4 + .16, .12], METAL, .3)
        cells = [c for c in cells if abs(c[0] - cx) > w * .225 + 1.8 or abs(c[1] - cy) > d * .2 + 1.8]
        for i in range(max(1, int(w * .4 // 5))):
            mb.cyl(x := cx - w * .2 + 2.5 + i * 5, cy, z + 5.5, 1.7, 1.7, 1.2, METAL, 20, .6)
            mb.cyl(x, cy, z + 6.71, 1.4, 1.4, .02, METAL, 20, .05)
        n = int(len(cells) * .7)
    for _ in range(int(rng.integers(1, 4))):
        a, b = rng.uniform(x0 + 1, x1 - 1, 2)
        y = rng.uniform(y0 + 1, y1 - 1)
        mb.boxes([(a + b) / 2, y, z + .12], [abs(a - b), .13, .13], METAL, .6)
        mb.boxes([a, (y + cy) / 2, z + .12], [.13, abs(y - cy), .13], METAL, .6)
        for q in np.arange(min(a, b), max(a, b), 1.8):
            mb.boxes([q, y, z], [.25, .3, .12], WOOD)
    for _ in range(int(rng.integers(0, 4))):
        qx, qy = rng.uniform(x0 + 1.5, x1 - 1.5), rng.choice([y0 + .8, y1 - .8])
        mb.cyl(qx, qy, z, .04, .04, 1.5, METAL, 6, .5)
        mb.cyl(qx, qy, z + 1.4, .08, .45, .22, METAL, 12, .85, False)
    for _ in range(n):
        c = take()
        if not c:
            break
        k, rot = rng.random(), rng.choice([0, math.pi / 2])
        jx, jy = c[0] + rng.uniform(-.8, .8), c[1] + rng.uniform(-.8, .8)
        if k < .35:
            s = rng.uniform(.8, 1.3)
            mb.boxes([jx, jy, z + .3], [2.3 * s, 1.5 * s, 1.35 * s], METAL, rng.uniform(.4, .9), rot)
            mb.cyl(jx, jy, z + .3 + 1.35 * s, .55 * s, .55 * s, .15, METAL, 14, .1)
        elif k < .55:
            mb.boxes([jx, jy, z + .5], [4.2, .7, .6], METAL, .8, rot)
            mb.boxes([jx, jy, z], [.7, .7, 1.4], METAL, .8, rot)
        elif k < .7:
            mb.boxes([jx, jy, z], [2.4, 1.6, .5], TRIM, 0, rot)
            mb.boxes([jx, jy, z + .5], [2.2, 1.4, .1], GLASS, rng.random(), rot)
        elif k < .85:
            for q in range(3):
                mb.cyl(jx + q * .9 - .9, jy, z, .16, .16, rng.uniform(.8, 1.6), METAL, 8, .6)
        elif k < .93:
            mb.boxes([jx, jy, z], [3.6, 1.1, .6], WOOD, 0, rot)
            mb.boxes([jx, jy, z + .55], [3.4, .9, .55], GREEN, 0, rot)
        else:
            mb.cyl(jx, jy, z, .06, .03, rng.uniform(4, 8), METAL, 6, .4)


def tier(mb, x0, x1, y0, y1, z0, z1, fn):
    """fn(face, side) dresses each of the four walls. side: 0 front(-y) 1 right 2 back 3 left"""
    w, d, h = x1 - x0, y1 - y0, z1 - z0
    fn(Face(mb, (x0, y0, z0), (0, -1, 0), w, h), 0)
    fn(Face(mb, (x1, y0, z0), (1, 0, 0), d, h), 1)
    fn(Face(mb, (x1, y1, z0), (0, 1, 0), w, h), 2)
    fn(Face(mb, (x0, y1, z0), (-1, 0, 0), d, h), 3)


# ---------------------------------------------------------------- building types (front faces -y, centred on x, front at y=0)
def low_rise(rng, w, d, floors):
    mb = Mesh()
    fh = 3.3
    h = 5 + (floors - 1) * fh
    x0, x1 = -w / 2, w / 2

    def base(f, s):
        shops(f, rng, 5, 4.2) if s == 0 else f.rect(0, f.w, 0, f.h, 0, WALL)

    def body(f, s):
        if s == 0:
            punched(f, rng, 2.5, fh, .46, .8, 2.7, belts=(0,), ac=.2)
        elif s == 2:
            punched(f, rng, 3.4, fh, .36, ac=.2)
        else:
            punched(f, rng, 4.5, fh, .22, density=.22, ac=0)
    tier(mb, x0, x1, 0, d, 0, 5, base)
    tier(mb, x0, x1, 0, d, 5, h, body)
    f = Face(mb, (x0, 0, 0), (0, -1, 0), w, h)
    f.bar(-.1, w + .1, h - .2, h + 1.1, 0, .7, TRIM)
    f.bar(0, w, h - .7, h - .2, 0, .35, TRIM)
    k = np.arange(.3, w - .3, .8)
    f.bar(k, k + .25, h - .75, h - .2, .3, .62, TRIM)
    if rng.random() < .7:
        fire_escape(f, floors, fh, w / 2 - 1.7)
    roof(mb, rng, x0, x1, 0, d, h, 'old', .9)
    return mb, h


def mid_rise(rng, w, d, floors, style):
    mb = Mesh()
    fh = 3.5
    x0, x1 = -w / 2, w / 2
    h1 = 5.5 + round((floors - 1) * rng.uniform(.65, .85)) * fh
    h = 5.5 + (floors - 1) * fh
    bay = rng.choice([2.7, 3.1, 3.6])
    win = rng.uniform(.42, .62)

    def dress(f, s):
        if s in (1, 3) and rng.random() < .45:
            punched(f, rng, 4.2, fh, .3, density=.45, ac=.05)
        elif style == 'grid':
            grid(f, rng, bay + .4, fh)
        else:
            punched(f, rng, bay, fh, win, pil=int(rng.choice([0, 3, 4])) if s == 0 else 0, belts=(0, 2, -2) if s == 0 else (0,), ac=.12)
    tier(mb, x0, x1, 0, d, 0, 5.5, lambda f, s: shops(f, rng, 5.5) if s in (0, 1, 3) else f.rect(0, f.w, 0, f.h, 0, WALL))
    if style == 'setback' and floors > 9:
        tier(mb, x0, x1, 0, d, 5.5, h1, dress)
        roof(mb, rng, x0, x1, 0, d, h1, 'bare')
        i = 3.2
        tier(mb, x0 + i, x1 - i, i, d - i, h1, h, dress)
        roof(mb, rng, x0 + i, x1 - i, i, d - i, h, 'old')
    else:
        tier(mb, x0, x1, 0, d, 5.5, h, dress)
        for o, n, L in (((x0, 0, 0), (0, -1, 0), w), ((x1, 0, 0), (1, 0, 0), d), ((x1, d, 0), (0, 1, 0), w), ((x0, d, 0), (-1, 0, 0), d)):
            Face(mb, o, n, L, h).bar(-.5, L + .5, h - .3, h + .7, 0, .6, TRIM)
        roof(mb, rng, x0, x1, 0, d, h, 'old')
    return mb, h


def tower(rng, w, d, floors, style):
    mb = Mesh()
    x0, x1 = -w / 2, w / 2
    if style == 'deco':
        fh, z = 3.6, 6.5
        tier(mb, x0, x1, 0, d, 0, z, lambda f, s: shops(f, rng, 6.5))
        cuts = np.array([.30, .52, .74, .9, 1.0]) * floors
        i, prev = 0.0, 0
        for c in cuts:
            n = max(2, int(round(c)) - prev)
            prev += n
            z1 = z + n * fh
            a = (x0 + i, x1 - i, i, d - i)
            tier(mb, *a, z, z1, lambda f, s: punched(f, rng, 2.7, fh, .5, .8, 2.9, .35, ac=.02, pil=2, belts=(-1,)))
            roof(mb, rng, *a, z1, 'bare', 1.4)
            z = z1
            i += min(w, d) * rng.uniform(.05, .085)
        a = (x0 + i, x1 - i, i, d - i)
        cx, cy, r = 0, d / 2, min(a[1] - a[0], a[3] - a[2]) / 2
        if r > 3:
            tier(mb, *a, z, z + 7, lambda f, s: punched(f, rng, 2.7, 7, .5, .8, 6, .5, ac=0, pil=1))
            roof(mb, rng, *a, z + 7, 'bare')
            mb.cyl(cx, cy, z + 7, r * .75, r * .15, r * 1.6, METAL, 8, .35)
            mb.cyl(cx, cy, z + 7 + r * 1.6, .35, .08, 16, METAL, 8, .3)
            z += 7
        return mb, z
    fh = 3.9
    h = 7.8 + floors * fh
    tier(mb, x0 + 1.5, x1 - 1.5, 1.5, d - 1.5, 0, 7.8, lambda f, s: curtain(f, rng, 3, 7.8, .4, .3, mat=SHOP))
    mb.boxes([0, d / 2, 7.2], [w, d, .6], TRIM, 0, 0, True)
    if style == 'grid':
        tier(mb, x0, x1, 0, d, 7.8, h, lambda f, s: grid(f, rng, 3.4, fh, .6, .7))
        roof(mb, rng, x0, x1, 0, d, h, 'new', 1.6)
        return mb, h
    bay, fin, band = float(rng.choice([1.5, 1.7, 2.6])), float(rng.choice([.08, .18, .4])), int(rng.choice([0, 18, 24]))

    def dress(f, s):
        curtain(f, rng, bay, fh, rng.choice([.5, .9, 1.2]) if s == 0 else .9, fin, band)
    if style == 'step':
        hm = 7.8 + round(floors * rng.uniform(.5, .7)) * fh
        tier(mb, x0, x1, 0, d, 7.8, hm, dress)
        roof(mb, rng, x0, x1, 0, d, hm, 'bare')
        s = w * rng.uniform(.18, .3)
        a = (x0 + s, x1, d * .12, d * .88) if rng.random() < .5 else (x0, x1 - s, d * .12, d * .88)
        tier(mb, *a, hm, h, dress)
        roof(mb, rng, *a, h, 'new', 2.5)
    else:
        tier(mb, x0, x1, 0, d, 7.8, h, dress)
        roof(mb, rng, x0, x1, 0, d, h, 'new', 2.8)
    return mb, h


# ---------------------------------------------------------------- street furniture
def tree(rng):
    """slot 0 bark, slot 1 leaves"""
    mb = Mesh()
    h = rng.uniform(5.5, 8.5)
    mb.cyl(0, 0, 0, .16, .09, h * .6, 0, 7)
    for i in range(17):
        t = rng.uniform(.42, 1.0)
        reach = h * .30 * math.sin(math.pi * (.25 + .7 * (t - .42) / .58)) * rng.uniform(.3, 1.15)
        an = rng.uniform(0, 6.283)
        c = np.array([math.cos(an) * reach, math.sin(an) * reach, h * t])
        n = 230
        v = rng.normal(size=(n, 3))
        v /= np.linalg.norm(v, axis=1, keepdims=True)
        p = c + v * (h * .125 * rng.uniform(.2, 1.25, (n, 1))) * [1, 1, .75]
        a = rng.normal(size=(n, 3))
        a /= np.linalg.norm(a, axis=1, keepdims=True)
        b = np.cross(a, v)
        b /= np.linalg.norm(b, axis=1, keepdims=True) + 1e-6
        s = rng.uniform(.08, .2, (n, 1))
        mb.quads(np.stack([p - a * s - b * s, p + a * s - b * s, p + a * s + b * s, p - a * s + b * s], 1), 1, rng.random(n))
    return mb


def person(rng):
    """slot 0 coat, 1 trousers, 2 skin/hair"""
    mb = Mesh()
    s = rng.uniform(.93, 1.06)
    st = rng.uniform(.05, .28)
    for k in (-1, 1):
        mb.boxes([k * .1, k * st * .5, 0], [.15, .2, .85 * s], 1, 0)
        mb.boxes([k * .27, -k * st * .4, .78 * s], [.11, .14, .62 * s], 0, 0, 0, True)
    mb.cyl(0, 0, .75 * s, .21, .25, .68 * s, 0, 8)
    mb.cyl(0, 0, 1.43 * s, .07, .07, .08, 2, 6)
    mb.cyl(0, 0, 1.5 * s, .08, .115, .13, 2, 8)
    mb.cyl(0, 0, 1.63 * s, .115, .05, .12, 2, 8, 1)
    if rng.random() < .4:
        mb.boxes([.36, 0, .45], [.12, .32, .3], 1, 0)
    return mb


def lamp_post():
    """slot 0 metal, 1 lamp"""
    mb = Mesh()
    mb.cyl(0, 0, 0, .12, .07, 8.5, 0, 8)
    mb.boxes([1.2, 0, 8.4], [2.6, .08, .1], 0, 0, 0, True)
    mb.boxes([2.4, 0, 8.3], [.8, .3, .12], 0, 0, 0, True)
    mb.quads([[(2.05, .12, 8.28), (2.75, .12, 8.28), (2.75, -.12, 8.28), (2.05, -.12, 8.28)]], 1)
    return mb


def signal():
    """slot 0 metal, 1 red, 2 green"""
    mb = Mesh()
    mb.cyl(0, 0, 0, .12, .09, 6.2, 0, 8)
    mb.boxes([3.2, 0, 6.0], [6.4, .1, .12], 0, 0, 0, True)
    for x in (3.0, 6.0):
        mb.boxes([x, 0, 5.2], [.36, .3, 1.05], 0, .5, 0, True)
        for i in range(2):
            y = -.17 if i == 0 else .17
            mb.boxes([x, y, 5.95 if i == 0 else 5.3], [.22, .03, .22], 1 if i == 0 else 2)
    return mb
