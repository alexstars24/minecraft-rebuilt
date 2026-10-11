import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { Player } from "../src/player.js";
import { B } from "../src/blocks.js";

const setup = (pos = { x: 0.5, y: 4, z: 3.5 }, mode = "Survival") => {
  const world = new World({ type: "Superflat", randomTickSpeed: 0 });
  const player = new Player(world, pos, mode);
  player.onGround = true;
  return { world, player };
};
function walk(player, keys, ticks, autoJump = true) {
  let jumps = 0,
    peak = player.pos.y;
  for (let i = 0; i < ticks; i++) {
    player.tick(new Set(keys), { autoJump });
    jumps += Number(player.autoJumped);
    peak = Math.max(peak, player.pos.y);
    assert.equal(
      player.collides(player.pos.x, player.pos.y, player.pos.z),
      false,
      `overlapping a block after movement tick ${i}`,
    );
  }
  return { jumps, peak };
}

test("auto-jump uses a normal jump arc to clear a full block; disabling it stops at the wall", () => {
  for (const autoJump of [false, true]) {
    const { world, player } = setup();
    world.set(0, 4, 0, B.STONE);
    const result = walk(player, ["KeyW"], 35, autoJump);
    assert.equal(result.jumps, autoJump ? 1 : 0);
    if (autoJump) {
      assert.ok(player.pos.z < -3);
      assert.ok(Math.abs(result.peak - 4 - 1.2522) < 0.0001);
    } else {
      assert.ok(Math.abs(player.pos.z - 1.3) < 0.0001);
      assert.equal(result.peak, 4);
    }
    assert.equal(player.health, 20);
  }
});

test("auto-jump behaves the same across positive and negative chunk edges and reloads", () => {
  for (const edge of [-17, -1, 15, 31]) {
    const { world, player } = setup({ x: 0.5, y: 4, z: edge + 3.5 });
    world.set(0, 4, edge, B.STONE);
    const loaded = new World(world.meta);
    loaded.restore(JSON.parse(JSON.stringify(world.serialize())));
    player.world = loaded;
    assert.equal(walk(player, ["KeyW"], 35).jumps, 1);
    assert.ok(player.pos.z < edge - 3);
  }
});

test("auto-jump accepts sideways and diagonal movement toward an obstacle", () => {
  for (const diagonal of [false, true]) {
    const { world, player } = setup({ x: -2.5, y: 4, z: diagonal ? 3.5 : 0.5 });
    for (let z = -3; z <= 3; z++) world.set(0, 4, z, B.STONE);
    const result = walk(player, diagonal ? ["KeyW", "KeyD"] : ["KeyD"], 35);
    assert.equal(result.jumps, 1);
    assert.ok(player.pos.x > 2);
  }
});

test("auto-jump does not trigger on backward movement, inertia, sneak, or in water", () => {
  for (const mode of ["backward", "inertia", "sneak", "water"]) {
    const { world, player } = setup();
    world.set(0, 4, 0, B.STONE);
    let keys = ["KeyW"];
    if (mode === "backward") {
      player.yaw = Math.PI;
      keys = ["KeyS"];
    }
    if (mode === "inertia") {
      player.vel.z = -0.3;
      keys = [];
    }
    if (mode === "sneak") keys.push("ShiftLeft");
    if (mode === "water")
      for (let z = 1; z <= 4; z++) world.set(0, 4, z, B.WATER);
    assert.equal(walk(player, keys, 35).jumps, 0, mode);
  }
});

test("auto-jump rejects fences, tall walls and low ceilings rather than jumping into them", () => {
  for (const mode of ["fence", "wall", "ceiling"]) {
    const { world, player } = setup();
    world.set(0, 4, 0, mode === "fence" ? B.OAK_FENCE : B.STONE);
    if (mode === "wall") world.set(0, 5, 0, B.STONE);
    if (mode === "ceiling")
      for (let z = -1; z <= 4; z++) world.set(0, 6, z, B.STONE);
    assert.equal(walk(player, ["KeyW"], 35).jumps, 0, mode);
    assert.equal(player.pos.y, 4);
    assert.ok(player.pos.z > 0);
  }
});

test("half slabs step without jumping while eight-layer snow uses its actual collision height", () => {
  for (const snow of [false, true]) {
    const { world, player } = setup();
    world.set(0, 4, 0, snow ? B.SNOW : B.OAK_SLAB);
    if (snow) world.setState(0, 4, 0, { layers: 8 });
    const result = walk(player, ["KeyW"], 30);
    assert.equal(result.jumps, snow ? 1 : 0);
    assert.ok(player.pos.z < -1);
  }
});

