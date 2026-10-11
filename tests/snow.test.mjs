import { test } from "node:test";
import assert from "node:assert/strict";
import { B } from "../src/blocks.js";
import { World } from "../src/world.js";
import { Player } from "../src/player.js";
import { boxesFor, raycastWorld, stateAt } from "../src/shapes.js";
import { snowLayers } from "../src/snow-state.js";
import { placeSnowLayer, snowSupported, snowDrops } from "../src/snow.js";
import { computeLighting } from "../src/lighting.js";
import { randomTickBlock } from "../src/agriculture.js";
import { Inventory, takeCraftingResult } from "../src/inventory.js";
import { collidesEntity } from "../src/entities.js";

const world = () => new World({ type: "Superflat", randomTickSpeed: 0 });
const top = (w, x = 0, y = 4, z = 0) => ({
  x,
  y,
  z,
  id: w.get(x, y, z),
  normal: { x: 0, y: 1, z: 0 },
});

test("all eight snow depths have matching outlines and rays, while the player stands one layer below the artwork", () => {
  for (let layers = 1; layers <= 8; layers++) {
    const w = world();
    w.set(0, 4, 0, B.SNOW);
    w.setState(0, 4, 0, { layers });
    assert.equal(boxesFor(w, 0, 4, 0)[0][4], layers / 8);
    const collision = boxesFor(w, 0, 4, 0, B.SNOW, true);
    assert.equal(collision.length, layers === 1 ? 0 : 1);
    if (collision.length) assert.equal(collision[0][4], (layers - 1) / 8);
    const hit = raycastWorld(
      w,
      { x: 0.5, y: 7, z: 0.5 },
      { x: 0, y: -1, z: 0 },
      8,
    );
    assert.equal(hit.id, B.SNOW);
    assert.equal(hit.point.y, 4 + layers / 8);
    const player = new Player(w, { x: 0.5, y: 8, z: 0.5 });
    for (let tick = 0; tick < 100; tick++) player.tick(new Set());
    assert.ok(Math.abs(player.pos.y - (4 + (layers - 1) / 8)) < 0.0001);
    assert.ok(player.onGround);
    if (layers > 1)
      assert.ok(collidesEntity(w, { x: 0.5, y: 4, z: 0.5 }, 0.6, 1.4));
  }
});

test("snow stacks up to eight layers, starts a layer above full snow and cascades when support is removed at chunk edges", () => {
  for (const x of [-17, -16, -1, 0, 15, 16]) {
    const w = world();
    assert.ok(placeSnowLayer(w, top(w, x, 3)));
    for (let layers = 2; layers <= 8; layers++) {
      assert.ok(placeSnowLayer(w, top(w, x)));
      assert.equal(snowLayers(stateAt(w, x, 4, 0)), layers);
      assert.equal(w.get(x, 5, 0), 0);
    }
    assert.ok(snowSupported(w, x, 5, 0));
    assert.ok(placeSnowLayer(w, top(w, x)));
    assert.equal(w.get(x, 5, 0), B.SNOW);
    assert.equal(snowLayers(stateAt(w, x, 5, 0)), 1);
    w.set(x, 3, 0, 0);
    assert.equal(w.get(x, 4, 0), 0);
    assert.equal(w.get(x, 5, 0), 0);
  }
});

test("side clicks create adjacent snow without thickening the clicked layer, and unsupported snow is rejected", () => {
  const w = world();
  placeSnowLayer(w, top(w, 0, 3));
  assert.ok(placeSnowLayer(w, { ...top(w), normal: { x: 1, y: 0, z: 0 } }));
  assert.equal(snowLayers(stateAt(w, 0, 4, 0)), 1);
  assert.equal(w.get(1, 4, 0), B.SNOW);
  w.set(2, 4, 0, B.OAK_SLAB);
  assert.equal(placeSnowLayer(w, top(w, 2)), false);
  w.setState(2, 4, 0, { half: "top" });
  assert.ok(placeSnowLayer(w, top(w, 2)));
});

test("snow placement cannot grow a collision into the player and leaves the existing snow unchanged", () => {
  const w = world();
  placeSnowLayer(w, top(w, 0, 3));
  const p = new Player(w, { x: 0.5, y: 4, z: 0.5 });
  const occupy = (x, y, z, height) => !p.intersects(x, y, z, height);
  assert.equal(placeSnowLayer(w, top(w), occupy), false);
  assert.equal(snowLayers(stateAt(w, 0, 4, 0)), 1);
  p.pos.x = 2.5;
  assert.ok(placeSnowLayer(w, top(w), occupy));
  assert.equal(snowLayers(stateAt(w, 0, 4, 0)), 2);
});

