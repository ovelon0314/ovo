// 입력을 받고, 1초에 60번 게임을 진행하고, 화면 사이를 오간다.
{
  const { config, sim, render, ui, stages } = Ovo;
  const $ = (id) => document.getElementById(id);
  const canvas = $("game"), DT = 1 / 60;

  // ---------- 저장 ----------

  const KEY = "lightning-swordsman";
  const save = { open: 1, seen: false, best: {} };
  try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* 저장이 막힌 브라우저에서도 게임은 된다 */ }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* 위와 같다 */ } };

  // ---------- 입력 ----------

  const LEFT = ["ArrowLeft", "KeyA"], RIGHT = ["ArrowRight", "KeyD"], SLASH = ["KeyX", "KeyJ", "Space"], CHAIN = ["KeyC", "KeyK"];
  const held = [];               // 누르고 있는 방향. 마지막에 누른 쪽이 이긴다
  let act = null, mode = "menu";
  const press = (d) => { release(d); held.push(d); };
  const release = (d) => { const i = held.indexOf(d); if (i >= 0) held.splice(i, 1); };
  const letGo = () => { held.length = 0; act = null; delete $("pad").dataset.dir; };

  addEventListener("keydown", (e) => {
    const c = e.code;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (ui.talking()) {
      if (c === "Escape") ui.advance(true);
      else if ([...SLASH, ...CHAIN, "Enter", "ArrowRight"].includes(c)) { if (!e.repeat) ui.advance(); } else return;
      return e.preventDefault();
    }
    if (mode !== "play") {
      if (c === "ArrowDown" || c === "ArrowUp") { ui.moveFocus(c === "ArrowDown" ? 1 : -1); e.preventDefault(); }
      else if (c === "KeyX" && !e.repeat) document.activeElement?.click?.();
      else if (c === "Escape" && mode === "pause") resume();
      return;
    }
    if (c === "Escape" || c === "KeyP") { pause(); return e.preventDefault(); }
    if (![...LEFT, ...RIGHT, ...SLASH, ...CHAIN].includes(c)) return;
    e.preventDefault();
    if (LEFT.includes(c)) { if (!e.repeat) press(-1); } else if (RIGHT.includes(c)) { if (!e.repeat) press(1); } else if (!e.repeat) act = SLASH.includes(c) ? "slash" : "chain";
  });
  addEventListener("keyup", (e) => {
    if (LEFT.includes(e.code)) release(-1);
    if (RIGHT.includes(e.code)) release(1);
  });
  addEventListener("blur", letGo);

  // 터치: 왼쪽 패드는 손가락이 있는 쪽으로 달린다
  const pad = $("pad");
  const aim = (e) => {
    const b = pad.getBoundingClientRect(), d = e.clientX < b.left + b.width / 2 ? -1 : 1;
    held.length = 0;
    press(d);
    pad.dataset.dir = d;
  };
  pad.addEventListener("pointerdown", (e) => { e.preventDefault(); pad.setPointerCapture(e.pointerId); aim(e); });
  pad.addEventListener("pointermove", (e) => { if (pad.hasPointerCapture(e.pointerId)) aim(e); });
  for (const t of ["pointerup", "pointercancel"]) pad.addEventListener(t, () => { held.length = 0; delete pad.dataset.dir; });
  const tap = (el, what) => el.addEventListener("pointerdown", (e) => { e.preventDefault(); window.focus(); if (mode === "play" && !ui.talking()) act = what; });
  tap($("slash"), "slash");
  tap($("chain"), "chain");
  tap(canvas, "slash");
  $("talk").addEventListener("click", () => ui.advance());
  $("skip").addEventListener("click", (e) => { e.stopPropagation(); ui.advance(true); });
  $("rest").addEventListener("click", () => { if (mode === "play" && !ui.talking()) pause(); });
  addEventListener("contextmenu", (e) => { if (e.target.closest("#touch, #game")) e.preventDefault(); });

  // ---------- 화면 사이 ----------

  let view, world, index = 0, actors = [];

  function show(stage, theme) {
    letGo();
    actors = [];
    world = sim.create(config, stage);
    view.setup(canvas.width, canvas.height, stage, theme);
    Ovo.world = world;           // 브라우저 콘솔에서 상태를 들여다볼 때 쓴다
  }

  // 적이 없는 들판. 제목과 결말의 배경으로 쓴다
  const EMPTY = { name: "", start: 420, width: 900, gaps: [], gates: [], trees: [], tips: [], foes: [], theme: "field" };

  function menu() {
    mode = "menu";
    show(EMPTY, stages[Math.min(save.open, stages.length) - 1].theme);
    world.hero.facing = -1;
    ui.menu(stages, save, (i) => {
      if (save.seen) return start(i);
      save.seen = true;
      store();
      ui.hide(false);
      mode = "story";
      ui.talk(Ovo.prologue, () => start(i));
    });
  }

  function start(i) {
    index = i;
    show(stages[i]);
    ui.hide();
    mode = "play";
    ui.talk(stages[i].intro, letGo);
  }

  function pause() {
    mode = "pause";
    letGo();
    ui.pause({ resume, again: () => start(index), menu });
  }
  function resume() {
    ui.hide();
    letGo();
    mode = "play";
  }

  function finish() {
    const won = world, stage = stages[index], last = index === stages.length - 1;
    const stars = sim.stars(won).filter(Boolean).length, best = save.best[stage.id];
    save.best[stage.id] = { stars: Math.max(stars, best?.stars || 0), time: Math.min(won.time, best?.time ?? Infinity) };
    save.open = Math.max(save.open, Math.min(stages.length, index + 2));
    store();
    mode = "story";
    ui.hide(false);
    const result = () => { mode = "clear"; ui.clear(won, last, { next: () => start(index + 1), again: () => start(index), menu }); };
    if (!last) return ui.talk(stage.outro, result);
    show(EMPTY, "dawn");
    actors = [{ name: "ure", x: 462, facing: -1 }];
    ui.talk(Ovo.ending, result);
  }

  function react(events) {
    for (const e of events) {
      if (e.type === "deny") ui.shake("gauge");
      if (e.type === "hurt") ui.shake("hp");
      if (e.type === "wake" || e.type === "rage") ui.talk(stages[index].boss[e.type], letGo);
      if (e.type === "clear") finish();
    }
  }

  // ---------- 시작 ----------

  render.loadSprites(config.sprites).then((sprites) => {
    view = render.create(canvas.getContext("2d"), sprites, matchMedia("(prefers-reduced-motion: reduce)").matches);

    // 도트 한 칸이 화면 픽셀의 정수배가 되도록 배율을 고른다
    const resize = () => {
      const dpr = devicePixelRatio || 1, w = innerWidth * dpr, h = innerHeight * dpr, tall = h > w;
      const s = Math.max(1, Math.round(Math.min(w / (tall ? 220 : 270), h / (tall ? 330 : 185))));
      canvas.width = Math.ceil(w / s);
      canvas.height = Math.ceil(h / s);
      canvas.style.width = `${(canvas.width * s) / dpr}px`;
      canvas.style.height = `${(canvas.height * s) / dpr}px`;
      if (world) view.resize(canvas.width, canvas.height);
    };
    addEventListener("resize", resize);
    resize();
    menu();

    let last = performance.now(), left = 0, before = world.hero.x, drawn = world;
    const loop = (now) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)), live = () => mode === "play" && !ui.talking();
      last = now;
      if (live()) {
        left += dt;
        while (left >= DT && live()) {
          before = world.hero.x;
          const events = sim.step(world, { dir: held[held.length - 1] || 0, act }, DT);
          act = null;
          left -= DT;
          view.react(world, events);
          react(events);
        }
        ui.hud(world);
      } else {
        left = 0;
        before = world.hero.x;
        if (world.hero.mode === "run") { world.hero.mode = "idle"; world.hero.vx = 0; }
        if (world.hero.mode === "idle") world.hero.t += dt;
      }
      if (drawn !== world || Math.abs(world.hero.x - before) > 60) { before = world.hero.x; drawn = world; }
      view.draw(world, before + (world.hero.x - before) * (left / DT), dt, actors);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }).catch((e) => {
    const box = $("error");
    box.textContent = `그림을 불러오지 못했어요: ${e.message}. src/config.js 의 파일 이름을 확인해 주세요.`;
    box.hidden = false;
  });
}
