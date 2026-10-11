import * as THREE from "three";
import { B, isSolid } from "./blocks.js";
import { fluidImmersion } from "./fluid-surface.js";
import { raycastWorld } from "./shapes.js";
import { inFortress } from "./fortresses.js";
import { precipitationAt } from "./weather.js";
import { index } from "./world.js";

export function endermanStaredAt(entities, e) {
  const p = entities.game.player;
  if (p.creative || p.dead) return false;
  const eye = new THREE.Vector3(p.pos.x, p.pos.y + p.eye, p.pos.z),
    to = e.pos
      .clone()
      .add(new THREE.Vector3(0, 2.55, 0))
      .sub(eye),
    distance = to.length();
  if (!distance || distance > 64) return false;
  const view = new THREE.Vector3(0, 0, -1).applyEuler(
    new THREE.Euler(p.pitch, p.yaw, 0, "YXZ"),
  );
  return (
    view.dot(to.divideScalar(distance)) > 1 - 0.025 / distance &&
    !raycastWorld(entities.game.world, eye, to, distance, false, true)
  );
}
export function teleportEnderman(entities, e, near = null, rng = Math.random) {
  const w = entities.game.world,
    origin = e.pos.clone();
  for (let n = 0; n < 32; n++) {
    const center = near || origin;
    const x = Math.floor(center.x + (rng() - 0.5) * (near ? 32 : 64)) + 0.5,
      z = Math.floor(center.z + (rng() - 0.5) * (near ? 32 : 64)) + 0.5;
    if (!w.chunks.has(`${Math.floor(x / 16)},${Math.floor(z / 16)}`)) continue;
    let y = Math.min(w.maxY - 3, Math.floor(center.y + (rng() - 0.5) * 64));
    while (y > w.minY && !isSolid(w.get(x, y - 1, z, false))) y--;
    const pos = new THREE.Vector3(x, y, z);
    if (
      y <= w.minY ||
      entities.collides(e, pos) ||
      fluidImmersion(w, pos, 0.6, 2.9).depth ||
      fluidImmersion(w, pos, 0.6, 2.9, B.LAVA).depth
    )
      continue;
    e.pos.copy(pos);
    e.prev.copy(pos);
    e.group.position.copy(pos);
    e.velX = e.velZ = e.velY = 0;
    e.onGround = true;
    for (const at of [origin, pos]) {
      entities.game.audio.play("mob.enderman.portal", 1, 1, at);
      entities.renderer.spriteParticles(
        "textures/particle/generic_0.png",
        at.clone().add(new THREE.Vector3(0, 1.4, 0)),
        32,
        0xa141d6,
      );
    }
    return true;
  }
  return false;
}
const scaledDamage = (w, base) =>
  w.meta.difficulty === "Hard"
    ? base * 1.5
    : w.meta.difficulty === "Easy"
      ? base / 2 + 1
      : base;
