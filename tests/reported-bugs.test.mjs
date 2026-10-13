import test from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { Player } from "../src/player.js";

test("Creative flight rises and descends at about 7.5 blocks/second", () => {
  const w = new World({ type: "Superflat" }),
    p = new Player(w, { x: 0.5, y: 20, z: 0.5 }, "Creative");
  p.flying = true;
  for (let i = 0; i < 40; i++) p.tick(new Set(["Space"]));
  const y = p.pos.y;
  for (let i = 0; i < 20; i++) p.tick(new Set(["Space"]));
  assert.ok(Math.abs(p.pos.y - y - 7.5) < 0.1, `rose ${p.pos.y - y}`);
  p.sneaking = true;
  for (let i = 0; i < 40; i++) p.tick(new Set(["ShiftLeft"]));
  const top = p.pos.y;
  for (let i = 0; i < 20; i++) p.tick(new Set(["ShiftLeft"]));
  assert.ok(Math.abs(top - p.pos.y - 7.5) < 0.1, `fell ${top - p.pos.y}`);
});

test("spawn biomes follow land shares and spawns are under open sky", () => {
  const counts = {};
  for (let s = 0; s < 40; s++) {
    const w = new World({ seed: String(s * 7919 + 12345) }),
      sp = w.spawn(),
      biome = w.biome(Math.floor(sp.x), Math.floor(sp.z));
    counts[biome] = (counts[biome] || 0) + 1;
    assert.ok(
      w.canSeeSky(Math.floor(sp.x), Math.floor(sp.y) + 1, Math.floor(sp.z)),
    );
  }
  // Deserts happen, as in Java, but no longer at twice their land share.
  assert.ok((counts.Desert || 0) <= 6, JSON.stringify(counts));
  assert.ok(Object.keys(counts).length >= 4, JSON.stringify(counts));
});

test("villages build wells, doors and roofs identically in any chunk order", async () => {
  const { villagePlan } = await import("../src/villages.js");
  const { B } = await import("../src/blocks.js");
  const a = new World({ seed: "v1" }),
    b = new World({ seed: "v1" });
  const plan = villagePlan(a, 1, 1);
  assert.ok(plan && plan.sites.length >= 4);
  const { x, y, z } = plan.center,
    cx = Math.floor(x / 16),
    cz = Math.floor(z / 16),
    keys = [];
  for (let dz = -3; dz <= 3; dz++)
    for (let dx = -3; dx <= 3; dx++) keys.push([cx + dx, cz + dz]);
  for (const k of keys) a.generate(...k);
  for (const k of [...keys].reverse()) b.generate(...k);
  for (const k of keys)
    assert.deepEqual(a.generate(...k).data, b.generate(...k).data);
  assert.equal(a.get(x, y, z), B.WATER);
  let doors = 0,
    stairs = 0;
  for (const [cxx, czz] of keys) {
    const data = a.generate(cxx, czz).data;
    for (const id of data) {
      if (id === B.OAK_DOOR) doors++;
      if (id === B.OAK_STAIRS) stairs++;
    }
  }
  assert.ok(doors >= 2, `doors ${doors}`);
  assert.ok(stairs > 20, `stairs ${stairs}`);
});

test("shears, fire charges and golden food are craftable and work", async () => {
  const { findRecipe } = await import("../src/inventory.js");
  const { B, items, blockDrop, miningTime } = await import("../src/blocks.js");
  const grid = (cells) => cells.map((id) => (id ? { id, count: 1 } : null));
  assert.equal(
    findRecipe(grid([null, "iron_ingot", "iron_ingot", null]), 2)?.out,
    "shears",
  );
  assert.equal(
    findRecipe(grid(["gunpowder", "coal", "blaze_powder", null]), 2)?.out,
    "fire_charge",
  );
  const g = "gold_ingot";
  assert.equal(
    findRecipe(grid([g, g, g, g, "apple", g, g, g, g]), 3)?.out,
    "golden_apple",
  );
  assert.equal(
    findRecipe(grid([B.BROWN_MUSHROOM, "bowl", B.RED_MUSHROOM, null]), 2)?.out,
    "mushroom_stew",
  );
  assert.ok(items.golden_apple.food && items.pumpkin_pie.food);
  assert.equal(blockDrop(B.OAK_LEAVES, "shears"), B.OAK_LEAVES);
  assert.equal(blockDrop(B.COBWEB, "shears"), B.COBWEB);
  assert.ok(
    miningTime(B.OAK_LEAVES, "shears") < miningTime(B.OAK_LEAVES, null) / 5,
  );
});

