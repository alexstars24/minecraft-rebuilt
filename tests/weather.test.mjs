import { test } from "node:test";
import assert from "node:assert/strict";
import { Texture } from "three";
import { World } from "../src/world.js";
import { B } from "../src/blocks.js";
import { computeLighting } from "../src/lighting.js";
import { hydrated } from "../src/agriculture.js";
import { AudioEngine, soundCaption } from "../src/audio.js";
import { defaults, normalizeSettings } from "../src/storage.js";
import { skyState } from "../src/sky.js";
import { WeatherRenderer } from "../src/weather-render.js";
import {
  WeatherState,
  weatherDuration,
  precipitationKind,
  precipitationAt,
  precipitationColumns,
  accumulateSnow,
} from "../src/weather.js";

function biomeWorld(biome, extra = {}) {
  const w = new World({
    type: "Superflat",
    weather: "rain",
    doWeatherCycle: false,
    randomTickSpeed: 0,
    ...extra,
  });
  w.column = () => ({ height: 3, biome });
  return w;
}
test("weather counters overlap independently, fade gradually and persist the precise sequence through repeated reloads", () => {
  const w = new World({
    type: "Superflat",
    randomTickSpeed: 0,
    weatherState: {
      raining: false,
      thundering: false,
      rainTime: 1,
      thunderTime: 2,
      rainStrength: 0,
      thunderStrength: 0,
    },
  });
  w.tick();
  assert.equal(w.weather, "rain");
  assert.equal(w.weatherState.rainStrength, 0.01);
  assert.ok(
    w.weatherState.rainTime >= 12000 && w.weatherState.rainTime <= 24000,
  );
  w.tick();
  assert.equal(w.weather, "thunder");
  assert.ok(
    w.weatherState.thunderTime >= 3600 && w.weatherState.thunderTime <= 15600,
  );
  for (let round = 0; round < 3; round++) {
    const saved = JSON.parse(JSON.stringify(w.serialize()));
    const copy = new World(saved.meta);
    copy.restore(saved);
    for (let i = 0; i < 130; i++) {
      w.tick();
      copy.tick();
    }
    assert.deepEqual(copy.serialize(), w.serialize());
  }
  const before = w.weatherState.serialize();
  w.meta.doWeatherCycle = false;
  for (let i = 0; i < 20; i++) w.tick();
  assert.equal(w.weatherState.rainTime, before.rainTime);
  assert.equal(w.weatherState.thunderTime, before.thunderTime);
});
test("forced clear weather expires into a natural dry interval, invalid commands preserve state and time units are Java ticks", () => {
  const state = new WeatherState({ weather: "thunder" }, () => 0.5);
  state.set("clear", 2);
  state.tick();
  state.tick();
  assert.equal(state.type, "clear");
  assert.equal(state.clearTime, 0);
  assert.equal(state.rainTime, 96000);
  assert.equal(state.thunderTime, 96000);
  const saved = state.serialize();
  for (const [kind, duration] of [
    ["snow", 10],
    ["rain", NaN],
    ["rain", 0],
    ["rain", 1.5],
  ])
    assert.equal(state.set(kind, duration), false);
  assert.deepEqual(state.serialize(), saved);
  assert.equal(weatherDuration(undefined), null);
  for (const [text, ticks] of [
    ["40", 40],
    ["1s", 20],
    [".5d", 12000],
    ["3t", 3],
  ])
    assert.equal(weatherDuration(text), ticks);
  for (const text of ["-1", "0", "1h", "nope", "Infinity", "2147483648"])
    assert.ok(Number.isNaN(weatherDuration(text)));
});
test("dry biomes never precipitate, snowy plains snow at every altitude and Taiga snow lines lie between 153 and 168", () => {
  for (const biome of ["Desert", "Savanna"]) {
    const w = biomeWorld(biome);
    for (const y of [-64, 90, 319])
      assert.equal(precipitationKind(w, 0, y, 0), null);
  }
  for (const y of [-64, 90, 319])
    assert.equal(
      precipitationKind(biomeWorld("Snowy Plains"), 0, y, 0),
      "snow",
    );
  const taiga = biomeWorld("Taiga");
  for (const x of [-17, -16, -1, 0, 15, 16]) {
    assert.equal(precipitationKind(taiga, x, 152, 4), "rain");
    assert.equal(precipitationKind(taiga, x, 168, 4), "snow");
  }
});
test("weather surfaces follow roof edits, open trapdoors, slab states, water and leaves across both chunk boundaries and reloads", () => {
  for (const x of [-17, -16, -1, 0, 15, 16]) {
    const w = biomeWorld("Plains");
    assert.equal(w.precipitationSurface(x, 0), null);
    w.generate(Math.floor(x / 16), 0);
    assert.equal(w.precipitationSurface(x, 0).height, 4);
    for (let round = 0; round < 3; round++) {
      w.set(x, 8, 0, B.GLASS);
      assert.equal(precipitationAt(w, x, 6, 0, "rain"), false);
      assert.equal(precipitationAt(w, x, 9, 0, "rain"), true);
      w.set(x, 8, 0, 0);
      assert.equal(precipitationAt(w, x, 6, 0, "rain"), true);
    }
    w.set(x, 8, 0, B.OAK_TRAPDOOR);
    w.setState(x, 8, 0, { open: true });
    assert.equal(precipitationAt(w, x, 6, 0), false);
    w.set(x, 8, 0, B.OAK_SLAB);
    assert.equal(w.precipitationSurface(x, 0).height, 8.5);
    w.setState(x, 8, 0, { half: "top" });
    assert.equal(w.precipitationSurface(x, 0).height, 9);
    for (const id of [B.WATER, B.OAK_LEAVES]) {
      w.set(x, 8, 0, id);
      assert.equal(w.precipitationSurface(x, 0).y, 8);
    }
    const save = w.serialize(),
      copy = new World(save.meta);
    copy.restore(save);
    assert.deepEqual(
      copy.precipitationSurface(x, 0, true),
      w.precipitationSurface(x, 0),
    );
  }
});
test("weather columns remain rooted in world coordinates, clip to ceilings, separate biomes and never generate missing render chunks", () => {
  const w = biomeWorld("Plains");
  w.column = (x) => ({
    height: 3,
    biome: x < 0 ? "Snowy Plains" : x < 8 ? "Plains" : "Desert",
  });
  for (const x of [-1, 0]) for (const z of [-1, 0]) w.generate(x, z);
  for (let x = -2; x <= 2; x++)
    for (let z = -2; z <= 2; z++) w.set(x, 8, z, B.GLASS);
  const count = w.chunks.size;
  const a = precipitationColumns(w, { x: 0.2, y: 5, z: 0.2 });
  const b = precipitationColumns(w, { x: 0.8, y: 5, z: 0.8 });
  assert.equal(w.chunks.size, count);
  assert.ok(
    a.some((c) => c.kind === "snow") && a.some((c) => c.kind === "rain"),
  );
  assert.ok(a.every((c) => c.x < 8));
  assert.equal(a.find((c) => c.x === 0 && c.z === 0).bottom, 9);
  assert.equal(b.find((c) => c.x === 0 && c.z === 0).bottom, 9);
  assert.ok(a.every((c) => Number.isInteger(c.x) && Number.isInteger(c.z)));
});
test("snow regenerates only on exposed support with block light 0--9, honors the height rule, stops at eight layers and reloads", () => {
  const w = biomeWorld("Snowy Plains", { snowAccumulationHeight: 8 });
  w.generate(0, 0);
  assert.equal(accumulateSnow(w, 8, 8), false, "incomplete light map waits");
  for (let layer = 1; layer <= 8; layer++) {
    computeLighting(w.generate(0, 0), w);
    assert.equal(accumulateSnow(w, 8, 8), true);
    assert.equal(w.states.get("8,4,8").layers, layer);
  }
  computeLighting(w.generate(0, 0), w);
  assert.equal(accumulateSnow(w, 8, 8), false);
  assert.equal(w.get(8, 5, 8), 0);
  w.meta.snowAccumulationHeight = 0;
  assert.equal(accumulateSnow(w, 9, 8), false);
  w.meta.snowAccumulationHeight = 1;
  w.set(9, 4, 8, B.TALL_GRASS);
  computeLighting(w.generate(0, 0), w);
  assert.equal(
    accumulateSnow(w, 9, 8),
    false,
    "snow does not replace vegetation",
  );
  w.set(9, 4, 8, 0);
  w.set(10, 4, 8, B.TORCH);
  computeLighting(w.generate(0, 0), w);
  assert.ok(w.blockLightAt(9, 4, 8) > 9);
  assert.equal(accumulateSnow(w, 9, 8), false);
  w.set(10, 4, 8, 0);
  w.set(9, 8, 8, B.STONE);
  computeLighting(w.generate(0, 0), w);
  assert.equal(accumulateSnow(w, 9, 8), true, "snow lands on the exposed roof");
  assert.equal(w.get(9, 4, 8), 0);
  assert.equal(w.get(9, 9, 8), B.SNOW);
  const saved = w.serialize(),
    copy = biomeWorld("Snowy Plains", saved.meta);
  copy.restore(saved);
  assert.equal(copy.get(8, 4, 8), B.SNOW);
  assert.equal(copy.states.get("8,4,8").layers, 8);
});
test("rain waters only uncovered rainy farmland; snow, deserts, savannas and glass roofs stay dry", () => {
  for (const biome of ["Plains", "Savanna", "Desert", "Snowy Plains"]) {
    const w = biomeWorld(biome);
    assert.equal(hydrated(w, 8, 3, 8), biome === "Plains");
    w.set(8, 8, 8, B.GLASS);
    assert.equal(hydrated(w, 8, 3, 8), false);
    w.set(8, 8, 8, 0);
    w.weather = "clear";
    assert.equal(hydrated(w, 8, 3, 8), false);
  }
});
test("weather uses original rain audio only in rainy columns, the Weather slider is independent and Minimal disables rain events", () => {
  const settings = { ...defaults, weatherVolume: 0.2, blocksVolume: 0.8 };
  const audio = new AudioEngine(settings),
    played = [];
  audio.play = (...args) => played.push(args);
  assert.equal(audio.category("weather.rain"), 0.2);
  assert.equal(audio.category("step.grass"), 0.8);
  assert.equal(normalizeSettings({ weatherVolume: -1 }).weatherVolume, 0);
  assert.equal(normalizeSettings({}).weatherVolume, 1);
  assert.equal(soundCaption("weather.rain.above"), "Rain falls");
  const player = { pos: { x: 8, y: 4, z: 8 }, eye: 1.62 };
  const originalRandom = Math.random;
  Math.random = () => 0.5;
  try {
    for (const [i, biome] of ["Desert", "Snowy Plains", "Plains"].entries()) {
      const w = biomeWorld(biome);
      w.generate(0, 0);
      audio.updateWeather(w, player, 100 + i);
    }
    assert.equal(played.length, 1);
    assert.equal(played[0][0], "weather.rain");
    settings.particles = "Minimal";
    audio.updateWeather(biomeWorld("Plains"), player, 1000);
    assert.equal(played.length, 1);
  } finally {
    Math.random = originalRandom;
  }
});
test("precipitation changes at the Taiga snow altitude inside one vertical column", () => {
  const w = biomeWorld("Taiga");
  w.n.n2 = () => 0;
  w.generate(0, 0);
  const columns = precipitationColumns(w, { x: 8.5, y: 161, z: 8.5 });
  const center = columns.filter((c) => c.x === 8 && c.z === 8);
  assert.equal(center.length, 2);
  assert.equal(center[0].kind, "rain");
  assert.equal(center[0].top, 161);
  assert.equal(center[1].kind, "snow");
  assert.equal(center[1].bottom, 161);
});
test("rain sound retains its outdoor pitch while fading out, but a roof uses the sheltered variant", () => {
  const w = biomeWorld("Plains"),
    player = { pos: { x: 8, y: 4, z: 8 }, eye: 1.62 };
  w.generate(0, 0);
  const audio = new AudioEngine({ ...defaults }),
    played = [];
  audio.play = (...args) => played.push(args);
  const original = Math.random;
  Math.random = () => 0.5;
  try {
    w.weather = "clear";
    audio.updateWeather(w, player, 1);
    assert.equal(played[0][0], "weather.rain");
    assert.equal(played[0][2], 1);
    w.set(8, 8, 8, B.GLASS);
    audio.updateWeather(w, player, 2);
    assert.equal(played[1][0], "weather.rain.above");
    assert.equal(played[1][2], 0.5);
    for (let i = 0; i < 100; i++) w.weatherState.tick(false);
    audio.updateWeather(w, player, 3);
    assert.equal(played.length, 2);
  } finally {
    Math.random = original;
  }
});
test("rain and snow render separate batches with finite roof-clipped geometry and hide underwater", () => {
  const w = biomeWorld("Plains");
  w.column = (x) => ({ height: 3, biome: x < 0 ? "Snowy Plains" : "Plains" });
  for (const x of [-1, 0]) for (const z of [-1, 0]) w.generate(x, z);
  const r = new WeatherRenderer(() => new Texture());
  r.update(w, { x: 0, y: 6, z: 0 }, 0.05, 1);
  assert.ok(r.counts.rain > 0 && r.counts.snow > 0);
  for (const mesh of [r.rain, r.snow]) {
    assert.ok(mesh.visible);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.equal(mesh.material.uniforms.strength.value, 1);
  }
  r.update(w, { x: 0, y: 6, z: 0 }, 0.05, 1, true);
  assert.deepEqual(r.counts, { rain: 0, snow: 0 });
  assert.ok(!r.rain.visible && !r.snow.visible);
  assert.equal(skyState(18000, 1).stars, 0);
  assert.ok(skyState(0, 1).sunset > 0, "the sunset glow remains during rain");
});