test("snow depths and stacked support survive save/reload and old layers remain one deep", () => {
  const w = world();
  for (let x = 0; x < 8; x++) {
    w.set(x, 4, 0, B.SNOW);
    w.setState(x, 4, 0, { layers: x + 1 });
  }
  w.set(7, 5, 0, B.SNOW);
  const copy = world();
  copy.restore(JSON.parse(JSON.stringify(w.serialize())));
  for (let x = 0; x < 8; x++) {
    assert.equal(copy.get(x, 4, 0), B.SNOW);
    assert.equal(snowLayers(stateAt(copy, x, 4, 0)), x + 1);
  }
  assert.equal(copy.get(7, 5, 0), B.SNOW);
  assert.equal(snowLayers(stateAt(copy, 7, 5, 0)), 1);
  copy.setState(7, 4, 0, { layers: 7 });
  assert.equal(
    copy.get(7, 5, 0),
    0,
    "seven layers cannot support the block above",
  );
});

test("shovels harvest one snowball per layer, full snow blocks yield four, and incorrect tools yield none", () => {
  for (let layers = 1; layers <= 8; layers++) {
    assert.deepEqual(snowDrops(B.SNOW, { layers }, "wooden_shovel"), [
      { id: "snowball", count: layers },
    ]);
    assert.deepEqual(snowDrops(B.SNOW, { layers }, "iron_pickaxe"), []);
    assert.deepEqual(snowDrops(B.SNOW, { layers }, null), []);
  }
  assert.deepEqual(snowDrops(B.SNOW_BLOCK, {}, "iron_shovel"), [
    { id: "snowball", count: 4 },
  ]);
});

test("block light melts all snow layers at level twelve, sunlight does not, and incomplete lighting waits safely", () => {
  for (const layers of [1, 4, 8]) {
    const w = world();
    w.set(15, 4, 0, B.SNOW);
    w.setState(15, 4, 0, { layers });
    computeLighting(w.generate(0, 0), w);
    assert.equal(w.blockLightAt(15, 4, 0), 0);
    randomTickBlock(w, 15, 4, 0, B.SNOW);
    assert.equal(w.get(15, 4, 0), B.SNOW);
    w.set(17, 4, 0, B.TORCH);
    assert.equal(w.blockLightAt(15, 4, 0), null);
    randomTickBlock(w, 15, 4, 0, B.SNOW);
    assert.equal(w.get(15, 4, 0), B.SNOW);
    computeLighting(w.generate(0, 0), w);
    assert.equal(w.blockLightAt(15, 4, 0), 12);
    randomTickBlock(w, 15, 4, 0, B.SNOW);
    assert.equal(w.get(15, 4, 0), 0);
  }
  const w = world();
  w.set(15, 4, 0, B.SNOW);
  w.set(18, 4, 0, B.TORCH);
  computeLighting(w.generate(0, 0), w);
  assert.equal(w.blockLightAt(15, 4, 0), 11);
  randomTickBlock(w, 15, 4, 0, B.SNOW);
  assert.equal(w.get(15, 4, 0), B.SNOW);
});

test("one snow layer preserves grass while thicker snow changes its covered grass to dirt", () => {
  const w = world();
  w.set(0, 4, 0, B.SNOW);
  randomTickBlock(w, 0, 3, 0, B.GRASS, () => 1);
  assert.equal(w.get(0, 3, 0), B.GRASS);
  w.setState(0, 4, 0, { layers: 2 });
  randomTickBlock(w, 0, 3, 0, B.GRASS, () => 1);
  assert.equal(w.get(0, 3, 0), B.DIRT);
  assert.equal(w.get(0, 4, 0), B.SNOW);
});

test("snow crafting consumes four snowballs for a block and a horizontal row of three blocks for six layers", () => {
  const inv = new Inventory();
  for (let i = 0; i < 4; i++) inv.grid[i] = { id: "snowball", count: 1 };
  assert.deepEqual(takeCraftingResult(inv, 2), { id: B.SNOW_BLOCK, count: 1 });
  assert.ok(inv.grid.slice(0, 4).every((s) => !s));
  for (let i = 3; i < 6; i++) inv.grid[i] = { id: B.SNOW_BLOCK, count: 2 };
  assert.deepEqual(takeCraftingResult(inv, 3), { id: B.SNOW, count: 6 });
  assert.deepEqual(
    inv.grid.slice(3, 6).map((s) => s.count),
    [1, 1, 1],
  );
});
