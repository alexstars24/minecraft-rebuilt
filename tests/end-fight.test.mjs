import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import fs from "node:fs";
import { World } from "../src/world.js";
import { Player } from "../src/player.js";
import { Entities } from "../src/entities.js";
import { Projectiles } from "../src/projectiles.js";
import { B, blocks } from "../src/blocks.js";
import { EndFight } from "../src/end-fight.js";
import { endSpikes, FOUNTAIN } from "../src/end-arena.js";
import { tickEndPortal, touchingEndPortal } from "../src/end-portals.js";
import { experience, xpForLevel } from "../src/experience.js";
import { Game } from "../src/main.js";
function game(seed = "dragon-audit", save = null) {
  const world = new World(
    save?.meta || {
      seed,
      dimension: "end",
      structures: false,
      randomTickSpeed: 0,
      difficulty: "Normal",
    },
  );
  if (save) world.restore(save);
  const g = {
    world,
    player: new Player(world, { x: 0.5, y: 65, z: 16.5 }),
    renderer: {
      scene: new THREE.Scene(),
      texture: () => new THREE.Texture(),
      settings: {},
      sunlight: { value: 1 },
      animatedItemMeshes: new Set(),
      spriteParticles() {},
      swingHand() {},
      debris() {},
      blockItemMesh: () =>
        new THREE.Mesh(
          new THREE.BoxGeometry(0.2, 0.2, 0.2),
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
      play(...v) {
        this.events.push(v);
      },
    },
    ui: { refreshHUD() {} },
    changing: false,
  };
  g.entities = new Entities(g);
  g.projectiles = new Projectiles(g);
  return g;
}
function cloneWorld(g) {
  return game(
    g.world.meta.seed,
    JSON.parse(JSON.stringify(g.world.serialize())),
  );
}
function advance(g, n) {
  for (let i = 0; i < n; i++) {
    g.world.tickCount++;
    if (g.player.hurtTime) g.player.hurtTime--;
    g.entities.endFight.tick();
  }
}
function destroyAll(g) {
  for (const c of g.entities.endFight.state.crystals)
    g.entities.endFight.destroyCrystal(c);
}
test("End arena has ten seeded pillar heights, two cages and an initially sealed fountain across chunk order", () => {
  for (const seed of ["dragon-audit", "second-arena", "negative-arena"]) {
    const a = game(seed),
      b = game(seed),
      spikes = endSpikes(a.world);
    assert.equal(spikes.length, 10);
    assert.equal(spikes.filter((s) => s.caged).length, 2);
    const chunks = new Set(["0,0", "-1,-1", "0,-1", "-1,0"]);
    for (const s of spikes)
      for (let z = -1; z <= 1; z++)
        for (let x = -1; x <= 1; x++)
          chunks.add(`${Math.floor(s.x / 16) + x},${Math.floor(s.z / 16) + z}`);
    for (const c of chunks) a.world.generate(...c.split(",").map(Number));
    for (const c of [...chunks].reverse())
      b.world.generate(...c.split(",").map(Number));
    for (const c of chunks)
      assert.deepEqual(a.world.chunks.get(c).data, b.world.chunks.get(c).data);
    for (const s of spikes) {
      assert.equal(a.world.get(s.x, s.y, s.z), B.BEDROCK);
      assert.equal(a.world.get(s.x, s.y - 1, s.z), B.OBSIDIAN);
      if (s.caged) {
        let bars = 0;
        for (let x = -2; x <= 2; x++)
          for (let z = -2; z <= 2; z++)
            for (let y = 1; y <= 4; y++)
              bars += a.world.get(s.x + x, s.y + y, s.z + z) === B.IRON_BARS;
        assert.equal(bars, 73);
      }
    }
    assert.equal(a.world.get(1, FOUNTAIN.y, 0), B.AIR);
    assert.equal(a.world.get(0, FOUNTAIN.y + 3, 0), B.BEDROCK);
  }
});
test("crystal arrows use swept collision and cages occlude shots; destroyed crystals stay destroyed on reload", () => {
  const g = game(),
    f = g.entities.endFight,
    s = endSpikes(g.world).find((s) => !s.caged),
    c = f.state.crystals.find((c) => c.id === s.id);
  const start = new THREE.Vector3(c.pos.x, c.pos.y + 1, c.pos.z + 7),
    direction = new THREE.Vector3(0, 0, -1);
  assert.equal(g.entities.pick(start, direction, 10)?.type, "end_crystal");
  g.projectiles.arrow(start, new THREE.Vector3(0, 0, -8), false, false);
  g.projectiles.tick();
  assert.equal(c.alive, false);
  assert.equal(g.projectiles.arrows.length, 0);
  const reload = cloneWorld(g);
  assert.equal(
    reload.entities.endFight.state.crystals.find((v) => v.id === c.id).alive,
    false,
  );
  const cage = endSpikes(g.world).find((s) => s.caged),
    cc = f.state.crystals.find((c) => c.id === cage.id);
  const pos = new THREE.Vector3(cc.pos.x, cc.pos.y + 1, cc.pos.z + 7);
  g.projectiles.arrow(pos, new THREE.Vector3(0, 0, -8), false, false);
  g.projectiles.tick();
  assert.equal(cc.alive, true);
  assert.ok(g.projectiles.arrows.at(-1).block);
});
test("dragon healing, connected crystal damage, head damage and perched arrow immunity survive a mid-fight reload", () => {
  const g = game(),
    f = g.entities.endFight,
    c = f.state.crystals[0],
    d = f.state.dragon;
  d.pos = { x: c.pos.x + 5, y: c.pos.y + 2, z: c.pos.z };
  d.health = 150;
  d.phase = "circling";
  f.state.ticks = 9;
  advance(g, 1);
  assert.equal(d.health, 151);
  assert.equal(d.healing, c.id);
  f.destroyCrystal(c);
  assert.equal(d.health, 141);
  assert.equal(d.healing, null);
  d.hurt = 0;
  f.hit({ part: "body" }, 8);
  assert.equal(d.health, 138);
  d.hurt = 0;
  f.hit({ part: "head" }, 8);
  assert.equal(d.health, 130);
  d.phase = "perched";
  d.hurt = 0;
  f.hit({ part: "head" }, 20, true);
  assert.equal(d.health, 130);
  f.hit({ part: "head" }, 8, false);
  assert.equal(d.health, 122);
  const reload = cloneWorld(g),
    saved = reload.entities.endFight.state.dragon;
  assert.equal(saved.health, 122);
  assert.equal(saved.phase, "perched");
  assert.equal(saved.perchedDamage, 8);
  assert.equal(saved.hurt, 10);
});
test("flight eventually lands at a reachable head height, launches breath and takes off again", () => {
  const g = game(),
    f = g.entities.endFight,
    seen = new Set();
  g.player.mode = "Creative";
  destroyAll(g);
  let head = null;
  for (let i = 0; i < 1400; i++) {
    advance(g, 1);
    seen.add(f.state.dragon.phase);
    if (f.state.dragon.phase === "perched") head = f.headPosition();
  }
  for (const phase of [
    "circling",
    "strafing",
    "approaching",
    "landing",
    "perched",
    "takeoff",
  ])
    assert.ok(seen.has(phase), phase);
  assert.ok(
    head.y >= 67 && head.y <= 69,
    "perched head accessible from the island",
  );
  assert.ok(g.audio.events.some((e) => e[0] === "mob.enderdragon.breath"));
});
test("breath clouds harm Survival players, bypass armor and expire; dragon contact respects armor", () => {
  const g = game(),
    f = g.entities.endFight;
  g.player.pos = { x: 10, y: 65, z: 10 };
  f.state.dragon.phase = "perched";
  f.state.dragon.phaseTicks = 90;
  f.state.dragon.pos = { x: 0, y: 69, z: 0 };
  g.player.inventory.armor = [
    { id: "diamond_helmet", durability: 100 },
    { id: "diamond_chestplate", durability: 100 },
    { id: "diamond_leggings", durability: 100 },
    { id: "diamond_boots", durability: 100 },
  ];
  f.state.clouds.push({
    id: 99,
    pos: { x: 10, y: 65.1, z: 10 },
    radius: 3,
    age: 19,
  });
  f.tickAttacks();
  assert.equal(g.player.health, 14);
  g.player.hurtTime = 0;
  g.player.damage(10, "was slain by Ender Dragon");
  assert.ok(g.player.health > 4);
  f.state.clouds[0].age = 599;
  f.tickAttacks();
  assert.equal(f.state.clouds.length, 0);
});
test("death unlocks the exit once, saves physical XP and egg, and reload never duplicates rewards or the dragon", () => {
  const g = game(),
    f = g.entities.endFight;
  g.player.mode = "Creative";
  destroyAll(g);
  f.state.dragon.hurt = 0;
  f.hit({ part: "head" }, 200);
  assert.equal(f.state.dragon.phase, "dying");
  advance(g, 199);
  assert.equal(f.state.defeated, false);
  const mid = cloneWorld(g);
  mid.player.mode = "Creative";
  advance(mid, 1);
  const state = mid.entities.endFight.state;
  assert.equal(state.defeated, true);
  assert.equal(state.deaths, 1);
  assert.equal(
    state.orbs.reduce((v, o) => v + o.value, 0),
    12000,
  );
  assert.equal(mid.world.get(1, FOUNTAIN.y, 0), B.END_PORTAL);
  assert.equal(mid.world.get(0, FOUNTAIN.y + 4, 0), B.DRAGON_EGG);
  const final = cloneWorld(mid);
  advance(final, 250);
  assert.equal(final.entities.endFight.state.deaths, 1);
  assert.equal(final.entities.endFight.dragon, null);
  assert.ok(final.entities.endFight.state.orbs.length);
  final.player.pos = { ...final.entities.endFight.state.orbs[0].pos };
  advance(final, 1);
  assert.ok(final.player.xp > 0);
  const paid = final.player.xp;
  const saved = cloneWorld(final);
  saved.player.restore(final.player.serialize());
  advance(saved, 1);
  assert.ok(saved.player.xp >= paid);
  assert.ok(
    saved.entities.endFight.state.orbs.reduce((v, o) => v + o.value, 0) +
      saved.player.xp <=
      12000,
  );
});
test("the exit is gated by dragon victory and first exit enters the ending controller", () => {
  const g = game();
  g.player.pos = { x: 1.5, y: 64, z: 0.5 };
  g.world.set(1, 64, 0, B.END_PORTAL);
  assert.equal(touchingEndPortal(g.world, g.player), true);
  const calls = [];
  g.dimensions = { destination: () => new World({ type: "Superflat" }) };
  g.completeEnd = (pos) => calls.push(pos);
  assert.equal(tickEndPortal(g), false);
  assert.equal(calls.length, 0);
  g.entities.endFight.state.defeated = true;
  assert.equal(tickEndPortal(g), true);
  assert.equal(calls.length, 1);
});
test("completion runs the original ending once and passes a safe home arrival to dimension travel", async () => {
  const g = game(),
    calls = [];
  g.ui.ending = async (done) => {
    calls.push("ending");
    await done();
  };
  g.travel = async (id, options) => {
    calls.push({ id, options });
    g.changing = false;
    return true;
  };
  const pos = { x: 5, y: 64, z: 10 };
  await Game.prototype.completeEnd.call(g, pos);
  assert.equal(g.player.seenCredits, true);
  assert.equal(calls[0], "ending");
  assert.equal(calls[1].id, "overworld");
  assert.deepEqual(calls[1].options.position, pos);
  calls.length = 0;
  await Game.prototype.completeEnd.call(g, pos);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, "overworld");
  const p = new Player(g.world, pos);
  p.restore(g.player.serialize());
  assert.equal(p.seenCredits, true);
});
test("XP curves match level boundaries, including the first dragon reward", () => {
  for (const [level, total] of [
    [0, 0],
    [1, 7],
    [16, 352],
    [17, 394],
    [30, 1395],
    [31, 1507],
    [32, 1628],
  ]) {
    assert.equal(xpForLevel(level), total);
    assert.equal(experience(total).level, level);
    assert.equal(experience(total).progress, 0);
    if (total) assert.equal(experience(total - 1).level, level - 1);
  }
  assert.equal(experience(12000).level, 68);
  assert.ok(experience(12000).progress > 0 && experience(12000).progress < 1);
});
test("dragon meshes are articulated, use original media, and clearing releases scene models", () => {
  const g = game(),
    f = g.entities.endFight;
  f.render(1);
  assert.equal(f.models.size, 10);
  assert.equal(f.dragon.wings.length, 2);
  assert.equal(f.dragon.tail.length, 12);
  assert.ok(f.dragon.group.children.length > 20);
  const old = f.dragon.group;
  g.entities.clear();
  assert.equal(old.parent, null);
  assert.equal(f.models.size, 0);
  f.render(1);
  assert.equal(f.models.size, 10);
});

