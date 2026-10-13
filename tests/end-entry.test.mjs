import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import fs from "node:fs";
import { VoxelRenderer } from "../src/render.js";
import { World } from "../src/world.js";
import { B, blocks, items, miningTime } from "../src/blocks.js";
import { Player } from "../src/player.js";
import { Entities } from "../src/entities.js";
import { Projectiles } from "../src/projectiles.js";
import { Game } from "../src/main.js";
import { Dimensions } from "../src/dimensions.js";
import {
  strongholdPositions,
  nearestStronghold,
  strongholdLayout,
} from "../src/strongholds.js";
import {
  endFrames,
  fillEndFrame,
  completeEndFrame,
  activateEndPortal,
  touchingEndPortal,
  prepareEndArrival,
  tickEndPortal,
} from "../src/end-portals.js";
import { boxesFor } from "../src/shapes.js";
import { tickBlazeSpawners } from "../src/progression-mobs.js";
import { torchSupported, torchPoint } from "../src/torches.js";

function game(seed = "end-entry-audit", dimension = "overworld") {
  const world = new World({
    seed,
    type: "Superflat",
    structures: false,
    dimension,
    randomTickSpeed: 0,
    difficulty: "Normal",
  });
  const g = {
    world,
    player: new Player(world, { x: 8.5, y: 4, z: 8.5 }),
    renderer: {
      scene: new THREE.Scene(),
      texture: () => new THREE.Texture(),
      settings: {},
      sunlight: { value: 1 },
      animatedItemMeshes: new Set(),
      spriteParticles() {},
      swingHand() {},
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
      play(...args) {
        this.events.push(args);
      },
    },
    ui: { state: "playing", refreshHUD() {} },
    useCooldown: 0,
  };
  g.entities = new Entities(g);
  g.projectiles = new Projectiles(g);
  return g;
}
function ring(w, c, filled = true) {
  for (const f of endFrames(c)) {
    w.set(f.x, f.y, f.z, B.END_PORTAL_FRAME);
    w.setState(f.x, f.y, f.z, { facing: f.facing, eye: filled });
  }
}
function layout(seed) {
  const w = new World({ seed, structures: true, randomTickSpeed: 0 });
  const s = nearestStronghold(w, { x: 0, z: 0 });
  const b = s.bounds,
    chunks = [];
  for (let z = Math.floor(b[1] / 16); z <= Math.floor(b[3] / 16); z++)
    for (let x = Math.floor(b[0] / 16); x <= Math.floor(b[2] / 16); x++)
      chunks.push([x, z]);
  return { w, s, chunks };
}

