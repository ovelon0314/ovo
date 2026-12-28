// 게임 규칙. 화면과 상관없는 계산만 하므로 Node 에서 그대로 시험할 수 있다.
globalThis.Ovo = globalThis.Ovo || {};

{
  const PHASES = ["windup", "dash", "cut", "sheath"];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const approach = (v, to, d) => (v < to ? Math.min(v + d, to) : Math.max(v - d, to));

  function create(cfg) {
    return {
      cfg, time: 0, freeze: 0, buffer: 0, cuts: 0,
      hero: { x: cfg.world.start, vx: 0, facing: 1, mode: "idle", t: 0, phase: null, from: 0, to: 0, marked: [], clicked: false },
      targets: cfg.world.targets.map((x) => ({ x, state: "whole", t: 0 })),
    };
  }

  const setMode = (h, mode) => { if (h.mode !== mode) { h.mode = mode; h.t = 0; } };

  function startSlash(w, events) {
    const h = w.hero;
    w.buffer = 0;
    Object.assign(h, { mode: "slash", phase: "windup", t: 0, vx: 0, marked: [], clicked: false });
    events.push({ type: "windup" });
  }

  function nextPhase(w, events) {
    const h = w.hero, next = PHASES[PHASES.indexOf(h.phase) + 1];
    h.t = 0;
    if (!next) {
      h.phase = null;
      h.mode = "idle";
      return;
    }
    h.phase = next;
    if (next === "dash") {
      h.from = h.x;
      h.to = clamp(h.x + h.facing * w.cfg.slash.distance, 0, w.cfg.world.width);
      events.push({ type: "dash", x: h.x, facing: h.facing });
    } else if (next === "cut") {
      h.x = h.to;
      events.push({ type: "cut", from: h.from, to: h.to, facing: h.facing });
    }
  }

  function stepSlash(w, input, dt, events) {
    const h = w.hero, s = w.cfg.slash;
    if (h.phase === "windup" && input.dir) h.facing = input.dir;      // 웅크리는 동안은 방향을 바꿀 수 있다
    h.t += dt;
    if (h.phase === "dash") {
      const x0 = h.x;
      h.x = h.from + (h.to - h.from) * clamp(h.t / s.time.dash, 0, 1);
      const lo = Math.min(x0, h.x), hi = Math.max(x0, h.x);
      for (const g of w.targets) {
        if (g.state === "whole" && g.x >= lo && g.x <= hi) {
          g.state = "marked";
          h.marked.push(g);
          events.push({ type: "mark", x: g.x, facing: h.facing });
        }
      }
    }
    if (h.phase === "sheath" && !h.clicked && h.t >= s.time.sheath * s.clickAt) {
      h.clicked = true;
      for (const g of h.marked) { g.state = "broken"; g.t = 0; }
      w.cuts += h.marked.length;
      if (h.marked.length) w.freeze = s.freeze;
      events.push({ type: "click", x: h.x, facing: h.facing, targets: h.marked.map((g) => g.x) });
    }
    // 납도 소리가 난 뒤에는 다음 베기나 이동으로 바로 이어진다
    if (h.clicked && w.buffer > 0) return startSlash(w, events);
    if (h.clicked && input.dir) { h.phase = null; return setMode(h, "run"); }
    if (h.t >= s.time[h.phase] - 1e-9) nextPhase(w, events);
  }

  // input: { dir: -1 | 0 | 1, slash: 이번 순간에 눌렀는가 }.  일어난 일을 배열로 돌려준다.
  function step(w, input, dt) {
    const events = [], h = w.hero, c = w.cfg;
    w.buffer = input.slash ? c.slash.buffer : Math.max(0, w.buffer - dt);
    if (w.freeze > 0) { w.freeze = Math.max(0, w.freeze - dt); return events; }
    w.time += dt;

    for (const g of w.targets) {
      g.t += dt;
      if (g.state === "broken" && g.t >= c.world.respawn) {
        g.state = "whole";
        g.t = 0;
        events.push({ type: "respawn", x: g.x });
      }
    }

    if (h.mode !== "slash" && w.buffer > 0) startSlash(w, events);
    if (h.mode === "slash") { stepSlash(w, input, dt, events); return events; }

    if (input.dir) h.facing = input.dir;
    h.vx = approach(h.vx, input.dir * c.hero.runSpeed, (input.dir ? c.hero.accel : c.hero.friction) * dt);
    h.x = clamp(h.x + h.vx * dt, 0, c.world.width);
    setMode(h, input.dir || Math.abs(h.vx) > 30 ? "run" : "idle");
    h.t += dt;
    return events;
  }

  // 지금 보여 줄 그림: { name, index }
  function frame(w) {
    const h = w.hero, sp = w.cfg.sprites;
    if (h.mode === "slash") {
      const list = sp.slash.phases[h.phase], k = h.t / w.cfg.slash.time[h.phase];
      return { name: "slash", index: list[clamp(Math.floor(k * list.length), 0, list.length - 1)] };
    }
    const a = sp[h.mode];
    return { name: h.mode, index: Math.floor(h.t * a.fps) % a.frames };
  }

  Ovo.sim = { create, step, frame };
}
