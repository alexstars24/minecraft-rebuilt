import { test } from "node:test";
import assert from "node:assert/strict";
import { World, MIN_Y } from "../src/world.js";
import { B, blocks, miningTime, blockDrop } from "../src/blocks.js";
import { Player } from "../src/player.js";
import { Inventory, findRecipe, craft } from "../src/inventory.js";
import { raycast } from "../src/math.js";
import { animationTimeline, animationFrame } from "../src/texture-animation.js";
import { spriteGeometry } from "../src/item-model.js";
import { Projectiles, bowPower } from "../src/projectiles.js";
import { Entities } from "../src/entities.js";
import * as THREE from "three";
test("bow charge caps after one second, and arrows trace the full tick instead of tunnelling", () => {
  assert.equal(bowPower(0), 0);
  assert.ok(bowPower(10) > 0.4 && bowPower(10) < 0.42);
  assert.equal(bowPower(20), 1);
  assert.equal(bowPower(100), 1);
  const world = new World({ type: "Superflat" });
  world.set(0, 5, -2, B.STONE);
  const game = {
    world,
    player: { pos: { x: 10, y: 4, z: 10 }, inventory: new Inventory() },
    renderer: { texture: () => new THREE.Texture(), scene: new THREE.Scene() },
    entities: { mobs: [] },
    audio: { play() {} },
    ui: { refreshHUD() {} },
  };
  const projectiles = new Projectiles(game),
    arrow = projectiles.arrow(
      new THREE.Vector3(0.5, 5.5, 0.5),
      new THREE.Vector3(0, 0, -3),
    );
  projectiles.tick();
  assert.deepEqual(arrow.block.position, [0, 5, -2]);
  assert.ok(arrow.pos.z > -1.01 && arrow.pos.z < -0.9);
  const saved = projectiles.serialize();
  projectiles.restore(saved);
  assert.deepEqual(projectiles.serialize(), saved);
  projectiles.clear();
});
test("arrows use the same adult and baby mob hitboxes as movement", () => {
  for (const [type, age, height, hitExpected] of [
    ["pig", 0, 1.05, false],
    ["cow", 0, 1.35, true],
    ["zombie", 0, 1.9, true],
    ["cow", -100, 0.8, false],
    ["cow", -100, 0.65, true],
  ]) {
    const mob = { type, age, pos: new THREE.Vector3(0.5, 4, -2) },
      hits = [],
      game = {
        world: new World({ type: "Superflat" }),
        player: { pos: { x: 10, y: 4, z: 10 }, inventory: new Inventory() },
        renderer: {
          texture: () => new THREE.Texture(),
          scene: new THREE.Scene(),
        },
        entities: {
          mobs: [mob],
          dimensions: Entities.prototype.dimensions,
          rangedHit: (target) => hits.push(target),
        },
        audio: { play() {} },
        ui: { refreshHUD() {} },
      };
    const projectiles = new Projectiles(game);
    projectiles.arrow(
      new THREE.Vector3(0.5, 4 + height, 0.5),
      new THREE.Vector3(0, 0, -3),
    );
    projectiles.tick();
    assert.equal(hits.length > 0, hitExpected, `${type} at height ${height}`);
    projectiles.clear();
  }
});
test("lit furnaces emit light and double slabs stop skylight", () => {
  const world = new World({ type: "Superflat" });
  world.set(6, 4, 6, B.FURNACE);
  world.setState(6, 4, 6, { lit: true });
  world.set(8, 7, 8, B.OAK_SLAB);
  world.setState(8, 7, 8, { half: "double" });
  const ch = computeLighting(world.generate(0, 0), world);
  assert.equal(ch.light[((4 - MIN_Y) * 16 + 6) * 16 + 6], 13);
  assert.equal(ch.light[((4 - MIN_Y) * 16 + 6) * 16 + 7], 12);
  assert.equal(ch.sky[((7 - MIN_Y) * 16 + 8) * 16 + 8], 0);
});
test("texture animation preserves frame durations, ordered repeats and interpolation", () => {
  const timeline = animationTimeline({ frametime: 2, frames: [0, 1, 2, 1] }, 3);
  assert.deepEqual(
    Array.from(
      { length: 9 },
      (_, tick) => animationFrame(timeline, tick).index,
    ),
    [0, 0, 1, 1, 2, 2, 1, 1, 0],
  );
  const interpolated = animationTimeline(
    { frames: [{ index: 0, time: 4 }, 1], interpolate: true },
    2,
  );
  assert.deepEqual(animationFrame(interpolated, 2), {
    index: 0,
    next: 1,
    mix: 0.5,
  });
});
test("sprite item model has pixel thickness and no walls across transparent holes", () => {
  const data = new Uint8Array(3 * 3 * 4).fill(255);
  data[(1 * 3 + 1) * 4 + 3] = 0;
  const geometry = spriteGeometry(data, 3, 3, 1);
  assert.equal(geometry.boundingBox.min.z, -1 / 32);
  assert.equal(geometry.boundingBox.max.z, 1 / 32);
  assert.equal(
    geometry.index.count,
    (2 + 16) * 6,
    "outside perimeter and inside hole have exposed sides",
  );
  geometry.dispose();
});
test("generation is deterministic, including chunks generated in different orders", () => {
  const a = new World({ seed: "check" }),
    b = new World({ seed: "check" });
  a.generate(0, 0);
  a.generate(-1, 0);
  b.generate(-1, 0);
  b.generate(0, 0);
  assert.deepEqual(a.chunks.get("0,0").data, b.chunks.get("0,0").data);
});
test("world edits survive negative chunk boundaries and serialization", () => {
  const a = new World({ seed: "check" });
  a.set(-1, 90, -17, B.CRAFTING);
  const b = new World(a.meta);
  b.restore(a.serialize());
  assert.equal(b.get(-1, 90, -17), B.CRAFTING);
  assert.equal(a.get(0, -64, 0), B.BEDROCK);
});
test("ray traversal supports cardinal rays and returns placement normals", () => {
  const h = raycast(
    (x, y, z) => (z === -3 ? B.STONE : 0),
    { x: 0.5, y: 20.5, z: 0.5 },
    { x: 0, y: 0, z: -1 },
    5,
  );
  assert.equal(h.z, -3);
  assert.deepEqual(h.normal, { x: 0, y: 0, z: 1 });
  assert.equal(h.distance, 2.5);
});
test("Survival jump clears a full block and lands without damage", () => {
  const w = new World({ type: "Superflat", difficulty: "Normal" }),
    p = new Player(w, { x: 0.5, y: 4.0001, z: 0.5 });
  p.onGround = true;
  let peak = 4;
  for (let i = 0; i < 30; i++) {
    p.tick(i === 0 ? new Set(["Space"]) : new Set());
    peak = Math.max(peak, p.pos.y);
  }
  assert.ok(peak > 5.2 && peak < 5.3, `jump height ${peak - 4}`);
  assert.ok(Math.abs(p.pos.y - 4) < 0.001);
  assert.equal(p.health, 20);
});
test("walking speed settles near 4.317 blocks/second", () => {
  const w = new World({ type: "Superflat" }),
    p = new Player(w, { x: 0.5, y: 4.0001, z: 0.5 });
  p.onGround = true;
  for (let i = 0; i < 120; i++) p.tick(new Set(["KeyW"]));
  assert.ok(Math.abs(p.vel.z * 20 + 4.317) < 0.05);
});
test("double-tap sprint stays active until forward movement stops", () => {
  const w = new World({ type: "Superflat" }),
    p = new Player(w, { x: 0.5, y: 4.0001, z: 0.5 });
  p.onGround = true;
  p.forwardPress(1000);
  p.forwardPress(1200);
  for (let i = 0; i < 30; i++) p.tick(new Set(["KeyW"]));
  assert.equal(p.sprinting, true);
  assert.ok(Math.abs(p.vel.z * 20 + 4.317 * 1.3) < 0.05);
  p.tick(new Set());
  assert.equal(p.sprinting, false);
  p.tick(new Set(["KeyW", "ControlLeft"]));
  p.tick(new Set(["KeyW"]));
  assert.equal(
    p.sprinting,
    true,
    "releasing Ctrl alone does not cancel sprint",
  );
  p.tick(new Set(["KeyW", "ShiftLeft"]));
  assert.equal(p.sprinting, false);
});
test("releasing crouch underneath a slab does not clip the player's head", () => {
  const w = new World({ type: "Superflat" }),
    p = new Player(w, { x: 0.5, y: 4, z: 0.5 });
  w.set(0, 5, 0, B.OAK_SLAB);
  w.setState(0, 5, 0, { half: "top" });
  p.height = 1.5;
  p.tick(new Set());
  assert.equal(p.height, 1.5);
  assert.equal(p.sneaking, true);
  assert.ok(!p.collides(p.pos.x, p.pos.y, p.pos.z));
});
test("player cannot tunnel through a wall during fast motion", () => {
  const w = new World({ type: "Superflat" });
  for (let y = 4; y < 7; y++) w.set(2, y, 0, B.STONE);
  const p = new Player(w, { x: 0.5, y: 4.0001, z: 0.5 });
  p.vel.x = 4;
  p.move("x", 4);
  assert.ok(p.pos.x <= 1.700001);
  assert.ok(!p.collides(p.pos.x, p.pos.y, p.pos.z));
  assert.equal(p.vel.x, 0);
});
test("fall damage begins beyond three blocks", () => {
  const w = new World({ type: "Superflat" }),
    p = new Player(w, { x: 0.5, y: 10, z: 0.5 });
  for (let i = 0; i < 40 && !p.onGround; i++) p.tick(new Set());
  assert.equal(p.health, 17);
});
test("crafting patterns trim empty offsets and consume exact quantities", () => {
  const inv = new Inventory();
  inv.grid[1] = { id: B.OAK_LOG, count: 2 };
  assert.equal(findRecipe(inv.grid, 2).out, B.OAK_PLANKS);
  assert.equal(craft(inv, 2), true);
  assert.equal(inv.cursor.count, 4);
  assert.equal(inv.grid[1].count, 1);
  inv.close();
  assert.equal(inv.slots.filter(Boolean).length, 2);
  inv.grid[0] = { id: B.OAK_PLANKS, count: 1 };
  inv.grid[1] = { id: B.BIRCH_PLANKS, count: 1 };
  inv.grid[2] = { id: B.OAK_PLANKS, count: 1 };
  inv.grid[3] = { id: B.OAK_PLANKS, count: 1 };
  assert.equal(findRecipe(inv.grid, 2).out, B.CRAFTING);
});
test("tool tiers enforce ore drops and mining durations", () => {
  assert.equal(blockDrop(B.DIAMOND_ORE, "wooden_pickaxe"), null);
  assert.equal(blockDrop(B.DIAMOND_ORE, "iron_pickaxe"), "diamond");
  assert.equal(miningTime(B.OAK_LOG, null), 3);
  assert.ok(miningTime(B.STONE, "wooden_pickaxe") < miningTime(B.STONE, null));
  assert.equal(miningTime(B.BEDROCK, null), Infinity);
});
test("empty-hand mining is defined for every block, including leaves, glass and plants", () => {
  for (const b of blocks.filter(Boolean)) {
    const duration = miningTime(b.id, undefined);
    assert.ok(duration === Infinity || Number.isFinite(duration), b.key);
    assert.ok(duration > 0, b.key);
  }
  assert.ok(Math.abs(miningTime(B.OAK_LEAVES, undefined) - 0.3) < 1e-8);
  assert.ok(Math.abs(miningTime(B.GLASS, undefined) - 0.45) < 1e-8);
  assert.equal(miningTime(B.POPPY, undefined), 0.05);
});
test("right click splits a stack and distributes one item", () => {
  const inv = new Inventory();
  inv.add(B.DIRT, 5);
  inv.click(inv.slots, 0, true);
  assert.equal(inv.cursor.count, 3);
  assert.equal(inv.slots[0].count, 2);
  inv.click(inv.slots, 1, true);
  assert.equal(inv.slots[1].count, 1);
  assert.equal(inv.cursor.count, 2);
});
test("shift crafting fills inventory stacks while preserving the cursor", () => {
  const inv = new Inventory();
  inv.grid[0] = { id: B.OAK_LOG, count: 20 };
  inv.cursor = { id: B.DIRT, count: 2 };
  assert.equal(craft(inv, 2, true), true);
  assert.equal(inv.slots[0].count, 64);
  assert.equal(inv.slots[1].count, 16);
  assert.deepEqual(inv.cursor, { id: B.DIRT, count: 2 });
  assert.equal(inv.grid[0], null);
  inv.slots = Array.from({ length: 36 }, () => ({ id: B.STONE, count: 64 }));
  inv.grid[0] = { id: B.OAK_LOG, count: 1 };
  assert.equal(craft(inv, 2, true), false);
  assert.equal(inv.grid[0].count, 1);
});
test("quick transfer preserves overflow, and pick block never fabricates Survival items", () => {
  const inv = new Inventory(),
    chest = [{ id: B.DIRT, count: 63 }];
  inv.slots[0] = { id: B.DIRT, count: 8 };
  assert.equal(inv.transfer(inv.slots, 0, chest), true);
  assert.equal(chest[0].count, 64);
  assert.equal(inv.slots[0].count, 7);
  assert.equal(inv.pick(B.STONE, false), false);
  inv.slots[20] = { id: B.OAK_PLANKS, count: 12 };
  assert.equal(inv.pick(B.OAK_PLANKS, false), true);
  assert.equal(inv.held.count, 12);
  assert.equal(inv.slots[20].id, B.DIRT);
  assert.equal(inv.pick(B.STONE, true), true);
  assert.equal(inv.held.id, B.STONE);
});
import { computeLighting } from "../src/lighting.js";
test("gravel produces flint instead of duplicating the gravel drop", () => {
  assert.equal(
    blockDrop(B.GRAVEL, undefined, () => 0),
    "flint",
  );
  assert.equal(
    blockDrop(B.GRAVEL, undefined, () => 0.1),
    B.GRAVEL,
  );
  assert.equal(
    blockDrop(B.GRAVEL, "iron_shovel", () => 0.99),
    B.GRAVEL,
  );
});
test("right click swaps a different carried stack and damaged tools retain their own durability", () => {
  const inv = new Inventory();
  inv.slots[0] = { id: B.DIRT, count: 32 };
  inv.cursor = { id: B.STONE, count: 8 };
  inv.click(inv.slots, 0, true);
  assert.deepEqual(inv.slots[0], { id: B.STONE, count: 8 });
  assert.deepEqual(inv.cursor, { id: B.DIRT, count: 32 });
  inv.slots[1] = { id: "wooden_pickaxe", count: 1, durability: 24 };
  inv.cursor = { id: "wooden_pickaxe", count: 1, durability: 57 };
  inv.click(inv.slots, 1);
  assert.equal(inv.slots[1].durability, 57);
  assert.equal(inv.cursor.durability, 24);
  inv.click(inv.slots, 1, true);
  assert.equal(inv.slots[1].durability, 24);
  assert.equal(inv.cursor.durability, 57);
});
test("skylight is blocked by an enclosed roof while a torch illuminates the room", () => {
  const w = new World({ type: "Superflat" });
  for (let x = 3; x <= 9; x++)
    for (let z = 3; z <= 9; z++) {
      w.set(x, 9, z, B.STONE);
      if (x === 3 || x === 9 || z === 3 || z === 9)
        for (let y = 4; y < 9; y++) w.set(x, y, z, B.STONE);
    }
  w.set(6, 5, 6, B.TORCH);
  const ch = computeLighting(w.generate(0, 0));
  const i = ((5 - MIN_Y) * 16 + 6) * 16 + 6;
  assert.equal(ch.sky[i], 0);
  assert.equal(ch.light[i], 14);
  const j = ((5 - MIN_Y) * 16 + 7) * 16 + 6;
  assert.equal(ch.light[j], 13);
});
test("held blocks never masquerade as harvesting tools", () => {
  assert.equal(miningTime(B.OAK_PLANKS, B.OAK_PLANKS), 3);
  assert.equal(miningTime(B.STONE, B.COBBLE), 7.5);
});
test("ocean-origin seeds find a dry safe spawn", () => {
  const w = new World({ seed: "forest" }),
    p = w.spawn();
  assert.notEqual(w.get(p.x, p.y + 0.5, p.z), B.WATER);
  assert.ok(p.y > 62);
});
test("placed water spreads over a floor with decreasing levels and drains after source removal", () => {
  const w = new World({ type: "Superflat" });
  w.set(5, 4, 5, B.WATER);
  for (let i = 0; i < 45; i++) w.tick();
  assert.equal(w.get(6, 4, 5), B.WATER);
  assert.equal(w.fluidLevels.get("6,4,5"), 1);
  assert.equal(w.get(13, 4, 5), 0);
  w.set(5, 4, 5, 0);
  for (let i = 0; i < 150; i++) w.tick();
  assert.equal(w.get(6, 4, 5), 0);
});
test("water creates a falling column and flows after reaching solid ground", () => {
  const w = new World({ type: "Superflat" });
  w.set(6, 8, 6, B.WATER);
  for (let i = 0; i < 100; i++) w.tick();
  assert.equal(w.get(6, 5, 6), B.WATER);
  assert.equal(w.fluidLevels.get("6,5,6"), 8);
  assert.equal(w.get(7, 4, 6), B.WATER);
});
test("water touching source lava produces obsidian", () => {
  const w = new World({ type: "Superflat" });
  w.set(5, 4, 5, B.LAVA);
  w.set(6, 4, 5, B.WATER);
  for (let i = 0; i < 40; i++) w.tick();
  assert.equal(w.get(5, 4, 5), B.OBSIDIAN);
});
test("closing a full inventory returns overflow instead of deleting items", () => {
  const inv = new Inventory();
  for (let i = 0; i < 36; i++) inv.slots[i] = { id: B.STONE, count: 64 };
  inv.cursor = { id: B.OAK_LOG, count: 3 };
  assert.deepEqual(inv.close(), [{ id: B.OAK_LOG, count: 3 }]);
});
test("tool durability is preserved by inventory transfers", () => {
  const inv = new Inventory();
  inv.add("iron_pickaxe", 1, { durability: 42 });
  assert.equal(inv.slots[0].durability, 42);
  inv.grid[0] = { id: "wooden_pickaxe", count: 1, durability: 12 };
  inv.close();
  assert.ok(
    inv.slots.some((s) => s?.durability === 12),
    "closing the crafting grid does not repair a damaged tool",
  );
  inv.cursor = inv.slots[0];
  inv.slots[0] = null;
  inv.close();
  assert.equal(inv.slots[0].durability, 42);
});
test("emptying a dead player's inventory includes equipment, crafting and cursor exactly once", () => {
  const inv = new Inventory();
  inv.slots[0] = { id: 5, count: 16 };
  inv.armor[0] = { id: "iron_helmet", count: 1, durability: 100 };
  inv.offhand = { id: 39, count: 8 };
  inv.grid[0] = { id: 7, count: 5 };
  inv.cursor = { id: "wooden_pickaxe", count: 1, durability: 12 };
  const drops = inv.empty();
  assert.equal(
    drops.reduce((sum, s) => sum + s.count, 0),
    31,
  );
  assert.ok(drops.some((s) => s.id === "iron_helmet" && s.durability === 100));
  assert.ok(
    drops.some((s) => s.id === "wooden_pickaxe" && s.durability === 12),
  );
  assert.deepEqual(inv.empty(), []);
  assert.ok(inv.slots.every((s) => s === null));
  assert.ok(inv.armor.every((s) => s === null));
});
test("an autosave keeps crafting and cursor stacks, including damaged tools", () => {
  const inv = new Inventory();
  inv.grid[0] = { id: 5, count: 16 };
  inv.cursor = { id: "wooden_pickaxe", count: 1, durability: 12 };
  const restored = new Inventory();
  restored.restore(structuredClone(inv.serialize()));
  assert.deepEqual(restored.grid[0], inv.grid[0]);
  assert.deepEqual(restored.cursor, inv.cursor);
  assert.deepEqual(restored.close(), []);
  assert.ok(restored.slots.some((s) => s?.id === 5 && s.count === 16));
  assert.ok(
    restored.slots.some(
      (s) => s?.id === "wooden_pickaxe" && s.durability === 12,
    ),
  );
});
import { boxesFor, raycastWorld } from "../src/shapes.js";
test("slab collision lands at half height, without using a full cube", () => {
  const w = new World({ type: "Superflat" });
  w.set(0, 4, 0, B.OAK_SLAB);
  const p = new Player(w, { x: 0.5, y: 6, z: 0.5 });
  for (let i = 0; i < 30 && !p.onGround; i++) p.tick(new Set());
  assert.ok(Math.abs(p.pos.y - 4.5) < 0.001);
  assert.ok(!p.collides(p.pos.x, p.pos.y, p.pos.z));
});
test("walking automatically steps onto a half slab", () => {
  const w = new World({ type: "Superflat" });
  w.set(1, 4, 0, B.OAK_SLAB);
  const p = new Player(w, { x: 0.5, y: 4.00001, z: 0.5 });
  p.onGround = true;
  for (let i = 0; i < 8; i++) p.tick(new Set(["KeyD"]));
  assert.ok(p.pos.x > 1);
  assert.ok(Math.abs(p.pos.y - 4.5) < 0.001);
});
test("door opening rotates its collision shape and is saved", () => {
  const w = new World({ type: "Superflat" });
  w.set(0, 4, 0, B.OAK_DOOR);
  w.setState(0, 4, 0, { facing: 0, open: true });
  const b = boxesFor(w, 0, 4, 0)[0];
  assert.equal(b[3] - b[0], 0.1875);
  const r = new World(w.meta);
  r.restore(w.serialize());
  assert.equal(r.states.get("0,4,0").open, true);
});
test("raycasting skips the empty half of a slab", () => {
  const w = new World({ type: "Superflat" });
  w.set(0, 4, -2, B.OAK_SLAB);
  assert.equal(
    raycastWorld(w, { x: 0.5, y: 4.75, z: 0.5 }, { x: 0, y: 0, z: -1 }, 5),
    null,
  );
  assert.equal(
    raycastWorld(w, { x: 0.5, y: 4.25, z: 0.5 }, { x: 0, y: 0, z: -1 }, 5).id,
    B.OAK_SLAB,
  );
});
test("replacing a container clears its block inventory and spills contents", () => {
  const w = new World({ type: "Superflat" });
  w.set(0, 4, 0, B.FURNACE);
  w.containers.set("0,4,0", {
    type: "furnace",
    slots: [{ id: "raw_iron", count: 3 }, null, null],
  });
  let count = 0;
  w.onDrop = (id, pos, n) => (count += n);
  w.set(0, 4, 0, B.CHEST);
  assert.equal(w.containers.has("0,4,0"), false);
  assert.equal(count, 3);
});
test("breaking either half of a door removes the whole door", () => {
  const w = new World({ type: "Superflat" });
  w.set(0, 4, 0, B.OAK_DOOR);
  w.set(0, 5, 0, B.OAK_DOOR_UPPER);
  w.set(0, 5, 0, 0);
  assert.equal(w.get(0, 4, 0), 0);
});
