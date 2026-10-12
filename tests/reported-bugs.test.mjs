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
