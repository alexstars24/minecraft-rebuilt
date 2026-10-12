import test from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { Player } from "../src/player.js";

test("Creative flight rises and descends at about 7.5 blocks/second", () => {
  const w = new World({ type: "Superflat" }),
    p = new Player(w, { x: 0.5, y: 20, z: 0.5 }, "Creative");
  p.flying = true;
  for (let i = 0; i < 40; i++) p.tick(new Set(["Space"]));
  const y = p.pos.y;
  for (let i = 0; i < 20; i++) p.tick(new Set(["Space"]));
  assert.ok(Math.abs(p.pos.y - y - 7.5) < 0.1, `rose ${p.pos.y - y}`);
  p.sneaking = true;
  for (let i = 0; i < 40; i++) p.tick(new Set(["ShiftLeft"]));
  const top = p.pos.y;
  for (let i = 0; i < 20; i++) p.tick(new Set(["ShiftLeft"]));
  assert.ok(Math.abs(top - p.pos.y - 7.5) < 0.1, `fell ${top - p.pos.y}`);
});

test("new worlds spawn in temperate biomes rather than deserts", () => {
  const temperate = ["Plains", "Forest", "Birch Forest", "Taiga"];
  for (let s = 0; s < 12; s++) {
    const w = new World({ seed: String(s * 7919 + 12345) }),
      sp = w.spawn();
    assert.ok(
      temperate.includes(w.biome(Math.floor(sp.x), Math.floor(sp.z))),
      `seed ${s}`,
    );
  }
});

test("villages build wells, doors and roofs identically in any chunk order", async () => {
  const { villagePlan } = await import("../src/villages.js");
  const { B } = await import("../src/blocks.js");
  const a = new World({ seed: "v1" }),
    b = new World({ seed: "v1" });
  const plan = villagePlan(a, 1, 1);
  assert.ok(plan && plan.sites.length >= 4);
  const { x, y, z } = plan.center,
    cx = Math.floor(x / 16),
    cz = Math.floor(z / 16),
    keys = [];
  for (let dz = -3; dz <= 3; dz++)
    for (let dx = -3; dx <= 3; dx++) keys.push([cx + dx, cz + dz]);
  for (const k of keys) a.generate(...k);
  for (const k of [...keys].reverse()) b.generate(...k);
  for (const k of keys)
    assert.deepEqual(a.generate(...k).data, b.generate(...k).data);
  assert.equal(a.get(x, y, z), B.WATER);
  let doors = 0,
    stairs = 0;
  for (const [cxx, czz] of keys) {
    const data = a.generate(cxx, czz).data;
    for (const id of data) {
      if (id === B.OAK_DOOR) doors++;
      if (id === B.OAK_STAIRS) stairs++;
    }
  }
  assert.ok(doors >= 2, `doors ${doors}`);
  assert.ok(stairs > 20, `stairs ${stairs}`);
});
