import * as THREE from "three";
import { B } from "./blocks.js";
import {
  endSpikes,
  FOUNTAIN,
  writeFountain,
  generateEndArena,
} from "./end-arena.js";
import { dragonModel, poseDragon, crystalModel } from "./dragon-model.js";
import { rayBox, raycastWorld } from "./shapes.js";

const vector = (p) => new THREE.Vector3(p.x, p.y, p.z);
const plain = (p) => ({ x: p.x, y: p.y, z: p.z });
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const protectedBlocks = new Set([
  B.AIR,
  B.BEDROCK,
  B.OBSIDIAN,
  B.END_STONE,
  B.IRON_BARS,
  B.END_PORTAL,
  B.END_PORTAL_FRAME,
  B.DRAGON_EGG,
]);

export function newEndFight(world) {
  return {
    version: 1,
    defeated: false,
    deaths: 0,
    ticks: 0,
    nextId: 10,
    crystals: endSpikes(world).map((s) => ({
      id: s.id,
      pos: { x: s.x + 0.5, y: s.y + 1, z: s.z + 0.5 },
      alive: true,
      base: true,
    })),
    dragon: {
      health: 200,
      pos: { x: 0.5, y: 96, z: 52.5 },
      yaw: -Math.PI / 2,
      phase: "circling",
      phaseTicks: 0,
      orbit: 0,
      hurt: 0,
      deathTicks: 0,
      perchedDamage: 0,
      healing: null,
    },
    fireballs: [],
    clouds: [],
    orbs: [],
  };
}

