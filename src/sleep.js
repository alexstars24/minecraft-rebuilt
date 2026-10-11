import { B, blocks } from "./blocks.js";
import { boxesFor, stateAt } from "./shapes.js";

const directions = [
  [0, -1],
  [-1, 0],
  [0, 1],
  [1, 0],
];
export const SLEEP_TICKS = 101;

export function readBed(world, x, y, z) {
  const id = world.get(x, y, z);
  if (id !== B.BED && id !== B.BED_HEAD) return null;
  const facing = stateAt(world, x, y, z).facing || 0;
  const [dx, dz] = directions[facing];
  const head = id === B.BED_HEAD ? { x, y, z } : { x: x + dx, y, z: z + dz };
  const foot = { x: head.x - dx, y, z: head.z - dz };
  if (
    world.get(head.x, y, head.z) !== B.BED_HEAD ||
    world.get(foot.x, y, foot.z) !== B.BED
  )
    return null;
  return { head, foot, facing, dx, dz };
}

export function canSleep(world) {
  if (world.weather === "thunder") return true;
  const rain = world.weatherState.rainStrength;
  const time = ((world.time % 24000) + 24000) % 24000;
  return (
    time >= Math.round(12542 - 532 * rain) &&
    time <= Math.round(23459 + 532 * rain)
  );
}

function safeStandingPosition(world, player, x, y, z, aboveBed = false) {
  const radius = player.width / 2,
    tops = new Set();
  for (let by = y - 3; by <= y; by++)
    for (let bx = Math.floor(x - radius); bx <= Math.floor(x + radius); bx++)
      for (
        let bz = Math.floor(z - radius);
        bz <= Math.floor(z + radius);
        bz++
      ) {
        const id = world.get(bx, by, bz);
        if (id === B.CACTUS || blocks[id]?.fluid) continue;
        for (const box of boxesFor(world, bx, by, bz, id, true))
          if (
            x + radius > bx + box[0] &&
            x - radius < bx + box[3] &&
            z + radius > bz + box[2] &&
            z - radius < bz + box[5]
          )
            tops.add(by + box[4]);
      }
  for (const height of [...tops].sort((a, b) => b - a)) {
    if (height < y - 2 || height > y + Number(aboveBed)) continue;
    if (player.collides(x, height + 1e-5, z)) continue;
    if (
      [height + 0.01, height + 1.62].some(
        (h) =>
          blocks[world.get(x, h, z)]?.fluid || world.get(x, h, z) === B.CACTUS,
      )
    )
      continue;
    return { x, y: height + 1e-5, z };
  }
  return null;
}

export function bedWakePosition(world, player, bed, yaw = player.yaw) {
  const { head, foot, dx, dz } = bed;
  const rx = -dz,
    rz = dx;
  const preferLeft = -Math.sin(yaw) * rx - Math.cos(yaw) * rz > 1e-8;
  const ring = [
    [1, 0],
    [1, -1],
    [1, -2],
    [0, -2],
    [-1, -2],
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
  ];
  const candidates = Array.from({ length: 10 }, (_, i) => {
    const [side, forward] = ring[preferLeft ? (6 - i + 10) % 10 : i];
    return {
      x: head.x + rx * side + dx * forward,
      y: head.y,
      z: head.z + rz * side + dz * forward,
    };
  });
  candidates.push(head, foot);
  // A sleeper has a small collision body. Wake and respawn searches must use
  // the full standing body, including when the player died while crouching.
  const previousHeight = player.height;
  player.height = 1.8;
  try {
    for (const [index, at] of candidates.entries()) {
      const pos = safeStandingPosition(
        world,
        player,
        at.x + 0.5,
        at.y,
        at.z + 0.5,
        index >= 10,
      );
      if (pos) return pos;
    }
    return null;
  } finally {
    player.height = previousHeight;
  }
}

function faceBed(player, bed) {
  player.yaw = Math.atan2(
    -(bed.head.x + 0.5 - player.pos.x),
    -(bed.head.z + 0.5 - player.pos.z),
  );
  player.pitch = 0;
}

export function respawnPosition(world, player) {
  if (!player.respawnBed)
    return { position: { ...player.spawn }, missingBed: false };
  const saved = player.respawnBed;
  const bed = readBed(world, saved.x, saved.y, saved.z);
  const position = bed && bedWakePosition(world, player, bed, saved.yaw);
  if (!position) {
    player.respawnBed = null;
    return { position: world.spawn(), missingBed: true };
  }
  return { position, missingBed: false, bed };
}

