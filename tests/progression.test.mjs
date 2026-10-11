import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { World } from "../src/world.js";
import { B, blocks, items, blockDrop } from "../src/blocks.js";
import { Player } from "../src/player.js";
import { Entities } from "../src/entities.js";
import { Projectiles } from "../src/projectiles.js";
import { fortressInRegion, inFortress } from "../src/fortresses.js";
import {
  tickBlazeSpawners,
  endermanStaredAt,
  teleportEnderman,
  tickProgressionMob,
  spawnSpace,
} from "../src/progression-mobs.js";
import {
  cropTexture,
  cropDrops,
  boneMeal,
  randomTickBlock,
} from "../src/agriculture.js";
import {
  findRecipe,
  Inventory,
  smelting,
  takeCraftingResult,
} from "../src/inventory.js";
import { computeLighting } from "../src/lighting.js";
import { igniteFire, tickFire } from "../src/fire.js";
import { Game } from "../src/main.js";
import { boxesFor } from "../src/shapes.js";

function game(dimension = "overworld") {
  const world = new World({
    seed: "fortress-audit",
    type: "Superflat",
    difficulty: "Normal",
    dimension,
    structures: false,
    randomTickSpeed: 0,
  });
  const g = {
    world,
    player: new Player(world, { x: 8.5, y: 4, z: 10.5 }),
    renderer: {
      scene: new THREE.Scene(),
      texture: () => new THREE.Texture(),
      sunlight: { value: 1 },
      settings: {},
      animatedItemMeshes: new Set(),
      spriteParticles() {},
      swingHand() {},
      blockItemMesh: () =>
        new THREE.Mesh(
          new THREE.BoxGeometry(0.25, 0.25, 0.25),
          new THREE.MeshBasicMaterial(),
        ),
      spriteItemMesh: () =>
        new THREE.Mesh(
          new THREE.BoxGeometry(0.2, 0.2, 0.2),
          new THREE.MeshBasicMaterial(),
        ),
    },
    audio: {
      events: [],
      play(...a) {
        this.events.push(a);
      },
    },
    ui: { refreshHUD() {} },
  };
  g.entities = new Entities(g);
  g.projectiles = new Projectiles(g);
  return g;
}
function room(w, x = 8, z = 8, y = 60, r = 12) {
  for (let dz = -r; dz <= r; dz++)
    for (let dx = -r; dx <= r; dx++)
      for (let h = 0; h < 7; h++)
        w.set(x + dx, y + h, z + dz, h === 0 ? B.NETHER_BRICKS : B.AIR);
}
function structureWorld(seed = "fortress-audit") {
  const w = new World({ seed, dimension: "nether" });
  let f;
  for (let r = -1; r <= 1 && !f; r++)
    for (let s = -1; s <= 1 && !f; s++) f = fortressInRegion(w, r, s);
  assert.ok(f);
  const minX = Math.min(...f.pieces.map((p) => p.bounds[0])),
    maxX = Math.max(...f.pieces.map((p) => p.bounds[2])),
    minZ = Math.min(...f.pieces.map((p) => p.bounds[1])),
    maxZ = Math.max(...f.pieces.map((p) => p.bounds[3]));
  const chunks = [];
  for (let z = Math.floor(minZ / 16); z <= Math.floor(maxZ / 16); z++)
    for (let x = Math.floor(minX / 16); x <= Math.floor(maxX / 16); x++)
      chunks.push([x, z]);
  return { w, f, chunks, minX, maxX, minZ, maxZ };
}
test("fortress generation crosses positive and negative chunk boundaries identically in either order", () => {
  for (const seed of ["fortress-audit", "fortress-positive"]) {
    const { w, f, chunks } = structureWorld(seed),
      other = new World(w.meta);
    for (const c of chunks) w.generate(...c);
    for (const c of [...chunks].reverse()) other.generate(...c);
    for (const c of chunks)
      assert.deepEqual(w.generate(...c).data, other.generate(...c).data);
    assert.deepEqual([...w.states].sort(), [...other.states].sort());
    assert.deepEqual([...w.containers].sort(), [...other.containers].sort());
    for (const at of f.spawners) {
      assert.equal(w.get(...at), B.SPAWNER);
      assert.equal(w.states.get(at.join(",")).mob, "blaze");
    }
    assert.equal(f.spawners.length, 2);
    assert.ok(w.containers.size >= 4);
    assert.ok(inFortress(w, { x: f.x, y: f.y + 1, z: f.z }));
  }
});
test("fortress paths connect the central crossing to both spawners, every chest and the wart garden", () => {
  const a = structureWorld(),
    { w, f, chunks, minX, maxX, minZ, maxZ } = a;
  for (const c of chunks) w.generate(...c);
  const p = new Player(w, { x: f.x + 0.5, y: f.y + 1, z: f.z + 0.5 });
  const visited = new Set(),
    queue = [[f.x, f.y + 1, f.z]];
  const valid = (x, y, z) =>
    !p.collides(x + 0.5, y, z + 0.5) && p.supported(x + 0.5, y, z + 0.5);
  assert.ok(valid(...queue[0]));
  visited.add(queue[0].join(","));
  for (let i = 0; i < queue.length; i++) {
    const [x, y, z] = queue[i];
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      for (const dy of [-1, 0, 1]) {
        const pos = [x + dx, y + dy, z + dz],
          key = pos.join(",");
        if (
          visited.has(key) ||
          pos[0] < minX ||
          pos[0] > maxX ||
          pos[2] < minZ ||
          pos[2] > maxZ ||
          pos[1] < f.y + 1 ||
          pos[1] > f.y + 7 ||
          !valid(...pos)
        )
          continue;
        visited.add(key);
        queue.push(pos);
      }
  }
  const reachable = (x, y, z) =>
    queue.some(
      (p) => Math.hypot(p[0] - x, p[2] - z) <= 2.5 && Math.abs(p[1] - y) <= 2,
    );
  for (const at of f.spawners)
    assert.ok(reachable(...at), "unreachable spawner " + at);
  for (const [key] of w.containers)
    assert.ok(
      reachable(...key.split(",").map(Number)),
      "unreachable chest " + key,
    );
  const wart = [...w.states].filter(
    ([key, s]) =>
      s.age === 3 && w.get(...key.split(",").map(Number)) === B.NETHER_WART,
  );
  assert.ok(wart.length >= 24);
  assert.ok(wart.some(([k]) => reachable(...k.split(",").map(Number))));
});
test("destroyed fortress spawners and looted chests persist across regeneration and saving", () => {
  const { w, f, chunks } = structureWorld();
  for (const c of chunks) w.generate(...c);
  const removed = f.spawners[0],
    kept = f.spawners[1],
    chest = [...w.containers.keys()][0];
  w.set(...removed, B.AIR);
  w.states.get(kept.join(",")).delay = 417;
  w.containers.get(chest).slots.fill(null);
  const restored = new World(w.meta);
  restored.restore(w.serialize());
  for (const c of [...chunks].reverse()) restored.generate(...c);
  assert.equal(restored.get(...removed), B.AIR);
  assert.ok(!restored.states.has(removed.join(",")));
  assert.equal(restored.states.get(kept.join(",")).delay, 417);
  assert.ok(restored.containers.get(chest).slots.every((s) => s === null));
  assert.equal(
    fortressInRegion(
      new World({ dimension: "nether", structures: false }),
      0,
      0,
    ),
    null,
  );
});
test("Nether wart plants only on soul sand, grows in darkness through three art stages and rejects bone meal", () => {
  const g = game("nether"),
    w = g.world;
  room(w);
  w.set(8, 60, 8, B.SOUL_SAND);
  g.target = { x: 8, y: 60, z: 8, id: B.SOUL_SAND, normal: { y: 1 } };
  g.ui.state = "playing";
  g.useCooldown = 0;
  g.player.inventory.slots[0] = { id: "nether_wart", count: 3 };
  g.plantCrop = Game.prototype.plantCrop;
  Game.prototype.use.call(g);
  assert.equal(w.get(8, 61, 8), B.NETHER_WART);
  assert.equal(g.player.inventory.held.count, 2);
  assert.equal(cropTexture(w, 8, 61, 8, B.NETHER_WART), "nether_wart_stage0");
  for (let i = 0; i < 3; i++)
    randomTickBlock(w, 8, 61, 8, B.NETHER_WART, () => 0);
  assert.equal(w.states.get("8,61,8").age, 3);
  assert.equal(cropTexture(w, 8, 61, 8, B.NETHER_WART), "nether_wart_stage2");
  assert.equal(boneMeal(w, 8, 61, 8), false);
  assert.deepEqual(
    cropDrops(w, 8, 61, 8, B.NETHER_WART, () => 0.99),
    [{ id: "nether_wart", count: 4 }],
  );
  assert.deepEqual(boxesFor(w, 8, 61, 8, B.NETHER_WART, true), []);
  w.set(8, 60, 8, B.NETHERRACK);
  assert.equal(w.get(8, 61, 8), B.AIR);
});
test("blaze rods, pearls and netherrack form the actual Eye and Nether brick recipes with conserved inputs", () => {
  for (const [grid, width, id, count] of [
    [[{ id: "blaze_rod", count: 1 }], 2, "blaze_powder", 2],
    [
      [
        { id: "ender_pearl", count: 1 },
        { id: "blaze_powder", count: 1 },
      ],
      2,
      "ender_eye",
      1,
    ],
  ]) {
    const input = [...grid, ...Array(width * width - grid.length).fill(null)],
      recipe = findRecipe(input, width);
    assert.equal(recipe?.out, id);
    const inv = new Inventory();
    inv.grid = input;
    const out = takeCraftingResult(inv, width);
    assert.equal(out.count, count);
    assert.ok(input.every((s) => s === null));
  }
  assert.equal(smelting[B.NETHERRACK], "nether_brick");
  assert.equal(items.ender_pearl.stack, 16);
  assert.equal(blockDrop(B.SPAWNER, { id: "diamond_pickaxe" }), null);
});
test("a blaze spawner pauses outside sixteen blocks and on Peaceful, respects six nearby mobs and saves its timer", () => {
  const g = game("nether"),
    w = g.world;
  room(w);
  w.set(8, 61, 8, B.SPAWNER);
  w.setState(8, 61, 8, { mob: "blaze", delay: 1 });
  const s = w.states.get("8,61,8");
  g.player.pos = { x: 40, y: 61, z: 8 };
  tickBlazeSpawners(g.entities);
  assert.equal(s.delay, 1);
  g.player.pos = { x: 8, y: 61, z: 10 };
  w.meta.difficulty = "Peaceful";
  tickBlazeSpawners(g.entities);
  assert.equal(s.delay, 1);
  w.meta.difficulty = "Normal";
  tickBlazeSpawners(g.entities);
  assert.equal(s.delay, 0);
  for (let n = 0; n < 20 && !g.entities.mobs.length; n++)
    tickBlazeSpawners(g.entities);
  assert.ok(g.entities.mobs.length > 0 && g.entities.mobs.length <= 4);
  assert.ok(s.delay >= 200 && s.delay <= 799);
  while (g.entities.mobs.length < 6)
    g.entities.mob("blaze", { x: 8, y: 62, z: 8 });
  s.delay = 0;
  tickBlazeSpawners(g.entities);
  assert.equal(g.entities.mobs.length, 6);
  const restored = new World(w.meta);
  restored.restore(w.serialize());
  assert.equal(restored.states.get("8,61,8").delay, s.delay);
  g.entities.clear();
});
test("blazes charge for sixty ticks, shoot exactly three fireballs and wait one hundred ticks", () => {
  const g = game("nether");
  room(g.world);
  g.player.pos = { x: 8.5, y: 61, z: 14.5 };
  const e = g.entities.mob("blaze", { x: 8.5, y: 61, z: 4.5 });
  tickProgressionMob(g.entities, e, 10);
  assert.equal(e.blazeTimer, 60);
  assert.ok(e.charged);
  for (let n = 0; n < 59; n++) tickProgressionMob(g.entities, e, 10);
  assert.equal(g.projectiles.fireballs.length, 0);
  tickProgressionMob(g.entities, e, 10);
  assert.equal(g.projectiles.fireballs.length, 1);
  for (let n = 0; n < 12; n++) tickProgressionMob(g.entities, e, 10);
  assert.equal(g.projectiles.fireballs.length, 3);
  assert.equal(e.charged, true);
  for (let n = 0; n < 6; n++) tickProgressionMob(g.entities, e, 10);
  assert.equal(e.blazeTimer, 100);
  assert.equal(e.charged, false);
  const saved = g.entities.serialize();
  g.entities.restore(saved);
  assert.deepEqual(g.entities.serialize(), saved);
  g.entities.clear();
  g.projectiles.clear();
});
test("small fireballs sweep collisions, ignite exposed surfaces without explosions and preserve motion through saves", () => {
  const g = game("nether");
  room(g.world);
  g.player.pos = { x: 8.5, y: 61, z: 10.5 };
  const a = g.projectiles.smallFireball(
    new THREE.Vector3(8.5, 61.9, 6.5),
    new THREE.Vector3(0, 0, 1),
    { velocity: new THREE.Vector3(0, 0, 4) },
  );
  g.projectiles.tick();
  assert.equal(g.player.health, 15);
  assert.equal(g.player.fireTicks, 100);
  assert.equal(g.projectiles.fireballs.length, 0);
  g.world.set(4, 62, 4, B.NETHERRACK);
  g.projectiles.smallFireball(
    new THREE.Vector3(4.5, 65.5, 4.5),
    new THREE.Vector3(0, -1, 0),
    { velocity: new THREE.Vector3(0, -4, 0) },
  );
  g.projectiles.tick();
  assert.equal(g.world.get(4, 62, 4), B.NETHERRACK);
  assert.equal(g.world.get(4, 63, 4), B.FIRE);
  g.projectiles.smallFireball(
    new THREE.Vector3(3, 65, 3),
    new THREE.Vector3(1, 0, 0),
  );
  const data = g.projectiles.serialize();
  g.projectiles.restore(data);
  assert.deepEqual(g.projectiles.serialize(), data);
  g.projectiles.clear();
});
test("blaze rods require a player kill; enderman pearls are zero or one and combat state never repeats loot after load", () => {
  const g = game("nether"),
    drop = [];
  g.entities.drop = (id, count) => drop.push([id, count]);
  const previous = Math.random;
  Math.random = () => 0.99;
  try {
    const environmental = g.entities.mob("blaze", { x: 8, y: 62, z: 8 });
    g.entities.kill(environmental, false);
    assert.equal(drop.length, 0);
    assert.equal(g.player.xp, 0);
    const killed = g.entities.mob("blaze", { x: 8, y: 62, z: 8 });
    g.entities.kill(killed);
    assert.deepEqual(drop, [["blaze_rod", 1]]);
    assert.equal(g.player.xp, 10);
    const enderman = g.entities.mob("enderman", { x: 8, y: 62, z: 8 });
    g.entities.kill(enderman);
    assert.deepEqual(drop.at(-1), ["ender_pearl", 1]);
    assert.equal(g.player.xp, 15);
    const saved = g.entities.serialize();
    g.entities.restore(saved);
    for (const e of g.entities.mobs) g.entities.kill(e);
    assert.equal(drop.length, 2);
    assert.equal(g.player.xp, 15);
  } finally {
    Math.random = previous;
    g.entities.clear();
  }
});
test("endermen require direct eye contact and clear sight, freeze under a stare and cannot enter a two-block shelter", () => {
  const g = game("nether");
  room(g.world);
  g.player.pos = { x: 8.5, y: 61, z: 14.5 };
  g.player.pitch = Math.atan2(2.55 - g.player.eye, 10);
  const e = g.entities.mob("enderman", { x: 8.5, y: 61, z: 4.5 });
  assert.ok(endermanStaredAt(g.entities, e));
  for (let n = 0; n < 5; n++) tickProgressionMob(g.entities, e, 10);
  assert.ok(e.anger > 0);
  const pos = e.pos.clone();
  tickProgressionMob(g.entities, e, 10);
  assert.deepEqual(e.pos, pos);
  g.world.set(8, 62, 10, B.NETHER_BRICKS);
  g.world.set(8, 63, 10, B.NETHER_BRICKS);
  assert.equal(endermanStaredAt(g.entities, e), false);
  g.world.set(8, 63, 4, B.NETHER_BRICKS);
  assert.ok(g.entities.collides(e, e.pos));
  g.entities.clear();
});
test("enderman projectile immunity preserves health and arrows continue; safe teleports avoid water and snap interpolation", () => {
  const g = game();
  const e = g.entities.mob("enderman", { x: 8.5, y: 4, z: 6.5 });
  g.entities.rangedHit(e, 20, new THREE.Vector3(0, 0, 1));
  assert.equal(e.health, 40);
  assert.equal(e.anger, 0);
  const from = e.pos.clone(),
    health = e.health;
  g.projectiles.arrow(
    from.clone().add(new THREE.Vector3(0, 1, -3)),
    new THREE.Vector3(0, 0, 5),
  );
  g.projectiles.tick();
  assert.equal(e.health, health);
  assert.equal(g.projectiles.arrows.length, 1);
  const sequence = [0.55, 0.55, 0.5];
  let n = 0;
  assert.ok(teleportEnderman(g.entities, e, null, () => sequence[n++ % 3]));
  assert.deepEqual(e.pos, e.prev);
  assert.deepEqual(e.pos, e.group.position);
  assert.equal(g.entities.collides(e, e.pos), false);
  g.entities.clear();
  g.projectiles.clear();
});
test("night enderman spawn space requires three clear blocks and no block light, while daytime open sky is rejected", () => {
  const g = game(),
    pos = new THREE.Vector3(8.5, 4, 8.5);
  computeLighting(g.world.generate(0, 0), g.world);
  assert.equal(spawnSpace(g.entities, pos, "enderman"), false);
  g.world.time = 18000;
  assert.ok(spawnSpace(g.entities, pos, "enderman"));
  g.world.set(8, 6, 8, B.STONE);
  assert.equal(spawnSpace(g.entities, pos, "enderman"), false);
  g.world.set(8, 6, 8, B.AIR);
  g.world.set(9, 4, 8, B.TORCH);
  computeLighting(g.world.generate(0, 0), g.world);
  assert.equal(spawnSpace(g.entities, pos, "enderman"), false);
});
test("fire persists on netherrack, expires on ordinary stone, extinguishes in water and burning persists after saving", () => {
  const g = game("nether");
  room(g.world);
  g.world.set(8, 60, 8, B.NETHERRACK);
  assert.ok(igniteFire(g.world, 8, 61, 8));
  g.world.setState(8, 61, 8, { age: 15 });
  tickFire(g.world, 8, 61, 8, () => 0);
  assert.equal(g.world.get(8, 61, 8), B.FIRE);
  g.world.set(8, 60, 8, B.STONE);
  tickFire(g.world, 8, 61, 8, () => 0);
  assert.equal(g.world.get(8, 61, 8), B.AIR);
  g.player.fireTicks = 41;
  g.player.tickVitals(false, false);
  assert.equal(g.player.health, 19);
  const saved = g.player.serialize();
  const other = new Player(g.world, g.player.pos);
  other.restore(saved);
  assert.equal(other.fireTicks, 40);
  other.tickVitals(true, false);
  assert.equal(other.fireTicks, 0);
});
