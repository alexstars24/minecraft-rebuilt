import { test } from "node:test";
import assert from "node:assert/strict";
import { B } from "../src/blocks.js";
import { World } from "../src/world.js";
import { Player } from "../src/player.js";
import {
  readBed,
  canSleep,
  bedWakePosition,
  SleepController,
  SLEEP_TICKS,
} from "../src/sleep.js";
import { Avatar } from "../src/avatar.js";
import * as THREE from "three";

function setup({
  weather = "clear",
  time = 13000,
  facing = 0,
  x = 15,
  z = -16,
  ...meta
} = {}) {
  const world = new World({
    type: "Superflat",
    randomTickSpeed: 0,
    weather,
    time,
    ...meta,
  });
  const [dx, dz] = [
    [0, -1],
    [-1, 0],
    [0, 1],
    [1, 0],
  ][facing];
  const head = { x, y: 4, z },
    foot = { x: x - dx, y: 4, z: z - dz };
  world.set(x, 4, z, B.BED_HEAD);
  world.set(foot.x, 4, foot.z, B.BED);
  world.setState(x, 4, z, { facing, partner: [foot.x, 4, foot.z] });
  world.setState(foot.x, 4, foot.z, { facing, partner: [x, 4, z] });
  const player = new Player(world, { x: x + 1.5, y: 4, z: z + 0.5 });
  return {
    world,
    player,
    head,
    foot,
    sleep: new SleepController(world, player),
  };
}
function tick(context, count) {
  let woke = null;
  for (let i = 0; i < count; i++) {
    context.player.tick(new Set(["KeyW", "Space"]));
    context.world.tick();
    woke = context.sleep.tick() || woke;
  }
  return woke;
}

test("sleep takes 101 simulation ticks, advances to sunrise zero and ends beside the bed", () => {
  const c = setup();
  assert.equal(c.sleep.start(c.foot.x, 4, c.foot.z).ok, true);
  assert.equal(c.player.height, 0.2);
  const sleepingAt = { ...c.player.pos };
  assert.equal(tick(c, SLEEP_TICKS - 1), null);
  assert.deepEqual(c.player.pos, sleepingAt, "movement cannot move a sleeper");
  assert.ok(c.sleep.session);
  assert.equal(c.world.time, 13100);
  assert.equal(tick(c, 1).reason, "rested");
  assert.equal(c.world.time, 0);
  assert.equal(c.world.day, 1);
  assert.equal(c.player.sleeping, null);
  assert.equal(c.player.height, 1.8);
  assert.equal(c.player.eye, 1.62);
  assert.equal(
    c.player.collides(c.player.pos.x, c.player.pos.y, c.player.pos.z),
    false,
  );
  const toward = { x: -Math.sin(c.player.yaw), z: -Math.cos(c.player.yaw) };
  assert.ok(
    toward.x * (c.head.x + 0.5 - c.player.pos.x) +
      toward.z * (c.head.z + 0.5 - c.player.pos.z) >
      0,
  );
});

test("night and rain sleep windows differ, and thunderstorms allow daytime sleep", () => {
  for (const [weather, before, start, end, after] of [
    ["clear", 12541, 12542, 23459, 23460],
    ["rain", 12009, 12010, 23991, 23992],
  ]) {
    const { world } = setup({ weather });
    for (const [time, expected] of [
      [before, false],
      [start, true],
      [end, true],
      [after, false],
    ]) {
      world.time = time;
      assert.equal(canSleep(world), expected, `${weather} at ${time}`);
    }
  }
  const c = setup({ time: 6000, weather: "thunder" });
  c.world.column = () => ({ height: 3, biome: "Desert" });
  assert.equal(c.sleep.start(c.head.x, 4, c.head.z).ok, true);
});

test("daytime use sets a bed respawn point and refreshes its chosen side without sleeping", () => {
  const c = setup({ time: 6000 });
  const result = c.sleep.start(c.head.x, 4, c.head.z);
  assert.equal(result.ok, false);
  assert.ok(result.reason.includes("night or during thunderstorms"));
  assert.equal(result.spawnChanged, true);
  assert.deepEqual(c.player.respawnBed, { ...c.head, yaw: 0 });
  c.player.yaw = -Math.PI / 2;
  assert.equal(c.sleep.start(c.foot.x, 4, c.foot.z).spawnChanged, false);
  assert.equal(c.player.respawnBed.yaw, -Math.PI / 2);
});

