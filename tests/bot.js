// 스테이지를 끝까지 깰 수 있는지 확인하는 자동 플레이어. 사람처럼 반응이 늦고 가끔 실수한다.
require("../src/config.js");
require("../src/stages.js");
require("../src/sim.js");
const { config, sim } = globalThis.Ovo;
const DT = 1 / 60;

function rng(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
}

// 지금 상태를 보고 { dir, act } 를 정한다
function think(w, r) {
  const h = w.hero, full = w.gauge >= config.chain.cost;
  if (h.mode !== "idle" && h.mode !== "run") return { dir: 0, act: null };
  const alive = w.foes.filter((f) => f.state === "alive" && f.act !== "sleep");
  const near = (d) => alive.filter((f) => Math.abs(f.x - h.x) <= d);
  const ahead = alive.filter((f) => f.type !== "lantern" && f.x > h.x && f.x - h.x < 140);
  const boss = alive.find((f) => f.type === "boss");
  const danger = near(48).some((f) => f.act === "windup" || f.act === "attack") || w.shots.some((s) => Math.abs(s.x - h.x) < 46 && (h.x - s.x) * s.vx > 0) || w.strikes.some((s) => Math.abs(s.x - h.x) < 18 && s.t > -0.35);
  const gap = w.stage.gaps.find(([a]) => a > h.x - 1 && a - h.x < 200);
  const safeDash = (dir) => { const to = h.x + dir * config.slash.distance; return !w.stage.gaps.some(([a, b]) => to > a - 2 && to < b - config.slash.grace); };

  if (boss) {
    const d = boss.x - h.x, dir = Math.sign(d) || 1;
    if (full && Math.abs(d) < 140) return { dir, act: "chain" };
    if (danger || (Math.abs(d) < 130 && Math.abs(d) > 20)) return { dir, act: "slash" };
    return { dir, act: null };
  }
  const fight = near(140).filter((f) => f.type !== "lantern" && !w.gates.some((g) => g.closed && (g.x - h.x) * (g.x - f.x) < 0));
  if (full && (fight.length >= 3 || fight.some((f) => f.type === "heavy"))) return { dir: 0, act: "chain" };
  if (fight.length) {
    const f = fight.sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[0], dir = Math.sign(f.x - h.x) || 1;
    if (safeDash(dir)) return { dir, act: "slash" };
    if (danger && safeDash(-dir)) return { dir: -dir, act: "slash" };
    return { dir: Math.abs(f.x - h.x) > 26 ? dir : -dir, act: null };
  }
  // 남은 적이 뒤에 있으면 돌아간다
  const shut = w.gates.find((g) => g.closed && g.x > h.x);
  const left = shut && alive.filter((f) => f.type !== "lantern" && f.home < shut.x);
  if (left && left.length && left.every((f) => f.x < h.x)) return { dir: -1, act: safeDash(-1) && r() < 0.02 ? "slash" : null };
  if (gap && gap[0] - h.x < 6) {
    if (gap[1] - gap[0] <= 150) return { dir: 1, act: "slash" };
    if (full) return { dir: 1, act: "chain" };
    return { dir: -1, act: null, back: true };
  }
  if (danger && safeDash(1)) return { dir: 1, act: "slash" };
  return { dir: 1, act: null, ahead };
}

function run(stage, { seed = 1, limit = 400 } = {}) {
  const w = sim.create(config, stage), r = rng(seed), log = [];
  let plan = { dir: 0, act: null }, wait = 0, back = 0;
  while (w.status === "play" && w.time < limit) {
    if (back > 0) back -= DT;
    if (--wait <= 0) {
      plan = think(w, r);
      if (plan.back) back = 1.2;
      wait = 3 + Math.floor(r() * 9);                       // 0.05~0.2초의 반응 시간
    } else plan.act = null;
    const events = sim.step(w, { dir: back > 0 && w.gauge < config.chain.cost ? -1 : plan.dir, act: plan.act }, DT);
    for (const e of events) if (["hurt", "fall", "dead", "deny"].includes(e.type)) log.push(`${w.time.toFixed(1)}s ${e.type}@${Math.round(w.hero.x)}`);
  }
  return { w, log };
}

module.exports = { run };

if (require.main === module) {
  for (const s of globalThis.Ovo.stages) {
    const all = Array.from({ length: 20 }, (_, i) => run(s, { seed: i + 1 }).w);
    const ok = all.filter((w) => w.status === "clear"), avg = (k) => (all.reduce((a, w) => a + k(w), 0) / all.length).toFixed(1);
    console.log(`${s.name}: 완주 ${ok.length}/20, 평균 ${avg((w) => w.time)}초 (별 기준 ${s.par}초), 피해 ${avg((w) => w.hits)}, 쓰러짐 ${avg((w) => w.deaths)}`);
  }
}