test("crouching steps onto a half slab underneath a ceiling with exactly two blocks of clearance", () => {
  const { world, player } = setup({ x: 0.5, y: 4, z: 0.5 });
  world.set(1, 4, 0, B.OAK_SLAB);
  for (let x = 0; x <= 2; x++) world.set(x, 6, 0, B.STONE);
  walk(player, ["KeyD", "ShiftLeft"], 10);
  assert.ok(player.pos.x > 1);
  assert.ok(Math.abs(player.pos.y - 4.5) < 0.0001);
  assert.equal(player.height, 1.5);
});

test("stepping never lifts the player's body through an overhang behind them", () => {
  const { world, player } = setup({ x: 0.7, y: 4, z: 0.5 });
  world.set(-1, 4, 0, B.OAK_SLAB);
  world.set(0, 6, 0, B.OAK_TRAPDOOR);
  world.setState(0, 6, 0, { open: true, facing: 1 });
  player.move("x", -0.45);
  assert.equal(player.pos.y, 4, "insufficient headroom in the starting column");
  assert.equal(
    player.collides(player.pos.x, player.pos.y, player.pos.z),
    false,
  );
});

test("sneaking prevents falling at an unsupported diagonal corner", () => {
  const { world, player } = setup({ x: 1.29, y: 4, z: 1.29 });
  world.set(1, 3, 1, 0);
  player.vel.x = player.vel.z = 0.2;
  walk(player, ["KeyD", "KeyS", "ShiftLeft"], 20);
  assert.ok(player.pos.x < 1.3 || player.pos.z < 1.3);
  assert.ok(player.pos.y > 3.99);
  assert.equal(player.health, 20);
});

test("sneaking permits descending a half step but protects a full-block drop", () => {
  for (const slab of [false, true]) {
    const { world, player } = setup({ x: 0.5, y: 4, z: 0.5 });
    for (let x = 1; x <= 3; x++) {
      world.set(x, 3, 0, slab ? B.OAK_SLAB : B.DIRT);
      if (!slab) world.set(x, 3, 0, 0);
    }
    walk(player, ["KeyD", "ShiftLeft"], 30, false);
    if (slab) {
      assert.ok(player.pos.x > 1.4);
      assert.ok(Math.abs(player.pos.y - 3.5) < 0.0001);
    } else {
      assert.ok(player.pos.x < 1.3);
      assert.ok(player.pos.y > 3.99);
    }
  }
});

test("normal and sprint jumps consume the proper exhaustion while Creative movement does not", () => {
  for (const mode of ["Survival", "Creative"]) {
    for (const sprint of [false, true]) {
      const { player } = setup(undefined, mode);
      player.tick(
        new Set(sprint ? ["Space", "KeyW", "ControlLeft"] : ["Space"]),
      );
      const movementCost = sprint ? player.stats.distance * 0.1 : 0;
      assert.ok(
        Math.abs(
          player.exhaustion -
            (mode === "Creative" ? 0 : (sprint ? 0.2 : 0.05) + movementCost),
        ) < 1e-10,
      );
    }
  }
  const { player } = setup(undefined, "Creative");
  walk(player, ["KeyW", "ControlLeft"], 100);
  player.mode = "Survival";
  player.tick(new Set());
  assert.equal(player.exhaustion, 0);
  assert.equal(player.saturation, 5);
});

test("the first Space press cannot toggle flight; auto-jump cannot count as a flight tap", () => {
  const { world, player } = setup(undefined, "Creative");
  player.spacePress(100);
  assert.equal(player.flying, false);
  player.spacePress(250);
  assert.equal(player.flying, true);
  player.spacePress(700);
  assert.equal(player.flying, true);
  player.spacePress(850);
  assert.equal(player.flying, false);
  player.jumpBuffer = 0;
  world.set(0, 4, 0, B.STONE);
  assert.equal(walk(player, ["KeyW"], 35).jumps, 1);
  assert.equal(player.lastSpace, 850);
  assert.equal(player.flying, false);
});

test("exhaustion and remaining air survive saving and loading without a free hunger or breath reset", () => {
  const { world, player } = setup();
  player.exhaustion = 3.95;
  player.air = 43;
  const restored = new Player(world, world.spawn());
  restored.restore(JSON.parse(JSON.stringify(player.serialize())));
  assert.equal(restored.exhaustion, 3.95);
  assert.equal(restored.air, 43);
  restored.onGround = true;
  restored.tick(new Set(["Space"]));
  assert.equal(restored.exhaustion, 0);
  assert.equal(restored.saturation, 4);
});
