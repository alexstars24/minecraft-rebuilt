import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultBindings,
  inputCode,
  mappedKeyEvent,
  movementKeys,
  toggleControl,
} from "../src/controls.js";
import {
  defaults,
  loadSettings,
  saveSettings,
  normalizeSettings,
} from "../src/storage.js";
import { Player } from "../src/player.js";
import { World } from "../src/world.js";
import { AudioEngine, soundCaption } from "../src/audio.js";

test("remapped controls drive movement with the old key released, restore defaults, and retain event modifiers", () => {
  const settings = {
    ...defaults,
    keyBindings: {
      ...defaultBindings,
      forward: "ArrowUp",
      inventory: "KeyR",
      attack: "KeyV",
      use: "Mouse0",
      pick: "Mouse2",
    },
  };
  assert.equal(inputCode(settings, "KeyW"), "Unbound");
  assert.equal(inputCode(settings, "KeyE"), "Unbound");
  assert.equal(inputCode(settings, "KeyR"), "KeyE");
  assert.equal(inputCode(settings, "KeyV"), "Attack");
  assert.equal(inputCode(settings, "Mouse0"), "Use");
  assert.equal(inputCode(settings, "Mouse2"), "Pick");
  let prevented = false;
  const mapped = mappedKeyEvent(settings, {
    code: "KeyR",
    ctrlKey: true,
    shiftKey: true,
    preventDefault() {
      prevented = true;
    },
  });
  mapped.preventDefault();
  assert.ok(prevented && mapped.ctrlKey && mapped.shiftKey);
  assert.equal(mapped.code, "KeyE");
  const p = new Player(new World({ type: "Superflat" }), {
    x: 0.5,
    y: 4,
    z: 0.5,
  });
  p.onGround = true;
  for (let i = 0; i < 40; i++)
    p.tick(new Set([inputCode(settings, "ArrowUp")]));
  assert.ok(p.pos.z < -6);
  settings.keyBindings = { ...defaultBindings };
  assert.equal(inputCode(settings, "KeyW"), "KeyW");
  assert.equal(inputCode(settings, "Mouse0"), "Attack");
});
test("hold and toggle modes use normal player crouch and sprint physics without modifying physical keys", () => {
  const p = new Player(new World({ type: "Superflat" }), {
    x: 0.5,
    y: 4,
    z: 0.5,
  });
  p.onGround = true;
  const keys = new Set(["KeyW"]),
    settings = { sneakToggle: true, sprintToggle: true };
  p.tick(movementKeys(keys, settings, { sneak: true }));
  assert.ok(p.sneaking);
  assert.equal(p.height, 1.5);
  for (let i = 0; i < 30; i++)
    p.tick(movementKeys(keys, settings, { sprint: true }));
  assert.ok(p.sprinting);
  assert.ok(Math.abs(p.vel.z * 20 + 4.317 * 1.3) < 0.05);
  assert.deepEqual([...keys], ["KeyW"]);
  const toggles = { sprint: true };
  toggleControl(settings, toggles, "ControlLeft", p);
  p.tick(movementKeys(keys, settings, toggles));
  assert.equal(
    p.sprinting,
    false,
    "the second toggle stops sprint while W remains held",
  );
  p.tick(movementKeys(new Set(), settings, {}));
  assert.equal(p.sprinting, false);
});
test("new options and bindings persist while new defaults merge with old saves and each load owns its bindings", () => {
  const data = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => data.get(key),
      setItem: (key, value) => data.set(key, value),
    },
  });
  try {
    const settings = loadSettings();
    settings.keyBindings.inventory = "KeyR";
    settings.maxFps = 30;
    settings.brightness = 0.8;
    settings.subtitles = true;
    settings.sneakToggle = true;
    settings.autoJump = true;
    saveSettings(settings);
    const restored = loadSettings();
    assert.equal(restored.keyBindings.inventory, "KeyR");
    assert.equal(restored.keyBindings.forward, "KeyW");
    assert.equal(restored.maxFps, 30);
    assert.equal(restored.brightness, 0.8);
    assert.equal(restored.subtitles, true);
    assert.equal(restored.autoJump, true);
    restored.keyBindings.forward = "ArrowUp";
    assert.equal(settings.keyBindings.forward, "KeyW");
    assert.equal(defaultBindings.forward, "KeyW");
    data.set("mc-settings", JSON.stringify({ volume: 0.2 }));
    const legacy = loadSettings();
    assert.equal(legacy.volume, 0.2);
    assert.equal(legacy.maxFps, 120);
    assert.deepEqual(legacy.keyBindings, defaultBindings);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  }
});
test("sound category sliders alter their own channels and subtitles remain available with master volume muted", () => {
  const audio = new AudioEngine({
    ...defaults,
    volume: 0,
    uiVolume: 0.4,
    blocksVolume: 0.3,
    hostileVolume: 0.2,
    neutralVolume: 0.1,
    playersVolume: 0.7,
  });
  assert.equal(audio.category("click"), 0.4);
  assert.equal(audio.category("dig.wood"), 0.3);
  assert.equal(audio.category("mob.zombie.hurt"), 0.2);
  assert.equal(audio.category("mob.cow.say"), 0.1);
  assert.equal(audio.category("hurt"), 0.7);
  const captions = [];
  audio.ctx = {};
  audio.onSound = (...args) => captions.push(args);
  audio.play("mob.cow.say", 1, 1, { x: 1, y: 5, z: 2 });
  assert.equal(captions.length, 1);
  assert.equal(soundCaption(captions[0][0]), "Cow moos");
  assert.equal(soundCaption("click"), null);
});

