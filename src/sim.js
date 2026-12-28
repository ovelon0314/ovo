// 게임 규칙. 화면과 상관없는 계산만 하므로 Node 에서 그대로 시험할 수 있다.
globalThis.Ovo = globalThis.Ovo || {};

{
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const approach = (v, to, d) => (v < to ? Math.min(v + d, to) : Math.max(v - d, to));
  const sign = (v, or = 1) => (v > 0 ? 1 : v < 0 ? -1 : or);

  function makeFoe(cfg, type, x) {
    const c = cfg.foes[type];
    return { type, x, home: x, y: c.y || 0, hp: c.hp, marks: 0, facing: -1, act: type === "boss" ? "sleep" : "idle", t: 0, state: "alive", did: false, burst: 0, plan: 0, rage: false };
  }

  function makeHero(cfg, x) {
    return { x, y: 0, was: x, vx: 0, facing: 1, mode: "idle", phase: null, t: 0, hp: cfg.hero.hp, safe: 0, from: x, to: x, back: x, marked: [], clicked: false, hops: 0 };
  }

  function create(cfg, stage) {
    return {
      cfg, stage, time: 0, freeze: 0, buffer: { kind: null, t: 0 }, gauge: 0, cuts: 0, hits: 0, deaths: 0, status: "play",
      hero: makeHero(cfg, stage.start),
      foes: stage.foes.map(([type, x]) => makeFoe(cfg, type, x)),
      gates: stage.gates.map((x) => ({ x, closed: true })),
      shots: [], strikes: [], pops: [], spare: { x: stage.start, gauge: 0 }, wonAt: null,
    };
  }

  // ---------- 땅 ----------

  const gapAt = (w, x) => w.stage.gaps.find(([a, b]) => x > a && x < b);

  // x 가 서 있는 땅의 양 끝 (낭떠러지와 닫힌 금줄 사이)
  function span(w, x) {
    let lo = 0, hi = w.stage.width;
    for (const [a, b] of w.stage.gaps) { if (b <= x) lo = Math.max(lo, b + 4); if (a >= x) hi = Math.min(hi, a - 4); }
    for (const g of w.gates) if (g.closed) { if (g.x <= x) lo = Math.max(lo, g.x + 7); else hi = Math.min(hi, g.x - 7); }
    return [Math.min(lo, x), Math.max(hi, x)];
  }

  // 금줄과 세계의 끝은 돌진으로도 지나갈 수 없다
  function reachTo(w, x, to) {
    for (const g of w.gates) {
      if (!g.closed) continue;
      if (g.x > x) to = Math.min(to, g.x - 7); else to = Math.max(to, g.x + 7);
    }
    return clamp(to, 0, w.stage.width);
  }

  // 돌진이 끝난 자리. 틈 한가운데면 null
  function settle(w, x, dir) {
    const gap = gapAt(w, x);
    if (!gap) return x;
    const [near, far] = dir > 0 ? [x - gap[0], gap[1] - x] : [gap[1] - x, x - gap[0]];
    if (far <= w.cfg.slash.grace) return dir > 0 ? gap[1] + 5 : gap[0] - 5;
    if (near <= 10) return dir > 0 ? gap[0] - 5 : gap[1] + 5;
    return null;
  }

  // ---------- 베기 ----------

  const canMark = (f) => f.state === "alive" && f.hp - f.marks > 0 && f.act !== "sleep" && f.act !== "wake" && f.act !== "spawn";

  function mark(w, f, events) {
    f.marks++;
    w.hero.marked.push(f);
    events.push({ type: "mark", x: f.x, y: f.y, foe: f, facing: w.hero.facing });
  }

  function sweep(w, x0, x1, events, seen) {
    const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
    for (const f of w.foes) {
      if (canMark(f) && !seen.has(f) && f.x >= lo && f.x <= hi) { seen.add(f); mark(w, f, events); }
    }
  }

  function click(w, gap, events) {
    const h = w.hero;
    h.clicked = true;
    h.marked.forEach((f, i) => w.pops.push({ foe: f, at: i * gap, charge: h.mode === "slash" }));
    if (h.marked.length) w.freeze = w.cfg.slash.freeze;
    events.push({ type: "click", x: h.x, facing: h.facing, count: h.marked.length, mode: h.mode });
    h.marked = [];
  }

  function pop(w, { foe: f, charge }, events) {
    if (f.state !== "alive") return;
    f.marks--;
    f.hp--;
    if (charge && w.gauge < w.cfg.chain.cost) { w.gauge++; events.push({ type: "gauge", full: w.gauge === w.cfg.chain.cost }); }
    if (f.hp <= 0) return kill(w, f, events);
    events.push({ type: "wound", foe: f, x: f.x, y: f.y });
    if (f.type !== "boss") { f.act = "stagger"; f.t = 0; return; }
    f.burst++;
    if (f.burst >= w.cfg.foes.boss.stunAt) { f.act = "stun"; f.t = 0; f.burst = 0; events.push({ type: "stun", x: f.x }); }
    if (!f.rage && f.hp <= w.cfg.foes.boss.hp / 2) { f.rage = true; events.push({ type: "rage" }); }
  }

  function kill(w, f, events) {
    f.state = "gone";
    f.t = 0;
    f.marks = 0;
    w.cuts++;
    events.push({ type: "break", foe: f, x: f.x, y: f.y, facing: w.hero.facing });
    if (f.type !== "boss") return;
    w.shots = [];
    w.strikes = [];
    for (const o of w.foes) if (o.state === "alive") kill(w, o, events);
    w.wonAt = w.time;
  }

  // ---------- 주인공 ----------

  const setMode = (h, mode) => { if (h.mode !== mode) { h.mode = mode; h.t = 0; h.phase = null; } };
  const go = (h, phase) => { h.phase = phase; h.t = 0; };
  const immune = (h) => h.safe > 0 || h.mode === "chain" || h.mode === "fall" || h.mode === "dead" || (h.mode === "slash" && (h.phase === "dash" || h.phase === "cut"));

  function begin(w, mode, phase, events) {
    const h = w.hero;
    w.buffer.kind = null;
    Object.assign(h, { mode, phase, t: 0, vx: 0, clicked: false, hops: 0, back: h.x, seen: new Set() });
    events.push({ type: phase, mode });
  }

  function hurt(w, fromX, events) {
    const h = w.hero;
    if (immune(h) || w.wonAt !== null) return false;
    h.hp--;
    w.hits++;
    h.safe = w.cfg.hero.safe;
    events.push({ type: "hurt", x: h.x });
    if (h.hp <= 0) die(w, events);
    else if (h.mode === "idle" || h.mode === "run") { setMode(h, "hurt"); h.vx = sign(h.x - fromX) * 120; }
    return true;
  }

  function die(w, events) {
    const h = w.hero;
    release(w, events);
    setMode(h, "dead");
    h.y = 0;
    events.push({ type: "dead" });
  }

  // 납도하지 못한 채 끝났을 때, 이미 벤 것은 바로 갈라진다
  function release(w, events) {
    if (w.hero.marked.length) click(w, 0, events);
  }

  function fall(w, events) {
    const h = w.hero;
    release(w, events);
    setMode(h, "fall");
    events.push({ type: "fall", x: h.x });
  }

  function pick(w) {
    const h = w.hero;
    let best = null, low = Infinity;
    for (const f of w.foes) {
      const dx = f.x - h.x, d = Math.abs(dx);
      if (!canMark(f) || d > w.cfg.chain.reach || w.gates.some((g) => g.closed && (g.x - h.x) * (g.x - f.x) < 0)) continue;
      const cost = d + (sign(dx, h.facing) === h.facing ? 0 : h.hops ? 30 : 90) + f.marks * 45;
      if (cost < low) { low = cost; best = f; }
    }
    return best;
  }

  function hop(w, events) {
    const h = w.hero, f = h.hops < w.cfg.chain.hops ? pick(w) : null;
    if (!f) return touchDown(w, events);
    h.hops++;
    h.facing = sign(f.x - h.x, h.facing);
    h.target = f;
    h.seen = new Set();
    h.from = h.x;
    h.to = reachTo(w, h.x, f.x + h.facing * 18);
    h.yFrom = h.y;
    h.yTo = f.y / 2;
    go(h, "hop");
    events.push({ type: "hop", from: h.from, to: h.to, y: (h.yFrom + h.yTo) / 2, facing: h.facing, n: h.hops });
  }

  function touchDown(w, events) {
    const h = w.hero, far = w.cfg.chain.landing;
    let to = reachTo(w, h.x, h.x + h.facing * 24);
    const gap = gapAt(w, to) || gapAt(w, h.x);
    if (gap) {
      const ahead = h.facing > 0 ? gap[1] + 8 : gap[0] - 8, behind = h.facing > 0 ? gap[0] - 8 : gap[1] + 8;
      if (Math.abs(ahead - h.x) <= far) to = ahead;
      else if (Math.abs(behind - h.x) <= far) to = behind;
      else return fall(w, events);
    }
    h.from = h.x;
    h.to = to;
    h.yFrom = h.y;
    go(h, "land");
    events.push({ type: "land", from: h.from, to, facing: h.facing });
  }

  function stepSlash(w, input, dt, events) {
    const h = w.hero, s = w.cfg.slash;
    h.t += dt;
    if (h.phase === "windup") {
      if (input.dir) h.facing = input.dir;                 // 웅크리는 동안은 방향을 바꿀 수 있다
      if (h.t < s.time.windup) return;
      h.from = h.back = h.x;
      h.to = reachTo(w, h.x, h.x + h.facing * s.distance);
      go(h, "dash");
      events.push({ type: "dash", x: h.x, facing: h.facing });
    } else if (h.phase === "dash") {
      const x0 = h.x;
      h.x = h.from + (h.to - h.from) * clamp(h.t / s.time.dash, 0, 1);
      sweep(w, x0, h.x, events, h.seen);
      if (h.t < s.time.dash) return;
      const x = settle(w, h.to, h.facing);
      events.push({ type: "cut", from: h.from, to: x ?? h.to, facing: h.facing });
      if (x === null) return fall(w, events);
      sweep(w, h.x, x, events, h.seen);
      h.x = x;
      go(h, "cut");
    } else if (h.phase === "cut") {
      if (h.t >= s.time.cut) go(h, "sheath");
    } else sheath(w, input, s.time.sheath, 0, events);
  }

  function stepChain(w, input, dt, events) {
    const h = w.hero, c = w.cfg.chain;
    h.t += dt;
    if (h.phase === "ready") {
      if (input.dir) h.facing = input.dir;
      if (h.t >= c.time.ready) hop(w, events);
    } else if (h.phase === "hop") {
      const x0 = h.x, k = clamp(h.t / c.time.hop, 0, 1);
      h.x = h.from + (h.to - h.from) * k;
      h.y = h.yFrom + (h.yTo - h.yFrom) * k;
      sweep(w, x0, h.x, events, h.seen);
      if (k === 1 && h.target) {
        if (!h.seen.has(h.target) && canMark(h.target)) mark(w, h.target, events);
        h.target = null;
      }
      if (h.t >= c.time.hop + c.time.pause) hop(w, events);
    } else if (h.phase === "land") {
      const k = clamp(h.t / c.time.land, 0, 1);
      h.x = h.from + (h.to - h.from) * k;
      h.y = h.yFrom * (1 - k);
      if (k === 1) go(h, "sheath");
    } else sheath(w, input, c.time.sheath, c.popGap, events);
  }

  function sheath(w, input, time, gap, events) {
    const h = w.hero;
    if (!h.clicked && h.t >= time * w.cfg.slash.clickAt) click(w, gap, events);
    if (!h.clicked) return;
    // 납도 소리가 난 뒤에는 다음 기술이나 이동으로 바로 이어진다
    if (tryAct(w, events)) return;
    if (input.dir) setMode(h, "run");
    else if (h.t >= time) setMode(h, "idle");
  }

  function tryAct(w, events) {
    const h = w.hero, kind = w.buffer.kind;
    if (!kind) return false;
    if (kind === "slash") { begin(w, "slash", "windup", events); return true; }
    w.buffer.kind = null;
    h.hops = 0;
    const why = w.gauge < w.cfg.chain.cost ? "gauge" : !pick(w) ? "target" : null;
    if (why) { events.push({ type: "deny", why }); return false; }
    w.gauge = 0;
    begin(w, "chain", "ready", events);
    return true;
  }

  function stepHero(w, input, dt, events) {
    const h = w.hero, c = w.cfg.hero;
    if (h.mode === "slash") return stepSlash(w, input, dt, events);
    if (h.mode === "chain") return stepChain(w, input, dt, events);
    if (h.mode === "fall") {
      h.t += dt;
      h.y += 420 * h.t * dt * 2;
      if (h.t < 0.6) return;
      h.hp--;
      w.hits++;
      h.x = h.back;
      h.y = 0;
      h.safe = c.safe;
      events.push({ type: "hurt", x: h.x });
      if (h.hp <= 0) die(w, events); else setMode(h, "idle");
      return;
    }
    if (h.mode === "dead") {
      h.t += dt;
      if (h.t >= 1.4) revive(w, events);
      return;
    }
    const [lo, hi] = span(w, h.x);
    if (h.mode === "hurt") {
      h.t += dt;
      h.vx = approach(h.vx, 0, 420 * dt);
      h.x = clamp(h.x + h.vx * dt, lo, hi);
      if (h.t >= 0.28) setMode(h, "idle");
      return;
    }
    if (tryAct(w, events)) return;
    if (input.dir) h.facing = input.dir;
    h.vx = approach(h.vx, input.dir * c.runSpeed, (input.dir ? c.accel : c.friction) * dt);
    h.x = clamp(h.x + h.vx * dt, lo, hi);
    setMode(h, input.dir || Math.abs(h.vx) > 30 ? "run" : "idle");
    h.t += dt;
  }

  // 마지막으로 지난 벼락나무나 금줄에서 다시 시작한다
  function revive(w, events) {
    const fresh = create(w.cfg, w.stage), at = w.spare.x;
    fresh.foes = fresh.foes.filter((f) => f.home > at || f.type === "lantern");
    fresh.gates.forEach((g, i) => { g.closed = w.gates[i] ? w.gates[i].closed : true; });
    Object.assign(w, { hero: fresh.hero, foes: fresh.foes, gates: fresh.gates, shots: [], strikes: [], pops: [], gauge: w.spare.gauge, deaths: w.deaths + 1 });
    w.hero.x = w.hero.was = w.hero.back = at;
    w.hero.safe = w.cfg.hero.safe;
    events.push({ type: "revive", x: at });
  }

  // ---------- 적 ----------

  const act = (f, name) => { f.act = name; f.t = 0; f.did = false; };

  function stepFoe(w, f, dt, events) {
    const h = w.hero, c = w.cfg.foes[f.type];
    f.t += dt;
    if (f.state === "gone") {
      if (c.respawn && f.t >= c.respawn) { Object.assign(f, makeFoe(w.cfg, f.type, f.home)); events.push({ type: "relight", x: f.x, y: f.y }); }
      return;
    }
    if (f.marks > 0) { f.t -= dt; return; }                // 베인 뒤 납도까지는 멈춰 있다
    if (f.type === "boss") return stepBoss(w, f, c, dt, events);
    if (f.act === "spawn") { if (f.t >= 0.6) act(f, "idle"); return; }
    if (!c.windup) return;
    const d = h.x - f.x, near = Math.abs(d), dir = sign(d, f.facing), calm = h.mode === "dead" || h.mode === "fall";
    if (f.act === "stagger") { if (f.t >= 0.4) act(f, "idle"); }
    else if (f.act === "idle") {
      if (calm || near > c.sight) return;
      f.facing = dir;
      act(f, c.speed ? "walk" : "windup");
    } else if (f.act === "walk") {
      f.facing = dir;
      if (calm || near > c.sight * 1.3) return act(f, "idle");
      if (near <= c.reach) return act(f, "windup");
      const [lo, hi] = span(w, f.x);
      f.x = clamp(f.x + dir * c.speed * dt, lo + 6, Math.max(lo + 6, hi - 6));
    } else if (f.act === "windup") {
      if (c.arrow && f.t < c.windup * 0.6) f.facing = dir;
      if (f.t < c.windup) return;
      act(f, "attack");
      if (c.arrow) w.shots.push({ kind: "arrow", x: f.x + f.facing * 14, vx: f.facing * c.arrow, y: -17, left: 330 });
      events.push({ type: c.arrow ? "shoot" : "swing", foe: f, x: f.x, facing: f.facing, big: f.type === "heavy" });
    } else if (f.act === "attack") {
      const ahead = d * f.facing;
      if (!c.arrow && !f.did && (f.type === "heavy" ? near <= c.hit : ahead > -8 && ahead <= c.hit)) f.did = hurt(w, f.x, events);
      if (f.t >= c.attack) act(f, "recover");
    } else if (f.t >= c.recover) act(f, "idle");
  }

  const PLAN = ["slam", "bolts", "summon", "slam", "bolts"], RAGE = ["bolts", "slam", "summon", "bolts", "slam", "slam"];

  function stepBoss(w, f, c, dt, events) {
    const h = w.hero, [lo, hi] = w.stage.arena, quick = f.rage ? 0.75 : 1, d = h.x - f.x;
    if (f.t > 1.2) f.burst = 0;
    if (f.act === "sleep") {
      if (h.x < lo + 30 || (h.mode !== "idle" && h.mode !== "run")) return;
      w.gates.push({ x: lo - 10, closed: true });           // 물러날 길이 닫힌다
      w.spare = { x: lo + 20, gauge: w.cfg.chain.cost };
      act(f, "wake");
      events.push({ type: "wake" });
    } else if (f.act === "wake") {
      if (f.t >= 0.8) act(f, "idle");
    } else if (f.act === "idle") {
      f.facing = sign(d, f.facing);
      if (Math.abs(d) > 60) f.x = clamp(f.x + f.facing * c.speed * dt, lo + 60, hi - 60);
      if (f.t < c.rest * quick || h.mode === "dead") return;
      const plan = f.rage ? RAGE : PLAN;
      let next = plan[f.plan++ % plan.length];
      if (next === "summon" && w.foes.filter((o) => o !== f && o.state === "alive").length > 1) next = "slam";
      if (next === "slam") return act(f, "raise");
      act(f, "cast");
      if (next === "bolts") {
        const n = f.rage ? 2 : 1, way = sign(d);
        for (let i = -n; i <= n; i++) w.strikes.push({ x: clamp(h.x + i * 54, lo, hi), t: -(c.bolt * quick + (i * way + n) * 0.14), hit: false });
      } else {
        const kinds = f.rage ? ["walker", "archer", "walker"] : ["walker", "straw", "walker"], side = h.x < (lo + hi) / 2 ? 1 : -1;
        kinds.forEach((k, i) => {
          const o = makeFoe(w.cfg, k, clamp(h.x + side * (62 + i * 44), lo + 12, hi - 12));
          act(o, "spawn");
          w.foes.push(o);
          events.push({ type: "spawn", x: o.x });
        });
      }
    } else if (f.act === "raise") {
      if (f.t < c.raise * quick) return;
      act(f, "slam");
      for (const s of [-1, 1]) w.shots.push({ kind: "wave", x: f.x + s * 34, vx: s * c.wave * (f.rage ? 1.2 : 1), y: 0, left: 420 });
      events.push({ type: "swing", foe: f, x: f.x + f.facing * 30, facing: f.facing, big: true });
    } else if (f.act === "slam") {
      if (!f.did && f.t < 0.15 && Math.abs(d) < 42) f.did = hurt(w, f.x, events);
      if (f.t >= c.slam) act(f, "idle");
    } else if (f.t >= (f.act === "stun" ? c.stun : c.cast * quick)) act(f, "idle");
  }

  function stepShots(w, dt, events) {
    const h = w.hero;
    w.shots = w.shots.filter((s) => {
      const x0 = s.x;
      s.x += s.vx * dt;
      s.left -= Math.abs(s.vx) * dt;
      if (s.left <= 0 || w.gates.some((g) => g.closed && (g.x - x0) * (g.x - s.x) <= 0)) return false;
      if ((x0 - h.was) * (s.x - h.x) > 0 && Math.abs(s.x - h.x) > 5) return true;
      const rushing = h.mode === "chain" || (h.mode === "slash" && (h.phase === "dash" || h.phase === "cut"));
      if (s.kind === "arrow" && rushing) { events.push({ type: "parry", x: s.x, y: s.y }); return false; }
      return !hurt(w, x0, events) || s.kind === "wave";
    });
    w.strikes = w.strikes.filter((s) => {
      const before = s.t;
      s.t += dt;
      if (before < 0 && s.t >= 0) events.push({ type: "strike", x: s.x });
      if (s.t >= 0 && !s.hit && Math.abs(h.x - s.x) < 13) s.hit = hurt(w, s.x, events);
      return s.t < 0.16;
    });
  }

  function stepStage(w, events) {
    const h = w.hero, { trees, width, arena } = w.stage, ground = h.mode === "idle" || h.mode === "run";
    let from = -Infinity;
    for (const g of w.gates) {
      if (g.closed && !(arena && g.x === arena[0] - 10) && !w.foes.some((f) => f.state === "alive" && f.type !== "lantern" && f.home > from && f.home < g.x)) {
        g.closed = false;
        w.spare = { x: g.x - 12, gauge: Math.max(w.gauge, w.spare.gauge) };
        h.hp = Math.min(w.cfg.hero.hp, h.hp + 1);
        events.push({ type: "gate", x: g.x });
      }
      from = g.x;
    }
    for (const x of trees) {
      if (!ground || Math.abs(h.x - x) > 14) continue;
      if (w.gauge < w.cfg.chain.cost) { w.gauge = w.cfg.chain.cost; events.push({ type: "gauge", full: true, tree: x }); }
      if (x > w.spare.x) w.spare = { x, gauge: w.cfg.chain.cost };
    }
    const done = arena ? w.wonAt !== null && w.time - w.wonAt > 2.2 && ground : h.x >= width - 46 && ground && w.gates.every((g) => !g.closed);
    if (done) { w.status = "clear"; events.push({ type: "clear" }); }
  }

  // input: { dir: -1 | 0 | 1, act: null | "slash" | "chain" (이번 순간에 눌렀는가) }.  일어난 일을 배열로 돌려준다.
  function step(w, input, dt) {
    const events = [], b = w.buffer;
    if (w.status !== "play") return events;
    if (input.act) Object.assign(b, { kind: input.act, t: w.cfg.buffer });
    else if (b.kind && (b.t -= dt) <= 0) b.kind = null;
    if (w.freeze > 0) { w.freeze = Math.max(0, w.freeze - dt); return events; }
    w.time += dt;
    w.hero.was = w.hero.x;
    w.hero.safe = Math.max(0, w.hero.safe - dt);
    const due = [];
    w.pops = w.pops.filter((p) => ((p.at -= dt) > 0 ? true : (due.push(p), false)));
    for (const p of due) pop(w, p, events);
    stepHero(w, input, dt, events);
    for (const f of [...w.foes]) stepFoe(w, f, dt, events);
    stepShots(w, dt, events);
    stepStage(w, events);
    return events;
  }

  // 지금 보여 줄 그림의 번호
  const pickFrame = (list, k) => list[clamp(Math.floor(k * list.length), 0, list.length - 1)];

  function frame(w) {
    const h = w.hero, sp = w.cfg.sprites;
    if (h.mode === "slash") return { name: "slash", index: pickFrame(sp.slash.phases[h.phase], h.t / w.cfg.slash.time[h.phase]) };
    if (h.mode === "chain") {
      const list = sp.chain.phases[h.phase];
      return { name: "chain", index: h.phase === "hop" ? list[(h.hops - 1) % list.length] : pickFrame(list, h.t / w.cfg.chain.time[h.phase]) };
    }
    if (h.mode === "hurt" || h.mode === "fall") return { name: "hurt", index: sp.hurt.phases.hurt[0] };
    if (h.mode === "dead") return { name: "hurt", index: sp.hurt.phases.dead[0] };
    const a = sp[h.mode];
    return { name: h.mode, index: Math.floor(h.t * a.fps) % a.frames };
  }

  function foeFrame(w, f) {
    const s = w.cfg.sprites[f.type], c = w.cfg.foes[f.type], list = s.phases[f.act] || s.phases.idle;
    if (f.act === "windup") return pickFrame(list, f.t / c.windup);
    return list[Math.floor((f.t + (f.home % 7) * 0.13) * (s.fps || 1)) % list.length];
  }

  // 별: 끝까지 간 것 하나, 한 번도 다치지 않은 것 하나, 정한 시간 안에 끝낸 것 하나
  const stars = (w) => [true, w.hits === 0, w.time <= w.stage.par];

  Ovo.sim = { create, step, frame, foeFrame, stars, gapAt };
}
