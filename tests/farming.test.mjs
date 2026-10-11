import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { World } from "../src/world.js";
import { B } from "../src/blocks.js";
import { Player } from "../src/player.js";
import { Inventory, findRecipe, smelting } from "../src/inventory.js";
import { Entities } from "../src/entities.js";
import { boxesFor, stateAt } from "../src/shapes.js";
import {
  hydrated,
  growthProbability,
  randomTickBlock,
  boneMeal,
  cropDrops,
  cropTexture,
  plantSupported,
} from "../src/agriculture.js";
const flat = () => new World({ type: "Superflat", randomTickSpeed: 0 });
function plant(w, x = 8, z = 8, id = B.WHEAT, moisture = 7, age = 0) {
  w.set(x, 3, z, B.FARMLAND);
  w.setState(x, 3, z, { moisture });
  w.set(x, 4, z, id);
  w.setState(x, 4, z, { age });
}
test("farmland hydrates at four blocks including diagonals, but not five blocks away or below soil", () => {
  const w = flat();
  plant(w);
  w.set(12, 3, 12, B.WATER);
  assert.equal(hydrated(w, 8, 3, 8), true);
  w.set(12, 3, 12, 0);
  w.set(13, 3, 8, B.WATER);
  assert.equal(hydrated(w, 8, 3, 8), false);
  w.set(8, 2, 8, B.WATER);
  assert.equal(hydrated(w, 8, 3, 8), false);
  w.weather = "rain";
  assert.equal(hydrated(w, 8, 3, 8), true);
  w.set(8, 7, 8, B.GLASS);
  assert.equal(hydrated(w, 8, 3, 8), false);
});
test("dry farmland retains a crop, dries one moisture stage per random tick, and reverts without a crop", () => {
  const w = flat();
  plant(w, 8, 8, B.WHEAT, 2);
  randomTickBlock(w, 8, 3, 8, B.FARMLAND);
  assert.equal(stateAt(w, 8, 3, 8).moisture, 1);
  randomTickBlock(w, 8, 3, 8, B.FARMLAND);
  randomTickBlock(w, 8, 3, 8, B.FARMLAND);
  assert.equal(w.get(8, 3, 8), B.FARMLAND);
  w.set(8, 4, 8, 0);
  randomTickBlock(w, 8, 3, 8, B.FARMLAND);
  assert.equal(w.get(8, 3, 8), B.DIRT);
  w.set(8, 3, 8, B.FARMLAND);
  w.set(8, 4, 8, B.GLASS);
  randomTickBlock(w, 8, 3, 8, B.FARMLAND);
  assert.equal(w.get(8, 3, 8), B.DIRT);
});
test("crop growth uses hydration, neighbouring farmland, crowding, raw skylight, and the species age limit", () => {
  const w = flat();
  plant(w);
  assert.equal(growthProbability(w, 8, 4, 8, B.WHEAT), 1 / 7);
  for (let x = 7; x <= 9; x++)
    for (let z = 7; z <= 9; z++) {
      w.set(x, 3, z, B.FARMLAND);
      w.setState(x, 3, z, { moisture: 7 });
    }
  assert.equal(growthProbability(w, 8, 4, 8, B.WHEAT), 1 / 3);
  w.set(7, 4, 7, B.WHEAT);
  assert.equal(growthProbability(w, 8, 4, 8, B.WHEAT), 1 / 6);
  w.time = 18000;
  for (let n = 0; n < 10; n++) randomTickBlock(w, 8, 4, 8, B.WHEAT, () => 0);
  assert.equal(stateAt(w, 8, 4, 8).age, 7, "sky-exposed crops grow at night");
  w.setState(8, 4, 8, { age: 0 });
  w.set(8, 5, 8, B.STONE);
  randomTickBlock(w, 8, 4, 8, B.WHEAT, () => 0);
  assert.equal(stateAt(w, 8, 4, 8).age, 0);
});
test("bone meal advances crop stages, mature harvest returns replanting material, and losing soil drops the harvest", () => {
  const w = flat();
  plant(w);
  assert.equal(
    boneMeal(w, 8, 4, 8, () => 0),
    true,
  );
  assert.equal(stateAt(w, 8, 4, 8).age, 2);
  assert.equal(
    boneMeal(w, 8, 4, 8, () => 0.999),
    true,
  );
  assert.equal(stateAt(w, 8, 4, 8).age, 7);
  assert.equal(boneMeal(w, 8, 4, 8), false);
  assert.deepEqual(
    cropDrops(w, 8, 4, 8, B.WHEAT, () => 0),
    [
      { id: "wheat", count: 1 },
      { id: "wheat_seeds", count: 4 },
    ],
  );
  const drops = [];
  w.onDrop = (id, pos, count) => drops.push({ id, count });
  w.set(8, 3, 8, B.DIRT);
  w.tick();
  assert.equal(w.get(8, 4, 8), 0);
  assert.equal(drops.find((s) => s.id === "wheat").count, 1);
  plant(w, 9, 8, B.POTATOES, 7, 6);
  assert.equal(cropTexture(w, 9, 4, 8, B.POTATOES), "potatoes_stage2");
  w.setState(9, 4, 8, { age: 7 });
  assert.equal(cropTexture(w, 9, 4, 8, B.POTATOES), "potatoes_stage3");
  assert.deepEqual(
    cropDrops(w, 9, 4, 8, B.POTATOES, () => 0.999),
    [{ id: "potato", count: 2 }],
  );
  plant(w, 10, 8, B.BEETROOTS);
  boneMeal(w, 10, 4, 8, () => 0.8);
  assert.equal(stateAt(w, 10, 4, 8).age, 0);
  boneMeal(w, 10, 4, 8, () => 0);
  assert.equal(stateAt(w, 10, 4, 8).age, 1);
});
test("farmland collision is fifteen pixels tall and crop targeting grows without becoming solid", () => {
  const w = flat();
  plant(w, 8, 8, B.BEETROOTS, 7, 3);
  assert.equal(boxesFor(w, 8, 3, 8)[0][4], 15 / 16);
  assert.equal(boxesFor(w, 8, 4, 8)[0][4], 0.5);
  assert.deepEqual(boxesFor(w, 8, 4, 8, B.BEETROOTS, true), []);
  assert.deepEqual(boxesFor(w, 9, 4, 8, 0, true), []);
  const p = new Player(w, { x: 8.5, y: 4.1, z: 8.5 });
  for (let i = 0; i < 20; i++) p.tick(new Set());
  assert.ok(Math.abs(p.pos.y - 3.9375) < 0.001);
});
test("random tick speed samples three blocks per active section, can be disabled, and persists its sequence", () => {
  const w = new World({ type: "Superflat" });
  w.generate(0, 0);
  let count = 0;
  w.random = () => {
    count++;
    return 0;
  };
  w.randomTick();
  assert.equal(count, 3);
  w.meta.randomTickSpeed = 0;
  w.randomTick();
  assert.equal(count, 3);
  const a = flat();
  a.random();
  const save = a.serialize(),
    b = flat();
  b.restore(save);
  assert.equal(a.random(), b.random());
});
test("sugar cane requires adjacent water and grows one block after sixteen random ticks up to height three", () => {
  const w = flat();
  w.set(8, 4, 8, B.SUGAR_CANE);
  assert.equal(plantSupported(w, 8, 4, 8), false);
  w.set(9, 3, 8, B.WATER);
  assert.equal(plantSupported(w, 8, 4, 8), true);
  for (let i = 0; i < 16; i++) randomTickBlock(w, 8, 4, 8, B.SUGAR_CANE);
  assert.equal(w.get(8, 5, 8), B.SUGAR_CANE);
  for (let i = 0; i < 16; i++) randomTickBlock(w, 8, 5, 8, B.SUGAR_CANE);
  for (let i = 0; i < 32; i++) randomTickBlock(w, 8, 6, 8, B.SUGAR_CANE);
  assert.equal(w.get(8, 7, 8), 0);
});
test("farm products connect to bone meal, bread, hay, paper, soup and baking recipes", () => {
  const grid = (ids) => ids.map((id) => (id ? { id, count: 1 } : null));
  assert.equal(findRecipe(grid(["bone", null, null, null]), 2).count, 3);
  assert.equal(
    findRecipe(
      grid(["wheat", "wheat", "wheat", null, null, null, null, null, null]),
      3,
    ).out,
    "bread",
  );
  assert.equal(findRecipe(grid(Array(9).fill("wheat")), 3).out, B.HAY);
  assert.equal(
    findRecipe(
      grid([
        "sugar_cane",
        "sugar_cane",
        "sugar_cane",
        null,
        null,
        null,
        null,
        null,
        null,
      ]),
      3,
    ).count,
    3,
  );
  assert.equal(
    findRecipe(grid([...Array(6).fill("beetroot"), "bowl", null, null]), 3).out,
    "beetroot_soup",
  );
  assert.equal(smelting.potato, "baked_potato");
});
function animalGame() {
  const world = flat(),
    player = new Player(world, { x: 8, y: 4, z: 12 });
  const game = {
    world,
    player,
    renderer: {
      scene: new THREE.Scene(),
      texture: () => new THREE.Texture(),
      spriteParticles() {},
      swingHand() {},
      spriteItemMesh: () => new THREE.Group(),
      blockItemMesh: () => new THREE.Group(),
    },
    audio: { play() {} },
    ui: { refreshHUD() {} },
  };
  game.entities = new Entities(game);
  return game;
}
test("animal and hostile faces point in their direction of travel, and zombie feet stay above the floor", () => {
  const g = animalGame();
  for (const type of ["cow", "pig", "sheep", "chicken", "zombie", "creeper"]) {
    const e = g.entities.mob(type, { x: 0, y: 4, z: 0 }),
      geometry = e.head.geometry,
      normals = geometry.attributes.normal,
      uv = geometry.attributes.uv,
      depth = type === "cow" ? 6 : type === "chicken" ? 3 : 8;
    const front = [];
    for (let i = 0; i < normals.count; i++)
      if (normals.getZ(i) < -0.99) front.push(i);
    assert.equal(front.length, 4);
    assert.equal(
      Math.round(Math.min(...front.map((i) => uv.getX(i))) * 64),
      depth,
      type + " face occupies the forward side",
    );
    if (type === "zombie") {
      e.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(e.group);
      assert.ok(
        Math.abs(box.min.y - 4) < 0.001,
        "feet do not sink through the ground",
      );
      assert.ok(
        Math.abs(box.max.y - 6) < 0.001,
        "head uses the full humanoid model height",
      );
    }
  }
});
test("mob legs stay attached at their hips through a stride and face accessories turn with the head", () => {
  const g = animalGame();
  for (const type of ["cow", "pig", "sheep", "chicken", "zombie", "creeper"]) {
    const e = g.entities.mob(type, { x: 0, y: 4, z: 0 });
    e.group.updateMatrixWorld(true);
    const body = new THREE.Box3().setFromObject(e.body);
    for (const leg of e.legs) {
      const mesh = leg.children.find((m) => m.isMesh);
      mesh.geometry.computeBoundingBox();
      const y = mesh.geometry.boundingBox.max.y;
      const hip = mesh.localToWorld(new THREE.Vector3(0, y, 0));
      assert.ok(hip.y >= body.min.y - 0.001, type + " leg reaches the torso");
      const foot = mesh.localToWorld(new THREE.Vector3(0, -y, 0));
      for (const pose of [-0.6, 0.6]) {
        leg.rotation.x = pose;
        e.group.updateMatrixWorld(true);
        assert.ok(
          mesh.localToWorld(new THREE.Vector3(0, y, 0)).distanceTo(hip) < 1e-7,
          type + " hip remains attached during walking",
        );
        assert.ok(
          mesh.localToWorld(new THREE.Vector3(0, -y, 0)).distanceTo(foot) > 0.1,
          type + " foot swings below the fixed hip",
        );
      }
      leg.rotation.x = 0;
    }
    const count =
      type === "cow" || type === "chicken" ? 2 : type === "pig" ? 1 : 0;
    assert.equal(e.head.children.length, count);
    for (const part of e.head.children) {
      const local = part.position.clone(),
        before = part.getWorldPosition(new THREE.Vector3());
      e.head.rotation.y += 0.4;
      e.group.updateMatrixWorld(true);
      assert.deepEqual(part.position, local);
      assert.ok(
        part.getWorldPosition(new THREE.Vector3()).distanceTo(before) > 0.04,
        type + " face accessory follows the head turn",
      );
    }
  }
  const walking = animalGame(),
    cow = walking.entities.mob("cow", { x: 8, y: 4, z: 8 });
  walking.player.inventory.add("wheat", 1);
  walking.world.tick();
  walking.entities.tick();
  const angles = cow.legs.map((leg) => leg.rotation.x);
  assert.ok(Math.abs(angles[0]) > 0.01, "the cow is walking toward food");
  assert.ok(
    Math.abs(angles[0] - angles[3]) < 1e-7,
    "diagonal legs share a stride",
  );
  assert.ok(
    Math.abs(angles[1] - angles[2]) < 1e-7,
    "the other diagonal shares a stride",
  );
  assert.ok(
    Math.abs(angles[0] + angles[1]) < 1e-7,
    "front legs oppose each other",
  );
});
test("feeding two cows consumes wheat, produces one baby after courtship and enforces adult cooldown", () => {
  const g = animalGame(),
    e = g.entities,
    a = e.mob("cow", { x: 8, y: 4, z: 8 }),
    b = e.mob("cow", { x: 10, y: 4, z: 8 });
  g.player.inventory.add("wheat", 5);
  assert.equal(e.feed(a), true);
  assert.equal(e.feed(a), false);
  assert.equal(e.feed(b), true);
  assert.equal(g.player.inventory.held.count, 3);
  for (let i = 0; i < 65; i++) {
    g.world.tick();
    e.tick();
  }
  assert.equal(e.mobs.length, 3);
  const baby = e.mobs.find((m) => m.age < 0);
  assert.ok(baby);
  assert.ok(a.age > 5900 && b.age > 5900);
  assert.equal(e.feed(a), false);
  assert.equal(e.feed(baby), true);
  assert.ok(baby.age > -21700 && baby.age < -21000);
  assert.equal(baby.group.scale.x, 0.5);
  assert.ok(g.player.xp >= 1 && g.player.xp <= 7);
  const saved = e.serialize();
  e.restore(saved);
  assert.deepEqual(e.serialize(), saved);
  e.kill(e.mobs.find((m) => m.age < 0));
  assert.equal(e.drops.length, 0, "babies drop no meat or experience");
});
test("animals follow their food, remain saved outside the active radius, and chickens lay eggs", () => {
  const g = animalGame(),
    e = g.entities,
    cow = e.mob("cow", { x: 8, y: 4, z: 6 });
  g.player.inventory.add("carrot", 1);
  assert.equal(e.feed(cow), false);
  g.player.inventory.slots[0] = { id: "wheat", count: 1 };
  const start = cow.pos.distanceTo(new THREE.Vector3(8, 4, 12));
  for (let i = 0; i < 40; i++) {
    g.world.tick();
    e.tick();
  }
  assert.ok(cow.pos.distanceTo(new THREE.Vector3(8, 4, 12)) < start - 2);
  e.render(0.5);
  assert.ok(cow.group.position.distanceTo(cow.pos) > 0);
  g.player.pos.x = 300;
  e.tick();
  assert.equal(
    e.mobs.includes(cow),
    false,
    "distant animals release their model",
  );
  assert.equal(cow.group.parent, null);
  const savedCow = e.serialize().mobs.find((m) => m.type === "cow");
  assert.ok(savedCow, "unloaded animals remain in the world save");
  assert.deepEqual(savedCow.pos, { x: cow.pos.x, y: cow.pos.y, z: cow.pos.z });
  assert.equal(savedCow.health, cow.health);
  g.player.pos.x = 8;
  const hen = e.mob("chicken", { x: 8, y: 4, z: 8 });
  hen.eggTime = 1;
  e.tick();
  assert.equal(e.drops[0].id, "egg");
  assert.ok(hen.eggTime >= 6000 && hen.eggTime < 12000);
});
