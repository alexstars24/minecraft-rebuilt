import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { skyState, cloudGeometry, starGeometry } from "../src/sky.js";
import { World } from "../src/world.js";
import { AudioEngine, listenerOrientation } from "../src/audio.js";
import { Vector3, Euler } from "three";
import { loadSettings } from "../src/storage.js";

test("clear daytime hides stars, midnight reveals them, rain obscures them, and midnight wraps continuously", () => {
  assert.equal(skyState(6000).daylight, 1);
  assert.equal(skyState(6000).stars, 0);
  assert.equal(skyState(18000).daylight, 0);
  assert.ok(skyState(18000).stars > 0.5);
  assert.ok(skyState(18000, true).stars < skyState(18000).stars * 0.2);
  assert.notEqual(skyState(0).angle, skyState(1000).angle);
  assert.ok(
    Math.abs(Math.sin(skyState(23999).angle) - Math.sin(skyState(0).angle)) <
      0.001,
  );
});
test("original cloud cells join without internal walls and occupy a four-block layer", () => {
  const pattern = new Uint8Array(25);
  pattern[0] = pattern[1] = 255;
  const g = cloudGeometry(pattern, 5, 5, 0, 0, 2);
  g.computeBoundingBox();
  assert.equal(g.index.count, 60);
  assert.equal(g.boundingBox.max.x - g.boundingBox.min.x, 24);
  assert.equal(g.boundingBox.min.y, 0);
  assert.equal(g.boundingBox.max.y, 4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i += 4)
    assert.ok(![0, 1, 2, 3].every((n) => p.getX(i + n) === 12));
  g.dispose();
});
test("stars are deterministic varied quads distributed around the full sky", () => {
  const a = starGeometry(),
    b = starGeometry(),
    p = a.attributes.position;
  assert.deepEqual(p.array, b.attributes.position.array);
  assert.equal(p.count, 6000);
  const sizes = new Set();
  let above = 0;
  for (let i = 0; i < p.count; i += 4) {
    if (p.getY(i) > 0) above++;
    sizes.add(
      Math.round(
        Math.hypot(
          p.getX(i) - p.getX(i + 1),
          p.getY(i) - p.getY(i + 1),
          p.getZ(i) - p.getZ(i + 1),
        ) * 100,
      ),
    );
  }
  assert.ok(sizes.size > 30);
  assert.ok(above > 650 && above < 850);
  a.dispose();
  b.dispose();
});
test("moon cycle advances at dawn and survives world serialization", () => {
  const w = new World({ type: "Superflat", time: 23999, randomTickSpeed: 0 });
  w.tick();
  assert.equal(w.day, 1);
  assert.equal(w.time, 0);
  const copy = new World(w.serialize().meta);
  assert.equal(copy.day, 1);
  assert.equal(copy.time, 0);
});
test("footsteps follow real distance with unchanged original playback pitch", () => {
  const audio = new AudioEngine({ volume: 1 }),
    played = [];
  audio.play = (...args) => played.push(args);
  for (let i = 0; i < 100; i++) audio.step("grass", 0);
  audio.step("grass", 500);
  assert.equal(played.length, 0);
  for (let i = 0; i < 16; i++) audio.step("grass", 0.1);
  assert.equal(played.length, 0);
  audio.step("grass", 0.1);
  assert.deepEqual(played, [["step.grass", 0.15, 1]]);
  for (let i = 0; i < 50; i++) audio.step("grass", 0.1);
  assert.equal(played.length, 4);
});
test("positional sound faces the same direction and up vector as the game camera", () => {
  for (const yaw of [0, Math.PI / 2, Math.PI])
    for (const pitch of [-Math.PI / 3, 0, Math.PI / 3]) {
      const actual = listenerOrientation(yaw, pitch),
        rotation = new Euler(pitch, yaw, 0, "YXZ");
      for (const [key, vector] of [
        ["forward", new Vector3(0, 0, -1)],
        ["up", new Vector3(0, 1, 0)],
      ])
        vector
          .applyEuler(rotation)
          .toArray()
          .forEach((v, i) => assert.ok(Math.abs(v - actual[key][i]) < 1e-12));
    }
});
test("classic menu, survival and creative music pools use distinct original media and all assets match Mojang hashes", () => {
  const audio = new AudioEngine({}),
    manifest = JSON.parse(
      fs.readFileSync(new URL("../assets/sounds.json", import.meta.url)),
    ),
    sources = JSON.parse(
      fs.readFileSync(new URL("../assets/sound-sources.json", import.meta.url)),
    );
  for (const [name, path] of Object.entries(manifest)) {
    const data = fs.readFileSync(new URL("../" + path, import.meta.url));
    assert.equal(data.subarray(0, 4).toString(), "OggS", name);
    assert.equal(
      crypto.createHash("sha1").update(data).digest("hex"),
      sources[name].hash,
      name,
    );
    if (name.startsWith("music.")) audio.musicFiles.set(name, path);
  }
  assert.equal(audio.musicNames("menu").length, 4);
  assert.equal(audio.musicNames("game").length, 12);
  assert.equal(audio.musicNames("creative").length, 6);
});
test("old six-chunk defaults increase to eight while deliberate other view distances survive", () => {
  const old = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ renderDistance: 6 }),
  };
  assert.equal(loadSettings().renderDistance, 8);
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ renderDistance: 3 }),
  };
  assert.equal(loadSettings().renderDistance, 3);
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ renderDistance: 6, graphicsRevision: 2 }),
  };
  assert.equal(loadSettings().renderDistance, 6);
  globalThis.localStorage = old;
});