export function tickProgressionMob(entities, e, dist) {
  const { world: w, player: p } = entities.game,
    pos = e.pos;
  if (e.type === "blaze") {
    e.orbit = (e.orbit || 0) + 1;
    if (w.tickCount % 5 === 0)
      entities.renderer.spriteParticles(
        "textures/particle/generic_0.png",
        pos.clone().add(new THREE.Vector3(0, 1.1, 0)),
        2,
        0x444444,
      );
    if (fluidImmersion(w, pos, 0.6, 1.8).depth && w.tickCount % 20 === 0)
      entities.environmentHit(e, 1);
    const target =
      !p.creative && !p.dead && dist < 48 && entities.sight(e, p.pos, p.eye);
    e.blazeTimer = Math.max(0, (e.blazeTimer || 0) - 1);
    if (target) {
      e.yaw = Math.atan2(-(p.pos.x - pos.x), -(p.pos.z - pos.z));
      if (p.pos.y + p.eye > pos.y + 1.4) e.velY += 0.018;
      if (dist < 2) {
        e.charged = false;
        e.blazeShots = 0;
        if (!e.attack) {
          p.damage(scaledDamage(w, 6));
          e.attack = 20;
          entities.game.audio.play("hurt");
        }
        entities.move(e, "x", -Math.sin(e.yaw) * 0.08);
        entities.move(e, "z", -Math.cos(e.yaw) * 0.08);
      } else if (!e.blazeTimer) {
        if (!e.charged) {
          e.charged = true;
          e.blazeShots = 0;
          e.blazeTimer = 60;
        } else if (e.blazeShots >= 3) {
          e.charged = false;
          e.blazeTimer = 100;
        } else {
          const aim = new THREE.Vector3(
            p.pos.x,
            p.pos.y + p.height * 0.5,
            p.pos.z,
          ).sub(pos.clone().add(new THREE.Vector3(0, 0.9, 0)));
          const spread = Math.sqrt(Math.hypot(aim.x, aim.z)) * 0.5;
          const gaussian = () =>
            Math.sqrt(-2 * Math.log(Math.max(1e-8, Math.random()))) *
            Math.cos(2 * Math.PI * Math.random());
          aim.x += gaussian() * spread;
          aim.z += gaussian() * spread;
          entities.game.projectiles?.smallFireball(
            pos.clone().add(new THREE.Vector3(0, 0.9, 0)),
            aim.normalize(),
          );
          entities.game.audio.play("mob.blaze.shoot", 1, 1, pos);
          e.blazeShots++;
          e.blazeTimer = 6;
        }
      }
    } else {
      if (!e.blazeTimer) {
        e.charged = false;
        e.blazeShots = 0;
      }
      if (e.wander <= 0) {
        e.yaw = Math.random() * Math.PI * 2;
        e.wander = 80 + Math.random() * 80;
      }
      if (e.wander > 100) {
        entities.move(e, "x", -Math.sin(e.yaw) * 0.025);
        entities.move(e, "z", -Math.cos(e.yaw) * 0.025);
      }
    }
    return true;
  }
  if (e.type !== "enderman") return false;
  e.anger = Math.max(0, (e.anger || 0) - 1);
  const stare = endermanStaredAt(entities, e);
  e.stareTicks = stare ? (e.stareTicks || 0) + 1 : 0;
  if (e.stareTicks === 5 && !e.anger) {
    e.anger = 400 + Math.floor(Math.random() * 400);
    entities.game.audio.play("mob.enderman.stare", 1, 1, pos);
  }
  const wet =
    fluidImmersion(w, pos, 0.6, 2.9).depth ||
    precipitationAt(w, pos.x, pos.y + 2.9, pos.z, "rain");
  const hot = fluidImmersion(w, pos, 0.6, 2.9, B.LAVA).depth;
  if ((wet || hot) && !e.hurt) {
    entities.environmentHit(e, wet ? 1 : 4);
    if (!e.dead) teleportEnderman(entities, e);
  }
  if (e.dead) return true;
  if (
    w.hasSky &&
    w.time < 12000 &&
    w.canSeeSky(pos.x, pos.y + 2.9, pos.z) &&
    w.tickCount % 20 === 0 &&
    Math.random() < 0.1
  ) {
    teleportEnderman(entities, e);
    e.anger = 0;
  }
  const attack = e.anger && !p.creative && !p.dead && dist < 64;
  if (attack) {
    e.yaw = Math.atan2(-(p.pos.x - pos.x), -(p.pos.z - pos.z));
    const sees = entities.sight(e, p.pos, p.eye);
    if (dist < 1.7 && sees && !e.attack) {
      p.damage(scaledDamage(w, 7));
      e.attack = 20;
      entities.game.audio.play("hurt");
    }
    if (!(stare && dist < 16) && dist > 1.3) {
      const mx = entities.move(e, "x", -Math.sin(e.yaw) * 0.3),
        mz = entities.move(e, "z", -Math.cos(e.yaw) * 0.3);
      e.blockedTicks = !mx || !mz ? (e.blockedTicks || 0) + 1 : 0;
      if ((dist > 16 || e.blockedTicks > 20) && w.tickCount % 30 === 0)
        teleportEnderman(entities, e, p.pos);
    }
  } else {
    if (e.wander <= 0) {
      e.yaw = Math.random() * Math.PI * 2;
      e.wander = 40 + Math.random() * 120;
    }
    if (e.wander > 80) {
      entities.move(e, "x", -Math.sin(e.yaw) * 0.035);
      entities.move(e, "z", -Math.cos(e.yaw) * 0.035);
    }
  }
  if (w.tickCount % 10 === 0)
    entities.renderer.spriteParticles(
      "textures/particle/generic_0.png",
      pos.clone().add(new THREE.Vector3(0, 1.5, 0)),
      2,
      0xa141d6,
    );
  return true;
}
export function tickBlazeSpawners(entities) {
  const { world: w, player: p } = entities.game;
  if (
    !["nether", "overworld"].includes(w.dimension) ||
    w.meta.difficulty === "Peaceful" ||
    p.dead ||
    p.mode === "Spectator"
  )
    return;
  for (const [key, state] of w.states) {
    if (!["blaze", "silverfish"].includes(state.mob)) continue;
    const type = state.mob;
    const [x, y, z] = key.split(",").map(Number);
    if (
      Math.hypot(p.pos.x - x - 0.5, p.pos.y - y - 0.5, p.pos.z - z - 0.5) >
        16 ||
      !w.chunks.has(`${Math.floor(x / 16)},${Math.floor(z / 16)}`) ||
      w.get(x, y, z, false) !== B.SPAWNER
    )
      continue;
    if (state.delay > 0) {
      state.delay--;
      continue;
    }
    if (
      entities.mobs.filter(
        (e) =>
          !e.dead &&
          e.type === type &&
          Math.abs(e.pos.x - x) < 4.5 &&
          Math.abs(e.pos.y - y) < 4.5 &&
          Math.abs(e.pos.z - z) < 4.5,
      ).length >= 6
    ) {
      state.delay = 200 + Math.floor(Math.random() * 600);
      continue;
    }
    let success = false;
    for (let n = 0; n < 4; n++) {
      if (
        entities.mobs.filter(
          (e) =>
            !e.dead &&
            e.type === type &&
            Math.abs(e.pos.x - x) < 4.5 &&
            Math.abs(e.pos.y - y) < 4.5 &&
            Math.abs(e.pos.z - z) < 4.5,
        ).length >= 6
      ) {
        success = true;
        break;
      }
      const pos = new THREE.Vector3(
        x + 0.5 + (Math.random() - Math.random()) * 4,
        y + Math.floor(Math.random() * 3) - 1,
        z + 0.5 + (Math.random() - Math.random()) * 4,
      );
      if (!spawnSpace(entities, pos, type, type === "silverfish", 11)) continue;
      const mob = entities.mob(type, pos);
      mob.fromSpawner = true;
      success = true;
      entities.renderer.spriteParticles(
        "textures/particle/generic_0.png",
        new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5),
        12,
        0x555555,
      );
    }
    if (success) state.delay = 200 + Math.floor(Math.random() * 600);
  }
}
export function spawnSpace(entities, pos, type, ground = true, maxLight = 0) {
  const w = entities.game.world,
    height = type === "enderman" ? 2.9 : type === "silverfish" ? 0.3 : 1.8;
  for (const dx of [-0.3, 0.3])
    for (const dz of [-0.3, 0.3])
      if (
        !w.chunks.has(
          `${Math.floor((pos.x + dx) / 16)},${Math.floor((pos.z + dz) / 16)}`,
        )
      )
        return false;
  if (
    pos.y < w.minY ||
    pos.y + height > w.maxY ||
    (ground && !isSolid(w.get(pos.x, pos.y - 1, pos.z, false)))
  )
    return false;
  const ch = w.chunks.get(
    `${Math.floor(pos.x / 16)},${Math.floor(pos.z / 16)}`,
  );
  const at = index(
    ((Math.floor(pos.x) % 16) + 16) % 16,
    Math.floor(pos.y),
    ((Math.floor(pos.z) % 16) + 16) % 16,
  );
  const night = w.hasSky && w.time > 13000 && w.time < 23000;
  const light = night
    ? (ch.light?.[at] ?? w.lightAt(pos.x, pos.y, pos.z))
    : w.lightAt(pos.x, pos.y, pos.z);
  if (
    light > maxLight ||
    collides(entities, pos, type) ||
    fluidImmersion(w, pos, 0.6, height).depth ||
    fluidImmersion(w, pos, 0.6, height, B.LAVA).depth
  )
    return false;
  return !entities.mobs.some((e) => !e.dead && e.pos.distanceTo(pos) < 0.8);
}
function collides(entities, pos, type) {
  return entities.collides({ type, age: 0 }, pos);
}
export function populateProgressionMobs(entities) {
  const { world: w, player: p } = entities.game;
  if (
    p.mode === "Spectator" ||
    w.meta.difficulty === "Peaceful" ||
    w.tickCount - (entities.lastProgressionSpawn || 0) < 40
  )
    return;
  entities.lastProgressionSpawn = w.tickCount;
  if (entities.mobs.filter((e) => e.info.hostile && !e.dead).length >= 24)
    return;
  for (let attempt = 0; attempt < 6; attempt++) {
    const a = Math.random() * Math.PI * 2,
      r = 24 + Math.random() * 40,
      x = Math.floor(p.pos.x + Math.cos(a) * r) + 0.5,
      z = Math.floor(p.pos.z + Math.sin(a) * r) + 0.5;
    if (!w.chunks.has(`${Math.floor(x / 16)},${Math.floor(z / 16)}`)) continue;
    let y =
      w.dimension === "overworld"
        ? Math.floor(w.height(x, z))
        : Math.min(
            w.dimension === "nether" ? 120 : w.maxY,
            Math.floor(p.pos.y + 32),
          );
    for (; y > w.minY + 1; y--) {
      const pos = new THREE.Vector3(x, y, z);
      if (!isSolid(w.get(x, y - 1, z, false)) || w.get(x, y, z, false))
        continue;
      const fortress = inFortress(w, pos),
        warped = w.dimension === "nether" && w.biome(x, z) === "Warped Forest";
      const type = fortress && Math.random() < 0.7 ? "blaze" : "enderman";
      const chance =
        type === "blaze" ? 0.6 : w.dimension === "end" || warped ? 0.5 : 0.025;
      if (
        Math.random() > chance ||
        !spawnSpace(
          entities,
          pos,
          type,
          true,
          w.dimension === "nether" ? (type === "blaze" ? 11 : 7) : 0,
        )
      )
        break;
      entities.mob(type, pos);
      return;
    }
  }
}
