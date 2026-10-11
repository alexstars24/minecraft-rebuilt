import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { World } from "../src/world.js";
import { B, items } from "../src/blocks.js";
import { Player } from "../src/player.js";
import { Entities } from "../src/entities.js";
import { computeLighting } from "../src/lighting.js";
import {
  shadowSurfaces,
  updateEntityLighting,
  advanceMobPose,
  renderMobPose,
} from "../src/entity-visuals.js";

function game() {
  const world = new World({
    type: "Superflat",
    difficulty: "Normal",
    randomTickSpeed: 0,
  });
  const g = {
    world,
    player: new Player(world, { x: 8.5, y: 4, z: 10.5 }),
    renderer: {
      scene: new THREE.Scene(),
      texture: () => new THREE.Texture(),
      sunlight: { value: 1 },
      settings: { entityShadows: true },
      animatedItemMeshes: new Set(),
      spriteParticles() {},
      swingHand() {},
      spriteItemMesh: () =>
        new THREE.Mesh(
          new THREE.BoxGeometry(0.2, 0.2, 0.2),
          new THREE.MeshBasicMaterial(),
        ),
      blockItemMesh: () =>
        new THREE.Mesh(
          new THREE.BoxGeometry(0.2, 0.2, 0.2),
          new THREE.MeshBasicMaterial(),
        ),
    },
    audio: { play() {} },
    ui: { refreshHUD() {} },
  };
  g.entities = new Entities(g);
  g.renderer.debris = () => {};
  return g;
}
const tick = (g, n = 1) => {
  for (let i = 0; i < n; i++) {
    g.world.tick();
    g.entities.tick();
  }
};
test("entity selection uses the occupied hitbox, three-block Survival reach and blocking distance", () => {
  const g = game(),
    e = g.entities.mob("cow", { x: 8.5, y: 4, z: 6.5 });
  const from = new THREE.Vector3(8.5, 4.15, 10),
    dir = new THREE.Vector3(0, 0, -1);
  assert.equal(g.entities.pick(from, dir, 3), null);
  assert.equal(g.entities.pick(from, dir, 5), e);
  assert.equal(g.entities.pick(from, dir, 5, 2), null);
  from.z = 9;
  assert.equal(
    g.entities.pick(from, dir, 3),
    e,
    "low ray between legs still selects the hitbox",
  );
  e.dead = true;
  assert.equal(g.entities.pick(from, dir, 3), null);
});
test("armor mitigates explosion and lava damage while falls and drowning bypass it", () => {
  const g = game();
  for (const id of [
    "diamond_helmet",
    "diamond_chestplate",
    "diamond_leggings",
    "diamond_boots",
  ]) {
    const index = [
      "diamond_helmet",
      "diamond_chestplate",
      "diamond_leggings",
      "diamond_boots",
    ].indexOf(id);
    g.player.inventory.armor[index] = { id, count: 1, durability: 300 };
  }
  g.player.damage(12, "was blown up by a Creeper");
  assert.ok(g.player.health > 8);
  assert.equal(g.player.inventory.armor[0].durability, 297);
  g.player.health = 20;
  g.player.hurtTime = 0;
  g.player.damage(4, "tried to swim in lava");
  assert.ok(g.player.health > 16);
  g.player.health = 20;
  g.player.hurtTime = 0;
  g.player.damage(4, "hit the ground too hard");
  assert.equal(g.player.health, 16);
  g.player.hurtTime = 0;
  g.player.damage(2, "drowned");
  assert.equal(g.player.health, 14);
});
function wall(g, z = 9) {
  for (let x = 6; x <= 11; x++)
    for (let y = 4; y <= 7; y++) g.world.set(x, y, z, B.STONE);
}
test("zombies cannot attack through a solid wall, and do attack through an unobstructed gap", () => {
  const g = game();
  g.player.pos.z = 9.9;
  const e = g.entities.mob("zombie", { x: 8.5, y: 4, z: 8.9 });
  wall(g);
  tick(g, 4);
  assert.equal(g.player.health, 20);
  for (let y = 4; y <= 7; y++) g.world.set(8, y, 9, 0);
  tick(g, 1);
  assert.ok(g.player.health < 20);
  assert.equal(e.attack, 20);
});
test("creepers stop to arm, defuse when sight is blocked or player changes mode, and disappear on Peaceful", () => {
  const g = game(),
    e = g.entities.mob("creeper", { x: 8.5, y: 4, z: 8.5 });
  tick(g, 6);
  assert.equal(e.fuse, 6);
  assert.equal(e.pos.z, 8.5);
  wall(g);
  tick(g, 3);
  assert.equal(e.fuse, 3);
  g.player.mode = "Creative";
  tick(g, 3);
  assert.equal(e.fuse, 0);
  g.world.meta.difficulty = "Peaceful";
  tick(g);
  assert.equal(g.entities.mobs.length, 0);
});
test("mob knockback travels through collision checks rather than teleporting through a wall", () => {
  const g = game(),
    e = g.entities.mob("cow", { x: 8.5, y: 4, z: 8.5 });
  wall(g);
  e.onGround = true;
  g.player.yaw = Math.PI;
  g.player.attackCooldown = 1;
  const before = e.pos.clone();
  g.entities.hit(e);
  assert.deepEqual(e.pos, before);
  tick(g, 8);
  assert.ok(e.pos.z <= 8.5501);
  assert.equal(g.entities.collides(e, e.pos), false);
  e.velZ = 4;
  g.entities.physics(e);
  assert.ok(e.pos.z <= 8.5501);
});
test("mob death lasts twenty ticks and saving mid-death never reissues loot or experience", () => {
  const g = game(),
    e = g.entities.mob("cow", { x: 8.5, y: 4, z: 8.5 });
  g.entities.kill(e);
  const drops = g.entities.drops.length,
    xp = g.player.xp;
  g.entities.kill(e);
  assert.equal(g.entities.drops.length, drops);
  assert.equal(g.player.xp, xp);
  assert.equal(g.entities.mobs.length, 1);
  tick(g, 8);
  const saved = g.entities.serialize();
  g.entities.restore(saved);
  assert.deepEqual(g.entities.serialize(), saved);
  tick(g, 11);
  assert.equal(g.entities.mobs.length, 1);
  tick(g);
  assert.equal(g.entities.mobs.length, 0);
  assert.equal(g.entities.drops.length, drops);
  assert.equal(g.player.xp, xp);
});
test("death bodies cannot be fed or hurt again and are excluded from courtship", () => {
  const g = game(),
    e = g.entities.mob("cow", { x: 8, y: 4, z: 8 });
  g.entities.kill(e);
  g.player.inventory.add("wheat", 2);
  assert.equal(g.entities.feed(e), false);
  g.entities.hit(e);
  g.entities.rangedHit(e, 5, { x: 0, z: 1 });
  assert.equal(e.health, 0);
  const other = g.entities.mob("cow", { x: 8, y: 4, z: 7 });
  other.love = 600;
  tick(g, 19);
  assert.equal(other.court, 0);
});
test("walking poses follow travelled distance, interpolate, and settle at rest without phase jumps", () => {
  const g = game(),
    e = g.entities.mob("cow", { x: 8, y: 4, z: 8 });
  advanceMobPose(e, 0.04, null);
  const phase = e.walkPhase;
  advanceMobPose(e, 0.15, null);
  assert.ok(Math.abs(e.walkPhase - phase - 1.2) < 1e-10);
  renderMobPose(e, 0.5);
  assert.ok(
    Math.abs(
      e.legs[0].rotation.x - (e.prevPose.legs[0] + e.pose.legs[0]) * 0.5,
    ) < 1e-10,
  );
  const stopped = e.walkPhase;
  for (let i = 0; i < 30; i++) advanceMobPose(e, 0, null);
  assert.equal(e.walkPhase, stopped);
  assert.equal(e.walkAmplitude, 0);
  assert.ok(e.pose.legs.every((a) => a === 0));
});
test("shadows follow slab and stair surfaces and do not generate unseen chunks", () => {
  const g = game();
  g.world.set(8, 4, 8, B.OAK_SLAB);
  let tops = shadowSurfaces(
    g.world,
    { x: 8.5, y: 4.5, z: 8.5 },
    0.3,
  ).positions.filter((_, i) => i % 3 === 1);
  assert.ok(tops.every((y) => Math.abs(y - 4.502) < 1e-8));
  g.world.set(8, 4, 8, B.OAK_STAIRS);
  tops = shadowSurfaces(
    g.world,
    { x: 8.5, y: 5, z: 8.5 },
    0.3,
  ).positions.filter((_, i) => i % 3 === 1);
  assert.ok(tops.includes(4.502) && tops.includes(5.002));
  const count = g.world.chunks.size;
  assert.equal(
    shadowSurfaces(g.world, { x: 500, y: 4, z: 500 }, 0.7).positions.length,
    0,
  );
  assert.equal(g.world.chunks.size, count);
});
test("entity lighting samples enclosed skylight and a torch separately", () => {
  const g = game();
  for (let x = 5; x <= 11; x++)
    for (let z = 5; z <= 11; z++)
      for (let y = 4; y <= 7; y++)
        if (x === 5 || x === 11 || z === 5 || z === 11 || y === 7)
          g.world.set(x, y, z, B.STONE);
  const chunk = g.world.generate(0, 0);
  computeLighting(chunk, g.world);
  const levels = { entitySky: { value: 1 }, entityBlock: { value: 0 } };
  updateEntityLighting(levels, g.world, { x: 8.5, y: 4, z: 8.5 }, 1.4);
  assert.equal(levels.entitySky.value, 0);
  assert.equal(levels.entityBlock.value, 0);
  g.world.set(8, 4, 8, B.TORCH);
  computeLighting(chunk, g.world);
  updateEntityLighting(levels, g.world, { x: 8.5, y: 4, z: 8.5 }, 1.4);
  assert.equal(levels.entitySky.value, 0);
  assert.ok(levels.entityBlock.value > 0.5);
});
test("dropped items collide with walls, roofs and half slabs along the complete motion path", () => {
  const g = game();
  g.player.pos.x = 30;
  wall(g);
  g.entities.drop(
    "stick",
    1,
    new THREE.Vector3(8.5, 4.3, 8.5),
    new THREE.Vector3(0, 0, 3),
    40,
  );
  const e = g.entities.drops[0];
  tick(g);
  assert.ok(e.pos.z <= 8.8751);
  g.world.set(8, 5, 8, B.STONE);
  e.vel.y = 2;
  tick(g);
  assert.ok(e.pos.y <= 4.8751);
  g.entities.clear();
  g.world.set(10, 4, 8, B.OAK_SLAB);
  g.entities.drop(
    "stick",
    1,
    new THREE.Vector3(10.5, 6, 8.5),
    new THREE.Vector3(0, -3, 0),
    40,
  );
  tick(g);
  assert.ok(Math.abs(g.entities.drops[0].pos.y - 4.625) < 0.001);
});
test("drop saves preserve velocity, pickup delay and tool damage; disposal frees each owned resource", () => {
  const g = game();
  g.entities.drop(
    "wooden_pickaxe",
    1,
    new THREE.Vector3(8, 4.3, 8),
    new THREE.Vector3(0.1, 0.2, 0.3),
    35,
    { durability: 17 },
  );
  const data = g.entities.serialize();
  g.entities.restore(data);
  assert.deepEqual(g.entities.serialize(), data);
  const e = g.entities.drops[0];
  let geometry = 0,
    material = 0;
  e.visual.geometry.addEventListener("dispose", () => geometry++);
  e.visual.material.addEventListener("dispose", () => material++);
  g.renderer.animatedItemMeshes.add(e.visual);
  g.entities.clear();
  assert.equal(geometry, 1);
  assert.equal(material, 1);
  assert.equal(g.renderer.animatedItemMeshes.size, 0);
  assert.equal(g.renderer.scene.children.length, 0);
});
test("primed TNT uses eighty simulation ticks and preserves its remaining fuse and motion across saving", () => {
  const g = game();
  g.player.mode = "Creative";
  const e = g.entities.prime(new THREE.Vector3(8.5, 7, 8.5));
  tick(g, 35);
  assert.equal(e.fuse, 45);
  assert.ok(e.pos.y < 7);
  const data = g.entities.serialize();
  g.entities.restore(data);
  assert.deepEqual(g.entities.serialize(), data);
  tick(g, 44);
  assert.equal(g.entities.primed[0].fuse, 1);
  tick(g);
  assert.equal(g.entities.primed.length, 0);
});
test("TNT blast primes a nearby TNT block once with a shorter fuse instead of dropping or retaining it", () => {
  const g = game();
  g.player.mode = "Creative";
  g.world.set(10, 4, 8, B.TNT);
  const e = g.entities.prime(new THREE.Vector3(8.5, 4, 8.5), 1, {
    x: 0,
    y: 0,
    z: 0,
  });
  tick(g);
  assert.equal(g.world.get(10, 4, 8), 0);
  assert.equal(g.entities.primed.length, 1);
  assert.ok(g.entities.primed[0].fuse >= 10 && g.entities.primed[0].fuse <= 30);
  assert.equal(g.entities.drops.filter((e) => e.id === B.TNT).length, 0);
});