test("monster checks use a box around the bed head, reject dead monsters and allow distant heights", () => {
  for (const [x, y, z, dead, blocked] of [
    [7.9, 0, 7.9, false, true],
    [0, 5, 0, false, true],
    [8.01, 0, 0, false, false],
    [0, 5.01, 0, false, false],
    [0, 0, 0, true, false],
  ]) {
    const c = setup();
    const mob = {
      info: { hostile: true },
      dead,
      health: 20,
      pos: { x: c.head.x + 0.5 + x, y: 4 + y, z: c.head.z + 0.5 + z },
    };
    const result = c.sleep.start(c.head.x, 4, c.head.z, [mob]);
    assert.equal(result.ok, !blocked);
    if (blocked) assert.ok(result.reason.includes("monsters nearby"));
  }
});

test("sleeping clears rain and thunder with gradual fading, but preserves already clear timers and disabled weather cycling", () => {
  for (const weather of ["clear", "rain", "thunder"]) {
    const c = setup({ weather, doWeatherCycle: false });
    c.sleep.start(c.head.x, 4, c.head.z);
    const timers = c.world.weatherState.serialize();
    tick(c, SLEEP_TICKS);
    assert.equal(c.world.weather, weather);
    assert.deepEqual(c.world.weatherState.serialize(), timers);
  }
  for (const weather of ["clear", "rain", "thunder"]) {
    const c = setup({ weather });
    c.world.weatherState.rainTime = c.world.weatherState.thunderTime = 2000;
    c.sleep.start(c.head.x, 4, c.head.z);
    tick(c, SLEEP_TICKS);
    assert.equal(c.world.weather, "clear");
    if (weather === "clear")
      assert.equal(c.world.weatherState.rainTime, 2000 - SLEEP_TICKS);
    else {
      assert.ok(c.world.weatherState.rainTime >= 12000);
      assert.equal(c.world.weatherState.rainStrength, 1);
      c.world.tick();
      assert.ok(Math.abs(c.world.weatherState.rainStrength - 0.99) < 1e-8);
    }
  }
});

test("disabling daylight cycling freezes celestial time while ordinary simulation and sleeping continue", () => {
  const c = setup({ doDaylightCycle: false });
  c.sleep.start(c.head.x, 4, c.head.z);
  assert.equal(tick(c, SLEEP_TICKS).reason, "rested");
  assert.equal(c.world.time, 13000);
  assert.equal(c.world.day, 0);
  assert.equal(c.world.tickCount, SLEEP_TICKS);
  const saved = JSON.parse(JSON.stringify(c.world.serialize()));
  const loaded = new World(saved.meta);
  loaded.restore(saved);
  loaded.tick();
  assert.equal(loaded.time, 13000);
});

test("leaving, destroying either bed half, or changing worlds cannot later advance time", () => {
  for (const reason of ["leave", "head", "foot", "world changed"]) {
    const c = setup();
    c.sleep.start(c.head.x, 4, c.head.z);
    tick(c, 35);
    if (reason === "head" || reason === "foot") {
      const at = c[reason];
      c.world.set(at.x, 4, at.z, 0);
      assert.equal(tick(c, 1).reason, "bed removed");
    } else c.sleep.leave(reason);
    const day = c.world.day;
    tick(c, SLEEP_TICKS);
    assert.equal(c.world.day, day);
    assert.ok(c.world.time > 13000);
    assert.equal(c.sleep.session, null);
  }
});

test("damage wakes a sleeper before time skips; sleeping does not drown the player", () => {
  const c = setup();
  c.sleep.start(c.head.x, 4, c.head.z);
  c.player.air = 1;
  for (let y = 4; y <= 6; y++) c.world.set(c.head.x, y, c.head.z, B.WATER);
  c.player.tick(new Set());
  assert.equal(c.player.health, 20);
  assert.ok(c.player.air > 1);
  // Restore the intact bed so this cancellation specifically exercises damage.
  c.world.set(c.head.x, 4, c.head.z, B.BED_HEAD);
  c.world.set(c.foot.x, 4, c.foot.z, B.BED);
  c.world.setState(c.head.x, 4, c.head.z, { facing: 0 });
  c.player.damage(2, "starved to death");
  assert.equal(c.sleep.tick().reason, "hurt");
  assert.equal(c.world.day, 0);
});

test("wake searches rotate with all four bed orientations and prefer the side determined by saved facing", () => {
  for (const facing of [0, 1, 2, 3]) {
    const c = setup({ facing });
    const bed = readBed(c.world, c.foot.x, 4, c.foot.z);
    const right = bedWakePosition(
      c.world,
      c.player,
      bed,
      (facing * Math.PI) / 2,
    );
    assert.equal(right.x, c.head.x + 0.5 - bed.dz);
    assert.equal(right.z, c.head.z + 0.5 + bed.dx);
    const left = bedWakePosition(
      c.world,
      c.player,
      bed,
      (facing * Math.PI) / 2 - Math.PI / 2,
    );
    assert.equal(left.x, c.head.x + 0.5 + bed.dz);
    assert.equal(left.z, c.head.z + 0.5 - bed.dx);
  }
});