test("arrival platform lies outside the island and is unobstructed across seeds and reloads", async () => {
  const { prepareEndArrival } = await import("../src/end-portals.js");
  for (const seed of ["dragon-audit", "platform-second", "platform-third"]) {
    const g = game(seed),
      arrival = prepareEndArrival(g.world);
    g.player.pos = { ...arrival.position };
    assert.equal(g.player.collides(100.5, 49, 0.5), false);
    assert.equal(g.world.get(100, 52, 0), B.AIR);
    assert.equal(g.world.get(100, 60, 0), B.AIR);
    const saved = cloneWorld(g);
    assert.equal(saved.world.get(100, 52, 0), B.AIR);
    assert.equal(saved.world.get(100, 48, 0), B.OBSIDIAN);
  }
});
test("library webs provide three naturally mineable strings and the Survival bow recipe", async () => {
  const { nearestStronghold } = await import("../src/strongholds.js"),
    { blockDrop, miningTime } = await import("../src/blocks.js"),
    { findRecipe } = await import("../src/inventory.js"),
    { plantSupported } = await import("../src/agriculture.js");
  const w = new World({
      seed: "dragon-audit",
      structures: true,
      randomTickSpeed: 0,
    }),
    s = nearestStronghold(w, { x: 0, z: 0 }),
    library = s.pieces.find((p) => p.type === "library");
  let count = 0;
  for (const x of [-2, 2])
    for (const z of [-3, 3]) {
      assert.equal(
        w.get(library.x + x, library.y + 2, library.z + z),
        B.COBWEB,
      );
      assert.equal(
        plantSupported(w, library.x + x, library.y + 2, library.z + z),
        true,
      );
      count++;
    }
  assert.ok(count >= 3);
  assert.equal(blockDrop(B.COBWEB, "wooden_sword"), "string");
  assert.equal(blockDrop(B.COBWEB, "diamond_pickaxe"), null);
  assert.equal(miningTime(B.COBWEB, "wooden_sword"), 0.4);
  const grid = [
    null,
    "stick",
    "string",
    "stick",
    null,
    "string",
    null,
    "stick",
    "string",
  ].map((id) => (id ? { id, count: 1 } : null));
  assert.equal(findRecipe(grid, 3).out, "bow");
});
test("dragon egg teleports on use, survives reload and can be collected by falling onto a torch", async () => {
  const { teleportDragonEgg } = await import("../src/dragon-egg.js");
  const g = game();
  g.world.set(0, 68, 0, B.DRAGON_EGG);
  assert.equal(
    teleportDragonEgg(g, { id: B.DRAGON_EGG, x: 0, y: 68, z: 0 }),
    true,
  );
  assert.equal(g.world.get(0, 68, 0), B.AIR);
  assert.equal(
    [...g.world.edits.values()].filter((id) => id === B.DRAGON_EGG).length,
    1,
  );
  const reload = cloneWorld(g);
  assert.equal(
    [...reload.world.edits.values()].filter((id) => id === B.DRAGON_EGG).length,
    1,
  );
  const drops = [];
  reload.world.onDrop = (id, pos, count) => drops.push({ id, pos, count });
  reload.world.set(200, 4, 0, B.STONE);
  reload.world.set(200, 5, 0, B.TORCH);
  reload.world.set(200, 6, 0, B.STONE);
  reload.world.set(200, 7, 0, B.DRAGON_EGG);
  reload.world.set(200, 6, 0, B.AIR);
  for (let n = 0; n < 60; n++) reload.world.tick({ x: 200, y: 5, z: 0 });
  assert.ok(drops.some((d) => d.id === B.DRAGON_EGG));
  assert.equal(reload.world.get(200, 5, 0), B.TORCH);
});
test("the End sky is finely tiled, original ending media verifies and dragon sound aliases exist", async () => {
  const crypto = await import("node:crypto"),
    { SkyEnvironment } = await import("../src/sky.js");
  const sky = new SkyEnvironment(() => new THREE.Texture());
  assert.equal(Math.max(...sky.endSky.geometry.attributes.uv.array), 16);
  assert.equal(sky.endSky.material.map.wrapS, THREE.RepeatWrapping);
  const sources = JSON.parse(
    fs.readFileSync(new URL("../assets/ending-sources.json", import.meta.url)),
  );
  assert.equal(Object.keys(sources).length, 3);
  for (const [name, info] of Object.entries(sources))
    assert.equal(
      crypto
        .createHash("sha256")
        .update(fs.readFileSync(new URL("../assets/" + name, import.meta.url)))
        .digest("hex"),
      info.sha256,
    );
  const sounds = JSON.parse(
    fs.readFileSync(new URL("../assets/sounds.json", import.meta.url)),
  );
  for (const event of [
    "mob.enderdragon.hit",
    "mob.enderdragon.end",
    "mob.enderdragon.wings",
    "mob.enderdragon.growl",
    "xp.pickup",
  ])
    assert.ok(
      Object.keys(sounds).some((n) => n === event || n.startsWith(event + ".")),
    );
  assert.ok(
    fs
      .readFileSync(new URL("../assets/end.txt", import.meta.url), "utf8")
      .includes("PLAYERNAME"),
  );
});
test("rendered head position and melee hit box agree through flight turns and perching", () => {
  const g = game(),
    f = g.entities.endFight;
  for (const phase of ["circling", "perched"])
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
      for (const turning of [-2, 0, 2]) {
        Object.assign(f.state.dragon, {
          pos: { x: 0, y: 69, z: 0 },
          yaw,
          phase,
          turning,
        });
        f.render(1);
        const center = f.headPosition(),
          actual = f.dragon.head.position
            .clone()
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
            .add(new THREE.Vector3(0, 69, 0));
        assert.ok(center.distanceTo(actual) < 1e-6);
        const direction = new THREE.Vector3(0, 0, 1).applyAxisAngle(
            new THREE.Vector3(0, 1, 0),
            yaw,
          ),
          origin = center.clone().addScaledVector(direction, -3);
        assert.equal(f.trace(origin, direction, 3)?.target.part, "head");
      }
});
