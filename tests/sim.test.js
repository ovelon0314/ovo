const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("../src/config.js");
require("../src/sim.js");

const { config, sim } = globalThis.Ovo;
const DT = 1 / 60;
const make = (world = {}) => sim.create({ ...config, world: { ...config.world, start: 100, targets: [], ...world } });
// 처음 한 번만 slash 를 누르고 seconds 동안 진행한다
function play(w, seconds, { dir = 0, slash = false } = {}) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...sim.step(w, { dir, slash: slash && i === 0 }, DT));
  return events;
}
const total = Object.values(config.slash.time).reduce((a, b) => a + b);

test("달리면 움직이고 손을 떼면 멈춰서 대기한다", () => {
  const w = make();
  play(w, 0.5, { dir: 1 });
  assert.equal(w.hero.mode, "run");
  assert.ok(w.hero.x > 140);
  play(w, 0.3);
  assert.equal(w.hero.mode, "idle");
  assert.equal(w.hero.vx, 0);
});

test("월드 끝을 넘어가지 않는다", () => {
  const w = make({ start: 20 });
  play(w, 1, { dir: -1 });
  assert.equal(w.hero.x, 0);
  play(w, total, { slash: true });
  assert.equal(w.hero.x, 0);
});

test("돌진 베기는 정해진 거리만큼 나아가고 대기로 돌아온다", () => {
  const w = make();
  play(w, total + 0.1, { slash: true });
  assert.equal(w.hero.x, 100 + config.slash.distance);
  assert.equal(w.hero.mode, "idle");
});

test("지나친 표적은 모두 베이고, 닿지 않은 표적은 그대로다", () => {
  const w = make({ targets: [60, 130, 180, 249, 252] });
  play(w, total + 0.3, { slash: true });
  assert.deepEqual(w.targets.map((g) => g.state), ["whole", "broken", "broken", "broken", "whole"]);
  assert.equal(w.cuts, 3);
});

test("표적은 베는 순간이 아니라 납도할 때 갈라진다", () => {
  const w = make({ targets: [150] });
  const t = config.slash.time;
  play(w, t.windup + t.dash + t.cut, { slash: true });
  assert.equal(w.targets[0].state, "marked");
  assert.equal(w.cuts, 0);
  const click = play(w, t.sheath).find((e) => e.type === "click");
  assert.deepEqual(click.targets, [150]);
  assert.equal(w.targets[0].state, "broken");
});

test("베인 표적은 시간이 지나면 다시 선다", () => {
  const w = make({ targets: [150] });
  play(w, total + 0.2, { slash: true });
  assert.equal(w.targets[0].state, "broken");
  play(w, config.world.respawn);
  assert.equal(w.targets[0].state, "whole");
});

test("웅크리는 동안 방향을 바꿔 반대로 벨 수 있다", () => {
  const w = make({ start: 400 });
  sim.step(w, { dir: 0, slash: true }, DT);
  play(w, 0.1, { dir: -1 });
  play(w, total);
  assert.equal(w.hero.x, 400 - config.slash.distance);
});

test("납도 직전에 누른 입력은 다음 베기로 이어진다", () => {
  const w = make();
  const t = config.slash.time;
  play(w, t.windup + t.dash + t.cut + t.sheath * config.slash.clickAt - 0.1, { slash: true });
  const events = play(w, total + 0.1, { slash: true });
  assert.equal(events.filter((e) => e.type === "dash").length, 1);
  assert.equal(w.hero.x, 100 + 2 * config.slash.distance);
});

test("모든 순간에 보여 줄 그림이 있다", () => {
  const w = make({ targets: [150] });
  for (let i = 0; i < 400; i++) {
    sim.step(w, { dir: i > 200 ? 1 : 0, slash: i % 90 === 0 }, DT);
    const f = sim.frame(w);
    assert.ok(f.index >= 0 && f.index < config.sprites[f.name].frames, JSON.stringify(f));
  }
});

test("그림 파일의 크기가 설정과 맞는다", () => {
  for (const [name, s] of Object.entries(config.sprites)) {
    const png = fs.readFileSync(path.join(__dirname, "..", s.src));
    const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
    assert.equal(width % s.frames, 0, `${name}: 폭 ${width} 이 ${s.frames}장으로 나누어지지 않는다`);
    assert.ok(s.origin[0] <= width / s.frames && s.origin[1] <= height, `${name}: origin 이 그림 밖에 있다`);
    for (const i of Object.values(s.phases || {}).flat()) assert.ok(i < s.frames, `${name}: ${i}번 프레임이 없다`);
  }
});
