// 캐릭터, 적, 번개 이펙트를 그린다. 게임 규칙은 건드리지 않고 sim 이 알려 준 사건만 보고 그린다.
globalThis.Ovo = globalThis.Ovo || {};

{
  const WHITE = "#ffffff", ICE = "#b6f3f5", AQUA = "#57c4cc", DEEP = "#2b8794", INK = "#0a161c", RED = "#e5492d", BONE = "#f1ebd2";
  const { rng } = Ovo.scene;
  const lerp = (a, b, k) => a + (b - a) * k, rand = (n) => (Math.random() - 0.5) * n, seedOf = () => (Math.random() * 1e6) | 0;

  function sheet(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"));
    return c;
  }

  const tint = (img, color) => sheet(img.width, img.height, (g) => {
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, img.width, img.height);
  });

  function loadSprites(sprites) {
    return Promise.all(Object.entries(sprites).map(([name, s]) => new Promise((ok, fail) => {
      const img = new Image();
      img.onload = () => ok([name, { ...s, img, w: img.width / s.frames, h: img.height, ice: tint(img, ICE), ink: tint(img, INK), halves: new Map() }]);
      img.onerror = () => fail(new Error(s.src));
      img.src = s.src;
    }))).then(Object.fromEntries);
  }

  // 그림 한 칸을 비스듬히 잘라 윗부분과 밑동으로 나눈다. 적 그림을 바꿔도 잘린 그림을 따로 그릴 필요가 없다.
  function halves(s, index) {
    if (!s.halves.has(index)) {
      const cut = (x) => Math.round(s.origin[1] * 0.56 - (x - s.origin[0]) * 0.55);
      const part = (top) => sheet(s.w, s.h, (g) => {
        for (let x = 0; x < s.w; x++) {
          const y = Math.max(0, Math.min(s.h, cut(x))), [y0, n] = top ? [0, y] : [y, s.h - y];
          if (n > 0) g.drawImage(s.img, index * s.w + x, y0, 1, n, x, y0, 1, n);
        }
      });
      s.halves.set(index, [part(true), part(false)]);
    }
    return s.halves.get(index);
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

  // 양 끝이 뾰족한 칼자국
  function sliver(g, x, y, deg, len, thick, color) {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    g.fillStyle = color;
    for (let i = -len; i <= len; i++) {
      const half = thick * (1 - Math.abs(i) / len);
      for (let j = -half; j <= half; j++) g.fillRect(Math.round(x + c * i - s * j), Math.round(y + s * i + c * j), 1, 1);
    }
  }

  function create(g, sprites, calm) {
    let now = null, scene = null, cam = null, fxTime = 0, shake = 0, power = 0, dim = 0, flash = 0, nextFlash = 3;
    let ghosts, trails, bolts, bits, parts, gusts, rings, slits;
    const clear = () => { ghosts = []; trails = []; bolts = []; bits = []; parts = []; gusts = []; rings = []; slits = []; };
    clear();

    const straw = (x, y, n, dir, colors = ["#c9ab62", "#ecd596", "#8d7340"]) => {
      for (let i = 0; i < n; i++) {
        bits.push({ x: x + rand(9), y: y + rand(14), vx: dir * 40 + rand(150), vy: -40 - Math.random() * 120, g: 330, t: 0,
          life: 0.5 + Math.random() * 0.5, c: colors[i % colors.length], len: 1 + (i % 3) });
      }
    };
    const sparks = (x, y, n, speed, color = ICE) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
        bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0, t: 0, life: 0.16 + Math.random() * 0.2, c: i % 2 ? WHITE : color, len: 2 });
      }
    };
    const quake = (t, p) => { shake = Math.max(shake, t); power = Math.max(shake > 0 ? power : 0, p); };
    const body = (f) => (f.type === "boss" ? -46 : f.type === "heavy" ? -28 : f.type === "lantern" ? 0 : -18);
    const WOODY = ["#a8a08c", "#cdc6b0", "#736c5c"], PAPER = ["#c23a2a", "#3b7599", "#ffd66e"];

    // sim 이 한 번 진행될 때마다 부른다
    function react(w, events) {
      const h = w.hero;
      if ((h.mode === "slash" && h.phase === "dash") || (h.mode === "chain" && h.phase === "hop")) ghosts.push({ ...Ovo.sim.frame(w), x: h.x, y: h.y, facing: h.facing, t: 0 });
      for (const e of events) {
        if (e.type === "dash") straw(e.x - e.facing * 6, 0, 5, -e.facing);
        if (e.type === "cut" || e.type === "hop") {
          const y = e.type === "hop" ? -14 + e.y + rand(8) : -13;
          trails.push({ x0: e.from, x1: e.to, y, t: 0, seed: seedOf(), life: e.type === "hop" ? 0.3 : 0.42 });
          gusts.push({ lo: Math.min(e.from, e.to), hi: Math.max(e.from, e.to), dir: e.facing, t: 0 });
        }
        if (e.type === "mark") {
          sparks(e.x, e.y + body(e.foe), 5, 120);
          slits.push({ foe: e.foe, dy: body(e.foe) + rand(12), deg: h.mode === "chain" ? Math.random() * 180 : -36, t: 0 });
        }
        if (e.type === "click") {
          sparks(e.x + e.facing * 6, -13, e.count ? 7 : 4, 70);
          if (e.count) quake(0.28, 3 + Math.min(3, e.count * 0.5));
        }
        if (e.type === "wound" || e.type === "break") {
          const i = slits.findIndex((s) => s.foe === e.foe);
          if (i >= 0) slits.splice(i, 1);
        }
        if (e.type === "wound") {
          sparks(e.x, body(e.foe), 9, 170);
          straw(e.x, body(e.foe), 7, 0, e.foe.type === "heavy" ? WOODY : undefined);
          bolts.push({ x: e.x + rand(16), y: body(e.foe), t: 0.1, seed: seedOf() });
          quake(0.12, 2);
        }
        if (e.type === "break") shatter(w, e);
        if (e.type === "parry") { sparks(e.x, e.y, 9, 150); straw(e.x, e.y, 3, 0); }
        if (e.type === "hurt") { quake(0.25, 5); sparks(e.x, -16, 8, 120, RED); }
        if (e.type === "swing" && e.big) { quake(0.24, 5); straw(e.x + e.facing * 24, 0, 14, 0); gusts.push({ lo: e.x - 60, hi: e.x + 60, dir: e.facing, t: 0 }); }
        if (e.type === "strike") { bolts.push({ x: e.x, y: -1, t: 0, seed: seedOf(), big: true }); straw(e.x, 0, 7, 0); quake(0.16, 3); }
        if (e.type === "spawn") { straw(e.x, -4, 10, 0); bolts.push({ x: e.x, y: -4, t: 0.12, seed: seedOf() }); }
        if (e.type === "relight") sparks(e.x, e.y, 6, 60, "#ffd66e");
        if (e.type === "gate") { straw(e.x, -20, 18, 0, ["#d8c48a", "#f3e6b8", BONE]); }
        if (e.type === "gauge" && e.full) rings.push({ x: h.x, y: -16, t: 0 });
        if (e.type === "gauge" && e.tree) bolts.push({ x: e.tree, y: -36, t: 0, seed: seedOf(), to: h });
        if (e.type === "stun") { rings.push({ x: e.x, y: -60, t: 0 }); quake(0.35, 6); }
        if (e.type === "revive") { clear(); cam = null; }
      }
    }

    function shatter(w, e) {
      const f = e.foe, s = sprites[f.type], y = e.y + body(f), idx = Ovo.sim.foeFrame(w, f);
      const [top, base] = halves(s, idx), dir = e.facing, boss = f.type === "boss";
      bolts.push({ x: f.x, y, t: 0, seed: seedOf(), big: boss });
      sparks(f.x, y, boss ? 40 : 10, boss ? 320 : 190);
      straw(f.x, y, boss ? 70 : 12, dir, f.type === "heavy" ? WOODY : f.type === "lantern" ? PAPER : undefined);
      parts.push({ img: top, s, x: f.x, y: e.y, vx: dir * (24 + Math.random() * 20), vy: -70 - Math.random() * 40, facing: f.facing, t: 0, top: true, floor: s.origin[1] * 0.3 });
      parts.push({ img: base, s, x: f.x, y: e.y, vx: 0, vy: 0, facing: f.facing, t: 0, floor: 0 });
      quake(boss ? 0.9 : 0.14, boss ? 8 : 2.5);
      if (boss) for (let i = 0; i < 7; i++) bolts.push({ x: f.x + rand(120), y: -2, t: -i * 0.12, seed: seedOf(), big: true });
    }

    function advance(w, dt, frozen) {
      fxTime += dt;
      shake = Math.max(0, shake - dt);
      flash = Math.max(0, flash - dt * 3);
      if (scene.theme.heavy && !calm && (nextFlash -= dt) < 0) { flash = 1; nextFlash = 2.5 + Math.random() * 5; }
      dim += ((w.hero.mode === "chain" && w.hero.phase !== "sheath" ? 1 : 0) - dim) * (1 - Math.exp(-dt * 16));
      const age = (list, life) => list.filter((p) => (p.t += dt) < (p.life || life));
      ghosts = age(ghosts, 0.3);
      trails = age(trails);
      bolts = age(bolts, 0.34);
      gusts = age(gusts, 1.6);
      rings = age(rings, 0.45);
      slits = slits.filter((s) => (s.t += dt) < 4 && s.foe.state === "alive");
      if (frozen) return;
      bits = age(bits);
      for (const p of bits) {
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.g && p.y >= 0 && !Ovo.sim.gapAt(w, p.x)) { p.y = 0; p.vy = 0; p.vx *= 0.8; }
      }
      parts = parts.filter((p) => {
        p.t += dt;
        const hole = Ovo.sim.gapAt(w, p.x);
        if (!p.down) {
          p.vy += 430 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y >= p.floor && !hole) { p.down = true; p.y = 0; if (p.top) straw(p.x, -2, 5, 0); }
        }
        if (p.t < 1.5 && p.y < 200) return true;
        if (!hole) straw(p.x, -5, 8, 0);
        return false;
      });
    }

    function piece(p) {
      const { s } = p;
      g.save();
      g.translate(Math.round(p.x), Math.round(p.y));
      g.scale(p.facing, 1);
      if (p.top && p.down) {                                 // 윗부분은 땅에 닿으면 옆으로 눕는다
        g.translate(0, -Math.round(s.origin[0] * 0.36));
        g.rotate(Math.PI / 2);
        g.drawImage(p.img, -s.origin[0], -Math.round(s.origin[1] * 0.36));
      } else g.drawImage(p.img, -s.origin[0], -s.origin[1]);
      g.restore();
    }

    function drawFoe(w, f, look, tick) {
      if (f.state !== "alive") return;
      const s = sprites[f.type], c = w.cfg.foes[f.type];
      let { x, y } = f, l = look, facing = f.type === "lantern" || f.type === "boss" ? 1 : f.facing;
      if (f.type === "boss") facing = f.act === "slam" || f.act === "raise" ? f.facing : 1;
      if (f.type === "lantern") y += Math.round(Math.sin(fxTime * 1.8 + f.home) * 1.6);
      if (f.marks) x += tick % 2 ? 1 : -1;
      if (f.act === "spawn") y = -90 * Math.max(0, 1 - f.t / 0.35) ** 2;
      if (f.act === "wake") x += rand(3);
      if (f.act === "windup" && f.t > c.windup * 0.72 && tick % 2 && look === "img") l = "ice";
      if (f.act === "raise" && f.t > 0.35 && tick % 2 && look === "img") l = "ice";
      if (f.type === "archer" && f.act === "windup" && look === "img") {          // 겨눈 방향
        const k = f.t / c.windup;
        g.fillStyle = RED;
        for (let i = 16; i < 40 + k * 220; i += k > 0.72 ? 3 : 7) g.fillRect(Math.round(x + f.facing * i), -17, 2, 1);
      }
      sprite(g, s, Ovo.sim.foeFrame(w, f), x, y, facing, l);
      if (f.act === "windup" && f.t < 0.4 && look === "img") {                     // 공격을 알리는 느낌표
        const top = Math.round((f.type === "heavy" ? -60 : -38) - Math.min(4, f.t * 40)), px = Math.round(x);
        g.fillStyle = INK;
        g.fillRect(px - 2, top - 9, 5, 11);
        g.fillStyle = RED;
        g.fillRect(px - 1, top - 8, 3, 6);
        g.fillRect(px - 1, top - 1, 3, 2);
      }
    }

    function drawGate(gate, look) {
      const s = sprites.props, x = gate.x;
      sprite(g, s, 0, x - 3, 0, 1, look);
      sprite(g, s, 0, x + 5, 2, 1, look);
      if (!gate.closed || look !== "img") return;
      const sway = Math.sin(fxTime * 2 + x) * 1.2;
      for (const y of [-34, -20]) {
        for (let i = -20; i <= 22; i++) {
          const dip = 3 - (i / 21) ** 2 * 3;
          g.fillStyle = (i + y) % 3 ? "#d8c48a" : "#a08a55";
          g.fillRect(x + i, Math.round(y + dip), 1, 2);
        }
        for (const i of [-15, -5, 6, 16]) {                  // 흰 종이
          const k = Math.round(sway + i * 0.02);
          g.fillStyle = BONE;
          g.fillRect(x + i, y + 4, 3, 3);
          g.fillRect(x + i + k, y + 7, 3, 3);
        }
      }
    }

    function draw(w, heroX, dt, extra) {
      const { W, H, ground } = scene, h = w.hero, width = w.stage.width, sheathed = h.mode === "slash" || h.mode === "chain";
      advance(w, dt, w.freeze > 0);
      const star = w.foes.find((f) => f.type === "boss" && f.state === "alive" && f.act === "wake");   // 깨어나는 보스는 카메라가 비춘다
      const goal = (star ? star.x : heroX + h.facing * W * 0.1) - W / 2;
      const fast = sheathed && h.phase !== "windup" && h.phase !== "ready";
      cam = cam === null ? goal : cam + (goal - cam) * (1 - Math.exp(-dt * (fast ? 11 : 5)));
      cam = W > width + 80 ? (width - W) / 2 : Math.max(-40, Math.min(width + 40 - W, cam));
      const k = calm || !shake ? 0 : Math.min(1, shake / 0.25) ** 2 * power;
      const cx = Math.round(cam + rand(2 * k)), cy = Math.round(rand(2 * k));

      // 갈라지는 순간: 배경이 하얗게 날아가고 그림자만 남는다
      const impact = !calm && w.freeze > w.cfg.slash.freeze * 0.45, look = impact ? "ink" : "img";
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingEnabled = false;
      if (impact) {
        g.fillStyle = "#dff6ee";
        g.fillRect(0, 0, W, H);
        g.fillStyle = INK;
        g.fillRect(0, ground, W, H);
        g.fillStyle = "#dff6ee";
        for (const [a, b] of w.stage.gaps) g.fillRect(a - cx, ground, b - a, H);
      } else {
        Ovo.scene.drawBack(g, scene, cx, fxTime, flash);
        Ovo.scene.drawSoil(g, scene, cx);
        Ovo.scene.drawBackGrass(g, scene, cx, fxTime, gusts);
        if (dim > 0.02) { g.fillStyle = `rgba(6,16,22,${dim * 0.62})`; g.fillRect(0, 0, W, H); }
      }

      g.setTransform(1, 0, 0, 1, -cx, ground + cy);
      const tick = Math.floor(fxTime * 24), seen = (x, m = 90) => x > cx - m && x < cx + W + m;
      for (const x of w.stage.trees) {
        if (!seen(x)) continue;
        sprite(g, sprites.props, 1, x, 0, 1, look);
        if (!impact && tick % 5 < 2) { const r = rng(tick * 7 + x); bolt(g, r, x + r() * 10 - 5, -36 + r() * 20, x + r() * 16 - 8, -30 + r() * 26, 3, [[1, r() > 0.5 ? WHITE : AQUA]]); }
      }
      for (const gate of w.gates) if (seen(gate.x)) drawGate(gate, look);
      if (!w.stage.arena && seen(width - 46)) {              // 스테이지의 끝을 알리는 등불
        sprite(g, sprites.props, 0, width - 30, 0, 1, look);
        sprite(g, sprites.lantern, tick % 12 < 6 ? 0 : 1, width - 38, -36, 1, look);
      }
      if (!impact) {
        g.fillStyle = scene.theme.soil[3];
        if (h.mode !== "fall" && !Ovo.sim.gapAt(w, heroX)) g.fillRect(Math.round(heroX) - 9, 1, 18, 2);
        for (const f of w.foes) if (f.state === "alive" && f.type !== "lantern" && seen(f.x)) { const n = f.type === "boss" ? 26 : f.type === "heavy" ? 13 : 8; g.fillRect(Math.round(f.x) - n, 1, n * 2, 2); }
      }
      if (look === "img") for (const p of parts) piece(p);
      for (const s of w.strikes) if (s.t < 0) {              // 벼락이 떨어질 자리
        const near = 1 + s.t / 0.95, n = Math.round(13 - near * 3);
        g.fillStyle = tick % 2 || near < 0.6 ? AQUA : WHITE;
        g.fillRect(Math.round(s.x) - n, 1, n * 2, 1);
        for (let y = -ground; y < 0; y += near > 0.6 ? 5 : 11) g.fillRect(Math.round(s.x), y, 1, 3);
      }
      for (const f of w.foes) if (seen(f.x)) drawFoe(w, f, look, tick);
      for (const s of slits) sliver(g, s.foe.x, s.foe.y + s.dy, s.deg, 17, s.t < 0.08 ? 2.4 : 0.9, tick % 2 ? WHITE : ICE);
      for (const s of w.shots) {
        const dir = Math.sign(s.vx);
        if (s.kind === "arrow") {
          line(g, s.x - dir * 12, s.y, s.x, s.y, 1, "#ecd596");
          line(g, s.x, s.y, s.x + dir * 3, s.y, 1, WHITE);
          g.fillStyle = RED;
          g.fillRect(Math.round(s.x - dir * 13), s.y - 1, 2, 3);
        } else {
          for (let i = 0; i < 9; i++) {
            const t = 13 - Math.abs(i - 2) * 2 + ((tick + i) % 3);
            g.fillStyle = i < 2 ? WHITE : i < 5 ? ICE : AQUA;
            g.fillRect(Math.round(s.x - dir * i * 2), -t, 2, Math.max(1, t));
          }
        }
      }

      for (const p of trails) trail(p);
      for (const p of ghosts) {
        if ((heroX - p.x) * p.facing < 8 && h.phase === "dash") continue;   // 화면의 캐릭터는 계산보다 살짝 늦으므로 앞선 잔상은 건너뛴다
        g.globalAlpha = 0.6 * (1 - p.t / 0.3);
        sprite(g, sprites[p.name], p.index, p.x, p.y, p.facing, "ice");
      }
      g.globalAlpha = 1;
      const fr = Ovo.sim.frame(w), blink = h.safe > 0 && h.mode !== "dead" && !sheathed && tick % 3 === 0;
      for (const a of extra || []) sprite(g, sprites[a.name], Math.floor(fxTime * (sprites[a.name].fps || 1)) % sprites[a.name].frames, a.x, 0, a.facing);
      if (!blink) sprite(g, sprites[fr.name], fr.index, heroX, h.y, h.facing, h.mode === "hurt" && h.t < 0.07 ? "ice" : look);
      if (h.phase === "windup" || h.phase === "ready") charge(h, heroX, tick, h.phase === "ready" ? w.cfg.chain.time.ready : w.cfg.slash.time.windup, h.phase === "ready");
      else if (w.gauge >= w.cfg.chain.cost && !impact && tick % 6 < 2) {     // 번개가 가득 차면 몸에 전기가 튄다
        const r = rng(tick), x = heroX + r() * 20 - 10, y = -28 + r() * 24;
        bolt(g, r, x, y, x + r() * 10 - 5, y + r() * 10 - 5, 2, [[1, r() > 0.5 ? WHITE : AQUA]]);
      }

      for (const p of bolts) {
        if (p.t < 0) continue;
        const a = p.t / 0.34, r = rng(p.seed + Math.floor(p.t * 20));
        const coats = a < 0.3 ? [[p.big ? 8 : 5, AQUA], [p.big ? 5 : 3, ICE], [p.big ? 3 : 1, WHITE]] : a < 0.65 ? [[3, AQUA], [1, WHITE]] : [[1, AQUA]];
        if (p.to) bolt(g, r, p.x, p.y, p.to.x, -18, 6, coats, 0.2);
        else bolt(g, r, p.x + (r() - 0.5) * (p.big ? 20 : 50), -ground - 8, p.x, p.y, 9, coats, 0.22);
      }
      for (const p of rings) {
        const q = p.t / 0.45, R = 6 + q * 26, n = 26;
        g.fillStyle = q < 0.5 ? WHITE : AQUA;
        for (let i = 0; i < n; i++) if (i % 3 || q < 0.4) g.fillRect(Math.round(p.x + Math.cos((i / n) * 6.283) * R), Math.round(p.y + Math.sin((i / n) * 6.283) * R), q < 0.4 ? 2 : 1, q < 0.4 ? 2 : 1);
      }
      for (const p of bits) {
        const l = p.len * (1 - (p.t / p.life) * 0.5), v = Math.hypot(p.vx, p.vy) || 1;
        line(g, p.x, p.y, p.x - (p.vx / v) * l, p.y - (p.vy / v) * l, 1, p.c);
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (!impact) {
        Ovo.scene.drawFrontGrass(g, scene, cx, fxTime, gusts);
        if (!calm) Ovo.scene.drawRain(g, scene, fxTime);
      }
    }

    // 지나간 자리에 남는 빛줄기
    function trail(p) {
      const a = p.t / p.life, len = p.x1 - p.x0, n = Math.abs(Math.round(len)), dir = Math.sign(len) || 1, thick = 4.5 * (1 - a) ** 2;
      for (let i = 0; i < n; i++) {
        const k = i / n, half = thick * Math.sin(Math.PI * Math.min(1, k * 1.04)) ** 0.7 * (0.35 + 0.65 * k);
        if (half < 0.4) continue;
        const x = Math.round(p.x0 + dir * i);
        g.fillStyle = a < 0.5 ? ICE : AQUA;
        g.fillRect(x, Math.round(p.y - half), 1, Math.max(1, Math.round(half * 2)));
        if (half > 1.4) { g.fillStyle = WHITE; g.fillRect(x, Math.round(p.y - half * 0.45), 1, Math.max(1, Math.round(half * 0.9))); }
      }
      const r = rng(p.seed + Math.floor(p.t * 22)), coats = a < 0.35 ? [[3, AQUA], [1, WHITE]] : a < 0.7 ? [[1, ICE]] : [[1, DEEP]];
      for (let i = 0; i < 2; i++) bolt(g, r, p.x0, p.y + (r() - 0.5) * 8, p.x1, p.y + (r() - 0.5) * 8, 5 + a * 9, coats, 0.12 * (1 - a));
    }

    // 웅크린 동안 몸을 감싸는 전기
    function charge(h, x, tick, time, big) {
      const r = rng(tick * 31 + 7), k = h.t / time;
      for (let i = 0; i < (big ? 5 : 2) + k * (big ? 8 : 4); i++) {
        const a = r() * Math.PI * 2, d = (big ? 32 : 20) - k * (big ? 16 : 7) + r() * 6, px = x + Math.cos(a) * d, py = -12 + Math.sin(a) * d * 0.7;
        bolt(g, r, px, Math.min(-1, py), px + (r() - 0.5) * 16, Math.min(-1, py + (r() - 0.5) * 16), 3, [[big && r() > 0.6 ? 2 : 1, r() > 0.5 ? WHITE : AQUA]]);
      }
    }

    return {
      react, draw,
      setup(W, H, stage, theme) { now = [stage, theme]; clear(); this.resize(W, H); },
      resize(W, H) { scene = Ovo.scene.build(W, H, ...now); cam = null; },
    };
  }

  Ovo.render = { loadSprites, create };
}
