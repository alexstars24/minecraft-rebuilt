import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { B } from "../src/blocks.js";
import {
  fluidLevel,
  fluidDelay,
  updateFluid,
  spreadDirections,
} from "../src/fluids.js";
const setup = (meta = {}) =>
  new World({ type: "Superflat", randomTickSpeed: 0, ...meta });
const tick = (w, n) => {
  for (let i = 0; i < n; i++) w.tick();
};
const restore = (w) => {
  const s = JSON.parse(JSON.stringify(w.serialize())),
    r = new World(s.meta);
  r.restore(s);
  return r;
};
function platform(w, x = 0, z = 0) {
  for (let dz = -6; dz <= 6; dz++)
    for (let dx = -6; dx <= 6; dx++) w.set(x + dx, 9, z + dz, B.STONE);
  w.fluidQueue = [];
  w.fluidPending.clear();
}
test("water chooses the nearest reachable drop and respects walls and equally close outlets", () => {
  for (const x of [-17, -1, 15, 31]) {
    const w = setup();
    platform(w, x);
    w.set(x + 3, 9, 0, 0);
    w.set(x, 10, 0, B.WATER);
    updateFluid(w, x, 10, 0);
    assert.equal(w.get(x + 1, 10, 0), B.WATER);
    for (const [dx, dz] of [
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      assert.equal(w.get(x + dx, 10, dz), 0);
    const q = setup();
    platform(q, x);
    q.set(x + 3, 9, 0, 0);
    q.set(x - 3, 9, 0, 0);
    q.set(x, 10, 0, B.WATER);
    assert.deepEqual(
      spreadDirections(q, x, 10, 0, B.WATER, 1).map((c) => [c.dx, c.dz]),
      [
        [1, 0],
        [-1, 0],
      ],
    );
    q.set(x + 1, 10, 0, B.STONE);
    q.set(x + 1, 10, 1, B.STONE);
    q.set(x + 1, 10, -1, B.STONE);
    assert.deepEqual(
      spreadDirections(q, x, 10, 0, B.WATER, 1).map((c) => [c.dx, c.dz]),
      [[-1, 0]],
    );
  }
});
test("water and lava use their own propagation range and update delay", () => {
  for (const [id, dimension, delay, range] of [
    [B.WATER, "Overworld", 5, 7],
    [B.LAVA, "Overworld", 30, 3],
    [B.LAVA, "Nether", 10, 7],
  ]) {
    const w = setup({ dimension });
    platform(w);
    w.set(0, 10, 0, id);
    // Confine the channel: the edge of the platform must not become the preferred drop.
    for (let x = -1; x <= 9; x++) {
      w.set(x, 9, 0, B.STONE);
      w.set(x, 10, -1, B.STONE);
      w.set(x, 10, 1, B.STONE);
    }
    w.set(-1, 10, 0, B.STONE);
    w.fluidQueue = [];
    w.fluidPending.clear();
    w.schedule(0, 10, 0);
    assert.equal(fluidDelay(w, id), delay);
    tick(w, delay - 1);
    assert.equal(w.get(1, 10, 0), 0);
    w.tick();
    assert.equal(w.get(1, 10, 0), id);
    tick(w, delay * 12);
    assert.equal(w.get(range, 10, 0), id);
    assert.equal(w.get(range + 1, 10, 0), 0);
  }
});
test("renewable sources require two horizontal sources and solid or source support, and honor game rules", () => {
  for (const id of [B.WATER, B.LAVA])
    for (const conversion of [true, false])
      for (const support of [B.STONE, id, 0]) {
        const w = setup({
          [id === B.WATER ? "waterSourceConversion" : "lavaSourceConversion"]:
            conversion,
        });
        w.set(-1, 11, 0, id);
        w.set(1, 11, 0, id);
        if (support) w.set(0, 10, 0, support);
        w.set(0, 11, 0, id, true, 1);
        updateFluid(w, 0, 11, 0);
        assert.equal(
          fluidLevel(w, 0, 11, 0),
          conversion && support ? 0 : id === B.LAVA ? 2 : 1,
        );
      }
});
test("flooding emits plant and mature crop loot exactly once before clearing crop states; snow has no flood loot", () => {
  for (const plant of [B.TORCH, B.POPPY, B.WHEAT, B.SNOW]) {
    const w = setup(),
      drops = [];
    platform(w);
    w.onDrop = (id, pos, count) => drops.push({ id, count });
    w.set(1, 10, 0, plant);
    if (plant === B.WHEAT) w.setState(1, 10, 0, { age: 7 });
    w.set(0, 10, 0, B.WATER);
    updateFluid(w, 0, 10, 0);
    updateFluid(w, 0, 10, 0);
    assert.equal(w.get(1, 10, 0), B.WATER);
    assert.equal(w.states.has("1,10,0"), false);
    if (plant === B.SNOW) assert.deepEqual(drops, []);
    else if (plant === B.WHEAT)
      assert.deepEqual(
        drops.map((d) => d.id),
        ["wheat", "wheat_seeds"],
      );
    else assert.deepEqual(drops, [{ id: plant, count: 1 }]);
  }
  const w = setup({ doTileDrops: false }),
    drops = [];
  platform(w);
  w.onDrop = (id) => drops.push(id);
  w.set(1, 10, 0, B.TORCH);
  w.set(0, 10, 0, B.WATER);
  updateFluid(w, 0, 10, 0);
  assert.deepEqual(drops, []);
});
test("water cools source lava into obsidian and flowing lava into cobblestone immediately in either placement order", () => {
  for (const level of [0, 1, 2, 7, 8])
    for (const reverse of [false, true])
      for (const [dx, dy, dz] of [
        [1, 0, 0],
        [0, 1, 0],
      ]) {
        const w = setup();
        if (reverse) w.set(dx, 10 + dy, dz, B.WATER);
        w.set(0, 10, 0, B.LAVA, true, level);
        if (!reverse) w.set(dx, 10 + dy, dz, B.WATER);
        assert.equal(w.get(0, 10, 0), level === 0 ? B.OBSIDIAN : B.COBBLE);
      }
});
test("lava falling from above converts water to stone without consuming the upper lava", () => {
  const w = setup();
  w.set(0, 10, 0, B.WATER);
  w.set(0, 11, 0, B.LAVA);
  updateFluid(w, 0, 11, 0);
  assert.equal(w.get(0, 10, 0), B.STONE);
  assert.equal(w.get(0, 11, 0), B.LAVA);
});
test("source removal drains flows and save/reload preserves pending propagation and renewal rules across chunk boundaries", () => {
  for (const x of [-17, 15, 31]) {
    const w = setup({ waterSourceConversion: false });
    platform(w, x);
    w.set(x, 10, 0, B.WATER);
    tick(w, 13);
    const r = restore(w);
    for (let n = 0; n < 30; n++) {
      w.tick();
      r.tick();
    }
    assert.deepEqual([...w.fluidLevels], [...r.fluidLevels]);
    assert.deepEqual([...w.edits], [...r.edits]);
    for (const a of [w, r]) {
      a.set(x, 10, 0, 0);
      tick(a, 100);
      for (let dx = -6; dx <= 6; dx++)
        for (let dz = -6; dz <= 6; dz++)
          assert.notEqual(a.get(x + dx, 10, dz), B.WATER);
    }
  }
});
test("explicit fluid block-state levels update the simulation and retain their level on restore", () => {
  const w = setup();
  w.set(15, 10, -1, B.WATER);
  w.setState(15, 10, -1, { level: 6 });
  assert.equal(fluidLevel(w, 15, 10, -1), 6);
  assert.equal(fluidLevel(restore(w), 15, 10, -1), 6);
});

import { Player } from "../src/player.js";
import { fillBucket, emptyBucket } from "../src/buckets.js";
import {
  fluidCorners,
  fluidAtPoint,
  fluidImmersion,
  fluidFlow,
  fluidHeight,
} from "../src/fluid-surface.js";
import { AudioEngine, soundCaption } from "../src/audio.js";
import fs from "node:fs";
import crypto from "node:crypto";
const bucketPlayer = (w, mode = "Survival") => {
  const p = new Player(w, { x: 0.5, y: 10, z: 0.5 }, mode);
  p.inventory.slots[0] = { id: "bucket", count: 1 };
  return p;
};
const origin = { x: 0.5, y: 10.75, z: 0.5 },
  east = { x: 1, y: 0, z: 0 };
test("buckets ignore flowing water and lava, stop at solid blocks, and use actual slab shapes", () => {
  for (const id of [B.WATER, B.LAVA]) {
    const w = setup(),
      p = bucketPlayer(w);
    w.set(1, 10, 0, id, true, 2);
    assert.equal(fillBucket(p, origin, east), null);
    assert.equal(w.get(1, 10, 0), id);
    w.set(2, 10, 0, id);
    assert.equal(fillBucket(p, origin, east).x, 2);
    assert.equal(w.get(1, 10, 0), id);
    assert.equal(
      p.inventory.held.id,
      id === B.WATER ? "water_bucket" : "lava_bucket",
    );
    p.inventory.slots[0] = { id: "bucket", count: 1 };
    w.set(2, 10, 0, id);
    w.set(1, 10, 0, B.STONE);
    assert.equal(fillBucket(p, origin, east), null);
    w.set(1, 10, 0, B.OAK_SLAB);
    assert.equal(fillBucket(p, origin, east).x, 2);
  }
});
test("bucket exchange retains the held slot, stacked empties, overflow loot and Creative inventory without duplicates", () => {
  for (const mode of ["Survival", "Creative"])
    for (const count of [1, 4])
      for (const full of [false, true]) {
        const w = setup(),
          p = bucketPlayer(w, mode),
          drops = [];
        w.onDrop = (id) => drops.push(id);
        p.inventory.slots[0].count = count;
        if (full)
          for (let i = 1; i < 36; i++)
            p.inventory.slots[i] = { id: B.STONE, count: 64 };
        w.set(2, 10, 0, B.WATER);
        assert.ok(fillBucket(p, origin, east));
        if (mode === "Creative") {
          assert.equal(p.inventory.held.id, "bucket");
          assert.equal(p.inventory.held.count, count);
          assert.deepEqual(drops, []);
        } else if (count === 1) {
          assert.equal(p.inventory.held.id, "water_bucket");
          assert.deepEqual(drops, []);
        } else {
          assert.equal(p.inventory.held.count, count - 1);
          assert.deepEqual(drops, full ? ["water_bucket"] : []);
        }
      }
  const w = setup(),
    p = bucketPlayer(w, "Creative");
  for (let n = 0; n < 3; n++) {
    w.set(2, 10, 0, B.WATER);
    fillBucket(p, origin, east);
  }
  assert.equal(
    p.inventory.slots.filter((s) => s?.id === "water_bucket").length,
    1,
  );
});
test("filled buckets reject occupied destinations, replace plants with loot and preserve held filled buckets in Creative", () => {
  for (const mode of ["Survival", "Creative"]) {
    const w = setup(),
      p = bucketPlayer(w, mode),
      drops = [];
    w.onDrop = (id) => drops.push(id);
    p.inventory.slots[0] = { id: "water_bucket", count: 1 };
    w.set(1, 10, 0, B.STONE);
    const hit = {
      x: 0,
      y: 10,
      z: 0,
      id: B.STONE,
      normal: { x: 1, y: 0, z: 0 },
    };
    assert.equal(emptyBucket(p, hit), null);
    assert.equal(p.inventory.held.id, "water_bucket");
    assert.equal(w.get(1, 10, 0), B.STONE);
    w.set(1, 10, 0, B.TORCH);
    assert.ok(emptyBucket(p, hit));
    assert.equal(w.get(1, 10, 0), B.WATER);
    assert.deepEqual(drops, [B.TORCH]);
    assert.equal(
      p.inventory.held.id,
      mode === "Creative" ? "water_bucket" : "bucket",
    );
  }
  const w = setup(),
    p = bucketPlayer(w);
  p.inventory.slots[0] = { id: "lava_bucket", count: 1 };
  w.set(1, 10, 0, B.POPPY);
  assert.ok(
    emptyBucket(p, {
      x: 1,
      y: 10,
      z: 0,
      id: B.POPPY,
      normal: { x: 0, y: 1, z: 0 },
    }),
  );
  assert.equal(w.get(1, 10, 0), B.LAVA);
  assert.equal(w.get(1, 11, 0), 0);
});
test("fluid surfaces join exactly at positive and negative chunk boundaries, decline downstream and fill under matching fluid", () => {
  for (const x of [-17, -1, 15, 31]) {
    const w = setup();
    for (let dx = -1; dx <= 3; dx++)
      for (let z = -1; z <= 1; z++)
        w.set(x + dx, 10, z, B.WATER, true, Math.max(0, dx));
    const a = fluidCorners(w, x, 10, 0),
      b = fluidCorners(w, x + 1, 10, 0);
    assert.equal(a[1], b[0]);
    assert.equal(a[2], b[3]);
    assert.ok(a[0] > b[1]);
    assert.equal(fluidHeight(w, x, 10, 0), 8 / 9);
    w.set(x, 11, 0, B.WATER);
    assert.deepEqual(fluidCorners(w, x, 10, 0), [1, 1, 1, 1]);
  }
});
test("shallow water does not drown players or enable underwater fog above its rendered surface", () => {
  const w = setup();
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++) w.set(x, 10, z, B.WATER, true, 7);
  assert.equal(fluidAtPoint(w, 0.5, 10.1, 0.5), true);
  assert.equal(fluidAtPoint(w, 0.5, 10.2, 0.5), false);
  const p = new Player(w, { x: 0.5, y: 8.6, z: 0.5 });
  p.eye = 1.62;
  p.air = 100;
  p.tickVitals(false, false);
  assert.equal(p.air, 104);
  p.pos.y = 8.45;
  p.tickVitals(false, false);
  assert.equal(p.air, 103);
  assert.equal(
    fluidImmersion(w, { x: 0.5, y: 10.2, z: 0.5 }, 0.6, 1.8).depth,
    0,
  );
});
test("currents push standing and swimming players downstream, approach 1.4m/s in deep water and spare Creative flight", () => {
  const w = setup();
  for (let x = -1; x <= 8; x++)
    for (let z = -1; z <= 2; z++) {
      w.set(x, 9, z, B.STONE);
      w.set(x, 10, z, B.WATER, true, 8);
      w.set(x, 11, z, B.WATER, true, Math.min(7, Math.max(0, x)));
    }
  const p = new Player(w, { x: 1.5, y: 10, z: 0.5 });
  for (let n = 0; n < 40; n++) p.tick(new Set(), { autoJump: false });
  assert.ok(p.pos.x > 3.8);
  assert.ok(p.vel.x * 20 > 1.38 && p.vel.x * 20 <= 1.4);
  const flyer = new Player(w, { x: 1.5, y: 10, z: 0.5 }, "Creative");
  flyer.flying = true;
  for (let n = 0; n < 40; n++) flyer.tick(new Set(), {});
  assert.equal(flyer.pos.x, 1.5);
  const waterFall = setup();
  waterFall.set(0, 10, 0, B.WATER, true, 8);
  waterFall.set(-1, 10, 0, B.STONE);
  assert.ok(fluidFlow(waterFall, 0, 10, 0).y < -0.9);
});
test("original flowing-fluid frames retain all 32 pixels, supplied inputs remain unchanged and new sounds retain official hashes", () => {
  const input = JSON.parse(
    fs.readFileSync(new URL("./fixtures/fluid-texture-inputs.json", import.meta.url)),
  );
  for (const [name, hash] of Object.entries(input))
    assert.equal(
      crypto
        .createHash("sha256")
        .update(
          fs.readFileSync(
            new URL(`../textures/block/${name}.png`, import.meta.url),
          ),
        )
        .digest("hex"),
      hash,
    );
  const image = fs.readFileSync(
      new URL("../assets/animated-atlas.png", import.meta.url),
    ),
    width = image.readUInt32BE(16),
    height = image.readUInt32BE(20),
    locations = JSON.parse(
      fs.readFileSync(
        new URL("../assets/animated-atlas.json", import.meta.url),
      ),
    );
  for (const name of ["water_flow", "lava_flow", "water_still", "lava_still"])
    for (const uv of locations[name]) {
      const size = name.endsWith("_flow") ? 32 : 16;
      assert.equal((uv[2] - uv[0]) * width, size);
      assert.equal((uv[3] - uv[1]) * height, size);
    }
  const names = JSON.parse(
      fs.readFileSync(new URL("../assets/sounds.json", import.meta.url)),
    ),
    sources = JSON.parse(
      fs.readFileSync(new URL("../assets/sound-sources.json", import.meta.url)),
    );
  for (const event of [
    "bucket.fill",
    "bucket.fill_lava",
    "bucket.empty",
    "bucket.empty_lava",
    "fizz",
  ]) {
    const keys = Object.keys(names).filter(
      (k) => k === event || k.startsWith(event + "."),
    );
    assert.ok(keys.length);
    for (const k of keys)
      assert.equal(
        crypto
          .createHash("sha1")
          .update(fs.readFileSync(new URL("../" + names[k], import.meta.url)))
          .digest("hex"),
        sources[k].hash,
      );
  }
  const audio = new AudioEngine({ blocksVolume: 0.3, playersVolume: 0.7 });
  assert.equal(audio.category("bucket.empty"), 0.3);
  assert.equal(audio.category("bucket.fill"), 0.7);
  assert.equal(audio.category("fizz"), 0.3);
  assert.equal(soundCaption("bucket.fill"), "Bucket fills");
});

test("repeated filling and replacing a source within one tick saves each pending update once", () => {
  for (const x of [-17, 15, 31]) {
    const w = setup();
    for (let i = 0; i < 3; i++) {
      w.set(x, 10, 0, B.WATER);
      w.set(x, 10, 0, 0);
    }
    w.set(x, 10, 0, B.WATER);
    const data = w.serialize(),
      copy = restore(w);
    assert.deepEqual(copy.serialize(), data);
    assert.equal(
      data.scheduled.updates.filter(
        ([px, y, z]) => px === x && y === 10 && z === 0,
      ).length,
      1,
    );
    for (let n = 0; n < 20; n++) {
      w.tick();
      copy.tick();
    }
    assert.deepEqual(copy.serialize(), w.serialize());
  }
});

test("an established outlet remains a narrow stream rather than causing delayed sideways flooding", () => {
  for (const x of [-17, 15, 31]) {
    const w = setup();
    platform(w, x);
    w.set(x + 3, 9, 0, 0);
    w.set(x, 10, 0, B.WATER);
    tick(w, 20);
    const copy = restore(w);
    for (const a of [w, copy]) {
      tick(a, 100);
      assert.equal(a.get(x + 3, 10, 0), B.WATER);
      assert.equal(a.get(x + 3, 8, 0), B.WATER);
      for (let dx = -2; dx <= 2; dx++)
        for (let z = -2; z <= 2; z++)
          if (z !== 0 || dx < 0)
            assert.equal(
              a.get(x + dx, 10, z),
              0,
              `Delayed flooding at ${x + dx},10,${z}`,
            );
    }
  }
});

import { gameRules, gameRuleValue, setGameRule } from "../src/game-rules.js";
test("world-rule editing and commands share defaults, strict validation and saved fluid conversion settings", () => {
  const meta = {};
  for (const r of gameRules)
    assert.equal(gameRuleValue(meta, r.key), r.default);
  for (const key of ["waterSourceConversion", "lavaSourceConversion"]) {
    assert.equal(setGameRule(meta, key, "false").ok, true);
    assert.equal(meta[key], false);
    assert.equal(setGameRule(meta, key, "maybe").ok, false);
    assert.equal(meta[key], false);
    assert.equal(setGameRule(meta, key, "true").ok, true);
    assert.equal(meta[key], true);
  }
  for (const bad of ["", -1, 1.5, 2147483648, "abc", "1e2", "0x10", "1.0"])
    assert.equal(setGameRule(meta, "randomTickSpeed", bad).ok, false);
  assert.equal(setGameRule(meta, "randomTickSpeed", "0").ok, true);
  assert.equal(gameRuleValue(meta, "unknown"), undefined);
  const w = setup(meta),
    copy = restore(w);
  for (const r of gameRules)
    assert.equal(gameRuleValue(copy.meta, r.key), gameRuleValue(w.meta, r.key));
});
