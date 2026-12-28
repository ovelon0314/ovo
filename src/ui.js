// 글자로 된 화면: 체력과 번개, 안내, 이야기 창, 메뉴. 게임 화면 위에 HTML 로 얹는다.
globalThis.Ovo = globalThis.Ovo || {};

Ovo.ui = (() => {
  const $ = (id) => document.getElementById(id);
  const touch = matchMedia("(hover:none) and (pointer:coarse)").matches;
  const KEYS = touch ? { move: ["왼쪽 패드"], slash: ["베기"], chain: ["연속"] } : { move: ["←", "→"], slash: ["X"], chain: ["C"] };

  function el(tag, props = {}, ...kids) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids.filter((k) => k !== null && k !== undefined));
    return e;
  }

  // "{slash} 돌진 베기" 의 괄호를 조작 키 모양으로 바꾼다
  const withKeys = (text) => text.split(/(\{\w+\})/).flatMap((t) => (t[0] === "{" ? KEYS[t.slice(1, -1)].map((k) => el("kbd", { textContent: k })) : t ? [t] : []));

  const pips = (box, n, max) => {
    while (box.children.length < max) box.append(el("i"));
    [...box.children].forEach((p, i) => p.classList.toggle("on", i < n));
  };

  let tip = null, label = "";
  function hud(w) {
    pips($("hp"), w.hero.hp, w.cfg.hero.hp);
    pips($("gauge"), w.gauge, w.cfg.chain.cost);
    $("gauge").classList.toggle("full", w.gauge >= w.cfg.chain.cost);
    const boss = w.foes.find((f) => f.type === "boss" && f.state === "alive" && f.act !== "sleep");
    $("boss").hidden = !boss;
    if (boss) $("boss").lastElementChild.style.setProperty("--k", boss.hp / w.cfg.foes.boss.hp);
    const next = w.stage.tips.findLast(([x]) => x <= w.hero.x && w.hero.x - x < 330) || null;
    if (next !== tip) {
      tip = next;
      $("tip").hidden = !tip;
      if (tip) $("tip").replaceChildren(...withKeys(tip[1]));
    }
    const text = `벤 탈 ${w.cuts}, 체력 ${w.hero.hp}, 번개 ${w.gauge}`;
    if (text !== label) $("hud").setAttribute("aria-label", (label = text));
  }

  function shake(id) {
    const e = $(id);
    e.classList.remove("deny");
    void e.offsetWidth;
    e.classList.add("deny");
  }

  // ---------- 이야기 창 ----------

  let lines = [], done = null;
  function talk(list, then) {
    if (!list || !list.length) return then();
    lines = [...list];
    done = then;
    $("talk").hidden = false;
    advance();
  }
  function advance(all) {
    const next = all ? null : lines.shift();
    if (!next) {
      $("talk").hidden = true;
      const f = done;
      done = null;
      if (f) f();
      return;
    }
    $("who").textContent = next[0];
    $("who").hidden = !next[0];
    $("line").textContent = next[1];
    $("talk").classList.toggle("tale", !next[0]);
  }

  // ---------- 메뉴 ----------

  const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const button = (text, onclick, main) => el("button", { type: "button", textContent: text, onclick, className: main ? "main" : "" });

  function panel(kind, ...kids) {
    const p = $("panel");
    p.className = kind;
    p.replaceChildren(...kids);
    p.hidden = false;
    $("play").hidden = true;
    (p.querySelector("button.main") || p.querySelector("button")).focus({ preventScroll: true });
  }
  function hide(playing = true) {
    $("panel").hidden = true;
    $("play").hidden = !playing;
  }

  function menu(stages, save, start) {
    const fresh = !save.seen, resume = Math.min(save.open, stages.length) - 1;
    panel("menu",
      el("h1", { textContent: "번개 검사" }),
      el("p", { textContent: "번개는 먼저 벤다. 소리는 칼을 넣을 때 난다." }),
      button(fresh ? "이야기 시작" : `${resume + 1}막 ${stages[resume].name} 이어하기`, () => start(resume), true),
      el("ol", {}, ...stages.map((s, i) => {
        const best = save.best[s.id], open = i < save.open;
        const b = el("button", { type: "button", disabled: !open, onclick: () => start(i) },
          el("span", { textContent: `${i + 1}막 ${open ? s.name : "???"}` }),
          el("b", { textContent: best ? "★".repeat(best.stars) + "☆".repeat(3 - best.stars) : open ? "☆☆☆" : "", ariaLabel: best ? `별 ${best.stars}개` : "" }),
          el("small", { textContent: best ? time(best.time) : "" }));
        return el("li", {}, b);
      })));
  }

  function clear(w, last, on) {
    const got = Ovo.sim.stars(w), rows = ["끝까지 갔다", w.hits ? `${w.hits}번 다쳤다` : "한 번도 다치지 않았다", `${w.time.toFixed(1)}초 (기준 ${w.stage.par}초)`];
    panel("clear",
      el("h1", { textContent: last ? "끝" : `${w.stage.name}을 지났다`.replace(/([가-힣])을/, (m, c) => c + ((c.charCodeAt(0) - 44032) % 28 ? "을" : "를")) }),
      el("ul", {}, ...rows.map((t, i) => el("li", { className: got[i] ? "got" : "" }, el("b", { textContent: got[i] ? "★" : "☆", ariaHidden: "true" }), t))),
      el("div", {}, last ? button("처음 화면", on.menu, true) : button("다음 막", on.next, true), button("이 막 다시", on.again), last ? null : button("처음 화면", on.menu)));
  }

  const pause = (on) => panel("pause", el("h1", { textContent: "쉬는 중" }), el("div", {}, button("계속", on.resume, true), button("이 막 다시", on.again), button("처음 화면", on.menu)));

  // 위아래 화살표로 버튼을 옮겨 다닌다
  function moveFocus(d) {
    const all = [...$("panel").querySelectorAll("button:not(:disabled)")], i = all.indexOf(document.activeElement);
    all[(i + d + all.length) % all.length].focus();
  }

  return { hud, shake, talk, advance, menu, clear, pause, hide, moveFocus, talking: () => done !== null };
})();
