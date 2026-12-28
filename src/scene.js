// 배경. 막마다 색과 층이 다르다. 화면 크기나 막이 바뀔 때 한 번 그려 두고 층마다 다른 속도로 민다.
globalThis.Ovo = globalThis.Ovo || {};

{
  // sky: 위에서 지평선까지 / ridge: 먼 산과 가운데 산의 [몸, 안개, 빛] / near: 가까운 숲 / soil: 땅의 [모서리, 빛, 몸, 깊은 곳]
  // grass: 뒤 풀의 [줄기, 이삭]과 앞 풀의 [줄기, 이삭] / pit: 틈 아래 [위, 아래]
  const THEMES = {
    field: {
      sky: ["#0e2029", "#133039", "#1c424b", "#2a5a5f", "#417674", "#639589", "#92b89d"],
      moon: { colors: ["#f1ebd2", "#d5d2b8", "#fffbe8"], size: 1, at: [0.66, 0.36] }, cloud: ["#234c54", "#3f7472"], stars: 1,
      ridge: [["#4a817e", "#92b89d", "#5f958c"], ["#2c5c62", "#6f9f92", "#3d7274"]], near: "#183a45", tree: 46,
      soil: ["#7fa58f", "#36646a", "#1b3f49", "#102a34"], grass: [["#3f7472", "#c9c6a4"], ["#0c222b", "#2c5c62"]], thick: 1, pit: ["#2a5a5f", "#0e2029"],
    },
    pines: {
      sky: ["#0b1a22", "#0f242c", "#163239", "#1f4447", "#2d5a57", "#45766b", "#6a9582"],
      moon: { colors: ["#dfe6cf", "#bcc9b4", "#f3f7e6"], size: 0.62, at: [0.3, 0.3] }, cloud: ["#17343b", "#28504f"], stars: 0.5,
      ridge: [["#38675f", "#6a9582", "#467b70"], ["#234b4b", "#56836f", "#2f5c58"]], near: "#12303a", tree: 12, trunks: ["#0f2830", "#1b3f45"],
      soil: ["#5f8a6e", "#2b5450", "#15343a", "#0c222a"], grass: [["#2f5c55", "#7fa07a"], ["#091b22", "#1f4447"]], thick: 0.75, pit: ["#1f4447", "#0b1a22"],
    },
    totems: {
      sky: ["#1d1216", "#331a1c", "#542624", "#7f382d", "#ab553a", "#cf7c4c", "#eab072"],
      moon: { colors: ["#f2b27a", "#d98a5a", "#ffd3a0"], size: 1.35, at: [0.42, 0.44] }, cloud: ["#3e1f20", "#7a3a2f"], stars: 0.2,
      ridge: [["#8f4a38", "#d08a5a", "#ab5d42"], ["#5e2e2a", "#a8603f", "#7a3c31"]], near: "#33191c", tree: 90, posts: "#2a1418",
      soil: ["#d08a5a", "#7a3f33", "#432226", "#28151a"], grass: [["#7f4334", "#e0b37c"], ["#1e1014", "#5e2e2a"]], thick: 0.6, pit: ["#7f382d", "#1d1216"],
    },
    clouds: {
      sky: ["#0d1a30", "#142845", "#1f3c5e", "#30567b", "#4a7698", "#719bb3", "#a5c3cd"],
      moon: { colors: ["#f4f0de", "#d6d8cf", "#ffffff"], size: 1.7, at: [0.62, 0.4] }, cloud: ["#30567b", "#719bb3"], stars: 1.6,
      ridge: [["#5b86a3", "#bcd3d6", "#7ba3b8"], ["#3f6a8b", "#a5c3cd", "#5684a0"]], sea: ["#a5c3cd", "#dbe8e4", "#86aabd"],
      soil: ["#cfe0dc", "#6b8fa4", "#34536c", "#1f3850"], grass: [["#5684a0", "#e4ede4"], ["#1a3049", "#4a7698"]], thick: 0.3, pit: ["#86aabd", "#30567b"],
    },
    storm: {
      sky: ["#0a0d12", "#10161d", "#19222b", "#25323b", "#36474d", "#4f625f", "#728274"],
      moon: null, cloud: ["#1b252d", "#3a4a4f"], heavy: true, stars: 0,
      ridge: [["#33454a", "#5f7268", "#435659"], ["#202d34", "#46585a", "#2d3c42"]], near: "#121a20", tree: 120,
      soil: ["#8b9a86", "#3f5153", "#1f2b31", "#11191e"], grass: [["#3f5153", "#a9b09a"], ["#0b1014", "#2d3c42"]], thick: 0.5, pit: ["#25323b", "#0a0d12"], rain: "#5f7f86",
    },
    dawn: {
      sky: ["#35566f", "#557488", "#8a9396", "#c49e8c", "#e6b78f", "#f4d3a6", "#fbe9c8"],
      moon: { colors: ["#fff4d6", "#ffe3ab", "#ffffff"], size: 1.1, at: [0.6, 0.82] }, cloud: ["#b99a92", "#f2cfa8"], stars: 0,
      ridge: [["#8d9a92", "#f0cfa4", "#c7b39a"], ["#5c7a78", "#d8b994", "#8a9a88"]], near: "#33585b", tree: 46,
      soil: ["#f0dca8", "#8a9a72", "#3f6460", "#28474a"], grass: [["#7f9470", "#f6e6bd"], ["#1f3c40", "#5c7a78"]], thick: 1, pit: ["#c49e8c", "#35566f"], rain: "#dfeae2",
    },
  };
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

  function pines(h, line, body, spread) {
    const top = (x) => Math.round(h - 16 - line(x)), r = rng(41);
    return layer(TILE, h, (g) => {
      g.fillStyle = body;
      for (let x = 0; x < TILE; x++) g.fillRect(x, top(x), 1, h);
      for (let x = 4; x < TILE - 8; x += 5 + Math.floor(r() * r() * spread)) {
        const t = 13 + Math.floor(r() * 18), y0 = top(x) + 2;
        for (let i = 0; i < t; i++) {
          const w = Math.floor(((i % 6) + 1.5) * 0.45 + i * 0.2);
          g.fillRect(x - w, y0 - t + i, w * 2 + 1, 1);
        }
      }
    });
  }

  // 화면 위로 뻗은 굵은 소나무 줄기
  function trunks(h, [body, lit]) {
    const r = rng(23);
    return layer(TILE, h, (g) => {
      for (let x = 14; x < TILE - 30; x += 26 + r() * 58) {
        const w = 5 + Math.floor(r() * 8), bow = (r() - 0.5) * 22, x0 = Math.floor(x);
        for (let y = 0; y < h; y++) {
          const k = y / h, dx = Math.round(bow * Math.sin(k * 3)), ww = w + Math.round(k * k * 4);
          g.fillStyle = body;
          g.fillRect(x0 + dx, y, ww, 1);
          g.fillStyle = lit;
          if ((y * 7 + x0) % 11 > 3) g.fillRect(x0 + dx + ww - 2, y, 1, 1);
          if ((y * 5 + x0) % 23 === 0) g.fillRect(x0 + dx + 2, y, 2, 1);
        }
        for (let i = 0; i < 5; i++) {                      // 옆으로 펼친 솔잎 뭉치
          const y = Math.floor(h * (0.04 + r() * 0.42)), side = r() < 0.5 ? -1 : 1, cx = x0 + w / 2 + side * (12 + r() * 14), len = 12 + r() * 14;
          g.fillStyle = body;
          g.fillRect(Math.min(x0 + w / 2, cx), y + 3, Math.abs(cx - x0 - w / 2), 2);
          for (let j = 0; j < 5; j++) g.fillRect(Math.round(cx - len + j * 3), y + j, Math.round((len - j * 3) * 2), 1);
          g.fillStyle = lit;
          g.fillRect(Math.round(cx - len + 4), y, Math.round(len), 1);
        }
      }
    });
  }

  // 길가에 늘어선 장승 그림자
  function posts(h, body) {
    const r = rng(8);
    return layer(TILE, h, (g) => {
      g.fillStyle = body;
      for (let x = 30; x < TILE - 40; x += 60 + r() * 120) {
        const t = 34 + Math.floor(r() * 26), x0 = Math.floor(x), y0 = h - t;
        g.fillRect(x0, y0, 10, t);
        g.fillRect(x0 - 5, y0 - 3, 20, 4);
        g.fillRect(x0 + 1, y0 - 8, 8, 5);
        g.clearRect(x0 + 2, y0 + 5, 2, 2);
        g.clearRect(x0 + 6, y0 + 5, 2, 2);
        g.clearRect(x0 + 2, y0 + 12, 6, 1);
      }
    });
  }

  // 발아래 깔린 구름바다
  function sea(h, colors, seed) {
    const [body, top, low] = colors.map(rgb), line = ridge(seed, [[4, 3], [9, 3.4], [19, 2.4], [31, 1.4]]);
    return pixels(TILE, h, (x, y) => {
      const d = y - (12 - line(x));
      return d < 0 ? null : d < 2 ? top : (d - 4) / (h * 0.8) > bayer(x, y) ? low : body;
    });
  }

  function moon(R, colors) {
    const pit = [[-0.35, -0.2, 0.24], [0.28, 0.12, 0.3], [-0.1, 0.5, 0.17], [0.15, -0.52, 0.13], [-0.62, 0.25, 0.1]];
    const [a, b, c] = colors.map(rgb);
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

  function build(W, H, stage, themeName = stage.theme) {
    const t = THEMES[themeName], tall = H > W, ground = Math.round(H * (tall ? 0.6 : 0.77));
    const sky = t.sky.map(rgb), span = Math.min(ground, 260), mh = Math.min(120, ground), deep = H - ground;
    const far = ridge(3, [[1, 9], [3, 15], [7, 8], [17, 3], [37, 1.2]]), mid = ridge(7, [[2, 11], [5, 7], [11, 3], [23, 1.5]]), near = ridge(12, [[2, 5], [5, 4], [9, 2]]);
    const R = t.moon ? Math.round((tall ? 34 : 27) * t.moon.size) : 0;
    const r = rng(99), stars = [];
    for (let i = 0; i < ((W * ground) / 900) * t.stars; i++) stars.push([Math.floor(r() * W), Math.floor(r() * r() * ground * 0.75), r()]);
    const rows = t.heavy ? 9 : 4, clouds = [];
    for (let i = 0; i < rows; i++) {
      clouds.push({
        img: cloud(120 + ((i * 53) % 110) + (t.heavy ? 90 : 0), 5 + i * 3, ...t.cloud), x: ((i * 0.31 + 0.2) % 1) * (W + 320),
        y: Math.round(t.heavy ? -4 + i * ground * 0.055 : ground * (0.12 + ((i * 0.37 + 0.1) % 0.42))), v: 1.4 + ((i * 7) % 5) * (t.heavy ? 1.6 : 0.4),
      });
    }
    const layers = [[mountains(mh, 44, far, ...t.ridge[0]), 0.08, mh], [mountains(mh, 24, mid, ...t.ridge[1]), 0.2, mh]];
    if (t.sea) for (const [i, sp] of [[0, 0.24], [1, 0.38]]) layers.push([sea(34 - i * 8, t.sea, 5 + i * 9), sp, 34 - i * 8]);
    if (t.near) layers.push([pines(mh, near, t.near, t.tree), 0.42, mh]);
    if (t.posts) layers.push([posts(80, t.posts), 0.6, 80]);
    if (t.trunks) layers.push([trunks(ground, t.trunks), 0.62, ground]);
    return {
      W, H, ground, stars, R, clouds, layers, theme: t, stage,
      moonAt: t.moon && [Math.round(W * t.moon.at[0]), Math.round(ground * (t.moon.at[1] + (tall ? 0.2 : 0)))],
      sky: pixels(W, ground, (x, y) => {
        const k = Math.max(0, 1 - (ground - y) / span) ** 1.25 * (sky.length - 1), i = Math.floor(k);
        return sky[Math.min(sky.length - 1, i + (k - i > bayer(x, y) ? 1 : 0))];
      }),
      moon: t.moon && moon(R, t.moon.colors),
      soil: soil(deep, t.soil),
      pit: pixels(TILE, deep, (x, y) => (y / deep > bayer(x, y) ? rgb(t.pit[1]) : rgb(t.pit[0]))),
      pitSea: t.sea && sea(Math.max(8, deep - 8), t.sea, 31),
      grass: grass(deep, stage, t.thick),
    };
  }

  function soil(h, colors) {
    const r = rng(5), g1 = Array.from({ length: TILE }, () => r());
    const [edge, lit, body, deep] = colors.map(rgb);
    return pixels(TILE, h, (x, y) => {
      if (y === 0) return g1[x] > 0.3 ? edge : lit;
      if (y < 4) return bayer(x, y) > y * 0.24 - 0.1 ? lit : body;
      if (y < 7 && g1[(x * 7 + y * 131) % TILE] > 0.95) return lit;
      return Math.min(0.96, (y - 6) / 22) > bayer(x, y) ? deep : body;
    });
  }

  // 풀. back 은 캐릭터 뒤, front 는 앞에 심는다. 틈에는 나지 않는다.
  function grass(depth, stage, thick) {
    const r = rng(77), end = stage.width + 350, back = [], front = [];
    const free = (x, m) => !stage.gaps.some(([a, b]) => x > a - m && x < b + m);
    for (let x = -350; x < end; x += (2 + r() * 5) / thick) {
      const lush = Math.sin(x * 0.021) + Math.sin(x * 0.057 + 2);
      if (lush > -0.35 && free(x, 1)) back.push({ x, y: 0, h: 9 + r() * 12 * thick + lush * 4, p: r() * 6, plume: r() > 0.45 });
    }
    for (let x = -350; x < end; x += (5 + r() * 24) / thick) {
      for (let i = 0, n = 2 + r() * 5; i < n; i++) {
        const b = { x: x + i * 2.5, y: Math.min(depth, 24) + r() * 8, h: 17 + r() * 13, p: r() * 6, plume: r() > 0.6 };
        if (free(b.x, 3)) front.push(b);
      }
    }
    return { back, front };
  }

  const wrap = (v, n) => ((v % n) + n) % n;

  function drawBack(g, s, cam, time, flash) {
    g.drawImage(s.sky, 0, 0);
    for (const [x, y, v] of s.stars) {
      if (v < 0.25 && Math.sin(time * 1.3 + v * 90) < -0.4) continue;
      g.fillStyle = v > 0.8 ? "#d9ead9" : s.theme.sky[4];
      g.fillRect(x, y, 1, 1);
    }
    if (s.moon) g.drawImage(s.moon, s.moonAt[0] - s.R, s.moonAt[1] - s.R);
    if (flash > 0) { g.fillStyle = `rgba(190,225,220,${flash * 0.5})`; g.fillRect(0, 0, s.W, s.ground); }
    for (const c of s.clouds) g.drawImage(c.img, Math.round(wrap(c.x + time * c.v - cam * 0.03, s.W + 320)) - 310, c.y);
    for (const [img, speed, h] of s.layers) tile(g, img, cam * speed, s.ground - h, s.W);
  }

  function tile(g, img, offset, y, W, from = 0) {
    for (let x = -wrap(Math.round(offset), TILE); x < W; x += TILE) if (x + TILE > from) g.drawImage(img, x, y);
  }

  function drawSoil(g, s, cam) {
    const deep = s.H - s.ground, [edge, lit, body] = s.theme.soil;
    tile(g, s.soil, cam, s.ground, s.W);
    for (const [a, b] of s.stage.gaps) {
      const x = a - cam, w = b - a;
      if (x > s.W || x + w < 0) continue;
      g.save();
      g.beginPath();
      g.rect(x, s.ground, w, deep);
      g.clip();
      tile(g, s.pit, cam * 0.5, s.ground, s.W);
      if (s.pitSea) tile(g, s.pitSea, cam * 0.7, s.ground + 8, s.W);
      for (let y = 0; y < deep; y++) {                     // 울퉁불퉁한 벼랑 단면
        const n = 3 + ((y * 7) % 5) * 0.6 + Math.max(0, 9 - y) * 0.12;
        g.fillStyle = y < 2 ? edge : body;
        g.fillRect(x, s.ground + y, Math.round(n), 1);
        g.fillRect(x + w - Math.round(n), s.ground + y, Math.round(n), 1);
        g.fillStyle = lit;
        if (y > 1 && y % 3) g.fillRect(x + Math.round(n) - 1, s.ground + y, 1, 1);
      }
      g.restore();
    }
  }

  function drawRain(g, s, time) {
    if (!s.theme.rain) return;
    g.fillStyle = s.theme.rain;
    for (let i = 0; i < s.W * 0.35; i++) {
      const v = 260 + (i % 5) * 40, y = wrap(i * 97.3 + time * v, s.H + 20) - 10, x = wrap(i * 53.7 - y * 0.28, s.W);
      for (let k = 0; k < 4 + (i % 3); k++) g.fillRect(Math.round(x - k * 0.28), Math.round(y + k), 1, 1);
    }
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

  const colors = (s, i) => s.theme.grass[i];
  Ovo.scene = {
    build, rng, drawBack, drawSoil, drawRain,
    drawBackGrass: (g, s, cam, time, gusts) => drawGrass(g, s, s.grass.back, cam, time, gusts, ...colors(s, 0)),
    drawFrontGrass: (g, s, cam, time, gusts) => drawGrass(g, s, s.grass.front, cam, time, gusts, ...colors(s, 1)),
  };
}
