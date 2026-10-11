import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { World } from "../src/world.js";
import { B } from "../src/blocks.js";
import { Player } from "../src/player.js";
import { Entities, collidesEntity } from "../src/entities.js";
import { clipBodyMotion, suffocating } from "../src/body-collision.js";
import { FallingBlockRenderer } from "../src/falling-render.js";
const setup = () => {
  const w = new World({
    type: "Superflat",
    randomTickSpeed: 0,
    difficulty: "Normal",
  });
  const drops = [];
  w.onDrop = (block, pos, count) => drops.push({ block, pos, count });
  return { w, drops };
};
const tick = (w, n) => {
  for (let i = 0; i < n; i++) w.tick();
};
const reload = (w) => {
  const save = JSON.parse(JSON.stringify(w.serialize()));
  const copy = new World(save.meta);
  copy.restore(save);
  return copy;
};

test("unsupported gravity blocks start after two ticks and accelerate continuously instead of teleporting", () => {
  const { w, drops } = setup();
  w.set(1, 12, 1, B.SAND);
  w.tick();
  assert.equal(w.get(1, 12, 1), B.SAND);
  assert.equal(w.falling.entries.length, 0);
  w.tick();
  assert.equal(w.get(1, 12, 1), 0);
  assert.equal(w.falling.entries.length, 1);
  let y = 12.01,
    v = 0;
  for (let i = 0; i < 8; i++) {
    v -= 0.04;
    y += v;
    v *= 0.98;
    w.tick();
    assert.ok(Math.abs(w.falling.entries[0].pos.y - y) < 1e-10);
    assert.ok(Math.abs(w.falling.entries[0].vel.y - v) < 1e-10);
  }
  tick(w, 50);
  assert.equal(w.falling.entries.length, 0);
  assert.equal(w.get(1, 4, 1), B.SAND);
  assert.equal(drops.length, 0);
});
test("torch landing repeatedly yields gravel, never flint, and leaves the torch intact", () => {
  for (const edge of [-17, -1, 15, 31])
    for (let round = 0; round < 3; round++) {
      const { w, drops } = setup();
      w.set(edge, 4, edge, B.TORCH);
      w.set(edge, 9, edge, B.GRAVEL);
      tick(w, 45);
      assert.equal(w.get(edge, 4, edge), B.TORCH);
      assert.equal(w.falling.entries.length, 0);
      assert.deepEqual(
        drops.map((d) => [d.block, d.count]),
        [[B.GRAVEL, 1]],
      );
    }
});
test("falling blocks become items on bottom slabs, farmland, beds and extending fences", () => {
  for (const block of [B.OAK_SLAB, B.FARMLAND, B.BED, B.OAK_FENCE]) {
    const { w, drops } = setup();
    w.set(1, 4, 1, block);
    w.set(1, 9, 1, B.SAND);
    tick(w, 45);
    assert.equal(w.get(1, 4, 1), block);
    assert.equal(w.get(1, 5, 1), 0);
    assert.equal(drops.length, 1);
    assert.equal(drops[0].block, B.SAND);
  }
});
test("top and double slabs support a landed block without creating an item", () => {
  for (const half of ["top", "double"]) {
    const { w, drops } = setup();
    w.set(1, 4, 1, B.OAK_SLAB);
    w.setState(1, 4, 1, { half });
    w.set(1, 9, 1, B.SAND);
    tick(w, 45);
    assert.equal(w.get(1, 5, 1), B.SAND);
    assert.equal(drops.length, 0);
  }
});
test("one snow layer is replaced at landing; deeper snow remains and yields the falling item", () => {
  for (let layers = 1; layers <= 8; layers++) {
    const { w, drops } = setup();
    w.set(1, 4, 1, B.SNOW);
    w.setState(1, 4, 1, { layers });
    w.set(1, 9, 1, B.SAND);
    tick(w, 45);
    assert.equal(w.get(1, 4, 1), layers === 1 ? B.SAND : B.SNOW);
    assert.equal(drops.length, layers === 1 ? 0 : 1);
    if (layers > 1) assert.equal(w.states.get("1,4,1").layers, layers);
  }
});
test("nonreplaceable noncolliding blocks support directly placed sand but reject already falling sand", () => {
  for (const support of [B.TORCH, B.OAK_SAPLING, B.POPPY]) {
    const { w, drops } = setup();
    w.set(1, 4, 1, support);
    w.set(1, 5, 1, B.SAND);
    tick(w, 15);
    assert.equal(w.get(1, 5, 1), B.SAND);
    assert.equal(w.get(1, 4, 1), support);
    assert.equal(drops.length, 0);
    w.set(1, 5, 1, 0);
    w.set(1, 9, 1, B.SAND);
    tick(w, 45);
    assert.equal(w.get(1, 4, 1), support);
    assert.equal(drops.length, 1);
  }
});
test("water and lava do not slow falls, and their crossed cells are preserved", () => {
  for (const fluid of [B.WATER, B.LAVA]) {
    const { w } = setup(),
      { w: dry } = setup();
    for (let y = 4; y <= 8; y++) w.set(1, y, 1, fluid);
    w.set(1, 12, 1, B.SAND);
    dry.set(1, 12, 1, B.SAND);
    for (let i = 0; i < 17; i++) {
      w.tick();
      dry.tick();
      assert.deepEqual(w.falling.serialize(), dry.falling.serialize());
      for (let y = 4; y <= 8; y++) assert.equal(w.get(1, y, 1), fluid);
    }
    tick(w, 40);
    assert.equal(w.get(1, 4, 1), B.SAND);
    for (let y = 5; y <= 8; y++) assert.equal(w.get(1, y, 1), fluid);
  }
});
test("stacked falling blocks cascade once and land as a stable column in both placement orders", () => {
  for (const reverse of [false, true]) {
    const { w, drops } = setup();
    const ys = [9, 10, 11, 12];
    if (reverse) ys.reverse();
    for (const y of ys) w.set(15, y, -1, B.SAND);
    tick(w, 60);
    assert.equal(w.falling.entries.length, 0);
    for (let y = 4; y <= 7; y++) assert.equal(w.get(15, y, -1), B.SAND);
    assert.equal(drops.length, 0);
    for (let y = 8; y <= 12; y++) assert.equal(w.get(15, y, -1), 0);
  }
});
test("torch breaks each member of a falling column without duplicating or swallowing items", () => {
  const { w, drops } = setup();
  w.set(15, 4, -1, B.TORCH);
  for (let y = 9; y <= 14; y++) w.set(15, y, -1, B.GRAVEL);
  tick(w, 80);
  assert.equal(w.get(15, 4, -1), B.TORCH);
  assert.equal(drops.length, 6);
  assert.ok(drops.every((d) => d.block === B.GRAVEL && d.count === 1));
});
test("pending updates and airborne velocity survive three save/reload rounds exactly", () => {
  const { w } = setup();
  w.set(-1, 28, 15, B.GRAVEL);
  let copy = reload(w);
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 7; i++) {
      w.tick();
      copy.tick();
      assert.deepEqual(copy.serialize(), w.serialize());
    }
    copy = reload(copy);
    assert.deepEqual(copy.serialize(), w.serialize());
  }
  for (let i = 0; i < 40; i++) {
    w.tick();
    copy.tick();
    assert.deepEqual(copy.serialize(), w.serialize());
  }
  assert.equal(copy.get(-1, 4, 15), B.GRAVEL);
});
test("legacy saves resume edited unsupported blocks and source-fluid updates", () => {
  const { w } = setup();
  w.set(1, 9, 1, B.SAND);
  w.set(4, 8, 4, B.WATER);
  const save = w.serialize();
  delete save.scheduled;
  delete save.falling;
  const copy = new World(save.meta);
  copy.restore(save);
  tick(copy, 45);
  assert.equal(copy.get(1, 4, 1), B.SAND);
  assert.equal(copy.get(1, 9, 1), 0);
  assert.equal(copy.get(4, 7, 4), B.WATER);
});
test("stale water schedules do not delay a newly placed gravity block or double-spawn it", () => {
  const { w } = setup();
  w.set(1, 9, 1, B.WATER);
  w.set(1, 9, 1, B.SAND);
  tick(w, 2);
  assert.equal(w.falling.entries.length, 1);
  tick(w, 3);
  assert.equal(w.falling.entries.length, 1);
  assert.equal(w.falling.entries[0].age, 3);
});
test("fast and horizontal falling bodies sweep through positive and negative chunk edges without tunnelling", () => {
  for (const edge of [-17, -1, 15, 31]) {
    const { w, drops } = setup();
    w.set(edge, 9, 0, B.SAND);
    w.falling.start(edge, 9, 0);
    const e = w.falling.entries[0];
    e.pos.x = edge - 0.5;
    e.vel.x = 3;
    e.vel.y = -20;
    w.set(edge + 1, 4, 0, B.STONE);
    w.tick();
    assert.equal(w.get(edge, 4, 0), B.SAND);
    assert.equal(w.falling.entries.length, 0);
    assert.equal(drops.length, 0);
  }
  const { w } = setup();
  w.set(16, 6, 0, B.STONE);
  assert.ok(
    Math.abs(
      clipBodyMotion(w, { x: 14.5, y: 6, z: 0.5 }, 0.98, 0.98, "x", 5) - 1.01,
    ) < 1e-10,
  );
});
test("item-drop gamerule and falling-entity timeout prevent persistent or duplicate entities", () => {
  const { w, drops } = setup();
  w.set(1, 4, 1, B.TORCH);
  w.set(1, 9, 1, B.SAND);
  w.meta.doEntityDrops = false;
  tick(w, 45);
  assert.equal(drops.length, 0);
  w.meta.doEntityDrops = true;
  w.set(1, 9, 1, B.GRAVEL);
  w.falling.start(1, 9, 1);
  w.falling.entries[0].age = 600;
  w.tick();
  assert.equal(drops.length, 1);
  assert.equal(w.falling.entries.length, 0);
  w.tick();
  assert.equal(drops.length, 1);
});
test("entity collision sees the upper half of fences from cells below the body", () => {
  const { w } = setup();
  w.set(15, 4, -1, B.OAK_FENCE);
  assert.equal(
    collidesEntity(w, { x: 15.5, y: 5.2, z: -0.5 }, 0.25, 0.25),
    true,
  );
  assert.equal(
    collidesEntity(w, { x: 15.5, y: 5.5, z: -0.5 }, 0.25, 0.25),
    false,
  );
});
test("placed sand covering the head suffocates; a moving sand entity causes no impact damage", () => {
  const { w } = setup();
  const p = new Player(w, { x: 1.5, y: 4, z: 1.5 });
  p.hunger = 10;
  w.set(1, 9, 1, B.SAND);
  w.set(1, 10, 1, B.SAND);
  for (let i = 0; i < 40; i++) {
    w.tick();
    p.tick(new Set());
  }
  assert.equal(w.get(1, 4, 1), B.SAND);
  assert.equal(w.get(1, 5, 1), B.SAND);
  assert.ok(p.health < 20);
  assert.equal(p.deathCause, "suffocated in a wall");
  assert.equal(p.sneaking, false);
  for (let i = 0; i < 30; i++) {
    w.tick();
    p.tick(new Set(["KeyD"]));
  }
  assert.ok(p.pos.x > 2.3);
  const health = p.health;
  tick(w, 2);
  p.tick(new Set());
  assert.equal(p.health, health);
  for (const id of [B.GLASS, B.OAK_LEAVES, B.OAK_SLAB]) {
    w.set(1, 5, 1, id);
    assert.equal(suffocating(w, { x: 1.5, y: 4, z: 1.5 }, 1.62, 0.6), false);
  }
  const q = new Player(w, { x: 4.5, y: 4, z: 4.5 }, "Creative");
  w.set(4, 5, 4, B.SAND);
  q.tick(new Set());
  assert.equal(q.health, 20);
});
test("escaping an existing overlap still stops at newly encountered walls", () => {
  const { w } = setup();
  w.set(1, 5, 1, B.SAND);
  w.set(3, 4, 1, B.STONE);
  w.set(3, 5, 1, B.STONE);
  const p = new Player(w, { x: 1.5, y: 4, z: 1.5 });
  p.hunger = 10;
  for (let i = 0; i < 30; i++) {
    w.tick();
    p.tick(new Set(["KeyD"]));
  }
  assert.ok(p.pos.x > 2.3 && p.pos.x < 2.701);
  assert.equal(p.collides(p.pos.x, p.pos.y, p.pos.z), false);
});
test("falling render interpolation, original full-size block art and disposal follow world state", () => {
  const { w } = setup();
  const sizes = [],
    renderer = {
      scene: new THREE.Scene(),
      settings: { entityShadows: true },
      sunlight: { value: 1 },
      texture: () => new THREE.Texture(),
      blockItemMesh: (id, size) => {
        sizes.push([id, size]);
        return new THREE.Mesh(
          new THREE.BoxGeometry(size, size, size),
          new THREE.MeshBasicMaterial(),
        );
      },
    };
  const view = new FallingBlockRenderer(renderer);
  w.set(15, 10, -1, B.SAND);
  tick(w, 3);
  view.update(w, 0.5);
  assert.deepEqual(sizes, [[B.SAND, 1]]);
  const e = w.falling.entries[0],
    v = view.views.get(e.id);
  assert.ok(
    Math.abs(v.mesh.position.y - (e.prev.y + e.pos.y) / 2 - 0.49) < 1e-10,
  );
  let geometry = 0,
    material = 0,
    shadow = 0;
  v.mesh.geometry.addEventListener("dispose", () => geometry++);
  v.mesh.material.addEventListener("dispose", () => material++);
  v.shadow.material.addEventListener("dispose", () => shadow++);
  tick(w, 50);
  view.update(w);
  assert.equal(view.views.size, 0);
  assert.deepEqual([geometry, material, shadow], [1, 1, 1]);
  assert.equal(renderer.scene.children.length, 0);
  w.set(1, 10, 1, B.GRAVEL);
  tick(w, 3);
  view.update(w);
  view.clear();
  assert.equal(view.views.size, 0);
  assert.equal(renderer.scene.children.length, 0);
});

