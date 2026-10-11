import { test } from "node:test";
import assert from "node:assert/strict";
import { World, index } from "../src/world.js";
import { B, blockDrop } from "../src/blocks.js";
import { snowSupported } from "../src/snow.js";
import {
  computeLighting,
  sampleChunkLight,
  lightingSteps,
} from "../src/lighting.js";

test("snow layers lose support immediately at positive and negative chunk edges, without drops; full snow blocks remain", () => {
  for (const x of [-17, -16, -1, 0, 15, 16]) {
    const w = new World({ type: "Superflat", randomTickSpeed: 0 });
    const drops = [];
    w.onDrop = (...args) => drops.push(args);
    for (let n = 0; n < 3; n++) {
      w.set(x, 5, 0, B.DIRT);
      w.set(x, 6, 0, B.SNOW);
      assert.equal(w.get(x, 6, 0), B.SNOW);
      w.set(x, 5, 0, 0);
      assert.equal(w.get(x, 6, 0), 0);
      assert.equal(w.edits.get(`${x},6,0`), 0);
    }
    w.set(x, 5, 0, B.DIRT);
    w.set(x, 6, 0, B.SNOW_BLOCK);
    w.set(x, 5, 0, 0);
    assert.equal(w.get(x, 6, 0), B.SNOW_BLOCK);
    assert.deepEqual(drops, []);
  }
});
test("snow placement checks full upper surfaces and responds to slab state changes and leaf removal", () => {
  const w = new World({ type: "Superflat", randomTickSpeed: 0 });
  w.set(0, 4, 0, B.OAK_SLAB);
  assert.equal(snowSupported(w, 0, 5, 0), false);
  w.setState(0, 4, 0, { half: "top" });
  assert.equal(snowSupported(w, 0, 5, 0), true);
  w.set(0, 5, 0, B.SNOW);
  w.setState(0, 4, 0, { half: "bottom" });
  assert.equal(w.get(0, 5, 0), 0);
  w.set(0, 4, 0, B.OAK_LEAVES);
  w.set(0, 5, 0, B.SNOW);
  assert.equal(snowSupported(w, 0, 5, 0), true);
  w.set(0, 4, 0, 0);
  assert.equal(w.get(0, 5, 0), 0);
  assert.equal(blockDrop(B.SNOW, null), null);
  assert.equal(blockDrop(B.SNOW, "wooden_shovel"), "snowball");
  assert.equal(blockDrop(B.SNOW_BLOCK, "wooden_pickaxe"), null);
});
test("old saves with natural snow hovering above an edited support recover on chunk generation and stay fixed on reload", () => {
  class SnowWorld extends World {
    column() {
      return { height: 70, biome: "Snowy Plains" };
    }
  }
  const original = new SnowWorld({
    seed: "snow audit",
    structures: false,
    randomTickSpeed: 0,
  });
  let position;
  for (let z = 0; z < 16 && !position; z++)
    for (let x = 0; x < 16; x++)
      if (original.get(x, 71, z) === B.SNOW) {
        position = [x, 70, z];
        break;
      }
  assert.ok(position);
  const saved = original.serialize();
  saved.edits = [[position.join(","), 0]];
  const restored = new SnowWorld(saved.meta);
  restored.restore(saved);
  const [x, y, z] = position;
  assert.equal(restored.get(x, y + 1, z), 0);
  const again = new SnowWorld(restored.meta);
  again.restore(restored.serialize());
  assert.equal(again.get(x, y + 1, z), 0);
});
function pool() {
  const w = new World({ type: "Superflat", randomTickSpeed: 0 });
  for (let z = 0; z < 16; z++)
    for (let x = 0; x < 32; x++) {
      w.set(x, 3, z, B.SAND);
      for (let y = 4; y <= 10; y++) w.set(x, y, z, B.WATER);
    }
  return w;
}
test("underwater skylight agrees at chunk faces in either build order, including unmeshed neighbors and reload", () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const w = pool();
    const first = computeLighting(w.generate(order[0], 0), w);
    const boundary = order[0] === 0 ? 16 : -1;
    const sample = sampleChunkLight(first, boundary, 4, 8);
    assert.ok(
      sample[0] < 1 && sample[0] > 0,
      "submerged face is neither full sunlight nor black",
    );
    const other = computeLighting(w.generate(order[1], 0), w);
    const local = order[0] === 0 ? 0 : 15;
    assert.deepEqual(sample, sampleChunkLight(other, local, 4, 8));
    assert.equal(first.sky[index(order[0] === 0 ? 15 : 0, 4, 8)], 8);
    const copy = new World(w.meta);
    copy.restore(w.serialize());
    const c = computeLighting(copy.generate(order[0], 0), copy);
    assert.deepEqual(sampleChunkLight(c, boundary, 4, 8), sample);
  }
});
test("torch light crosses diagonal chunk edges, disappears after removal and dirty neighbors rebuild", () => {
  const w = new World({ type: "Superflat", randomTickSpeed: 0 });
  w.set(15, 5, 15, B.TORCH);
  const chunk = computeLighting(w.generate(1, 1), w);
  assert.equal(chunk.light[index(0, 5, 0)], 12);
  w.dirty.clear();
  w.set(15, 5, 15, 0);
  assert.ok(w.dirty.has("1,1"));
  computeLighting(chunk, w);
  assert.equal(chunk.light[index(0, 5, 0)], 0);
});
test("glass transmits direct skylight, water attenuates one level and stale lighting cannot hide an edited roof", () => {
  const w = new World({ type: "Superflat", randomTickSpeed: 0 });
  for (let y = 5; y <= 9; y++) w.set(8, y, 8, B.GLASS);
  assert.equal(w.lightAt(8, 4, 8), 15);
  for (let y = 5; y <= 9; y++) w.set(8, y, 8, B.WATER);
  assert.equal(w.lightAt(8, 4, 8), 10);
  computeLighting(w.generate(0, 0), w);
  w.set(8, 10, 8, B.STONE);
  assert.equal(w.lightAt(8, 4, 8), 0);
});
test("lighting work yields before publication so streaming can spread large light updates across frames", () => {
  const w = new World({ type: "Superflat", randomTickSpeed: 0 });
  const ch = w.generate(0, 0);
  const task = lightingSteps(ch, w);
  assert.equal(task.next().done, false);
  assert.equal(ch.sky, undefined);
  let steps = 1;
  while (!task.next().done) steps++;
  assert.ok(steps > 50);
  assert.equal(ch.sky[index(8, 4, 8)], 15);
});

test("a light job invalidated by an edit keeps the last complete light map and never labels stale output as current", () => {
  const w = new World({ type: "Superflat", randomTickSpeed: 0 }),
    chunk = w.generate(0, 0);
  computeLighting(chunk, w);
  const previous = chunk.sky;
  const job = lightingSteps(chunk, w);
  job.next();
  w.set(0, 6, 0, B.STONE);
  for (const step of job) {
  }
  assert.equal(chunk.sky, previous);
  assert.notEqual(chunk.lightVersion, chunk.version);
  computeLighting(chunk, w);
  assert.notEqual(chunk.sky, previous);
  assert.equal(w.lightAt(0, 6, 0), 0);
});