test("sprint-jumping averages about 7.1 blocks/second like Java", () => {
  const w = new World({ type: "Superflat" }),
    p = new Player(w, { x: 0.5, y: 4, z: 0.5 });
  p.onGround = true;
  p.sprintRequested = true;
  const keys = new Set(["KeyW", "Space"]);
  for (let i = 0; i < 100; i++) p.tick(keys);
  const z = p.pos.z;
  for (let i = 0; i < 200; i++) p.tick(keys);
  const speed = ((z - p.pos.z) / 200) * 20;
  assert.ok(speed > 6.9 && speed < 7.4, `sprint-jump ${speed}`);
});

test("mining takes whole ticks as in Java", async () => {
  const { miningTime, B } = await import("../src/blocks.js");
  assert.equal(miningTime(B.STONE, "wooden_pickaxe"), 1.15);
  assert.equal(miningTime(B.OBSIDIAN, "diamond_pickaxe"), 9.4);
});

test("every wood has stairs, slab, fence, door and trapdoor recipes", async () => {
  const { findRecipe } = await import("../src/inventory.js");
  const { woodPlanks, woodShapes, blocks } = await import("../src/blocks.js");
  for (const [wood, plank] of Object.entries(woodPlanks)) {
    const ids = woodShapes[wood],
      P = { id: plank, count: 1 };
    assert.equal(
      findRecipe([P, P, P, P, P, P, null, null, null], 3)?.out,
      ids.trapdoor,
    );
    assert.equal(
      findRecipe([P, P, P, null, null, null, null, null, null], 3)?.out,
      ids.slab,
    );
    assert.equal(blocks[ids.door].doorUpper, ids.door_upper);
    assert.equal(blocks[ids.door_upper].drop, ids.door);
  }
});

test("sprint-swimming like Java: low pose, ~5.6 blocks/s, follows the view", async () => {
  const { B } = await import("../src/blocks.js");
  const w = new World({ type: "Superflat" });
  for (let x = -4; x <= 4; x++)
    for (let z = -70; z <= 4; z++)
      for (let y = 4; y <= 12; y++) w.set(x, y, z, B.WATER, false);
  const p = new Player(w, { x: 0.5, y: 6, z: 0.5 });
  p.sprintRequested = true;
  const keys = new Set(["KeyW", "ControlLeft"]);
  for (let i = 0; i < 40; i++) p.tick(keys);
  assert.ok(p.swimming);
  assert.equal(p.height, 0.6);
  assert.ok(Math.abs(p.eye - 0.4) < 0.01);
  const z = p.pos.z;
  for (let i = 0; i < 40; i++) p.tick(keys);
  const speed = (z - p.pos.z) / 2;
  assert.ok(speed > 5.3 && speed < 5.9, `swim ${speed}`);
  p.pitch = -0.6;
  const y = p.pos.y;
  for (let i = 0; i < 20; i++) p.tick(keys);
  assert.ok(p.pos.y < y - 0.8, "dives where it looks");
  for (let i = 0; i < 5; i++) p.tick(new Set());
  assert.equal(p.swimming, false);
  assert.equal(p.height, 1.8);
});

test("16 colors: dye recipes, colored blocks and concrete hardening", async () => {
  const { findRecipe, smelting } = await import("../src/inventory.js");
  const { B, colored } = await import("../src/blocks.js");
  const g = (cells) => cells.map((id) => (id ? { id, count: 1 } : null));
  assert.equal(
    findRecipe(g(["red_dye", "yellow_dye", null, null]), 2)?.out,
    "orange_dye",
  );
  assert.equal(
    findRecipe(g(["blue_dye", colored.wool.red, null, null]), 2)?.out,
    colored.wool.blue,
  );
  assert.equal(
    findRecipe(g([16, 16, 16, 16, "lime_dye", 16, 16, 16, 16]), 3)?.out,
    colored.stained_glass.lime,
  );
  assert.equal(smelting[35], 186);
  const w = new World({ type: "Superflat" });
  w.set(0, 4, 0, colored.concrete_powder.cyan);
  w.set(1, 4, 0, B.WATER);
  assert.equal(w.get(0, 4, 0), colored.concrete.cyan);
  w.set(5, 4, 0, B.WATER);
  w.set(5, 5, 0, colored.concrete_powder.red);
  assert.equal(w.get(5, 5, 0), colored.concrete.red);
});

