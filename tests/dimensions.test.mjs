import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import { World, index } from "../src/world.js";
import { B } from "../src/blocks.js";
import { Player } from "../src/player.js";
import { Dimensions } from "../src/dimensions.js";
import { dimensionType, portalCoordinates } from "../src/dimension-types.js";
import { netherBiomes } from "../src/nether.js";
import {
  ignitePortal,
  portalCell,
  portalRectangle,
  updatePortal,
  findPortal,
  createPortal,
  portalArrival,
  touchingPortal,
  PortalController,
} from "../src/portals.js";
import { Game } from "../src/main.js";
import { computeLighting } from "../src/lighting.js";
import { VoxelRenderer } from "../src/render.js";
import { SleepController } from "../src/sleep.js";
import { emptyBucket } from "../src/buckets.js";
import { fluidDelay, fluidStep } from "../src/fluids.js";
import { precipitationKind } from "../src/weather.js";
import { Entities } from "../src/entities.js";
import { boxesFor } from "../src/shapes.js";

function frame(
  world,
  x = 14,
  y = 5,
  z = -17,
  axis = "x",
  width = 2,
  height = 3,
  corners = false,
) {
  const rect = { x, y, z, axis, width, height };
  for (let v = -1; v <= height; v++)
    for (let u = -1; u <= width; u++) {
      const p = portalCell(rect, u, v),
        edge = v === -1 || v === height || u === -1 || u === width;
      world.set(
        p.x,
        p.y,
        p.z,
        edge && (corners || (u >= 0 && u < width) || (v >= 0 && v < height))
          ? B.OBSIDIAN
          : B.AIR,
      );
    }
  return rect;
}
const flat = () =>
  new World({ seed: "dimension-audit", type: "Superflat", randomTickSpeed: 0 });