export class EndFight {
  constructor(entities) {
    this.entities = entities;
    this.game = entities.game;
    this.models = new Map();
    this.orbModels = new Map();
    this.projectileModels = new Map();
    this.cloudModels = new Map();
    this.beam = null;
    this.dragon = null;
    this.deathRays = null;
    const world = this.game.world;
    this.state =
      world?.dimension === "end"
        ? (world.meta.endFight ||= newEndFight(world))
        : null;
    if (this.state) {
      // A dimension cached by an older build may already have terrain chunks.
      // Retrofit only those cached chunks; ordinary generation writes the arena.
      if (!this.state.arenaReady) {
        for (const chunk of [...world.chunks.values()])
          generateEndArena(world, chunk.cx, chunk.cz, (x, y, z, id) => {
            if (
              Math.floor(x / 16) === chunk.cx &&
              Math.floor(z / 16) === chunk.cz &&
              !world.edits.has(`${x},${y},${z}`)
            )
              world.set(x, y, z, id);
          });
        this.state.arenaReady = true;
      }
    }
  }
  dispose(object) {
    if (!object) return;
    (object.group || object).traverse((part) =>
      part.userData.ownedTexture?.dispose(),
    );
    this.entities.dispose({ group: object.group || object });
  }
  clear() {
    for (const model of this.models.values()) this.dispose(model);
    for (const model of this.orbModels.values()) this.dispose(model);
    for (const model of this.projectileModels.values()) this.dispose(model);
    for (const model of this.cloudModels.values()) this.dispose(model);
    this.models.clear();
    this.orbModels.clear();
    this.projectileModels.clear();
    this.cloudModels.clear();
    this.dispose(this.dragon);
    this.dispose(this.beam);
    this.dispose(this.deathRays);
    this.deathRays = null;
    this.dragon = this.beam = null;
  }
  ensure() {
    if (!this.state) return;
    const { renderer } = this.game;
    if (!this.state.defeated && !this.dragon) {
      this.dragon = dragonModel(renderer);
      this.entities.scene.add(this.dragon.group);
      this.dragon.group.position.copy(vector(this.state.dragon.pos));
    }
    for (const crystal of this.state.crystals) {
      if (!crystal.alive) continue;
      if (!this.models.has(crystal.id)) {
        const model = crystalModel(renderer, crystal.base);
        model.group.position.copy(vector(crystal.pos));
        this.models.set(crystal.id, model);
        this.entities.scene.add(model.group);
      }
    }
  }
  parts() {
    const d = this.state?.dragon;
    if (!d || this.state.defeated || d.health <= 0) return [];
    const bend = ["perched", "landing"].includes(d.phase)
      ? 0
      : Math.max(-0.6, Math.min(0.6, d.turning || 0)) * 2.5;
    return [
      { part: "head", box: [-1.1 + bend, -2.1, -10.2, 1.1 + bend, 0, -6.8] },
      { part: "neck", box: [-1, -1.5, -7, 1, 0.8, -3.6] },
      { part: "body", box: [-1.8, -1.6, -4, 1.8, 1.6, 4] },
      { part: "tail", box: [-1.2, -1.5, 4, 1.2, 1, 20] },
      { part: "wing", box: [-13, -1, -3, 13, 1.5, 5] },
    ];
  }
  trace(origin, direction, reach, blockDistance = Infinity) {
    if (!this.state) return null;
    let nearest = Math.min(reach, blockDistance),
      result = null;
    for (const c of this.state.crystals) {
      if (!c.alive) continue;
      const hit = rayBox(
        origin,
        direction,
        [-1, 0, -1, 1, 2, 1],
        c.pos.x,
        c.pos.y,
        c.pos.z,
      );
      if (hit && hit.distance <= nearest && hit.distance < blockDistance) {
        nearest = hit.distance;
        result = {
          distance: nearest,
          target: { endFight: this, type: "end_crystal", crystal: c },
        };
      }
    }
    const d = this.state.dragon;
    if (d.health > 0 && !this.state.defeated) {
      const localOrigin = vector(origin)
          .sub(vector(d.pos))
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), -d.yaw),
        localDirection = vector(direction).applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          -d.yaw,
        );
      for (const part of this.parts()) {
        const hit = rayBox(localOrigin, localDirection, part.box, 0, 0, 0);
        if (hit && hit.distance <= nearest && hit.distance < blockDistance) {
          nearest = hit.distance;
          result = {
            distance: nearest,
            target: { endFight: this, type: "ender_dragon", part: part.part },
          };
        }
      }
    }
    return result;
  }
  hit(target, damage, ranged = false) {
    if (!this.state || this.game.player.mode === "Spectator") return false;
    if (target.crystal) {
      this.destroyCrystal(target.crystal);
      return true;
    }
    const d = this.state.dragon;
    if (d.health <= 0 || this.state.defeated) return true;
    if (ranged && ["landing", "perched"].includes(d.phase)) {
      this.game.audio.play("fire.ignite", 0.3, 1, vector(d.pos));
      return true;
    }
    if (d.hurt) return true;
    const amount = target.part === "head" ? damage : damage / 4 + 1;
    d.health = Math.max(0, d.health - amount);
    d.hurt = 10;
    if (d.phase === "perched") d.perchedDamage += amount;
    this.game.audio.play("mob.enderdragon.hurt", 5, 1, vector(d.pos));
    if (d.health <= 0) {
      d.phase = "dying";
      d.deathTicks = 0;
      d.healing = null;
      this.game.player.stats.kills++;
      this.game.audio.play("mob.enderdragon.death", 5, 1, vector(d.pos));
    }
    this.game.ui.refreshHUD();
    return true;
  }
  destroyCrystal(crystal) {
    if (!crystal.alive) return;
    crystal.alive = false;
    this.dispose(this.models.get(crystal.id));
    this.models.delete(crystal.id);
    if (this.state.dragon.healing === crystal.id) {
      this.state.dragon.hurt = 0;
      this.hit({ part: "head" }, 10);
      this.state.dragon.healing = null;
    }
    this.entities.explode(
      {
        type: "end_crystal",
        pos: vector(crystal.pos).add(new THREE.Vector3(0, 1, 0)),
      },
      6,
    );
  }
  explosion(pos, radius, source) {
    if (!this.state) return;
    for (const c of this.state.crystals) {
      if (c.alive && vector(c.pos).distanceTo(pos) < radius * 2)
        this.destroyCrystal(c);
    }
    if (source !== "end_crystal" && this.state.dragon.health > 0) {
      const d = this.state.dragon,
        distance = vector(d.pos).distanceTo(pos);
      if (distance < radius * 2)
        this.hit({ part: "head" }, Math.ceil((radius * 2 - distance) * 3));
    }
  }
  placeCrystal(hit) {
    if (!this.state || !hit || ![B.OBSIDIAN, B.BEDROCK].includes(hit.id))
      return false;
    const { world, player } = this.game,
      pos = { x: hit.x + 0.5, y: hit.y + 1, z: hit.z + 0.5 };
    if (
      world.get(hit.x, hit.y + 1, hit.z) ||
      world.get(hit.x, hit.y + 2, hit.z) ||
      player.intersects(hit.x, hit.y + 1, hit.z, 2) ||
      this.state.crystals.some(
        (c) => c.alive && vector(c.pos).distanceTo(vector(pos)) < 2,
      )
    )
      return false;
    this.state.crystals.push({
      id: this.state.nextId++,
      pos,
      alive: true,
      base: false,
    });
    if (!player.creative) player.inventory.removeSelected();
    this.ensure();
    return true;
  }
  headPosition() {
    const d = this.state.dragon;
    const bend = ["perched", "landing"].includes(d.phase)
      ? 0
      : Math.max(-0.6, Math.min(0.6, d.turning || 0)) * 2.5;
    return vector(d.pos).add(
      new THREE.Vector3(bend, -1, -8).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        d.yaw,
      ),
    );
  }
  phase(name) {
    const d = this.state.dragon;
    d.phase = name;
    d.phaseTicks = 0;
    if (name === "perched") d.perchedDamage = 0;
    if (name === "approaching") d.healing = null;
  }
  move(target, speed) {
    const d = this.state.dragon,
      pos = vector(d.pos),
      delta = target.clone().sub(pos),
      length = delta.length();
    if (length < 0.001) return true;
    d.turning =
      Math.hypot(delta.x, delta.z) > 0.001
        ? turn(d.yaw, Math.atan2(-delta.x, -delta.z))
        : 0;
    d.yaw += Math.max(-0.08, Math.min(0.08, d.turning));
    pos.addScaledVector(delta, Math.min(speed, length) / length);
    d.pos = plain(pos);
    return length < speed + 0.2;
  }
  cloud(pos) {
    const w = this.game.world;
    let floor = Math.floor(pos.y);
    while (floor > 0 && w.get(pos.x, floor, pos.z) === B.AIR) floor--;
    this.state.clouds.push({
      id: this.state.nextId++,
      pos: { x: pos.x, y: floor + 1.1, z: pos.z },
      age: 0,
      radius: 3,
    });
  }
  tickAttacks() {
    const { world, player } = this.game,
      p = vector(player.pos).add(new THREE.Vector3(0, 0.9, 0));
    for (const f of [...this.state.fireballs]) {
      f.age++;
      const pos = vector(f.pos),
        vel = vector(f.vel),
        length = vel.length(),
        direction = vel.clone().normalize(),
        wall = raycastWorld(world, pos, direction, length);
      const body = rayBox(
        pos,
        direction,
        [-0.65, -0.5, -0.65, 0.65, 2.2, 0.65],
        player.pos.x,
        player.pos.y,
        player.pos.z,
      );
      if (wall || body || f.age > 200) {
        if (wall || body)
          this.cloud(
            pos.addScaledVector(
              direction,
              Math.min(
                length,
                wall?.distance ?? length,
                body?.distance ?? length,
              ),
            ),
          );
        this.state.fireballs.splice(this.state.fireballs.indexOf(f), 1);
        this.dispose(this.projectileModels.get(f.id));
        this.projectileModels.delete(f.id);
      } else f.pos = plain(pos.add(vel));
    }
    for (const c of [...this.state.clouds]) {
      c.age++;
      c.radius = Math.min(5, 3 + c.age / 200);
      if (c.age >= 600) {
        this.state.clouds.splice(this.state.clouds.indexOf(c), 1);
        this.dispose(this.cloudModels.get(c.id));
        this.cloudModels.delete(c.id);
        continue;
      }
      if (
        c.age >= 20 &&
        c.age % 20 === 0 &&
        Math.hypot(player.pos.x - c.pos.x, player.pos.z - c.pos.z) < c.radius &&
        player.pos.y < c.pos.y + 2 &&
        player.pos.y + player.height > c.pos.y
      )
        player.damage(6, "was roasted in dragon breath");
      if (c.age % 5 === 0)
        this.game.renderer.spriteParticles(
          "textures/particle/generic_0.png",
          vector(c.pos),
          3,
          0xc25ee8,
        );
    }
    const d = this.state.dragon;
    if (d.health <= 0 || d.phase === "dying" || player.creative || player.dead)
      return;
    const head = this.headPosition(),
      horizontal = Math.hypot(player.pos.x - d.pos.x, player.pos.z - d.pos.z);
    if (p.distanceTo(head) < 2.2)
      player.damage(
        world.meta.difficulty === "Hard"
          ? 15
          : world.meta.difficulty === "Easy"
            ? 6
            : 10,
        "was slain by Ender Dragon",
      );
    else if (
      !["perched", "landing"].includes(d.phase) &&
      horizontal < 12 &&
      Math.abs(p.y - d.pos.y) < 3 &&
      this.state.ticks % 10 === 0
    ) {
      player.damage(5, "was slain by Ender Dragon");
      const away = vector(player.pos).sub(vector(d.pos));
      away.y = 0;
      away.normalize();
      player.vel.x += away.x * 0.6;
      player.vel.z += away.z * 0.6;
      player.vel.y = Math.max(player.vel.y, 0.4);
    }
  }
  tick() {
    if (!this.state) return;
    const { world, player, renderer } = this.game,
      state = this.state,
      d = state.dragon;
    this.ensure();
    this.tickOrbs();
    if (Math.hypot(player.pos.x, player.pos.z) > 192) return;
    state.ticks++;
    d.prev = { ...d.pos };
    d.prevYaw = d.yaw;
    this.tickAttacks();
    if (state.defeated) return;
    if (d.hurt > 0) d.hurt--;
    if (d.health <= 0) {
      d.deathTicks++;
      d.pos.y += 0.05;
      if (d.deathTicks > 160 && d.deathTicks % 3 === 0)
        renderer.spriteParticles(
          "textures/particle/explosion_0.png",
          vector(d.pos),
          8,
          0xffdfff,
        );
      if (d.deathTicks >= 200) this.finish();
      return;
    }
    d.phaseTicks++;
    if (["circling", "strafing", "takeoff"].includes(d.phase)) {
      let closest = null,
        range = 32;
      for (const c of state.crystals)
        if (c.alive) {
          const distance = vector(c.pos).distanceTo(vector(d.pos));
          if (distance < range) {
            range = distance;
            closest = c;
          }
        }
      d.healing = closest?.id ?? null;
      if (closest && state.ticks % 10 === 0 && d.health < 200) {
        d.health = Math.min(200, d.health + 1);
        this.game.ui.refreshHUD();
      }
    } else d.healing = null;
    if (d.phase === "circling" || d.phase === "strafing") {
      d.orbit += 0.012;
      const radius = d.phase === "strafing" ? 35 : 52;
      this.move(
        new THREE.Vector3(
          0.5 + Math.sin(d.orbit) * radius,
          92 + Math.sin(d.orbit * 2) * 8,
          0.5 + Math.cos(d.orbit) * radius,
        ),
        0.7,
      );
      if (d.phase === "circling" && d.phaseTicks >= 240) this.phase("strafing");
      else if (d.phase === "strafing") {
        if (d.phaseTicks === 60 && !player.dead) {
          const pos = this.headPosition(),
            aim = vector(player.pos).add(new THREE.Vector3(0, player.eye, 0));
          state.fireballs.push({
            id: state.nextId++,
            pos: plain(pos),
            vel: plain(aim.sub(pos).normalize().multiplyScalar(0.9)),
            age: 0,
          });
          this.game.audio.play("mob.enderdragon.shoot", 5, 1, pos);
        }
        if (d.phaseTicks >= 100) this.phase("approaching");
      }
    } else if (d.phase === "approaching") {
      if (this.move(new THREE.Vector3(0.5, 74, 0.5), 0.65))
        this.phase("landing");
    } else if (d.phase === "landing") {
      if (this.move(new THREE.Vector3(0.5, 69, 0.5), 0.12))
        this.phase("perched");
    } else if (d.phase === "perched") {
      if (d.phaseTicks < 40)
        d.yaw += Math.max(
          -0.05,
          Math.min(
            0.05,
            turn(
              d.yaw,
              Math.atan2(-(player.pos.x - d.pos.x), -(player.pos.z - d.pos.z)),
            ),
          ),
        );
      if (d.phaseTicks === 40)
        this.game.audio.play("mob.enderdragon.growl", 5, 1, vector(d.pos));
      if (d.phaseTicks === 80) {
        this.cloud(this.headPosition());
        this.game.audio.play(
          "mob.enderdragon.breath",
          5,
          1,
          this.headPosition(),
        );
      }
      if (d.phaseTicks >= 220 || d.perchedDamage >= 50) this.phase("takeoff");
    } else if (d.phase === "takeoff") {
      const target = new THREE.Vector3(
        0.5 - Math.sin(d.yaw) * 40,
        96,
        0.5 - Math.cos(d.yaw) * 40,
      );
      if (this.move(target, 0.8) || d.phaseTicks > 100) this.phase("circling");
    }
    if (state.ticks % 120 === 0)
      this.game.audio.play("mob.enderdragon.flap", 5, 1, vector(d.pos));
    // The dragon can destroy player-built cover but not the native arena.
    if (state.ticks % 5 === 0 && !["perched", "landing"].includes(d.phase)) {
      for (let x = -2; x <= 2; x++)
        for (let z = -3; z <= 3; z++)
          for (let y = -1; y <= 1; y++) {
            const p = {
                x: Math.floor(d.pos.x) + x,
                y: Math.floor(d.pos.y) + y,
                z: Math.floor(d.pos.z) + z,
              },
              id = world.get(p.x, p.y, p.z, false);
            if (!protectedBlocks.has(id) && id !== undefined)
              world.set(p.x, p.y, p.z, B.AIR);
          }
    }
  }
  finish() {
    if (this.state.defeated) return;
    const { world } = this.game,
      state = this.state,
      pos = vector(state.dragon.pos);
    state.defeated = true;
    state.deaths++;
    writeFountain(
      (x, y, z, id) => world.set(x, y, z, id),
      true,
      state.deaths === 1,
      (x, y, z, value) => world.setState(x, y, z, value),
    );
    // Rewards remain physical, saved pickups. Loading cannot award them twice.
    let remaining = state.deaths === 1 ? 12000 : 500;
    while (remaining > 0) {
      const value = Math.min(remaining, 617),
        id = state.nextId++,
        angle = id * 2.399963;
      state.orbs.push({
        id,
        value,
        age: 0,
        pos: {
          x: pos.x + Math.cos(angle) * 3,
          y: pos.y,
          z: pos.z + Math.sin(angle) * 3,
        },
        vel: { x: Math.cos(angle) * 0.1, y: 0.2, z: Math.sin(angle) * 0.1 },
      });
      remaining -= value;
    }
    this.dispose(this.dragon);
    this.dragon = null;
    this.dispose(this.deathRays);
    this.deathRays = null;
    this.dispose(this.beam);
    this.beam = null;
    this.game.ui.refreshHUD();
  }
  tickOrbs() {
    const { player, world } = this.game;
    for (const o of [...this.state.orbs]) {
      o.age++;
      const p = vector(o.pos),
        v = vector(o.vel),
        eye = vector(player.pos).add(new THREE.Vector3(0, 0.9, 0)),
        delta = eye.sub(p),
        dist = delta.length();
      if (
        dist < 7.25 &&
        dist > 0.01 &&
        !player.dead &&
        player.mode !== "Spectator"
      )
        v.addScaledVector(delta, (0.08 * (1 - dist / 7.25) ** 2) / dist);
      v.y -= 0.03;
      p.add(v);
      if (world.get(p.x, p.y - 0.1, p.z) && v.y < 0) {
        p.y = Math.floor(p.y - 0.1) + 1.1;
        v.y *= -0.5;
        v.x *= 0.6;
        v.z *= 0.6;
      }
      v.multiplyScalar(0.98);
      o.pos = plain(p);
      o.vel = plain(v);
      if (dist < 1 && !player.dead && player.mode !== "Spectator") {
        player.xp += o.value;
        this.game.audio.play("xp.pickup", 0.3, 0.9 + Math.random() * 0.2);
        this.game.ui.refreshHUD();
      } else if (o.age < 6000 && p.y > -64) continue;
      this.state.orbs.splice(this.state.orbs.indexOf(o), 1);
      this.dispose(this.orbModels.get(o.id));
      this.orbModels.delete(o.id);
    }
  }
  sprite(path, size) {
    const material = new THREE.SpriteMaterial({
      map: this.game.renderer.texture(path),
      transparent: true,
      depthWrite: false,
    });
    const group = new THREE.Sprite(material);
    group.scale.setScalar(size);
    this.entities.scene.add(group);
    return group;
  }
  render(alpha) {
    if (!this.state) return;
    this.ensure();
    const d = this.state.dragon,
      ticks = this.state.ticks + alpha,
      nearby = Math.hypot(this.game.player.pos.x, this.game.player.pos.z) < 192;
    if (this.dragon) {
      const group = this.dragon.group;
      group.visible = nearby;
      group.position.lerpVectors(vector(d.prev || d.pos), vector(d.pos), alpha);
      group.rotation.y =
        (d.prevYaw ?? d.yaw) + turn(d.prevYaw ?? d.yaw, d.yaw) * alpha;
      poseDragon(
        this.dragon,
        ticks,
        ["perched", "landing"].includes(d.phase),
        ["perched", "landing"].includes(d.phase)
          ? 0
          : Math.max(-0.6, Math.min(0.6, d.turning || 0)),
        d.hurt > 0,
      );
    }
    if (d.health <= 0 && !this.state.defeated) {
      if (!this.deathRays) {
        this.deathRays = new THREE.Group();
        for (let i = 0; i < 32; i++) {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute(
            "position",
            new THREE.Float32BufferAttribute(
              [
                0, 0, 0, -1.2, 12, 0, 1.2, 12, 0, 0, 0, 0, 1.2, 12, 0, 0, 12,
                1.2, 0, 0, 0, 0, 12, 1.2, -1.2, 12, 0,
              ],
              3,
            ),
          );
          geometry.setAttribute(
            "color",
            new THREE.Float32BufferAttribute(
              Array.from({ length: 9 }, (_, v) =>
                v % 3 === 0 ? [1, 1, 1] : [1, 0.25, 0.85],
              ).flat(),
              3,
            ),
          );
          geometry.computeVertexNormals();
          const ray = new THREE.Mesh(
            geometry,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              opacity: 0,
              side: THREE.DoubleSide,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          );
          ray.rotation.set(i * 1.79, i * 2.43, i * 0.63);
          this.deathRays.add(ray);
        }
        this.entities.scene.add(this.deathRays);
      }
      this.deathRays.position.copy(vector(d.pos));
      this.deathRays.rotation.y = ticks * 0.004;
      const growth = Math.max(0, d.deathTicks - 60) / 140;
      this.deathRays.scale.setScalar(0.5 + growth * 2);
      this.deathRays.children.forEach(
        (ray) => (ray.material.opacity = growth * 0.65),
      );
    }
    for (const c of this.state.crystals) {
      const model = this.models.get(c.id);
      if (!model) continue;
      model.cubes.forEach((cube, i) => {
        cube.position.y = 1 + Math.sin(ticks * 0.15) * 0.2;
        cube.rotation.set(
          Math.PI / 4,
          ticks * 0.05 + (i * Math.PI) / 4,
          Math.PI / 4,
        );
      });
    }
    const crystal = this.state.crystals.find(
      (c) => c.alive && c.id === d.healing,
    );
    if (crystal && this.dragon) {
      if (!this.beam) {
        this.beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.4, 1, 8, 1, true),
          new THREE.MeshBasicMaterial({
            map: this.game.renderer.texture(
              "textures/entity/end_crystal/end_crystal_beam.png",
            ),
            transparent: true,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        this.entities.scene.add(this.beam);
      }
      const from = vector(crystal.pos).add(new THREE.Vector3(0, 1, 0)),
        to = this.dragon.group.position,
        delta = to.clone().sub(from);
      this.beam.position.copy(from).addScaledVector(delta, 0.5);
      this.beam.scale.y = delta.length();
      this.beam.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        delta.normalize(),
      );
      this.beam.visible = nearby;
    } else if (this.beam) this.beam.visible = false;
    for (const o of this.state.orbs) {
      if (!this.orbModels.has(o.id)) {
        const sprite = this.sprite("textures/entity/experience_orb.png", 0.5);
        // Select the original cell by orb value without editing the sheet.
        const texture = sprite.material.map.clone();
        const thresholds = [1, 3, 7, 17, 37, 73, 149, 307, 617, 1237, 2477];
        let cell = 0;
        for (let i = 0; i < thresholds.length; i++)
          if (o.value >= thresholds[i]) cell = i;
        texture.repeat.set(1 / 4, 1 / 4);
        texture.offset.set((cell % 4) / 4, 1 - (Math.floor(cell / 4) + 1) / 4);
        sprite.material.map = texture;
        sprite.userData.ownedTexture = texture;
        sprite.userData.textureVersion = -1;
        sprite.userData.textureSource = this.game.renderer.texture(
          "textures/entity/experience_orb.png",
        );
        this.orbModels.set(o.id, sprite);
      }
      const sprite = this.orbModels.get(o.id);
      if (
        sprite.userData.textureSource.version !== sprite.userData.textureVersion
      ) {
        sprite.material.map.needsUpdate = true;
        sprite.userData.textureVersion = sprite.userData.textureSource.version;
      }
      sprite.position.copy(vector(o.pos));
      sprite.material.color.setHSL(0.25 + Math.sin(ticks * 0.1) * 0.1, 1, 0.65);
    }
    for (const f of this.state.fireballs) {
      if (!this.projectileModels.has(f.id))
        this.projectileModels.set(
          f.id,
          this.sprite("textures/entity/enderdragon/dragon_fireball.png", 1),
        );
      this.projectileModels.get(f.id).position.copy(vector(f.pos));
    }
    for (const c of this.state.clouds) {
      if (!this.cloudModels.has(c.id)) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(new Float32Array(100 * 3), 3),
        );
        const group = new THREE.Points(
          geometry,
          new THREE.PointsMaterial({
            map: this.game.renderer.texture("textures/particle/generic_0.png"),
            size: 0.3,
            color: 0xc355ed,
            opacity: 0.8,
            transparent: true,
            alphaTest: 0.05,
            depthWrite: false,
          }),
        );
        group.frustumCulled = false;
        this.entities.scene.add(group);
        this.cloudModels.set(c.id, group);
      }
      const cloud = this.cloudModels.get(c.id);
      cloud.position.copy(vector(c.pos));
      const positions = cloud.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        const angle = i * 2.399963 + ticks * 0.01,
          radius = Math.sqrt((i + 0.5) / positions.count) * c.radius;
        positions.setXYZ(
          i,
          Math.cos(angle) * radius,
          0.15 + ((ticks * 0.025 + i * 0.618) % 1) * 0.9,
          Math.sin(angle) * radius,
        );
      }
      positions.needsUpdate = true;
      cloud.material.opacity = Math.min(0.8, (600 - c.age) / 100);
      cloud.material.map = this.game.renderer.texture(
        `textures/particle/generic_${Math.floor(ticks / 4) % 8}.png`,
      );
    }
  }
}