test("suffocating mobs take environmental damage without knockback or player kill credit", () => {
  const g = game();
  const e = g.entities.mob("pig", { x: 8.5, y: 4, z: 8.5 });
  e.wander = 1000;
  e.velX = e.velZ = 0;
  g.world.set(8, 4, 8, B.SAND);
  g.world.set(8, 5, 8, B.SAND);
  for (let x = 7; x <= 9; x++)
    for (let z = 7; z <= 9; z++)
      if (x !== 8 || z !== 8)
        for (let y = 4; y <= 6; y++) g.world.set(x, y, z, B.STONE);
  const initialXP = g.player.xp,
    initialKills = g.player.stats.kills;
  tick(g, 1);
  assert.equal(e.health, 9);
  assert.equal(e.hurt, 10);
  assert.equal(e.velX, 0);
  assert.equal(e.velZ, 0);
  tick(g, 90);
  assert.equal(e.dead, true);
  assert.equal(g.player.xp, initialXP);
  assert.equal(g.player.stats.kills, initialKills);
});

test("dropped items rise to the water surface, persist mid-rise and keep pickup delay and despawn age", () => {
  const g = game();
  g.player.pos = { x: 20, y: 4, z: 20 };
  for (let y = 4; y <= 5; y++) g.world.set(1, y, 1, B.WATER);
  for (let y = 4; y <= 5; y++)
    for (const [x, z] of [
      [0, 1],
      [2, 1],
      [1, 0],
      [1, 2],
    ])
      g.world.set(x, y, z, B.STONE);
  g.entities.drop(
    B.SAND,
    3,
    new THREE.Vector3(1.5, 4.2, 1.5),
    new THREE.Vector3(),
    500,
  );
  for (let i = 0; i < 80; i++) g.entities.tick();
  const mid = g.entities.drops[0];
  assert.ok(mid.pos.y > 4.6);
  assert.equal(mid.age, 80);
  assert.equal(mid.delay, 420);
  const copy = game();
  copy.player.pos = { x: 20, y: 4, z: 20 };
  copy.world = g.world;
  copy.entities.restore(g.entities.serialize());
  let surfaceReached = false;
  for (let i = 0; i < 220; i++) {
    g.entities.tick();
    copy.entities.tick();
    const y = g.entities.drops[0].pos.y;
    if (y > 5.75) surfaceReached = true;
    if (i > 120)
      assert.ok(
        y > 5.25 && y < 6.05,
        `Floating item returned to the bottom: ${y}`,
      );
  }
  assert.deepEqual(g.entities.serialize(), copy.entities.serialize());
  assert.ok(surfaceReached);
  assert.equal(g.entities.drops[0].count, 3);
  g.entities.clear();
  copy.entities.clear();
});
test("flow carries dropped loot downstream and lava destroys ordinary items while preserving netherite", () => {
  const g = game();
  g.player.pos = { x: 20, y: 4, z: 20 };
  for (let x = 0; x <= 7; x++)
    for (let z = 0; z <= 2; z++) g.world.set(x, 4, z, B.WATER, true, x);
  g.entities.drop(
    B.SAND,
    1,
    new THREE.Vector3(1.5, 4.4, 1.5),
    new THREE.Vector3(),
    500,
  );
  for (let n = 0; n < 20; n++) g.entities.tick();
  assert.ok(g.entities.drops[0].pos.x > 2.5);
  g.entities.clear();
  g.world.set(12, 4, 1, B.LAVA);
  g.entities.drop(
    B.SAND,
    1,
    new THREE.Vector3(12.5, 4.4, 1.5),
    new THREE.Vector3(),
    500,
  );
  g.entities.tick();
  assert.equal(g.entities.drops.length, 0);
  const id = Object.keys(items).find((k) =>
    items[k].key?.startsWith("netherite_"),
  );
  assert.ok(
    id,
    "The registered netherite tool must participate in the lava check",
  );
  {
    g.entities.drop(
      id,
      1,
      new THREE.Vector3(12.5, 4.4, 1.5),
      new THREE.Vector3(),
      500,
    );
    for (let n = 0; n < 10; n++) g.entities.tick();
    assert.equal(g.entities.drops.length, 1);
    assert.ok(g.entities.drops[0].pos.y > 4.4);
  }
  g.entities.clear();
});