test("old saves migrate without losing terrain, states, inventory, containers or pending motion", () => {
  const world = flat(),
    player = new Player(world, world.spawn());
  world.set(-17, 7, 15, B.CHEST);
  world.containers.set("-17,7,15", {
    type: "chest",
    slots: [{ id: "diamond", count: 7 }],
  });
  world.set(15, 12, -17, B.SAND);
  world.set(16, 6, -17, B.WATER);
  world.setState(-17, 7, 15, { facing: 2 });
  player.inventory.slots[0] = { id: "iron_pickaxe", count: 1, durability: 100 };
  const save = { ...world.serialize(), player: player.serialize() },
    session = Dimensions.restore(save);
  assert.equal(session.active, "overworld");
  assert.deepEqual(session.world.serialize().edits, save.edits);
  assert.deepEqual(session.world.serialize().containers, save.containers);
  assert.deepEqual(session.world.serialize().scheduled, save.scheduled);
  const migrated = { ...session.serialize(), player: save.player };
  assert.deepEqual(migrated.player.inventory, save.player.inventory);
  assert.equal(Dimensions.restore(migrated).world.get(-17, 7, 15), B.CHEST);
});
test("dimension saves isolate matching coordinates, fluids, falling entities, containers and local populations", () => {
  const overworld = flat(),
    session = new Dimensions(overworld);
  overworld.set(15, 6, -17, B.CHEST);
  overworld.containers.set("15,6,-17", {
    type: "chest",
    slots: [{ id: "diamond", count: 3 }],
  });
  overworld.meta.entities = { mobs: [{ type: "cow" }] };
  overworld.meta.projectiles = [{ owner: "overworld" }];
  const nether = session.destination("nether");
  assert.equal(nether.meta.entities, undefined);
  assert.equal(nether.meta.projectiles, undefined);
  session.enter(nether);
  nether.set(15, 6, -17, B.WATER);
  nether.meta.entities = { mobs: [{ type: "future-nether-mob" }] };
  nether.set(15, 20, -17, B.SAND);
  nether.tick();
  nether.tick();
  const saved = JSON.parse(JSON.stringify(session.serialize())),
    restored = Dimensions.restore(saved);
  assert.equal(restored.active, "nether");
  assert.equal(restored.world.get(15, 6, -17), B.WATER);
  assert.deepEqual(
    restored.world.falling.serialize(),
    nether.falling.serialize(),
  );
  const home = restored.destination("overworld");
  assert.equal(home.get(15, 6, -17), B.CHEST);
  assert.equal(home.containers.get("15,6,-17").slots[0].count, 3);
  assert.equal(home.meta.entities.mobs[0].type, "cow");
  assert.equal(home.meta.projectiles[0].owner, "overworld");
  assert.equal(restored.world.containers.has("15,6,-17"), false);
});
test("shared time and rules follow travel while each dimension retains its own simulation clock", () => {
  const world = flat(),
    session = new Dimensions(world);
  world.time = 20000;
  world.tickCount = 50;
  world.meta.waterSourceConversion = false;
  const nether = session.destination("nether");
  session.enter(nether);
  assert.equal(nether.time, 20000);
  assert.equal(nether.meta.waterSourceConversion, false);
  nether.tick();
  nether.meta.difficulty = "Hard";
  nether.meta.playersNetherPortalDefaultDelay = 100;
  const home = session.destination("overworld");
  assert.equal(home.time, 20001);
  assert.equal(home.tickCount, 50);
  assert.equal(home.meta.difficulty, "Hard");
  assert.equal(home.meta.playersNetherPortalDefaultDelay, 100);
});
test("Nether and End build bounds and portal scaling include negative coordinates and border clamping", () => {
  assert.deepEqual(
    portalCoordinates({ x: -17.5, y: 71.25, z: 15.5 }, "overworld", "nether"),
    { x: -3, y: 71.25, z: 1 },
  );
  assert.equal(
    portalCoordinates({ x: 9000000, y: 64, z: -9000000 }, "nether", "overworld")
      .x,
    29999983,
  );
  assert.equal(dimensionType("minecraft:the_nether").id, "nether");
  for (const dimension of ["nether", "end"]) {
    const world = new World({ dimension });
    assert.equal(world.set(0, -1, 0, B.STONE), false);
    assert.equal(world.set(0, 256, 0, B.STONE), false);
    assert.equal(world.set(0, 255, 0, B.STONE), true);
    assert.equal(world.hasSky, false);
    assert.equal(world.lightAt(0, 300, 0), 0);
    assert.equal(world.canSeeSky(0, 255, 0), false);
  }
});
test("Nether generation is repeatable across chunk order, has roof/floor bedrock, lava and five biome regions", () => {
  const a = new World({ dimension: "nether", seed: "dimension-audit" }),
    b = new World({ dimension: "nether", seed: "dimension-audit" });
  a.generate(0, -1);
  a.generate(-1, -1);
  b.generate(-1, -1);
  b.generate(0, -1);
  assert.deepEqual(a.generate(0, -1).data, b.generate(0, -1).data);
  for (let x = -16; x < 16; x++)
    for (let z = -16; z < 0; z++) {
      assert.equal(a.get(x, 0, z), B.BEDROCK);
      assert.equal(a.get(x, 127, z), B.BEDROCK);
      assert.equal(a.get(x, 128, z), 0);
    }
  const seen = new Set();
  for (let x = -3000; x <= 3000; x += 100)
    for (let z = -3000; z <= 3000; z += 100) seen.add(a.biome(x, z));
  assert.deepEqual(seen, new Set(netherBiomes));
  let lava = 0;
  for (let cz = -2; cz <= 2; cz++)
    for (let cx = -2; cx <= 2; cx++)
      for (const id of a.generate(cx, cz).data) if (id === B.LAVA) lava++;
  assert.ok(lava > 1000);
});
test("End terrain has a central end-stone island, intervening void and independent outer islands", () => {
  const world = new World({ dimension: "end", seed: "dimension-audit" });
  assert.equal(world.get(0, 60, 0), B.END_STONE);
  assert.equal(
    world.generate(30, 0).data.some((id) => id !== 0),
    false,
  );
  let count = 0;
  for (let cx = 66; cx < 78; cx++)
    if (world.generate(cx, 0).data.some((id) => id === B.END_STONE)) count++;
  assert.ok(count > 0);
});
test("both portal axes and 23 by 23 outer frames activate with optional corners across chunk boundaries", () => {
  for (const axis of ["x", "z"])
    for (const [width, height] of [
      [2, 3],
      [21, 21],
    ]) {
      const world = flat(),
        rect = frame(world, 15, 5, -17, axis, width, height);
      assert.deepEqual(ignitePortal(world, rect.x, rect.y, rect.z), rect);
      assert.deepEqual(
        portalRectangle(world, rect.x, rect.y + height - 1, rect.z, axis),
        rect,
      );
      for (let v = 0; v < height; v++)
        for (let u = 0; u < width; u++) {
          const p = portalCell(rect, u, v);
          assert.equal(world.get(p.x, p.y, p.z), B.NETHER_PORTAL);
          assert.equal(world.states.get(`${p.x},${p.y},${p.z}`).axis, axis);
        }
    }
});
test("invalid dimensions, missing sides, filled interiors and horizontal obsidian do not activate", () => {
  for (const [width, height] of [
    [1, 3],
    [2, 2],
    [22, 3],
    [2, 22],
  ]) {
    const world = flat();
    frame(world, 0, 5, 0, "x", width, height);
    assert.equal(ignitePortal(world, 0, 5, 0), null);
  }
  for (const p of [
    [-1, 6, 0],
    [1, 6, 0],
    [0, 4, 0],
    [0, 8, 0],
  ]) {
    const world = flat();
    frame(world, 0, 5, 0);
    world.set(...p, p[0] === 1 ? B.STONE : B.AIR);
    assert.equal(ignitePortal(world, 0, 5, 0), null);
  }
  const end = new World({ dimension: "end" });
  frame(end, 0, 70, 0);
  assert.equal(ignitePortal(end, 0, 70, 0), null);
});
test("breaking a shared portal side or filling an interior collapses its entire connected sheet", () => {
  for (const axis of ["x", "z"])
    for (const interior of [false, true]) {
      const world = flat(),
        rect = frame(world, 15, 5, -17, axis, 5, 6);
      ignitePortal(world, rect.x, rect.y, rect.z);
      const p = portalCell(rect, interior ? 1 : -1, 2);
      world.set(p.x, p.y, p.z, interior ? B.STONE : B.AIR);
      updatePortal(world, rect.x, rect.y, rect.z);
      assert.equal(findPortal(world, rect), null);
      for (const [pos, id] of world.edits)
        assert.notEqual(id, B.NETHER_PORTAL, pos);
    }
});
test("portal searches use destination radius and three dimensional distance, ignoring incomplete sheets", () => {
  const world = flat(),
    a = frame(world, 10, 5, 0),
    b = frame(world, 3, 30, 0);
  ignitePortal(world, a.x, a.y, a.z);
  ignitePortal(world, b.x, b.y, b.z);
  assert.deepEqual(findPortal(world, { x: 0, y: 5, z: 0 }), a);
  world.set(a.x + 1, a.y + 1, a.z, B.AIR);
  assert.deepEqual(findPortal(world, { x: 0, y: 5, z: 0 }), b);
  assert.equal(findPortal(world, { x: 200, y: 5, z: 0 }), null);
  const nether = new World({ dimension: "nether", seed: "dimension-audit" }),
    n = frame(nether, 40, 150, 0);
  ignitePortal(nether, n.x, n.y, n.z);
  assert.equal(findPortal(nether, { x: 0, y: 150, z: 0 }), null);
});
test("destination portal generation finds grounded air or provides a forced obsidian platform", () => {
  for (const [dimension, target, axis] of [
    ["overworld", { x: -17, y: 4, z: 15 }, "x"],
    ["nether", { x: 15, y: 65, z: -17 }, "z"],
    ["nether", { x: -17, y: 240, z: 15 }, "x"],
  ]) {
    const world = new World({
        dimension,
        seed: "dimension-audit",
        type: "Superflat",
      }),
      rect = createPortal(world, target, axis);
    assert.deepEqual(findPortal(world, rect), rect);
    const player = new Player(world, {
      x: rect.x + (axis === "x" ? 1 : 0.5),
      y: rect.y,
      z: rect.z + (axis === "z" ? 1 : 0.5),
    });
    assert.equal(
      player.collides(player.pos.x, player.pos.y, player.pos.z),
      false,
    );
    assert.ok(player.supported(player.pos.x, player.pos.y, player.pos.z));
    assert.deepEqual(touchingPortal(world, player), rect);
  }
});
test("portal arrival preserves relative offset and rotates yaw and motion between perpendicular frames", () => {
  const source = { x: 0, y: 5, z: 0, axis: "x", width: 4, height: 5 },
    destination = { x: -17, y: 70, z: 15, axis: "z", width: 4, height: 5 };
  const player = {
    pos: { x: 2, y: 6, z: 0.5 },
    vel: { x: 0.2, y: 0.1, z: -0.3 },
    width: 0.6,
    height: 1.8,
    yaw: 0.4,
  };
  const arrival = portalArrival(source, destination, player);
  assert.deepEqual(arrival.position, { x: -16.5, y: 71, z: 17 });
  assert.equal(arrival.yaw, 0.4 + Math.PI / 2);
  assert.deepEqual(arrival.velocity, { x: 0.3, y: 0.1, z: 0.2 });
});
test("survival portal requires eighty ticks, aborts gradually and cooldown waits for leaving the sheet", () => {
  const world = flat(),
    rect = frame(world, 0, 5, 0);
  ignitePortal(world, 0, 5, 0);
  const player = new Player(world, { x: 1, y: 5, z: 0.5 }),
    trips = [],
    controller = new PortalController({
      world,
      player,
      travel: (...args) => trips.push(args),
    });
  for (let i = 0; i < 79; i++) controller.tick();
  assert.equal(trips.length, 0);
  controller.tick();
  assert.equal(trips.length, 1);
  assert.equal(player.portalCooldown, 300);
  for (let i = 0; i < 400; i++) controller.tick();
  assert.equal(trips.length, 1);
  assert.equal(player.portalCooldown, 300);
  player.pos.z = 3;
  for (let i = 0; i < 300; i++) controller.tick();
  assert.equal(player.portalCooldown, 0);
  player.pos.z = 0.5;
  for (let i = 0; i < 10; i++) controller.tick();
  assert.equal(controller.progress, 10);
  player.pos.z = 3;
  controller.tick();
  assert.equal(controller.progress, 6);
  assert.equal(player.serialize().portalCooldown, 0);
});
test("Creative portal delay and configured rules control travel; spectators are not pulled through", () => {
  const world = flat();
  frame(world, 0, 5, 0);
  ignitePortal(world, 0, 5, 0);
  const player = new Player(world, { x: 1, y: 5, z: 0.5 }, "Creative"),
    trips = [],
    game = { world, player, travel: (...args) => trips.push(args) },
    c = new PortalController(game);
  c.tick();
  assert.equal(trips.length, 1);
  player.portalCooldown = 0;
  player.mode = "Spectator";
  c.tick();
  assert.equal(trips.length, 1);
  player.mode = "Creative";
  world.meta.playersNetherPortalCreativeDelay = 3;
  c.tick();
  c.tick();
  assert.equal(trips.length, 1);
  c.tick();
  assert.equal(trips.length, 2);
});
test("portal meshes have a thin sheet, independent translucency and emitted light without sky in the Nether", () => {
  const world = flat();
  frame(world, 14, 5, 4);
  ignitePortal(world, 14, 5, 4);
  const renderer = {
    world,
    atlas: {},
    coords: JSON.parse(
      fs.readFileSync(new URL("../assets/atlas.json", import.meta.url)),
    ),
    chunks: new Map(),
    group: new THREE.Group(),
    materials: [0, 1, 2].map(() => new THREE.MeshBasicMaterial()),
    biomeColors: { tint: () => [1, 1, 1] },
    animatedAtlas: { tileIds: new Map() },
    buildSteps: VoxelRenderer.prototype.buildSteps,
  };
  VoxelRenderer.prototype.build.call(renderer, world.generate(0, 0));
  const mesh = renderer.chunks
    .get("0,0")
    .group.children.find((m) => m.material === renderer.materials[2]);
  assert.ok(mesh);
  const p = mesh.geometry.attributes.position;
  for (let i = 0; i < p.count; i++)
    assert.ok(p.getZ(i) >= 4.375 && p.getZ(i) <= 4.625);
  const nether = new World({ dimension: "nether", seed: "dimension-audit" });
  for (let y = 145; y < 155; y++)
    for (let z = 0; z < 8; z++)
      for (let x = 0; x < 8; x++) nether.set(x, y, z, B.AIR);
  nether.set(3, 150, 3, B.NETHER_PORTAL);
  computeLighting(nether.generate(0, 0), nether);
  assert.equal(nether.generate(0, 0).sky[index(3, 150, 3)], 0);
  assert.equal(nether.generate(0, 0).light[index(3, 150, 3)], 11);
});
test("beds in the Nether and End cannot change the Overworld respawn point", () => {
  for (const dimension of ["nether", "end"]) {
    const world = new World({ dimension }),
      player = new Player(world, { x: 0.5, y: 150, z: 0.5 });
    world.set(0, 150, 0, B.BED);
    world.set(0, 150, -1, B.BED_HEAD);
    world.setState(0, 150, 0, { partner: [0, 150, -1], facing: 0 });
    world.setState(0, 150, -1, { partner: [0, 150, 0], facing: 0 });
    const result = new SleepController(world, player).start(0, 150, 0);
    assert.equal(result.explode, true);
    assert.equal(player.respawnBed, undefined);
  }
});
test("Game travel freezes simulation, saves the source before changing dimension and persists the destination after preparation", async () => {
  const world = flat(),
    player = new Player(world, world.spawn(), "Creative"),
    dimensions = new Dimensions(world),
    events = [];
  player.inventory.slots[0] = { id: "diamond", count: 5 };
  const game = {
    world,
    player,
    dimensions,
    changing: false,
    keys: new Set(),
    ui: { loading() {}, pause() {}, toast() {} },
    renderer: { scene: new THREE.Scene(), bind() {} },
    entities: { clear() {} },
    projectiles: { clear() {} },
    closeInventory() {},
    async save() {
      events.push({
        type: "save",
        dimension: this.world.dimension,
        active: this.active,
        save: structuredClone(this.dimensions.serialize()),
        player: this.player.serialize(),
      });
      return true;
    },
    async prepare() {
      events.push({
        type: "prepare",
        dimension: this.world.dimension,
        active: this.active,
      });
    },
    ready() {
      this.changing = false;
      this.active = true;
    },
  };
  assert.equal(
    await Game.prototype.travel.call(game, "nether", {
      position: { x: 0.5, y: 150, z: 0.5 },
    }),
    true,
  );
  assert.deepEqual(
    events.map((e) => e.type + ":" + e.dimension),
    ["save:overworld", "prepare:nether", "save:nether"],
  );
  assert.ok(events.every((e) => !e.active));
  assert.equal(game.player.world.dimension, "nether");
  assert.equal(game.player.inventory.held.count, 5);
  assert.equal(Dimensions.restore(events[0].save).active, "overworld");
  assert.equal(Dimensions.restore(events[2].save).active, "nether");
  assert.equal(game.player.portalCooldown, 300);
  assert.equal(game.changing, false);
  player.dead = true;
  player.health = 0;
  player.deathLooted = true;
  assert.equal(
    await Game.prototype.travel.call(game, "overworld", {
      position: player.spawn,
      respawn: true,
    }),
    true,
  );
  assert.equal(events.at(-1).player.deathLooted, false);
  assert.equal(events.at(-1).player.health, 20);
  const restored = new Player(game.world, player.spawn);
  restored.restore(events.at(-1).player);
  assert.equal(restored.dead, false);
  assert.equal(restored.deathLooted, false);
});
test("failed source saves cancel travel before changing player or terrain", async () => {
  const world = flat(),
    player = new Player(world, world.spawn()),
    game = {
      world,
      player,
      dimensions: new Dimensions(world),
      keys: new Set(),
      ui: { loading() {}, pause() {} },
      closeInventory() {},
      save: async () => false,
    };
  assert.equal(
    await Game.prototype.travel.call(game, "nether", {
      position: { x: 1, y: 150, z: 1 },
    }),
    false,
  );
  assert.equal(game.world, world);
  assert.equal(game.player.world, world);
  assert.equal(game.changing, false);
  assert.equal(game.active, true);
});
test("failed cross-dimension respawn retains the death screen and already-issued death loot", async () => {
  const world = new World({ dimension: "nether", seed: "dimension-audit" }),
    player = new Player(world, { x: 0.5, y: 150, z: 0.5 }),
    screens = [],
    game = {
      world,
      player,
      dimensions: new Dimensions(world),
      keys: new Set(),
      ui: {
        loading() {},
        death: () => screens.push("death"),
        pause: () => screens.push("pause"),
      },
      closeInventory() {},
      save: async () => false,
      travel(...args) {
        return Game.prototype.travel.apply(this, args);
      },
    };
  player.dead = true;
  player.health = 0;
  player.deathLooted = true;
  await Game.prototype.respawn.call(game);
  assert.deepEqual(screens, ["death"]);
  assert.equal(game.world, world);
  assert.equal(player.dead, true);
  assert.equal(player.health, 0);
  assert.equal(player.deathLooted, true);
  assert.equal(game.changing, false);
});
test("a destination preparation failure restores the source camera, physics and sleep controller", async () => {
  const world = flat(),
    player = new Player(world, world.spawn()),
    pos = { ...player.pos },
    errors = [],
    game = {
      world,
      player,
      dimensions: new Dimensions(world),
      keys: new Set(),
      ui: { loading() {}, pause() {}, toast: (text) => errors.push(text) },
      renderer: { scene: new THREE.Scene(), bind() {} },
      entities: { clear() {} },
      projectiles: { clear() {} },
      closeInventory() {},
      save: async () => true,
      async prepare() {
        if (this.world.dimension === "nether")
          throw new Error("fixture terrain failure");
      },
    };
  player.portalCooldown = 120;
  player.fallStart = 12;
  player.lastGroundY = 9;
  player.onGround = true;
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal(
      await Game.prototype.travel.call(game, "nether", {
        position: { x: 23, y: 150, z: -9 },
      }),
      false,
    );
  } finally {
    console.error = originalError;
  }
  assert.equal(game.dimensions.active, "overworld");
  assert.equal(game.world, world);
  assert.equal(player.world, world);
  assert.deepEqual(player.renderPos, pos);
  assert.deepEqual(player.pos, pos);
  assert.equal(player.portalCooldown, 120);
  assert.equal(player.fallStart, 12);
  assert.equal(player.lastGroundY, 9);
  assert.equal(player.onGround, true);
  assert.equal(game.sleep.world, world);
  assert.equal(game.sleep.player, player);
  assert.equal(game.changing, false);
  assert.equal(game.active, true);
  assert.deepEqual(errors, [
    "Dimension travel failed: fixture terrain failure",
  ]);
});
test("the playable Nether uses faster lava, evaporates water and has no precipitation", () => {
  const world = new World({ dimension: "nether", seed: "dimension-audit" }),
    player = new Player(world, { x: 0.5, y: 150, z: 0.5 });
  assert.equal(fluidDelay(world, B.LAVA), 10);
  assert.equal(fluidStep(world, B.LAVA), 1);
  world.set(0, 149, 0, B.OBSIDIAN);
  world.set(0, 150, 0, B.AIR);
  player.inventory.slots[0] = { id: "water_bucket", count: 1 };
  assert.equal(
    emptyBucket(player, {
      x: 0,
      y: 149,
      z: 0,
      id: B.OBSIDIAN,
      normal: { x: 0, y: 1, z: 0 },
    }).evaporated,
    true,
  );
  assert.equal(world.get(0, 150, 0), B.AIR);
  assert.equal(player.inventory.held.id, "bucket");
  assert.equal(precipitationKind(world, 0, 150, 0), null);
  player.inventory.slots[0] = { id: "lava_bucket", count: 1 };
  assert.equal(
    emptyBucket(player, {
      x: 0,
      y: 255,
      z: 0,
      id: B.OBSIDIAN,
      normal: { x: 0, y: 1, z: 0 },
    }),
    null,
  );
  assert.equal(player.inventory.held.id, "lava_bucket");
});
test("a bed explosion handles a block origin without an entity and uses the dimension-specific death cause", () => {
  const world = flat(),
    player = new Player(world, { x: 0.5, y: 4, z: 0.5 }),
    messages = [];
  const game = {
    world,
    player,
    renderer: { scene: new THREE.Scene(), debris() {} },
    audio: { play: (name) => messages.push(name) },
  };
  const entities = new Entities(game);
  entities.drop = () => {};
  Entities.prototype.explode.call(
    entities,
    { pos: new THREE.Vector3(0.5, 4, 0.5), type: "bed" },
    5,
  );
  assert.equal(player.deathCause, "was killed by [Intentional Game Design]");
  assert.ok(messages.includes("explode"));
});
test("Soul Sand renders and targets a full cube while its collision lets the player sink two pixels", () => {
  const world = flat();
  world.set(15, 4, -17, B.SOUL_SAND);
  assert.deepEqual(boxesFor(world, 15, 4, -17), [[0, 0, 0, 1, 1, 1]]);
  assert.deepEqual(boxesFor(world, 15, 4, -17, B.SOUL_SAND, true), [
    [0, 0, 0, 1, 0.875, 1],
  ]);
  const player = new Player(world, { x: 15.5, y: 4.88, z: -16.5 });
  assert.equal(
    player.collides(player.pos.x, player.pos.y, player.pos.z),
    false,
  );
  assert.equal(player.collides(player.pos.x, 4.87, player.pos.z), true);
});
