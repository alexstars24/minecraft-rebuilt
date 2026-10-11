import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { Player } from "../src/player.js";
import { B } from "../src/blocks.js";
import { fluidImmersion } from "../src/fluid-surface.js";

function pool(id = B.LAVA, edge = 15, mode = "Survival") {
  const w = new World({
    type: "Superflat",
    seed: "lava-audit",
    randomTickSpeed: 0,
  });
  for (let x = edge - 3; x <= edge + 3; x++)
    for (let z = -3; z <= 3; z++)
      for (let y = 4; y <= 7; y++) w.set(x, y, z, id);
  const p = new Player(w, { x: edge + 0.5, y: 5, z: 0.5 }, mode);
  p.hunger = 10; p.saturation = 0;
  return { w, p, edge };
}
function tick(w, p, keys = []) {
  w.tickCount++;
  p.tick(new Set(keys));
}

test("lava contact hurts immediately, repeats every half second, ignites and survives reload", () => {
  for (const edge of [-17, -1, 15, 31]) {
    const { w, p } = pool(B.LAVA, edge);
    tick(w, p);
    assert.equal(p.health, 16);
    assert.equal(p.fireTicks, 299);
    for (let n = 0; n < 9; n++) tick(w, p);
    assert.equal(p.health, 16);
    tick(w, p);
    assert.equal(p.health, 12);
    const data = p.serialize();
    const restored = new Player(w, data.pos);
    restored.restore(data);
    restored.pos = { x: edge + 10.5, y: 4, z: .5 };
    restored.lastGroundY = 4;
    tick(w, restored);
    assert.equal(restored.fireTicks, 298);
    const after = restored.health;
    for (let n = 0; n < 18; n++) tick(w, restored);
    assert.ok(restored.health < after, "fire continues after leaving lava");
  }
});

test("lava has greater drag and slower rising than water; Creative cannot burn", () => {
  let values = [];
  for (const id of [B.WATER, B.LAVA]) {
    const { w, p } = pool(id, 15, "Creative");
    for (let n = 0; n < 12; n++) tick(w, p, ["KeyW", "Space"]);
    values.push({ horizontal: 0.5 - p.pos.z, rise: p.pos.y - 5 });
    assert.equal(p.health, 20);
    assert.equal(p.fireTicks, 0);
  }
  assert.ok(values[1].horizontal < values[0].horizontal * 0.7);
  assert.ok(values[1].rise < values[0].rise * 0.65);
});

test("a fall entering lava applies contact damage immediately and dissipates falling distance", () => {
  const { w, p } = pool();
  p.pos.y = 8.2;
  p.prev.y = 8.2;
  p.lastGroundY = 28;
  p.vel.y = -0.5;
  tick(w, p);
  assert.ok(fluidImmersion(w, p.pos, p.width, p.height, B.LAVA).depth > 0);
  assert.equal(p.health, 16);
  const before = p.lastGroundY - p.pos.y;
  tick(w, p);
  assert.ok(p.lastGroundY - p.pos.y < before * 0.6);
});

test("holding jump against a one-block lava shoreline lets the player climb out", () => {
  const { w, p, edge } = pool(B.LAVA, 15, "Creative");
  for (let x = edge - 3; x <= edge + 3; x++)
    for (let z = -3; z <= 3; z++)
      for (let y = 5; y <= 7; y++) w.set(x, y, z, B.AIR);
  for (let x = edge - 3; x <= edge + 3; x++)
    for (let z = -8; z <= -1; z++) w.set(x, 4, z, B.STONE);
  p.pos = { x: edge + 0.5, y: 4, z: 0.5 };
  p.prev = { ...p.pos };
  for (let n = 0; n < 45; n++) tick(w, p, ["KeyW", "Space"]);
  assert.ok(p.pos.z < -1 && p.pos.y >= 5, JSON.stringify(p.pos));
});

test("entering water extinguishes a burning player without a delayed extra fire tick", () => {
  const { w, p } = pool(B.WATER);
  p.fireTicks = 21;
  p.pos.y = 8.2;
  p.vel.y = -0.5;
  p.lastGroundY = 8.2;
  tick(w, p);
  assert.equal(p.fireTicks, 0);
  assert.equal(p.health, 20);
});