test("distant animals do not regenerate evicted terrain during rendering and survive return through a save", () => {
  const g = game(),
    home = { x: -16.5, y: 4, z: -0.5 };
  g.player.pos = { ...home };
  g.world.generate(-2, -1);
  const chicken = g.entities.mob("chicken", home);
  chicken.health = 3;
  chicken.age = -2400;
  chicken.love = 117;
  chicken.eggTime = 2345;
  g.player.pos = { x: 1000.5, y: 4, z: 1000.5 };
  g.entities.tick();
  g.world.chunks.clear();
  for (let i = 0; i < 3; i++) g.entities.render(0.5);
  assert.equal(
    g.world.chunks.size,
    0,
    "hidden animal lighting must not reload old terrain",
  );
  assert.equal(
    g.entities.mobs.length,
    0,
    "unloaded passive models should release resources",
  );
  const saved = JSON.parse(JSON.stringify(g.entities.serialize()));
  assert.equal(saved.mobs.length, 1);
  g.entities.restore(saved);
  assert.equal(g.entities.mobs.length, 0);
  g.player.pos = { ...home };
  g.entities.populate();
  const returned = g.entities.mobs.find(
    (m) => m.type === "chicken" && m.pos.x === home.x,
  );
  assert.ok(returned);
  assert.equal(returned.health, 3);
  assert.equal(returned.age, -2400);
  assert.equal(returned.love, 117);
  assert.equal(returned.eggTime, 2345);
  g.entities.populate();
  assert.equal(
    g.entities.mobs.filter((m) => m.type === "chicken" && m.pos.x === home.x)
      .length,
    1,
  );
  g.entities.clear();
  assert.equal(g.entities.serialize().mobs.length, 0);
});

