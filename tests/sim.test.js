const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const bot = require("./bot.js");

const { config, sim, stages } = globalThis.Ovo;
const DT = 1 / 60;
const make = (stage = {}) => sim.create(config, { start: 100, width: 2000, gaps: [], gates: [], trees: [], foes: [], ...stage });
// 처음 한 번만 act 를 누르고 seconds 동안 진행한다
function play(w, seconds, { dir = 0, act = null } = {}) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...sim.step(w, { dir, act: i === 0 ? act : null }, DT));
  return events;
}
const sum = (o) => Object.values(o).reduce((a, b) => a + b);
const SLASH = sum(config.slash.time), D = config.slash.distance;
const states = (w) => w.foes.map((f) => f.state);

test("달리면 움직이고 손을 떼면 멈춰서 대기한다", () => {
  const w = make();
  play(w, 0.5, { dir: 1 });
  assert.equal(w.hero.mode, "run");
  assert.ok(w.hero.x > 140);
  play(w, 0.3);
  assert.equal(w.hero.mode, "idle");
  assert.equal(w.hero.vx, 0);
});

test("돌진 베기는 정해진 거리만큼 나아가고 지나친 것만 벤다", () => {
  const w = make({ foes: [["straw", 60], ["straw", 130], ["straw", 249], ["straw", 252]] });
  play(w, SLASH + 0.3, { act: "slash" });
  assert.equal(w.hero.x, 100 + D);
  assert.deepEqual(states(w), ["alive", "gone", "gone", "alive"]);
  assert.equal(w.cuts, 2);
});

test("벤 것은 납도할 때 갈라진다", () => {
  const w = make({ foes: [["straw", 150]] }), t = config.slash.time;
  play(w, t.windup + t.dash + t.cut, { act: "slash" });
  assert.equal(w.foes[0].marks, 1);
  assert.equal(w.foes[0].state, "alive");
  play(w, t.sheath + config.slash.freeze);
  assert.equal(w.foes[0].state, "gone");
});

test("납도 직전에 누른 입력은 다음 베기로 이어진다", () => {
  const w = make(), t = config.slash.time;
  play(w, t.windup + t.dash + t.cut + t.sheath * config.slash.clickAt - 0.1, { act: "slash" });
  play(w, SLASH + 0.1, { act: "slash" });
  assert.equal(w.hero.x, 100 + 2 * D);
});

test("틈은 달려서 건널 수 없고 돌진으로 건넌다", () => {
  const w = make({ gaps: [[150, 260]] });
  play(w, 1, { dir: 1 });
  assert.equal(w.hero.x, 146);
  play(w, SLASH, { act: "slash" });
  assert.equal(w.hero.x, 146 + D);
});

test("틈 한가운데로 돌진하면 떨어져 한 칸 다치고 제자리로 돌아온다", () => {
  const w = make({ gaps: [[150, 400]] });
  play(w, 1.2, { act: "slash" });
  assert.equal(w.hero.x, 100);
  assert.equal(w.hero.hp, config.hero.hp - 1);
});

test("금줄은 돌진으로도 못 지나가고, 앞의 적을 모두 베면 풀린다", () => {
  const w = make({ gates: [220], foes: [["straw", 150]] });
  play(w, SLASH + 0.1, { act: "slash" });
  assert.ok(w.hero.x < 220);
  play(w, 0.2);
  assert.equal(w.gates[0].closed, false);
});

test("돌진 베기로 번개가 차고, 다 차야 연속 베기를 쓴다", () => {
  const w = make({ foes: [["straw", 130], ["straw", 160], ["straw", 190], ["straw", 330]] });
  assert.equal(play(w, 0.1, { act: "chain" }).find((e) => e.type === "deny").why, "gauge");
  play(w, SLASH + 0.2, { act: "slash" });
  assert.equal(w.gauge, config.chain.cost);
  play(w, 1.5, { act: "chain" });
  assert.equal(w.gauge, 0);
  assert.equal(w.cuts, 4);
});

test("연속 베기는 상대가 없으면 번개를 쓰지 않는다", () => {
  const w = make();
  w.gauge = config.chain.cost;
  assert.equal(play(w, 0.1, { act: "chain" }).find((e) => e.type === "deny").why, "target");
  assert.equal(w.gauge, config.chain.cost);
});

