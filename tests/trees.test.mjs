import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { B, blocks, faceTexture, miningTime } from "../src/blocks.js";
import { World } from "../src/world.js";
import { BiomeColors, logUV } from "../src/biome-colors.js";
import {
  leafDistance,
  leafDrops,
  randomTickLeaf,
  growTree,
  treeSpecies,
} from "../src/trees.js";
import { boneMeal, randomTickBlock } from "../src/agriculture.js";

const flat = () => new World({ type: "Superflat", randomTickSpeed: 0 });
const palette = JSON.parse(
  fs.readFileSync(new URL("../assets/biome-colors.json", import.meta.url)),
);
test("natural trunks begin on dirt without a forest-wide grass decay burst after spawning", () => {
  const world = new World({ seed: "meadow", structures: false });
  let trunks = 0;
  for (let z = -2; z <= 2; z++)
    for (let x = -2; x <= 2; x++) {
      const chunk = world.generate(x, z);
      for (let i = 256; i < chunk.data.length; i++) {
        if (!blocks[chunk.data[i]]?.log) continue;
        const below = chunk.data[i - 256];
        assert.notEqual(
          below,
          B.GRASS,
          "covered natural grass must already be dirt",
        );
        if (below === B.DIRT) trunks++;
      }
    }
  assert.ok(trunks > 50, "the fixture contains a substantial natural forest");
  for (let tick = 0; tick < 400; tick++) world.randomTick({ x: 0, z: 0 });
  const decays = [...world.edits].filter(([key, id]) => {
    if (id !== B.DIRT) return false;
    const [x, y, z] = key.split(",").map(Number);
    return blocks[world.get(x, y + 1, z, false)]?.log;
  });
  assert.equal(
    decays.length,
    0,
    "tree roots do not schedule later terrain rebuilding",
  );
});
test("original colormaps supply distinct grass and foliage colors, with fixed birch and spruce leaves", () => {
  const colors = new BiomeColors(palette, 0),
    world = flat();
  colors.bind(world);
  assert.equal(world.biome(900, 900), "Plains");
  assert.deepEqual(
    colors.tint("oak_leaves", 0, 0).map((c) => Math.round(c * 255)),
    [119, 171, 47],
  );
  assert.deepEqual(
    colors.tint("grass_block_top", 0, 0).map((c) => Math.round(c * 255)),
    [145, 189, 89],
  );
  world.biome = () => "Forest";
  colors.bind(world);
  assert.deepEqual(
    colors.tint("oak_leaves", 0, 0).map((c) => Math.round(c * 255)),
    [89, 174, 48],
  );
  assert.deepEqual(
    colors.tint("birch_leaves", 0, 0).map((c) => Math.round(c * 255)),
    [128, 167, 85],
  );
  assert.deepEqual(
    colors.tint("spruce_leaves", 0, 0).map((c) => Math.round(c * 255)),
    [97, 153, 97],
  );
  assert.deepEqual(colors.tint("cherry_leaves", 0, 0), [1, 1, 1]);
  assert.deepEqual(
    colors.tint("grass_block_side", 0, 0),
    [1, 1, 1],
    "soil is not tinted with the overlay",
  );
});
test("biome colors blend across borders over a five by five neighborhood", () => {
  const colors = new BiomeColors(palette),
    world = { biome: (x) => (x < 0 ? "Forest" : "Desert") };
  colors.bind(world);
  for (const [x, left] of [
    [-3, 5],
    [-2, 4],
    [-1, 3],
    [0, 2],
    [1, 1],
    [2, 0],
  ])
    assert.deepEqual(
      colors.tint("oak_leaves", x, 0).map((c) => Math.round(c * 255)),
      palette.Forest.foliage.map((v, i) =>
        Math.floor((v * left + palette.Desert.foliage[i] * (5 - left)) / 5),
      ),
    );
});
test("logs show end grain on their axis and bark UVs run along horizontal pillars", () => {
  for (const axis of ["x", "y", "z"])
    for (let f = 0; f < 6; f++) {
      const end =
        axis === "x" ? f < 2 : axis === "z" ? f > 3 : f === 2 || f === 3;
      assert.equal(
        faceTexture(B.OAK_LOG, f, axis),
        end ? "oak_log_top" : "oak_log",
      );
    }
  assert.equal(logUV("x", 4, [0, 0, 1])[1], 0);
  assert.equal(logUV("x", 4, [1, 0, 1])[1], 1);
  assert.equal(logUV("z", 2, [0, 1, 0])[1], 0);
  assert.equal(logUV("z", 2, [0, 1, 1])[1], 1);
  assert.ok(miningTime(B.OAK_LEAVES, "diamond_hoe") < miningTime(B.OAK_LEAVES));
});
test("leaves require a face-connected path within six edges; persistent leaves survive and serialize", () => {
  const w = flat();
  w.set(14, 6, 0, B.BIRCH_LOG);
  for (let x = 15; x <= 21; x++) w.set(x, 6, 0, B.OAK_LEAVES);
  assert.equal(leafDistance(w, 15, 6, 0), 1);
  assert.equal(leafDistance(w, 20, 6, 0), 6);
  assert.equal(leafDistance(w, 21, 6, 0), 7);
  randomTickLeaf(w, 20, 6, 0, B.OAK_LEAVES, () => 0.9);
  assert.equal(w.get(20, 6, 0), B.OAK_LEAVES);
  randomTickLeaf(w, 21, 6, 0, B.OAK_LEAVES, () => 0.9);
  assert.equal(w.get(21, 6, 0), 0);
  w.set(14, 6, 0, 0);
  w.tick();
  randomTickLeaf(w, 20, 6, 0, B.OAK_LEAVES, () => 0.9);
  assert.equal(w.get(20, 6, 0), 0);
  w.setState(15, 6, 0, { persistent: true });
  randomTickLeaf(w, 15, 6, 0, B.OAK_LEAVES, () => 0);
  assert.equal(w.get(15, 6, 0), B.OAK_LEAVES);
  const copy = flat();
  copy.restore(w.serialize());
  randomTickLeaf(copy, 15, 6, 0, B.OAK_LEAVES, () => 0);
  assert.equal(copy.get(15, 6, 0), B.OAK_LEAVES);
  w.set(0, 6, 0, B.OAK_LEAVES);
  w.set(1, 6, 1, B.OAK_LOG);
  assert.equal(
    leafDistance(w, 0, 6, 0),
    7,
    "diagonal logs do not sustain isolated leaves",
  );
});
test("leaf drops use each species sapling, independent sticks, and oak-only apples", () => {
  for (const [name, s] of Object.entries(treeSpecies)) {
    const drops = leafDrops(s.leaf, () => 0);
    assert.deepEqual(
      drops.filter((d) => typeof d.id === "number"),
      [{ id: s.sapling, count: 1 }],
    );
    assert.equal(
      drops.some((d) => d.id === "apple"),
      name === "oak",
    );
    assert.deepEqual(
      drops.find((d) => d.id === "stick"),
      { id: "stick", count: 1 },
    );
    assert.deepEqual(
      leafDrops(s.leaf, () => 0.999),
      [],
    );
  }
  let values = [0.05, 0.02, 0.005];
  assert.deepEqual(
    leafDrops(B.OAK_LEAVES, () => values.shift()),
    [],
  );
  values = [0.049, 0.019, 0.999, 0.0049];
  assert.deepEqual(
    leafDrops(B.OAK_LEAVES, () => values.shift()),
    [
      { id: B.OAK_SAPLING, count: 1 },
      { id: "stick", count: 2 },
      { id: "apple", count: 1 },
    ],
  );
});
test("legacy saves preserve player-built foliage while natural leaves remain eligible for decay", () => {
  const w = flat();
  w.set(0, 6, 0, B.BIRCH_LEAVES);
  w.setState(0, 6, 0, { facing: 2, half: "bottom", open: false });
  w.set(3, 6, 0, B.BIRCH_LEAVES);
  const copy = flat();
  copy.restore(w.serialize());
  randomTickLeaf(copy, 0, 6, 0, B.BIRCH_LEAVES, () => 0.99);
  randomTickLeaf(copy, 3, 6, 0, B.BIRCH_LEAVES, () => 0.99);
  assert.equal(copy.get(0, 6, 0), B.BIRCH_LEAVES);
  assert.equal(copy.get(3, 6, 0), 0);
});
test("decaying leaves drop through the world, while removing a supporting log updates the distance", () => {
  const w = flat(),
    drops = [];
  w.onDrop = (id, pos, count) => drops.push({ id, count });
  w.set(0, 5, 0, B.SPRUCE_LOG);
  w.set(0, 6, 0, B.SPRUCE_LEAVES);
  w.tick();
  assert.equal(w.states.get("0,6,0").distance, 1);
  w.set(0, 5, 0, 0);
  w.tick();
  assert.equal(w.states.get("0,6,0").distance, 7);
  randomTickBlock(w, 0, 6, 0, B.SPRUCE_LEAVES, () => 0);
  assert.equal(w.get(0, 6, 0), 0);
  assert.deepEqual(drops, [
    { id: B.SPRUCE_SAPLING, count: 1 },
    { id: "stick", count: 1 },
  ]);
});
test("discovering natural leaf distances does not schedule a whole connected forest", () => {
  const w = flat();
  // Fixture setup represents generated foliage; start with no scheduled edits.
  for (let x = 0; x < 80; x++) {
    w.set(x, 6, 0, B.OAK_LEAVES);
    w.set(x, 5, 0, B.OAK_LOG);
  }
  w.fluidQueue = [];
  w.fluidPending.clear();
  randomTickLeaf(w, 0, 6, 0, B.OAK_LEAVES, () => 0.99);
  assert.equal(w.fluidQueue.length, 0);
  w.set(0, 5, 0, 0);
  assert.ok(
    w.fluidQueue.length < 20,
    "a single log edit only schedules nearby foliage",
  );
  w.tick();
  assert.equal(
    w.fluidQueue.length,
    0,
    "distance updates terminate without spreading through the forest",
  );
});
test("leaves on unloaded natural chunk edges wait without generating terrain or dropping", () => {
  const w = new World({ seed: "boundary", randomTickSpeed: 0 });
  w.generate(0, 0);
  w.set(15, 250, 8, B.OAK_LEAVES);
  // Placement schedules neighboring blocks, so unload that already-created
  // neighbor to model terrain at the streaming frontier.
  w.chunks.delete("1,0");
  const count = w.chunks.size;
  assert.equal(leafDistance(w, 15, 250, 8, true), null);
  randomTickLeaf(w, 15, 250, 8, B.OAK_LEAVES, () => 0);
  assert.equal(w.chunks.size, count);
  assert.equal(w.get(15, 250, 8, false), B.OAK_LEAVES);
  w.generate(1, 0);
  randomTickLeaf(w, 15, 250, 8, B.OAK_LEAVES, () => 0.99);
  assert.equal(w.get(15, 250, 8, false), 0);
});
test("all saplings retain their species through bone meal and natural growth without overwriting buildings", () => {
  for (const [name, s] of Object.entries(treeSpecies)) {
    const w = flat();
    w.set(0, 4, 0, s.sapling);
    boneMeal(w, 0, 4, 0, () => 0);
    assert.equal(w.states.get("0,4,0").stage, 1);
    boneMeal(w, 0, 4, 0, () => 0);
    assert.equal(w.get(0, 4, 0), s.log);
    const logs = [...w.edits].filter(([, id]) => id === s.log),
      leaves = [...w.edits].filter(([, id]) => id === s.leaf);
    assert.ok(logs.length >= 4 && leaves.length > 10, name);
    for (const [pos] of leaves)
      assert.ok(
        leafDistance(w, ...pos.split(",").map(Number)) < 7,
        name + " canopy connected to logs",
      );
    const blocked = flat();
    blocked.set(0, 4, 0, s.sapling);
    blocked.set(0, 5, 0, B.STONE);
    assert.equal(
      growTree(blocked, 0, 4, 0, () => 0),
      false,
    );
    assert.equal(blocked.get(0, 4, 0), s.sapling);
    assert.equal(blocked.get(0, 5, 0), B.STONE);
  }
});