test("exploration gets fresh local animals without erasing an existing distant farm", () => {
  const g = game();
  for (let i = 0; i < 24; i++)
    g.entities.mob("cow", { x: i * 0.2, y: 4, z: 0 });
  g.player.pos = { x: 1024.5, y: 4, z: -1024.5 };
  g.entities.tick();
  g.entities.populate();
  assert.ok(
    g.entities.mobs.some(
      (m) =>
        Math.hypot(m.pos.x - g.player.pos.x, m.pos.z - g.player.pos.z) < 80,
    ),
    "old animals must not consume a global exploration cap",
  );
  const saved = g.entities.serialize();
  assert.ok(
    saved.mobs.filter((m) => m.type === "cow" && m.pos.z === 0).length === 24,
  );
  g.entities.restore(JSON.parse(JSON.stringify(saved)));
  g.player.pos = { x: 8.5, y: 4, z: 0.5 };
  g.entities.populate();
  assert.equal(
    g.entities.mobs.filter((m) => m.type === "cow" && m.pos.z === 0).length,
    24,
  );
});

test("crowded animal chunks can populate once capacity frees, and Spectator never populates animals", () => {
  const g = game();
  for (let i = 0; i < 24; i++)
    g.entities.mob("cow", { x: 8 + i * 0.02, y: 4, z: 8 });
  g.entities.populate();
  assert.equal(g.entities.mobs.length, 24);
  for (const m of g.entities.mobs) g.entities.dispose(m);
  g.entities.mobs = [];
  g.entities.populate();
  assert.ok(
    g.entities.mobs.length > 0,
    "capacity must not permanently mark a viable chunk empty",
  );
  const spectator = game();
  spectator.player.mode = "Spectator";
  spectator.entities.populate();
  assert.equal(spectator.entities.mobs.length, 0);
});

