// 캐릭터, 표적, 번개 이펙트를 그린다. 게임 규칙은 건드리지 않고 sim 이 알려 준 사건만 보고 그린다.
globalThis.Ovo = globalThis.Ovo || {};

{
  const WHITE = "#ffffff", ICE = "#b6f3f5", AQUA = "#57c4cc", DEEP = "#2b8794", INK = "#0a161c";
  const { rng } = Ovo.scene;
  const lerp = (a, b, k) => a + (b - a) * k;

  function loadSprites(sprites) {
    return Promise.all(Object.entries(sprites).map(([name, s]) => new Promise((ok, fail) => {
      const img = new Image();
      img.onload = () => ok([name, { ...s, img, w: img.width / s.frames, h: img.height, ice: tint(img, ICE), ink: tint(img, INK) }]);
      img.onerror = () => fail(new Error(s.src));
      img.src = s.src;
    }))).then(Object.fromEntries);
  }

  function tint(img, color) {
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function sprite(g, s, index, x, y, facing = 1, look = "img") {
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.scale(facing, 1);
    g.drawImage(s[look], index * s.w, 0, s.w, s.h, -s.origin[0], -s.origin[1], s.w, s.h);
    g.restore();
  }

  function line(g, x0, y0, x1, y1, size, color) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), o = Math.floor(size / 2);
    g.fillStyle = color;
    for (let i = 0; i <= n; i++) g.fillRect(Math.round(lerp(x0, x1, i / n)) - o, Math.round(lerp(y0, y1, i / n)) - o, size, size);
  }

  // 꺾인 번개. 굵기와 색이 다른 선을 겹쳐 가운데가 하얗게 빛나게 한다.
  function bolt(g, r, x0, y0, x1, y1, jitter, coats, fork = 0) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1, n = Math.max(2, Math.round(len / 9)), pts = [];
    const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
    for (let i = 0; i <= n; i++) {
      const j = i % n ? (r() * 2 - 1) * jitter : 0;
      pts.push([lerp(x0, x1, i / n) + nx * j, lerp(y0, y1, i / n) + ny * j]);
    }
    for (const [size, color] of coats) for (let i = 0; i < n; i++) line(g, ...pts[i], ...pts[i + 1], size, color);
    for (let i = 1; i < n; i++) {
      if (r() < fork) {
        const s = r() < 0.5 ? -1 : 1, l = 8 + r() * 16;
        bolt(g, r, ...pts[i], pts[i][0] + nx * s * l + ((x1 - x0) / len) * l, pts[i][1] + ny * s * l + ((y1 - y0) / len) * l, 3, [[1, AQUA]]);
      }
    }
  }

  function create(g, sprites, calm) {
    let scene = null, cam = null, fxTime = 0, shake = 0;
    let ghosts = [], trails = [], bolts = [], bits = [], tops = [], gusts = [];

    const straw = (x, y, n, dir) => {
      for (let i = 0; i < n; i++) {
        bits.push({ x: x + (Math.random() - 0.5) * 9, y: y + (Math.random() - 0.5) * 14, vx: dir * 40 + (Math.random() - 0.5) * 150,
          vy: -40 - Math.random() * 120, g: 330, t: 0, life: 0.5 + Math.random() * 0.5, c: ["#c9ab62", "#ecd596", "#8d7340"][i % 3], len: 1 + (i % 3) });
      }
    };
    const sparks = (x, y, n, speed) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
        bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0, t: 0, life: 0.16 + Math.random() * 0.2, c: i % 2 ? WHITE : ICE, len: 2 });
      }
    };

    // sim 이 한 번 진행될 때마다 부른다
    function react(w, events) {
      const h = w.hero;
      if (h.mode === "slash" && h.phase === "dash") ghosts.push({ ...Ovo.sim.frame(w), x: h.x, facing: h.facing, t: 0 });
      for (const e of events) {
        if (e.type === "dash") straw(e.x - e.facing * 6, 0, 5, -e.facing);
        if (e.type === "cut") {
          trails.push({ x0: e.from, x1: e.to, t: 0, seed: (Math.random() * 1e6) | 0 });
          gusts.push({ lo: Math.min(e.from, e.to), hi: Math.max(e.from, e.to), dir: e.facing, t: 0 });
        }
        if (e.type === "mark") sparks(e.x, -16, 5, 120);
        if (e.type === "click") {
          sparks(e.x + e.facing * 6, -13, e.targets.length ? 7 : 4, 70);
          for (const x of e.targets) {
            bolts.push({ x, t: 0, seed: (Math.random() * 1e6) | 0 });
            tops.push({ home: x, x, y: 0, vx: e.facing * (24 + Math.random() * 18), vy: -70 - Math.random() * 30, down: false });
            straw(x, -16, 16, e.facing);
            sparks(x, -16, 10, 190);
          }
          if (e.targets.length) shake = 0.28;
        }
        if (e.type === "respawn") tops = tops.filter((p) => p.home !== e.x);
      }
    }

    function advance(dt, frozen) {
      fxTime += dt;
      shake = Math.max(0, shake - dt);
      const age = (list, life) => list.filter((p) => (p.t += dt) < (p.life || life));
      ghosts = age(ghosts, 0.3);
      trails = age(trails, 0.42);
      bolts = age(bolts, 0.34);
      gusts = age(gusts, 1.6);
      if (frozen) return;
      bits = age(bits);
      for (const p of bits) {
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y = Math.min(0, p.y + p.vy * dt);
        if (p.g && p.y === 0) p.vx *= 0.8;
      }
      for (const p of tops) {
        if (p.down) continue;
        p.vy += 430 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y >= 13) { p.down = true; p.y = 0; straw(p.x, -2, 5, 0); }   // 윗부분은 땅에 닿으면 옆으로 눕는다
      }
    }

    function draw(w, heroX, dt) {
      const { W, H, ground } = scene, h = w.hero, width = w.cfg.world.width;
      advance(dt, w.freeze > 0);
      const goal = heroX + h.facing * W * 0.1 - W / 2;
      const fast = h.mode === "slash" && h.phase !== "windup";
      cam = cam === null ? goal : cam + (goal - cam) * (1 - Math.exp(-dt * (fast ? 11 : 5)));
      cam = W > width + 80 ? (width - W) / 2 : Math.max(-40, Math.min(width + 40 - W, cam));
      const k = calm ? 0 : (shake / 0.28) ** 2 * 4;
      const cx = Math.round(cam + (Math.random() - 0.5) * 2 * k), cy = Math.round((Math.random() - 0.5) * 2 * k);

      // 갈라지는 순간: 배경이 하얗게 날아가고 그림자만 남는다
      const impact = !calm && w.freeze > w.cfg.slash.freeze * 0.45;
      const look = impact ? "ink" : "img";
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingEnabled = false;
      if (impact) {
        g.fillStyle = "#dff6ee";
        g.fillRect(0, 0, W, H);
        g.fillStyle = INK;
        g.fillRect(0, ground, W, H);
      } else {
        Ovo.scene.drawBack(g, scene, cx, fxTime);
        Ovo.scene.drawSoil(g, scene, cx);
        Ovo.scene.drawBackGrass(g, scene, cx, fxTime, gusts);
      }

      g.setTransform(1, 0, 0, 1, -cx, ground + cy);
      const seed = Math.floor(fxTime * 24);
      if (!impact) {
        g.fillStyle = "#102a34";
        g.fillRect(Math.round(heroX) - 9, 1, 18, 2);
        for (const t of w.targets) g.fillRect(Math.round(t.x) - 9, 1, 18, 1);
      }
      for (const p of tops) if (!p.down) sprite(g, sprites.target, 2, p.x, p.y, 1, look); else sprite(g, sprites.target, 3, p.x, 3, 1, look);
      for (const t of w.targets) {
        const drop = t.state === "whole" && w.time > 1 && t.t < 0.22 ? -34 * (1 - t.t / 0.22) ** 2 : 0;
        sprite(g, sprites.target, t.state === "broken" ? 1 : 0, t.x, drop, 1, look);
        if (t.state === "marked") line(g, t.x - 11, -8, t.x + 11, -24, 1, seed % 2 ? WHITE : ICE);
      }

      for (const p of trails) trail(p);
      for (const p of ghosts) {
        if ((heroX - p.x) * p.facing < 8) continue;          // 화면의 캐릭터는 계산보다 살짝 늦으므로 앞선 잔상은 건너뛴다
        g.globalAlpha = 0.6 * (1 - p.t / 0.3);
        sprite(g, sprites[p.name], p.index, p.x, 0, p.facing, "ice");
      }
      g.globalAlpha = 1;
      const f = Ovo.sim.frame(w);
      sprite(g, sprites[f.name], f.index, heroX, 0, h.facing, look);
      if (h.mode === "slash" && h.phase === "windup") charge(h, heroX, seed, w.cfg.slash.time.windup);

      for (const p of bolts) {
        const a = p.t / 0.34, r = rng(p.seed + Math.floor(p.t * 20));
        const coats = a < 0.3 ? [[5, AQUA], [3, ICE], [1, WHITE]] : a < 0.65 ? [[3, AQUA], [1, WHITE]] : [[1, AQUA]];
        bolt(g, r, p.x + (r() - 0.5) * 50, -ground - 8, p.x, -14, 9, coats, 0.22);
      }
      for (const p of bits) {
        const l = p.len * (1 - (p.t / p.life) * 0.5), v = Math.hypot(p.vx, p.vy) || 1;
        line(g, p.x, p.y, p.x - (p.vx / v) * l, p.y - (p.vy / v) * l, 1, p.c);
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (!impact) Ovo.scene.drawFrontGrass(g, scene, cx, fxTime, gusts);
    }

    // 지나간 자리에 남는 빛줄기
    function trail(p) {
      const a = p.t / 0.42, y = -13, len = p.x1 - p.x0, n = Math.abs(Math.round(len)), dir = Math.sign(len) || 1;
      const thick = 4.5 * (1 - a) ** 2;
      for (let i = 0; i < n; i++) {
        const k = i / n, half = thick * Math.sin(Math.PI * Math.min(1, k * 1.04)) ** 0.7 * (0.35 + 0.65 * k);
        if (half < 0.4) continue;
        const x = Math.round(p.x0 + dir * i);
        g.fillStyle = a < 0.5 ? ICE : AQUA;
        g.fillRect(x, Math.round(y - half), 1, Math.max(1, Math.round(half * 2)));
        if (half > 1.4) { g.fillStyle = WHITE; g.fillRect(x, Math.round(y - half * 0.45), 1, Math.max(1, Math.round(half * 0.9))); }
      }
      const r = rng(p.seed + Math.floor(p.t * 22)), coats = a < 0.35 ? [[3, AQUA], [1, WHITE]] : a < 0.7 ? [[1, ICE]] : [[1, DEEP]];
      for (let i = 0; i < 2; i++) bolt(g, r, p.x0, y + (r() - 0.5) * 8, p.x1, y + (r() - 0.5) * 8, 5 + a * 9, coats, 0.12 * (1 - a));
    }

    // 웅크린 동안 몸을 감싸는 전기
    function charge(h, x, seed, windup) {
      const r = rng(seed * 31 + 7), k = h.t / windup;
      for (let i = 0; i < 2 + k * 4; i++) {
        const a = r() * Math.PI * 2, d = 20 - k * 7 + r() * 6, px = x + Math.cos(a) * d, py = -12 + Math.sin(a) * d * 0.7;
        bolt(g, r, px, Math.min(-1, py), px + (r() - 0.5) * 16, Math.min(-1, py + (r() - 0.5) * 16), 3, [[1, r() > 0.5 ? WHITE : AQUA]]);
      }
    }

    return {
      react, draw,
      resize(W, H) { scene = Ovo.scene.build(W, H); cam = null; },
    };
  }

  Ovo.render = { loadSprites, create };
}