test("legacy support removal resumes natural sand affected by the saved edit", () => {
  class DesertWorld extends World {
    column() {
      return { height: 68, biome: "Desert" };
    }
  }
  const w = new DesertWorld({ randomTickSpeed: 0 });
  assert.equal(w.get(1, 68, 1), B.SAND);
  w.set(1, 67, 1, 0);
  const save = w.serialize();
  delete save.scheduled;
  delete save.falling;
  const copy = new DesertWorld(save.meta);
  copy.restore(save);
  tick(copy, 20);
  assert.equal(copy.get(1, 68, 1), 0);
  assert.equal(copy.get(1, 67, 1), B.SAND);
});
test("restoring an old world does not disturb untouched naturally floating sand", async () => {
  const { index } = await import("../src/world.js");
  class FloatingWorld extends World {
    generate(cx, cz) {
      const existed = this.chunks.has(`${cx},${cz}`),
        ch = super.generate(cx, cz);
      if (!existed && cx === 0 && cz === 0) ch.data[index(1, 9, 1)] = B.SAND;
      return ch;
    }
  }
  const w = new FloatingWorld({ type: "Superflat", randomTickSpeed: 0 });
  assert.equal(w.get(1, 9, 1), B.SAND);
  const save = w.serialize();
  delete save.scheduled;
  const copy = new FloatingWorld(save.meta);
  copy.restore(save);
  tick(copy, 20);
  assert.equal(copy.get(1, 9, 1), B.SAND);
  copy.set(2, 9, 1, B.STONE);
  tick(copy, 30);
  assert.equal(copy.get(1, 9, 1), 0);
  assert.equal(copy.get(1, 4, 1), B.SAND);
});