test("strongholds have 128 deterministic ring positions, a connected portal leaf and varied room roles", () => {
  for (const seed of [
    "end-entry-audit",
    "negative-stronghold",
    "different-stronghold",
  ]) {
    const w = new World({ seed });
    const pos = strongholdPositions(w);
    assert.equal(pos.length, 128);
    assert.deepEqual(pos, strongholdPositions(new World({ seed })));
    assert.deepEqual(
      Array.from(
        { length: 8 },
        (_, i) => pos.filter((p) => p.ring === i).length,
      ),
      [3, 6, 10, 15, 21, 28, 36, 9],
    );
    for (const p of pos) {
      const radius = Math.hypot(p.x, p.z);
      assert.ok(radius > 1390 + p.ring * 3072 && radius < 2710 + p.ring * 3072);
    }
    const s = strongholdLayout(w, pos[0]);
    assert.ok(s.pieces.length >= 26);
    assert.equal(s.pieces.filter((p) => p.type === "portal").length, 1);
    assert.ok(s.pieces.some((p) => p.type === "library"));
    assert.equal(s.x, pos[0].x);
  }
  assert.equal(strongholdPositions(new World({ structures: false })).length, 0);
  assert.equal(
    strongholdPositions(new World({ dimension: "nether" })).length,
    0,
  );
});
test("generated strongholds match across chunk order and preserve looted chests, eyes and broken spawners", () => {
  const { w, s, chunks } = layout("end-entry-audit"),
    other = new World({ ...w.meta });
  for (const c of chunks) w.generate(...c);
  for (const c of [...chunks].reverse()) other.generate(...c);
  for (const c of chunks)
    assert.deepEqual(w.generate(...c).data, other.generate(...c).data);
  assert.deepEqual([...w.states].sort(), [...other.states].sort());
  assert.deepEqual([...w.containers].sort(), [...other.containers].sort());
  for (const f of endFrames(s.portal))
    assert.equal(w.get(f.x, f.y, f.z), B.END_PORTAL_FRAME);
  assert.ok(w.containers.size > 2);
  const chest = [...w.containers][0];
  chest[1].slots.fill(null);
  const frame = endFrames(s.portal)[0];
  w.setState(frame.x, frame.y, frame.z, { eye: true });
  const spawner = [...w.states].find(([k, v]) => v.mob === "silverfish")[0];
  w.set(...spawner.split(",").map(Number), B.AIR);
  const restored = new World(w.meta);
  restored.restore(w.serialize());
  for (const c of [...chunks].reverse()) restored.generate(...c);
  assert.ok(restored.containers.get(chest[0]).slots.every((s) => !s));
  assert.ok(restored.states.get(`${frame.x},${frame.y},${frame.z}`).eye);
  assert.equal(restored.get(...spawner.split(",").map(Number)), B.AIR);
});
test("generated room floors can be walked and jumped from the entrance to every chest and portal stairs", () => {
  for (const seed of [
    "end-entry-audit",
    "negative-stronghold",
    "different-stronghold",
  ]) {
    const { w, s, chunks } = layout(seed);
    for (const c of chunks) w.generate(...c);
    const p = new Player(w, { x: s.x + 0.5, y: s.y + 1, z: s.z + 0.5 }),
      queue = [[s.x, s.y + 1, s.z]],
      seen = new Set([queue[0].join(",")]);
    const valid = (x, y, z) =>
      !p.collides(x + 0.5, y, z + 0.5) && p.supported(x + 0.5, y, z + 0.5);
    assert.ok(valid(...queue[0]));
    for (let i = 0; i < queue.length; i++) {
      const [x, y, z] = queue[i];
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        for (const dy of [-1, -0.5, 0, 0.5, 1]) {
          const at = [x + dx, y + dy, z + dz],
            k = at.join(",");
          if (
            seen.has(k) ||
            at[0] < s.bounds[0] ||
            at[0] > s.bounds[2] ||
            at[2] < s.bounds[1] ||
            at[2] > s.bounds[3] ||
            at[1] < -49 ||
            at[1] > 40 ||
            !valid(...at)
          )
            continue;
          seen.add(k);
          queue.push(at);
        }
    }
    const near = (x, y, z) =>
      queue.some(
        (p) => Math.hypot(p[0] - x, p[2] - z) < 2.5 && Math.abs(p[1] - y) < 2,
      );
    for (const [k] of w.containers)
      assert.ok(
        near(...k.split(",").map(Number)),
        "unreachable chest " + seed + " " + k,
      );
    assert.ok(
      near(s.portal.x, s.portal.y, s.portal.z - 2),
      "unreachable portal " + seed,
    );
    for (const room of s.pieces)
      assert.ok(
        queue.some(
          (a) =>
            Math.abs(a[0] - room.x) < 3 &&
            Math.abs(a[2] - room.z) < 3 &&
            Math.abs(a[1] - room.y - 1) < 2,
        ),
        "unreachable room " + seed + " " + room.i,
      );
  }
});
test("twelve inward-facing filled frames activate a 3x3 portal across a negative chunk boundary", () => {
  const g = game(),
    c = { x: -16, y: 8, z: -1 };
  ring(g.world, c, false);
  g.player.inventory.slots[0] = { id: "ender_eye", count: 12 };
  g.player.inventory.selected = 0;
  const frames = endFrames(c);
  for (let i = 0; i < 12; i++) {
    assert.ok(fillEndFrame(g, { ...frames[i], id: B.END_PORTAL_FRAME }));
    assert.equal(g.world.get(c.x, c.y, c.z), i === 11 ? B.END_PORTAL : B.AIR);
  }
  assert.equal(g.player.inventory.held, null);
  assert.ok(completeEndFrame(g.world, c));
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++)
      assert.equal(g.world.get(c.x + x, c.y, c.z + z), B.END_PORTAL);
  const restored = new World(g.world.meta);
  restored.restore(g.world.serialize());
  assert.ok(completeEndFrame(restored, c));
  assert.equal(restored.get(c.x, c.y, c.z), B.END_PORTAL);
  ring(restored, { x: 12, y: 8, z: 12 });
  restored.setState(12, 8, 10, { facing: 0 });
  assert.equal(activateEndPortal(restored, 12, 8, 10), null);
});
test("frame interactions do not consume a second eye or throw it; frames have the original raised base and eye shape", () => {
  const g = game(),
    c = { x: 8, y: 4, z: 8 };
  ring(g.world, c);
  const f = endFrames(c)[0];
  g.target = { ...f, id: B.END_PORTAL_FRAME };
  g.player.inventory.slots[0] = { id: "ender_eye", count: 3 };
  Game.prototype.use.call(g);
  assert.equal(g.player.inventory.held.count, 3);
  assert.equal(g.projectiles.end.eyes.length, 0);
  assert.deepEqual(boxesFor(g.world, f.x, f.y, f.z, B.END_PORTAL_FRAME, true), [
    [0, 0, 0, 1, 0.8125, 1],
    [0.25, 0.8125, 0.25, 0.75, 1, 0.75],
  ]);
  assert.equal(miningTime(B.END_PORTAL_FRAME, "diamond_pickaxe"), Infinity);
  assert.equal(blocks[B.END_PORTAL].solid, false);
});
test("eyes point twelve blocks toward the staircase, descend nearby, preserve flight across saves and drop or shatter after four seconds", () => {
  const g = game();
  g.world.meta.structures = true;
  g.player.inventory.slots[0] = { id: "ender_eye", count: 4 };
  assert.ok(g.projectiles.throwEye(g.player));
  const eye = g.projectiles.end.eyes[0],
    s = nearestStronghold(g.world, g.player.pos);
  assert.ok(
    Math.abs(
      Math.hypot(eye.target.x - eye.origin.x, eye.target.z - eye.origin.z) - 12,
    ) < 1e-6,
  );
  assert.equal(eye.target.y, eye.origin.y + 8);
  assert.equal(g.player.inventory.held.count, 3);
  for (let n = 0; n < 37; n++) g.projectiles.tick();
  const data = g.projectiles.serialize();
  g.projectiles.restore(data);
  assert.deepEqual(g.projectiles.serialize(), data);
  g.projectiles.end.eyes[0].shatter = false;
  for (let n = 0; n < 43; n++) g.projectiles.tick();
  assert.equal(g.projectiles.end.eyes.length, 0);
  assert.ok(g.entities.drops.some((d) => d.id === "ender_eye"));
  g.player.pos = { x: s.x + 0.5, y: 70, z: s.z + 0.5 };
  assert.ok(g.projectiles.throwEye(g.player));
  assert.equal(g.projectiles.end.eyes[0].target.y, s.y + 1);
  g.projectiles.end.eyes[0].shatter = true;
  for (let n = 0; n < 80; n++) g.projectiles.tick();
  assert.ok(g.audio.events.some((e) => e[0] === "ender_eye.death"));
  assert.equal(g.entities.drops.length, 1);
  g.world.dimension = "nether";
  assert.equal(g.projectiles.throwEye(g.player), false);
});
test("pearl sweeps into walls, teleports with five damage and no stale falling velocity, and retains cooldown and motion through saves", () => {
  const g = game();
  g.player.inventory.slots[0] = { id: "ender_pearl", count: 3 };
  g.player.yaw = 0;
  g.player.pitch = 0;
  for (let y = 4; y <= 8; y++)
    for (let x = 6; x <= 10; x++) g.world.set(x, y, 3, B.STONE);
  assert.ok(g.projectiles.throwPearl(g.player));
  assert.equal(g.player.inventory.held.count, 2);
  assert.equal(g.projectiles.throwPearl(g.player), false);
  const data = g.projectiles.serialize();
  g.projectiles.restore(data);
  assert.deepEqual(g.projectiles.serialize(), data);
  const saved = g.player.serialize();
  const p = new Player(g.world, g.player.pos);
  p.restore(saved);
  assert.equal(p.enderPearlCooldown, 20);
  for (let n = 0; n < 10; n++) g.projectiles.tick();
  assert.equal(g.projectiles.end.pearls.length, 0);
  assert.equal(g.player.health, 15);
  assert.ok(g.player.pos.z > 4.29 && g.player.pos.z < 4.4);
  assert.deepEqual(g.player.vel, { x: 0, y: 0, z: 0 });
  assert.deepEqual(g.player.prev, g.player.pos);
  assert.equal(g.player.fallStart, g.player.pos.y);
  assert.equal(g.player.enderPearlCooldown, 10);
});
test("arrival regenerates a safe 5x5 platform and clears three layers while dimension records retain inventory-independent edits", () => {
  const g = game(),
    dims = new Dimensions(g.world);
  g.world.set(8, 4, 8, B.DIAMOND_BLOCK);
  dims.capture();
  const end = dims.destination("end");
  end.set(100, 48, 0, B.AIR);
  end.set(99, 49, 1, B.CHEST);
  end.set(101, 51, -1, B.STONE);
  const arrival = prepareEndArrival(end);
  assert.deepEqual(arrival.position, { x: 100.5, y: 49, z: 0.5 });
  assert.equal(arrival.yaw, Math.PI / 2);
  const p = new Player(end, arrival.position);
  assert.ok(!p.collides(p.pos.x, p.pos.y, p.pos.z));
  assert.ok(p.supported(p.pos.x, p.pos.y, p.pos.z));
  for (let x = 98; x <= 102; x++)
    for (let z = -2; z <= 2; z++) {
      assert.equal(end.get(x, 48, z), B.OBSIDIAN);
      for (let y = 49; y <= 51; y++) assert.equal(end.get(x, y, z), B.AIR);
    }
  dims.enter(end);
  const restored = Dimensions.restore(dims.serialize());
  assert.equal(restored.active, "end");
  assert.equal(restored.destination("overworld").get(8, 4, 8), B.DIAMOND_BLOCK);
});
test("End portal contact uses the 0.75-height trigger and starts travel instantly without Nether delay", () => {
  const g = game();
  g.world.set(8, 4, 8, B.END_PORTAL);
  const calls = [];
  g.travel = (...a) => calls.push(a);
  g.player.pos = { x: 8.5, y: 4.76, z: 8.5 };
  assert.equal(touchingEndPortal(g.world, g.player), false);
  g.player.pos.y = 4.74;
  g.player.portalCooldown = 300;
  assert.ok(tickEndPortal(g));
  assert.equal(calls[0][0], "end");
  g.player.mode = "Spectator";
  assert.equal(tickEndPortal(g), false);
  g.player.mode = "Survival";
  g.changing = true;
  assert.equal(tickEndPortal(g), false);
});
test("silverfish spawners activate in Overworld and miniature models do not count toward mob caps", () => {
  const g = game();
  g.world.set(8, 4, 8, B.SPAWNER);
  g.world.setState(8, 4, 8, { mob: "silverfish", delay: 0 });
  g.player.mode = "Creative";
  for (let x = 3; x <= 13; x++)
    for (let z = 3; z <= 13; z++) g.world.set(x, 7, z, B.STONE);
  for (let n = 0; n < 100 && !g.entities.mobs.length; n++)
    tickBlazeSpawners(g.entities);
  assert.ok(g.entities.mobs.some((m) => m.type === "silverfish"));
  const before = g.entities.mobs.length;
  g.entities.renderSpawners(1);
  assert.equal(g.entities.mobs.length, before);
  assert.equal(g.entities.spawnerModels.size, 1);
  const silver = g.entities.mobs[0];
  assert.deepEqual(g.entities.dimensions(silver), [0.4, 0.3]);
  assert.equal(silver.health, 8);
  g.entities.environmentHit(silver, 8, true);
  assert.equal(g.entities.drops.length, 0);
  g.entities.clear();
  assert.equal(g.entities.spawnerModels.size, 0);
});