test("natural snowy canopies are coated, ordinary Taiga stays rainy and saved roofs invalidate generation height caches", () => {
  class SnowWorld extends World {
    column() {
      return { height: 70, biome: "Snowy Plains" };
    }
  }
  const w = new SnowWorld({
    seed: "winter-canopy-check",
    structures: false,
    randomTickSpeed: 0,
  });
  let coatedLeaves = 0;
  for (const cx of [-1, 0, 1]) {
    w.generate(cx, 0);
    for (let x = cx * 16; x < cx * 16 + 16; x++)
      for (let z = 0; z < 16; z++) {
        const surface = w.precipitationSurface(x, z);
        if ([B.OAK_LEAVES, B.BIRCH_LEAVES].includes(surface.id)) {
          assert.equal(w.get(x, surface.y + 1, z), B.SNOW);
          coatedLeaves++;
        }
      }
  }
  assert.ok(coatedLeaves > 0);
  w.set(15, 150, 4, B.GLASS);
  assert.equal(w.precipitationSurface(15, 4).height, 151);
  const save = w.serialize(),
    copy = new SnowWorld(save.meta);
  copy.restore(save);
  assert.equal(copy.precipitationSurface(15, 4, true).height, 151);
  copy.set(15, 150, 4, 0);
  assert.ok(copy.precipitationSurface(15, 4).height < 151);
  class TaigaWorld extends World {
    column() {
      return { height: 100, biome: "Taiga" };
    }
  }
  const taiga = new TaigaWorld({ structures: false });
  assert.ok(!taiga.generate(0, 0).data.includes(B.SNOW));
});
test("zero random tick speed stops snow regeneration and re-enabling it resumes exposed accumulation", () => {
  const w = biomeWorld("Snowy Plains");
  w.generate(0, 0);
  computeLighting(w.generate(0, 0), w);
  w.random = () => 0;
  for (let i = 0; i < 10; i++) w.tick();
  assert.equal(w.get(0, 4, 0), 0);
  w.meta.randomTickSpeed = 3;
  w.tick();
  assert.equal(w.get(0, 4, 0), B.SNOW);
});