test("연속 베기는 여럿을 옮겨 다니며 베고 차례로 갈라진다", () => {
  const w = make({ foes: [["straw", 180], ["straw", 300], ["straw", 420], ["straw", 700]] });
  w.gauge = config.chain.cost;
  const events = play(w, 2, { act: "chain" });
  assert.equal(events.filter((e) => e.type === "hop").length, 3);
  assert.deepEqual(states(w), ["gone", "gone", "gone", "alive"]);
});

test("장승은 돌진 베기 세 번 또는 연속 베기 한 번에 쓰러진다", () => {
  const a = make({ foes: [["heavy", 150]] });
  play(a, SLASH + 0.2, { act: "slash" });
  assert.equal(a.foes[0].hp, 2);
  const b = make({ foes: [["heavy", 150]] });
  b.gauge = config.chain.cost;
  play(b, 2, { act: "chain" });
  assert.equal(b.foes[0].state, "gone");
});

test("넓은 틈은 초롱을 밟는 연속 베기로만 건넌다", () => {
  const w = make({ gaps: [[150, 420]], foes: [["lantern", 250], ["lantern", 350]] });
  w.gauge = config.chain.cost;
  play(w, 1.8, { act: "chain" });
  assert.ok(w.hero.x > 420);
  assert.equal(w.hero.hp, config.hero.hp);
  play(w, config.foes.lantern.respawn);
  assert.deepEqual(states(w), ["alive", "alive"]);
});

test("돌진 중에는 화살을 베어 내고, 서 있으면 맞는다", () => {
  const arrow = () => ({ kind: "arrow", x: 260, vx: -200, y: -17, left: 330 });
  const a = make();
  a.shots.push(arrow());
  play(a, 1);
  assert.equal(a.hero.hp, config.hero.hp - 1);
  const b = make();
  b.shots.push(arrow());
  assert.ok(play(b, 0.5, { act: "slash" }).some((e) => e.type === "parry"));
  assert.equal(b.hero.hp, config.hero.hp);
});

test("쓰러지면 마지막 되살아나는 지점에서 다시 시작한다", () => {
  const w = make({ trees: [100], foes: [["straw", 60], ["walker", 300]] });
  play(w, 0.1);
  w.hero.hp = 1;
  w.hero.x = 270;
  play(w, 4);
  assert.equal(w.deaths, 1);
  assert.equal(w.hero.hp, config.hero.hp);
  assert.ok(w.foes.every((f) => f.home > 100));
});

test("돌진으로 건널 틈은 거리가 맞고, 넓은 틈에는 초롱 길이 있다", () => {
  for (const s of stages) for (const [a, b] of s.gaps) {
    if (b - a <= D) continue;
    const steps = [a - 4, ...s.foes.filter(([t, x]) => t === "lantern" && x > a && x < b).map(([, x]) => x)];
    for (let i = 1; i < steps.length; i++) assert.ok(steps[i] - steps[i - 1] <= config.chain.reach - 18, `${s.name}: 초롱 ${steps[i]} 이 너무 멀다`);
    assert.ok(b - steps.at(-1) - 18 < config.chain.landing - 8, `${s.name}: ${b} 에 내려설 수 없다`);
    assert.ok(steps.length - 1 <= config.chain.hops, `${s.name}: 초롱이 너무 많다`);
    assert.ok(s.trees.some((t) => t < a && !s.gates.some((g) => g > t && g < a)), `${s.name}: ${a} 앞에 벼락나무가 없다`);
  }
});

for (const s of stages) {
  test(`${s.name}: 자동 플레이어가 끝까지 깬다`, () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { w, log } = bot.run(s, { seed, limit: s.par * 2 });
      assert.equal(w.status, "clear", `seed ${seed}: ${log.slice(-5).join(", ")}`);
    }
  });
}

test("그림 파일의 크기가 설정과 맞는다", () => {
  for (const [name, s] of Object.entries(config.sprites)) {
    const png = fs.readFileSync(path.join(__dirname, "..", s.src));
    const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
    assert.equal(width % s.frames, 0, `${name}: 폭 ${width} 이 ${s.frames}장으로 나누어지지 않는다`);
    assert.ok(s.origin[0] <= width / s.frames && s.origin[1] <= height, `${name}: origin 이 그림 밖에 있다`);
    for (const i of Object.values(s.phases || {}).flat()) assert.ok(i < s.frames, `${name}: ${i}번 프레임이 없다`);
  }
});