test("portal-frame side UVs remain nondegenerate in all four directions and End portal geometry is a horizontal fullbright sheet", () => {
  const world = new World({ type: "Superflat", structures: false }),
    r = {
      world,
      atlas: {},
      coords: JSON.parse(
        fs.readFileSync(new URL("../assets/atlas.json", import.meta.url)),
      ),
      group: new THREE.Group(),
      chunks: new Map(),
      materials: Array.from({ length: 4 }, () => new THREE.MeshBasicMaterial()),
      biomeColors: { tint: () => [1, 1, 1] },
      animatedAtlas: { tileIds: new Map() },
      buildSteps: VoxelRenderer.prototype.buildSteps,
    };
  for (let f = 0; f < 4; f++) {
    world.set(1 + f * 3, 4, 4, B.END_PORTAL_FRAME);
    world.setState(1 + f * 3, 4, 4, { facing: f, eye: true });
  }
  world.set(8, 6, 10, B.END_PORTAL);
  VoxelRenderer.prototype.build.call(r, world.generate(0, 0));
  const mesh = r.chunks
      .get("0,0")
      .group.children.find((m) => m.material === r.materials[0]),
    p = mesh.geometry.attributes.position,
    n = mesh.geometry.attributes.normal,
    uv = mesh.geometry.attributes.uv;
  for (let f = 0; f < 4; f++) {
    const x = 1 + f * 3,
      us = [];
    for (let i = 0; i < p.count; i++)
      if (
        p.getX(i) === x + 1 &&
        p.getZ(i) >= 4 &&
        p.getZ(i) <= 5 &&
        p.getY(i) >= 4 &&
        p.getY(i) <= 4.8125 &&
        n.getX(i) === 1
      )
        us.push(uv.getX(i));
    // At least 80% of one atlas tile wide, whatever the atlas size.
    const [u0, , u1] = r.coords.end_portal_frame_side;
    assert.ok(
      Math.max(...us) - Math.min(...us) > (u1 - u0) * 0.8,
      "stretched facing " + f,
    );
  }
  const portal = r.chunks
    .get("0,0")
    .group.children.find((m) => m.material === r.materials[3]);
  assert.ok(portal);
  const v = portal.geometry.attributes.position;
  assert.equal(v.count, 4);
  for (let i = 0; i < v.count; i++) {
    assert.equal(v.getY(i), 6.75);
    assert.equal(portal.geometry.attributes.normal.getY(i), 1);
  }
});

