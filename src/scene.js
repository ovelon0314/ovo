// 배경: 폭풍이 갠 달밤의 억새밭. 화면 크기가 바뀔 때마다 한 번 그려 두고 층마다 다른 속도로 민다.
globalThis.Ovo = globalThis.Ovo || {};

{
  const SKY = ["#0e2029", "#133039", "#1c424b", "#2a5a5f", "#417674", "#639589", "#92b89d"];
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
  const TILE = 640;
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];

  function rng(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function layer(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, w);
    c.height = Math.max(1, h);
    draw(c.getContext("2d"), w, h);
    return c;
  }

  // 점을 하나씩 정하는 그림. color(x, y) 가 null 이면 비워 둔다.
  function pixels(w, h, color) {
    return layer(w, h, (g) => {
      const im = g.createImageData(Math.max(1, w), Math.max(1, h));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const c = color(x, y);
        if (c) im.data.set([...c, 255], (y * w + x) * 4);
      }
      g.putImageData(im, 0, 0);
    });
  }

  // 좌우가 이어지는 능선 높이
  function ridge(seed, waves) {
    const r = rng(seed), p = waves.map(() => r() * Math.PI * 2);
    return (x) => waves.reduce((s, [n, a], i) => s + a * Math.sin((x / TILE) * Math.PI * 2 * n + p[i]), 0);
  }

  function mountains(h, base, line, body, mist, lit) {
    const cols = [rgb(body), rgb(mist), rgb(lit)];
    const top = Array.from({ length: TILE }, (_, x) => Math.round(h - base - line(x)));
    return pixels(TILE, h, (x, y) => {
      if (y < top[x]) return null;
      const depth = y - top[x], fog = (y - h * 0.45) / (h * 0.55);
      if (fog > bayer(x, y)) return cols[1];
      const slope = top[(x + TILE - 3) % TILE] - top[(x + 3) % TILE];
      return depth < 9 && slope < -1 && bayer(x, y) > depth / 9 ? cols[2] : cols[0];
    });
  }

  function pines(h, line, body) {
    const top = (x) => Math.round(h - 16 - line(x)), r = rng(41);
    return layer(TILE, h, (g) => {
      g.fillStyle = body;
      for (let x = 0; x < TILE; x++) g.fillRect(x, top(x), 1, h);
      for (let x = 4; x < TILE - 8; x += 5 + Math.floor(r() * r() * 46)) {
        const t = 13 + Math.floor(r() * 18), y0 = top(x) + 2;
        for (let i = 0; i < t; i++) {
          const w = Math.floor(((i % 6) + 1.5) * 0.45 + i * 0.2);
          g.fillRect(x - w, y0 - t + i, w * 2 + 1, 1);
        }
      }
    });
  }

  function moon(R) {
    const pit = [[-0.35, -0.2, 0.24], [0.28, 0.12, 0.3], [-0.1, 0.5, 0.17], [0.15, -0.52, 0.13], [-0.62, 0.25, 0.1]];
    const [a, b, c] = ["#f1ebd2", "#d5d2b8", "#fffbe8"].map(rgb);
    return pixels(R * 2, R * 2, (x, y) => {
      const u = (x + 0.5) / R - 1, v = (y + 0.5) / R - 1, d = Math.hypot(u, v);
      if (d > 1) return null;
      if (pit.some(([px, py, pr]) => Math.hypot(u - px, v - py) < pr)) return b;
      return d > 0.86 && u - v < 0 ? b : d < 0.6 && u - v > 0.2 && bayer(x, y) > 0.6 ? c : a;
    });
  }

  function cloud(w, seed, body, lit) {
    const r = rng(seed), h = 16, blobs = [];
    for (let i = 0; i < 9; i++) blobs.push([w * (0.1 + 0.8 * r()), h - 3 - r() * 3, w * (0.08 + 0.12 * r()), 3 + r() * 6]);
    const inside = (x, y) => y < h - 1 && blobs.some(([bx, by, rx, ry]) => ((x - bx) / rx) ** 2 + ((y - by) / ry) ** 2 < 1);
    const [a, b] = [rgb(body), rgb(lit)];
    return pixels(w, h, (x, y) => (inside(x, y) ? (inside(x, y - 1) ? a : b) : null));
  }

  function build(W, H) {
    const tall = H > W, ground = Math.round(H * (tall ? 0.6 : 0.77));
    const sky = SKY.map(rgb), span = Math.min(ground, 260);
    const R = tall ? 34 : 27;
    const mid = ridge(7, [[2, 11], [5, 7], [11, 3], [23, 1.5]]);
    const far = ridge(3, [[1, 9], [3, 15], [7, 8], [17, 3], [37, 1.2]]);
    const near = ridge(12, [[2, 5], [5, 4], [9, 2]]);
    const mh = Math.min(120, ground);
    const r = rng(99), stars = [];
    for (let i = 0; i < (W * ground) / 900; i++) stars.push([Math.floor(r() * W), Math.floor(r() * r() * ground * 0.75), r()]);
    return {
      W, H, ground, stars, R,
      moonAt: [Math.round(W * (tall ? 0.6 : 0.66)), Math.round(tall ? ground * 0.42 : ground * 0.36)],
      sky: pixels(W, ground, (x, y) => {
        const k = Math.max(0, 1 - (ground - y) / span) ** 1.25 * (sky.length - 1), i = Math.floor(k);
        return sky[Math.min(sky.length - 1, i + (k - i > bayer(x, y) ? 1 : 0))];
      }),
      moon: moon(R),
      clouds: [[150, 5, 0.2, -14, 2.2], [210, 8, 0.72, 9, 1.4], [120, 13, 0.5, -34, 3], [170, 21, 0.05, 24, 1.8]].map(([w, s, x, y, v]) => ({
        img: cloud(w, s, "#234c54", "#3f7472"), x: x * (W + 220), y, v,
      })),
      ridges: [
        [mountains(mh, 44, far, "#4a817e", "#92b89d", "#5f958c"), 0.08, mh],
        [mountains(mh, 24, mid, "#2c5c62", "#6f9f92", "#3d7274"), 0.2, mh],
        [pines(mh, near, "#183a45"), 0.42, mh],
      ],
      soil: soil(H - ground),
      grass: grass(H - ground),
    };
  }

  function soil(h) {
    const r = rng(5), g1 = Array.from({ length: TILE }, () => r());
    const [edge, lit, body, deep] = ["#7fa58f", "#36646a", "#1b3f49", "#102a34"].map(rgb);
    return pixels(TILE, h, (x, y) => {
      if (y === 0) return g1[x] > 0.3 ? edge : lit;
      if (y < 4) return bayer(x, y) > y * 0.24 - 0.1 ? lit : body;
      if (y < 7 && g1[(x * 7 + y * 131) % TILE] > 0.95) return lit;
      return Math.min(0.96, (y - 6) / 22) > bayer(x, y) ? deep : body;
    });
  }

  // 억새. back 은 캐릭터 뒤, front 는 앞에 심는다.
  function grass(depth) {
    const r = rng(77), width = Ovo.config.world.width + 700, back = [], front = [];
    for (let x = -350; x < width; x += 2 + r() * 5) {
      const thick = Math.sin(x * 0.021) + Math.sin(x * 0.057 + 2);
      if (thick > -0.35) back.push({ x, y: 0, h: 9 + r() * 12 + thick * 4, p: r() * 6, plume: r() > 0.45 });
    }
    for (let x = -350; x < width; x += 5 + r() * 24) {
      for (let i = 0, n = 2 + r() * 5; i < n; i++) {
        front.push({ x: x + i * 2.5, y: Math.min(depth, 24) + r() * 8, h: 17 + r() * 13, p: r() * 6, plume: r() > 0.6 });
      }
    }
    return { back, front };
  }

  function drawBack(g, s, cam, time) {
    g.drawImage(s.sky, 0, 0);
    for (const [x, y, v] of s.stars) {
      if (v < 0.25 && Math.sin(time * 1.3 + v * 90) < -0.4) continue;
      g.fillStyle = v > 0.8 ? "#d9ead9" : "#4d8583";
      g.fillRect(x, y, 1, 1);
    }
    const [mx, my] = s.moonAt;
    g.drawImage(s.moon, mx - s.R, my - s.R);
    for (const c of s.clouds) {
      const loop = s.W + 220, x = (((c.x + time * c.v - cam * 0.03) % loop) + loop) % loop;
      g.drawImage(c.img, Math.round(x) - 210, my + c.y);
    }
    for (const [img, speed, h] of s.ridges) tile(g, img, cam * speed, s.ground - h, s.W);
  }

  function tile(g, img, offset, y, W) {
    for (let x = -(((Math.round(offset) % TILE) + TILE) % TILE); x < W; x += TILE) g.drawImage(img, x, y);
  }

  function drawGrass(g, s, blades, cam, time, gusts, stalk, plume) {
    for (const b of blades) {
      const sx = b.x - cam;
      if (sx < -24 || sx > s.W + 24) continue;
      let bend = 2.2 + Math.sin(time * 1.7 + b.x * 0.03) * 1.6 + Math.sin(time * 3.1 + b.p) * 0.7;
      for (const w of gusts) {
        const near = Math.max(0, 1 - Math.max(0, w.lo - b.x, b.x - w.hi) / 26);
        if (near) bend += near * w.dir * 13 * Math.exp(-w.t * 3.2) * Math.cos(w.t * 9);
      }
      bend = Math.max(-b.h, Math.min(b.h, bend));
      const y0 = s.ground + b.y, n = Math.round(b.h);
      for (let i = 0; i < n; i++) {
        const k = i / n, tip = b.plume && i > n - 7;
        g.fillStyle = tip ? plume : stalk;
        g.fillRect(Math.round(sx + bend * k * k), Math.round(y0 - i * (1 - Math.abs(bend) / b.h * 0.25)), tip && i < n - 2 ? 2 : 1, 1);
      }
    }
  }

  Ovo.scene = {
    build, rng, drawBack,
    drawSoil: (g, s, cam) => tile(g, s.soil, cam, s.ground, s.W),
    drawBackGrass: (g, s, cam, time, gusts) => drawGrass(g, s, s.grass.back, cam, time, gusts, "#3f7472", "#c9c6a4"),
    drawFrontGrass: (g, s, cam, time, gusts) => drawGrass(g, s, s.grass.front, cam, time, gusts, "#0c222b", "#2c5c62"),
  };
}