export class SleepController {
  constructor(world, player) {
    this.world = world;
    this.player = player;
    this.session = null;
  }
  start(x, y, z, mobs = []) {
    if (this.session || this.player.dead || this.player.mode === "Spectator")
      return { ok: false, reason: "You may not rest now" };
    const bed = readBed(this.world, x, y, z),
      p = this.player;
    if (!bed) return { ok: false, reason: "This bed is incomplete" };
    if (this.world.dimension && this.world.dimension !== "overworld")
      return {
        ok: false,
        explode: true,
        reason: "Beds explode in this dimension",
      };
    if (
      ![bed.head, bed.foot].some(
        (at) =>
          Math.hypot(
            p.pos.x - at.x - 0.5,
            p.pos.y - at.y,
            p.pos.z - at.z - 0.5,
          ) <= 3,
      )
    )
      return {
        ok: false,
        reason: "You may not rest now, the bed is too far away",
      };
    const previous = p.respawnBed;
    p.respawnBed = { ...bed.head, yaw: p.yaw };
    const spawnChanged =
      !previous || ["x", "y", "z"].some((k) => previous[k] !== bed.head[k]);
    const fail = (reason) => ({ ok: false, reason, spawnChanged });
    if (!canSleep(this.world))
      return fail("You can sleep only at night or during thunderstorms");
    if (
      mobs.some((m) => {
        const at = m.pos || m.group?.position;
        return (
          at &&
          !m.dead &&
          m.health !== 0 &&
          m.info?.hostile &&
          Math.abs(at.x - bed.head.x - 0.5) <= 8 &&
          Math.abs(at.z - bed.head.z - 0.5) <= 8 &&
          Math.abs(at.y - bed.head.y) <= 5
        );
      })
    )
      return fail("You may not rest now, there are monsters nearby");
    if (!bedWakePosition(this.world, p, bed, p.yaw))
      return fail("This bed is obstructed");
    this.session = {
      bed,
      elapsed: 0,
      originalPosition: { ...p.pos },
      yaw: p.yaw,
      hurtSequence: p.hurtSequence || 0,
    };
    p.sleeping = bed;
    p.pos = {
      x: bed.head.x + 0.5,
      y: bed.head.y + 0.6875,
      z: bed.head.z + 0.5,
    };
    p.prev = { ...p.pos };
    p.vel = { x: 0, y: 0, z: 0 };
    p.height = 0.2;
    p.eye = p.prevEye = 0.2;
    p.yaw = (bed.facing * Math.PI) / 2 + Math.PI;
    p.pitch = 0;
    p.sprinting = p.sneaking = p.flying = false;
    p.sprintRequested = false;
    p.jumpBuffer = 0;
    p.lastGroundY = p.pos.y;
    return { ok: true, spawnChanged };
  }
  tick() {
    if (!this.session) return null;
    const { bed, hurtSequence } = this.session;
    const current = readBed(this.world, bed.head.x, bed.head.y, bed.head.z);
    if (!current || current.facing !== bed.facing)
      return this.leave("bed removed");
    if (this.player.dead || (this.player.hurtSequence || 0) !== hurtSequence)
      return this.leave("hurt");
    if (!canSleep(this.world)) return this.leave("daytime");
    if (++this.session.elapsed < SLEEP_TICKS) return null;
    if (this.world.meta.doDaylightCycle !== false) {
      this.world.time = 0;
      this.world.day++;
    }
    if (
      this.world.meta.doWeatherCycle !== false &&
      this.world.weatherState.raining
    )
      this.world.weatherState.clearAfterSleep();
    return this.leave("rested");
  }
  leave(reason = "left bed") {
    if (!this.session) return null;
    const { bed, originalPosition, yaw } = this.session;
    const p = this.player;
    this.session = null;
    p.sleeping = null;
    p.height = 1.8;
    p.eye = p.prevEye = 1.62;
    p.pos =
      bedWakePosition(this.world, p, bed, yaw) ||
      (!p.collides(originalPosition.x, originalPosition.y, originalPosition.z)
        ? originalPosition
        : this.world.spawn());
    p.prev = { ...p.pos };
    p.renderPos = { ...p.pos };
    p.renderEye = p.eye;
    p.vel = { x: 0, y: 0, z: 0 };
    p.lastGroundY = p.pos.y;
    p.onGround = false;
    faceBed(p, bed);
    return { reason, position: { ...p.pos } };
  }
}
