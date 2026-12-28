// 입력을 받고 1초에 60번 게임을 진행한다.
{
  const { config, sim, render } = Ovo;
  const $ = (id) => document.getElementById(id);
  const canvas = $("game"), count = $("count");
  const DT = 1 / 60;

  const LEFT = ["ArrowLeft", "KeyA"], RIGHT = ["ArrowRight", "KeyD"], SLASH = ["Space", "KeyX", "KeyJ"];
  const held = [];               // 누르고 있는 방향. 마지막에 누른 쪽이 이긴다
  let slash = false;
  const press = (d) => { release(d); held.push(d); };
  const release = (d) => { const i = held.indexOf(d); if (i >= 0) held.splice(i, 1); };

  addEventListener("keydown", (e) => {
    const c = e.code;
    if (e.ctrlKey || e.metaKey || e.altKey || ![...LEFT, ...RIGHT, ...SLASH].includes(c)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (LEFT.includes(c)) press(-1);
    else if (RIGHT.includes(c)) press(1);
    else slash = true;
  });
  addEventListener("keyup", (e) => {
    if (LEFT.includes(e.code)) release(-1);
    if (RIGHT.includes(e.code)) release(1);
  });
  addEventListener("blur", () => { held.length = 0; });

  // 터치: 왼쪽 패드는 손가락이 있는 쪽으로 달리고, 오른쪽 버튼은 베기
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
  for (const el of [$("slash"), canvas]) el.addEventListener("pointerdown", (e) => { e.preventDefault(); window.focus(); slash = true; });
  addEventListener("contextmenu", (e) => { if (e.target.closest("#pad, #slash, #game")) e.preventDefault(); });

  render.loadSprites(config.sprites).then((sprites) => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const view = render.create(canvas.getContext("2d"), sprites, calm);
    const world = sim.create(config);

    // 도트 한 칸이 화면 픽셀의 정수배가 되도록 배율을 고른다
    const resize = () => {
      const dpr = devicePixelRatio || 1, w = innerWidth * dpr, h = innerHeight * dpr, tall = h > w;
      const s = Math.max(1, Math.round(Math.min(w / (tall ? 220 : 270), h / (tall ? 330 : 185))));
      canvas.width = Math.ceil(w / s);
      canvas.height = Math.ceil(h / s);
      canvas.style.width = `${(canvas.width * s) / dpr}px`;
      canvas.style.height = `${(canvas.height * s) / dpr}px`;
      view.resize(canvas.width, canvas.height);
    };
    addEventListener("resize", resize);
    resize();

    let last = performance.now(), left = 0, before = world.hero.x;
    const loop = (now) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      left += dt;
      while (left >= DT) {
        before = world.hero.x;
        const events = sim.step(world, { dir: held[held.length - 1] || 0, slash }, DT);
        slash = false;
        left -= DT;
        view.react(world, events);
        if (events.some((e) => e.type === "click")) count.textContent = world.cuts;
      }
      view.draw(world, before + (world.hero.x - before) * (left / DT), dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    Ovo.world = world;           // 브라우저 콘솔에서 상태를 들여다볼 때 쓴다
  }).catch((e) => {
    const box = $("error");
    box.textContent = `그림을 불러오지 못했어요: ${e.message}. src/config.js 의 파일 이름을 확인해 주세요.`;
    box.hidden = false;
  });
}