test("unloaded loot and primed TNT stop ticking, release models, and resume through a save without duplicates", () => {
  const g = game(),
    home = { x: -16.5, y: 4.5, z: -0.5 };
  g.player.pos = { x: 8.5, y: 4, z: 8.5 };
  g.entities.drop(
    "iron_pickaxe",
    1,
    new THREE.Vector3(home.x, home.y, home.z),
    new THREE.Vector3(0.02, 0.1, 0.03),
    40,
    { durability: 17 },
  );
  g.entities.drops[0].age = 5990;
  g.entities.prime(new THREE.Vector3(home.x + 2, 4, home.z), 2, {
    x: 0.01,
    y: 0.2,
    z: 0.03,
  });
  const original = JSON.parse(JSON.stringify(g.entities.serialize()));
  g.player.pos = { x: 1000, y: 4, z: 1000 };
  g.entities.tick();
  g.world.chunks.clear();
  for (let i = 0; i < 30; i++) {
    g.world.tickCount++;
    g.entities.tick();
    g.entities.render(0.5);
  }
  assert.equal(
    g.world.chunks.size,
    0,
    "unloaded loot must not force terrain regeneration",
  );
  assert.equal(g.entities.drops.length, 0);
  assert.equal(g.entities.primed.length, 0);
  const save = JSON.parse(JSON.stringify(g.entities.serialize()));
  assert.deepEqual(
    save.drops,
    original.drops,
    "despawn age and pickup delay pause outside simulation range",
  );
  assert.deepEqual(
    save.primed,
    original.primed,
    "TNT must not explode in an unloaded region",
  );
  g.entities.restore(save);
  assert.equal(g.entities.drops.length, 0);
  assert.equal(g.entities.primed.length, 0);
  g.player.pos = { x: home.x, y: 4, z: home.z };
  g.entities.wakeNearby();
  assert.deepEqual(g.entities.serialize().drops, original.drops);
  assert.deepEqual(g.entities.serialize().primed, original.primed);
  g.entities.wakeNearby();
  assert.equal(g.entities.drops.length, 1);
  assert.equal(g.entities.primed.length, 1);
  g.entities.tick();
  assert.equal(g.entities.primed[0].fuse, 1);
  assert.equal(g.entities.drops[0].age, 5991);
  assert.equal(g.entities.drops[0].delay, 39);
  assert.equal(g.entities.drops[0].extra.durability, 17);
  g.entities.clear();
  assert.deepEqual(g.entities.serialize().drops, []);
  assert.deepEqual(g.entities.serialize().primed, []);
});