test("malformed saved settings cannot create invalid viewports, frame limits or shared bindings", () => {
  const settings = normalizeSettings({
    renderDistance: -999,
    guiScale: 999,
    maxFps: -1,
    fov: Infinity,
    sensitivity: "bad",
    clouds: "false",
    brightness: 2,
    particles: "unrecognized",
    keyBindings: { inventory: "", forward: null },
  });
  assert.equal(settings.renderDistance, 2);
  assert.equal(settings.guiScale, 4);
  assert.equal(settings.maxFps, 10);
  assert.equal(settings.fov, 70);
  assert.equal(settings.sensitivity, 0.5);
  assert.equal(settings.clouds, true);
  assert.equal(settings.brightness, 1);
  assert.equal(settings.particles, "All");
  assert.equal(settings.keyBindings.inventory, "");
  assert.equal(settings.keyBindings.forward, "KeyW");
});
test("volume updates silence and restore already playing effects without waiting for another sound event", () => {
  const settings = { ...defaults },
    audio = new AudioEngine(settings),
    gain = { gain: { value: 1 } };
  audio.ctx = { currentTime: 10 };
  audio.musicContext = "menu";
  audio.nextMusic = 1000;
  audio.effects.add({ name: "dig.wood", volume: 1, gain });
  settings.volume = 0;
  audio.update(false);
  assert.equal(gain.gain.value, 0);
  settings.volume = 1;
  settings.blocksVolume = 0.25;
  audio.update(false);
  assert.equal(gain.gain.value, 0.25);
});

test("responsive graphics preset preserves view distance and later deliberate resolution choices", () => {
  const previous = globalThis.localStorage;
  try {
    for (const [saved, expected] of [
      [{ resolution: 1.5, renderDistance: 8, graphicsRevision: 2 }, 1],
      [{ resolution: 1.5, renderDistance: 8, performanceRevision: 1 }, 1.5],
      [{ resolution: 2, renderDistance: 12 }, 2],
      [{ resolution: 0.5, renderDistance: 4 }, 0.5],
    ]) {
      globalThis.localStorage = { getItem: () => JSON.stringify(saved) };
      const settings = loadSettings();
      assert.equal(settings.resolution, expected);
      assert.equal(settings.renderDistance, saved.renderDistance);
    }
  } finally {
    globalThis.localStorage = previous;
  }
});