test("wall torches place on four sides, survive reload and unrelated floor removal, and drop immediately with their support", () => {
  for (const [wall, normal] of [
    [0, { x: 0, y: 0, z: 1 }],
    [1, { x: 1, y: 0, z: 0 }],
    [2, { x: 0, y: 0, z: -1 }],
    [3, { x: -1, y: 0, z: 0 }],
  ]) {
    const g = game(),
      w = g.world,
      x = wall % 2 ? 15 : 8,
      z = wall % 2 ? 8 : 15;
    w.set(x, 7, z, B.STONE);
    g.player.pos = { x: 8.5, y: 4, z: 8.5 };
    g.player.inventory.slots[0] = { id: B.TORCH, count: 4 };
    g.target = {
      x,
      y: 7,
      z,
      id: B.STONE,
      normal,
      point: { x: x + 0.5, y: 7.5, z: z + 0.5 },
    };
    Game.prototype.use.call(g);
    const tx = x + normal.x,
      tz = z + normal.z;
    assert.equal(w.get(tx, 7, tz), B.TORCH);
    assert.equal(w.states.get(`${tx},7,${tz}`).wall, wall);
    assert.equal(g.player.inventory.slots[0].count, 3);
    assert.ok(torchSupported(w, tx, 7, tz));
    const unloaded = new World(w.meta);
    unloaded.restore(w.serialize());
    const unloadedDrops = [];
    unloaded.onDrop = (...args) => unloadedDrops.push(args);
    unloaded.set(x, 7, z, B.AIR);
    assert.equal(unloaded.get(tx, 7, tz), B.AIR);
    assert.equal(unloadedDrops.length, 1);
    const loaded = new World(w.meta);
    loaded.restore(w.serialize());
    loaded.set(tx, 6, tz, B.STONE);
    loaded.set(tx, 6, tz, B.AIR);
    assert.equal(loaded.get(tx, 7, tz), B.TORCH);
    const drops = [];
    loaded.onDrop = (...args) => drops.push(args);
    loaded.set(x, 7, z, B.AIR);
    assert.equal(loaded.get(tx, 7, tz), B.AIR);
    assert.equal(drops.length, 1);
    assert.equal(drops[0][0], B.TORCH);
    assert.equal(drops[0][2], 1);
    assert.equal(boxesFor(w, tx, 7, tz, B.TORCH, true).length, 0);
    const tip = torchPoint([0.5, 0.625, 0.5], { wall });
    const box = boxesFor(w, tx, 7, tz)[0];
    assert.ok(tip.every((v, a) => v >= box[a] && v <= box[a + 3]));
    assert.ok(tip[1] > 0.7 && tip[1] < 0.8);
  }
  const g = game();
  g.player.inventory.slots[0] = { id: B.TORCH, count: 1 };
  g.world.set(8, 7, 8, B.GLASS_PANE);
  g.target = {
    x: 8,
    y: 7,
    z: 8,
    id: B.GLASS_PANE,
    normal: { x: 1, y: 0, z: 0 },
  };
  Game.prototype.use.call(g);
  assert.equal(g.world.get(9, 7, 8), B.AIR);
  assert.equal(g.player.inventory.slots[0].count, 1);
});

test("generated stronghold torches retain solid wall supports, illuminate library shelves and survive reverse chunk generation", () => {
  for (const seed of [
    "end-entry-audit",
    "negative-stronghold",
    "different-stronghold",
  ]) {
    const { w, s, chunks } = layout(seed);
    for (const [x, z] of chunks.reverse()) w.generate(x, z);
    let torches = 0;
    for (const [key, state] of w.states) {
      const [x, y, z] = key.split(",").map(Number);
      if (w.get(x, y, z) !== B.TORCH) continue;
      torches++;
      assert.ok(torchSupported(w, x, y, z), "unsupported " + key);
      assert.ok(Number.isInteger(state.wall));
    }
    assert.ok(torches > 20);
    for (const p of s.pieces.filter((p) => p.type === "library")) {
      for (const x of [-p.halfX + 2, p.halfX - 2])
        for (const z of [-4, 4])
          assert.equal(w.get(p.x + x, p.y + 3, p.z + z), B.TORCH);
      assert.equal(w.get(p.x + 1, p.y, p.z + 1), B.OAK_PLANKS);
      assert.ok(w.lightAt(p.x + 5, p.y + 3, p.z + 4) >= 14);
    }
  }
});