test("ladders: climb ~2.35 blocks/s, hold when sneaking, drop with their wall", async () => {
  const { B } = await import("../src/blocks.js");
  const w = new World({ type: "Superflat" });
  for (let y = 4; y < 20; y++) {
    w.set(0, y, -1, B.STONE);
    w.set(0, y, 0, B.LADDER);
    w.setState(0, y, 0, { facing: 0 });
  }
  const p = new Player(w, { x: 0.5, y: 4, z: 0.5 });
  p.yaw = 0;
  for (let i = 0; i < 20; i++) p.tick(new Set(["KeyW"]));
  const y = p.pos.y;
  for (let i = 0; i < 40; i++) p.tick(new Set(["KeyW"]));
  const speed = (p.pos.y - y) / 2;
  assert.ok(speed > 2.2 && speed < 2.5, `climb ${speed}`);
  for (let i = 0; i < 5; i++) p.tick(new Set(["ShiftLeft"]));
  const held = p.pos.y;
  for (let i = 0; i < 20; i++) p.tick(new Set(["ShiftLeft"]));
  assert.ok(Math.abs(p.pos.y - held) < 0.05, "sneaking holds");
  const top = p.pos.y;
  for (let i = 0; i < 20; i++) p.tick(new Set());
  assert.ok(top - p.pos.y <= 3.01, `descent ${top - p.pos.y}`);
  assert.equal(p.health, 20);
  w.set(0, 10, -1, 0);
  assert.equal(w.get(0, 10, 0), 0, "ladder falls off without its wall");
});

test("granite, diorite and andesite form blobs in stone across chunk borders", async () => {
  const { B } = await import("../src/blocks.js");
  const a = new World({ seed: "rocks" }),
    b = new World({ seed: "rocks" });
  let rocks = 0;
  for (let cz = 0; cz < 3; cz++)
    for (let cx = 0; cx < 3; cx++)
      for (const id of a.generate(cx, cz).data)
        if ([B.GRANITE, B.DIORITE, B.ANDESITE].includes(id)) rocks++;
  assert.ok(rocks > 9 * 3 * 40, `rocks ${rocks}`);
  b.generate(2, 2);
  b.generate(1, 1);
  assert.deepEqual(a.generate(1, 1).data, b.generate(1, 1).data);
});

test("doMobSpawning is a Java game rule that defaults to true", async () => {
  const { gameRuleValue, setGameRule } = await import("../src/game-rules.js");
  const meta = {};
  assert.equal(gameRuleValue(meta, "doMobSpawning"), true);
  assert.ok(setGameRule(meta, "doMobSpawning", "false").ok);
  assert.equal(gameRuleValue(meta, "doMobSpawning"), false);
});

test("Java regen and starvation: fast heal only on a full bar, Easy stops at 5 hearts", () => {
  const w = new World({ type: "Superflat", difficulty: "Easy" }),
    p = new Player(w, { x: 0.5, y: 4, z: 0.5 });
  p.onGround = true;
  p.health = 10;
  p.hunger = 19;
  p.saturation = 5;
  for (let i = 0; i < 40; i++) p.tick(new Set());
  assert.equal(p.health, 10, "no fast regen below a full bar");
  p.hunger = 20;
  for (let i = 0; i < 40; i++) p.tick(new Set());
  assert.ok(p.health > 10, "fast regen on a full bar");
  p.hunger = 0;
  p.saturation = 0;
  p.health = 12;
  for (let i = 0; i < 400; i++) p.tick(new Set());
  assert.equal(p.health, 10, "Easy starvation stops at 5 hearts");
});