test("blocked sides fall back around the bed, then above it; completely obstructed beds reject sleep", () => {
  const c = setup();
  const bed = readBed(c.world, c.head.x, 4, c.head.z);
  c.world.set(c.head.x + 1, 4, c.head.z, B.STONE);
  const alternate = bedWakePosition(c.world, c.player, bed, 0);
  assert.equal(alternate.z, c.head.z + 1.5);
  for (let x = c.head.x - 1; x <= c.head.x + 1; x++)
    for (let z = c.head.z - 1; z <= c.head.z + 2; z++)
      if (!(x === c.head.x && (z === c.head.z || z === c.foot.z)))
        c.world.set(x, 4, z, B.STONE);
  const above = bedWakePosition(c.world, c.player, bed, 0);
  assert.ok(Math.abs(above.y - 4.5625) < 0.0001);
  c.world.set(c.head.x, 6, c.head.z, B.STONE);
  c.world.set(c.foot.x, 6, c.foot.z, B.STONE);
  assert.equal(bedWakePosition(c.world, c.player, bed, 0), null);
  assert.equal(
    c.sleep.start(c.head.x, 4, c.head.z).reason,
    "This bed is obstructed",
  );
});

test("respawn retains a saved bed across chunk boundaries but falls back and clears a destroyed bed", () => {
  const c = setup({ time: 6000 });
  c.sleep.start(c.head.x, 4, c.head.z);
  const saved = JSON.parse(
    JSON.stringify({
      world: c.world.serialize(),
      player: c.player.serialize(),
    }),
  );
  const world = new World(saved.world.meta);
  world.restore(saved.world);
  const player = new Player(world, saved.player.pos);
  player.restore(saved.player);
  player.dead = true;
  player.health = 0;
  player.height = 1.5;
  player.exhaustion = 3.9;
  const result = player.respawn();
  assert.equal(result.missingBed, false);
  assert.equal(player.pos.x, c.head.x + 1.5);
  assert.ok(Math.abs(player.yaw - Math.PI / 2) < 1e-8);
  assert.equal(player.height, 1.8);
  assert.equal(player.exhaustion, 0);
  world.set(c.foot.x, 4, c.foot.z, 0);
  assert.equal(player.respawn().missingBed, true);
  assert.equal(player.respawnBed, null);
  assert.deepEqual(player.pos, world.spawn());
});

test("an autosave while sleeping restores beside the bed with a standing body", () => {
  const c = setup();
  c.sleep.start(c.head.x, 4, c.head.z);
  tick(c, 50);
  const player = new Player(c.world, c.world.spawn());
  player.restore(JSON.parse(JSON.stringify(c.player.serialize())));
  assert.equal(player.sleeping, undefined);
  assert.equal(player.height, 1.8);
  assert.equal(player.pos.x, c.head.x + 1.5);
  assert.ok(Math.abs(player.yaw - Math.PI / 2) < 1e-8);
  assert.equal(
    player.collides(player.pos.x, player.pos.y, player.pos.z),
    false,
  );
  assert.ok(c.sleep.session, "serializing does not cancel the live sleep");
});

test("bed exits can stand two blocks below the bed, but cannot respawn into water or a three-block pit", () => {
  for (const depth of [2, 3]) {
    const c = setup();
    const bed = readBed(c.world, c.head.x, 4, c.head.z);
    for (let y = 3; y >= 4 - depth; y--)
      c.world.set(c.head.x + 1, y, c.head.z, 0);
    const at = bedWakePosition(c.world, c.player, bed, 0);
    if (depth === 2) {
      assert.equal(at.x, c.head.x + 1.5);
      assert.ok(Math.abs(at.y - 2) < 0.0001);
    } else assert.notEqual(at.z, c.head.z + 0.5);
  }
  const c = setup();
  c.world.set(c.head.x + 1, 4, c.head.z, B.WATER);
  const at = bedWakePosition(
    c.world,
    c.player,
    readBed(c.world, c.head.x, 4, c.head.z),
    0,
  );
  assert.notEqual(at.z, c.head.z + 0.5);
});

test("the sleeping avatar lies along the actual bed and returns upright after waking", () => {
  const avatar = new Avatar(new THREE.Texture());
  for (const facing of [0, 1, 2, 3]) {
    const c = setup({ facing });
    c.sleep.start(c.head.x, 4, c.head.z);
    avatar.update(c.player, 0);
    avatar.group.updateMatrixWorld(true);
    const head = avatar.head.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(head.y - 4.65) < 1e-8);
    assert.ok(
      Math.hypot(head.x - c.head.x - 0.5, head.z - c.head.z - 0.5) <= 0.3,
    );
    c.sleep.leave();
    avatar.update(c.player, 0);
    assert.equal(avatar.group.rotation.x, 0);
  }
});
