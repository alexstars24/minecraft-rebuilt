import * as THREE from "three";
import { B } from "./blocks.js";
import { nearestStronghold } from "./strongholds.js";
import { raycastWorld, rayBox } from "./shapes.js";

export class EndProjectiles {
  constructor(game) {
    this.game = game;
    this.eyes = [];
    this.pearls = [];
  }
  sprite(id, pos) {
    const material = new THREE.SpriteMaterial({
      map: this.game.renderer.texture(`textures/item/${id}.png`),
      transparent: true,
      alphaTest: 0.1,
    });
    const group = new THREE.Sprite(material);
    group.scale.setScalar(0.25);
    group.position.copy(pos);
    this.game.renderer.scene.add(group);
    return group;
  }
  remove(a, list) {
    a.group.removeFromParent();
    a.group.material.dispose();
    const at = list.indexOf(a);
    if (at >= 0) list.splice(at, 1);
  }
  clear() {
    for (const a of [...this.eyes]) this.remove(a, this.eyes);
    for (const a of [...this.pearls]) this.remove(a, this.pearls);
  }
  eye(pos, target, { age = 0, origin = pos, shatter = false } = {}) {
    const a = {
      group: this.sprite("ender_eye", pos),
      pos: pos.clone(),
      prev: pos.clone(),
      origin: origin.clone(),
      target: target.clone(),
      age,
      shatter,
    };
    this.eyes.push(a);
    return a;
  }
  pearl(pos, velocity, { age = 0 } = {}) {
    const a = {
      group: this.sprite("ender_pearl", pos),
      pos: pos.clone(),
      prev: pos.clone(),
      velocity: velocity.clone(),
      age,
    };
    this.pearls.push(a);
    return a;
  }
  throwEye(p) {
    const w = this.game.world;
    if (p.inventory.held?.id !== "ender_eye" || w.dimension !== "overworld")
      return false;
    const s = nearestStronghold(w, p.pos);
    if (!s) return false;
    const pos = new THREE.Vector3(p.pos.x, p.pos.y + p.eye - 0.1, p.pos.z);
    const target = new THREE.Vector3(s.x + 0.5, s.y + 1, s.z + 0.5),
      distance = Math.hypot(target.x - pos.x, target.z - pos.z);
    if (distance > 12) {
      target.x = pos.x + ((target.x - pos.x) * 12) / distance;
      target.z = pos.z + ((target.z - pos.z) * 12) / distance;
      target.y = pos.y + 8;
    }
    this.eye(pos, target, { shatter: Math.random() < 0.2 });
    if (!p.creative) p.inventory.removeSelected();
    this.game.audio.play(
      "ender_eye.launch",
      0.5,
      0.4 / (Math.random() * 0.4 + 0.8),
      pos,
    );
    return true;
  }
  throwPearl(p) {
    if (p.inventory.held?.id !== "ender_pearl" || p.enderPearlCooldown > 0)
      return false;
    const pos = new THREE.Vector3(p.pos.x, p.pos.y + p.eye - 0.1, p.pos.z),
      dir = new THREE.Vector3(0, 0, -1).applyEuler(
        new THREE.Euler(p.pitch, p.yaw, 0, "YXZ"),
      );
    const velocity = dir
      .multiplyScalar(1.5)
      .add(new THREE.Vector3(p.vel.x, p.onGround ? 0 : p.vel.y, p.vel.z));
    this.pearl(pos, velocity);
    if (!p.creative) p.inventory.removeSelected();
    p.enderPearlCooldown = 20;
    this.game.audio.play(
      "ender_pearl.throw",
      0.5,
      0.4 / (Math.random() * 0.4 + 0.8),
      pos,
    );
    return true;
  }
  teleport(a, wall) {
    const p = this.game.player;
    this.game.renderer.spriteParticles(
      "textures/particle/generic_0.png",
      a.pos,
      32,
      0x9944cc,
    );
    if (!p.dead && p.mode !== "Spectator") {
      const at = a.pos.clone();
      if (wall)
        at.addScaledVector(
          new THREE.Vector3(wall.normal.x, wall.normal.y, wall.normal.z),
          wall.normal.y ? 0.001 : p.width / 2 + 0.001,
        );
      p.pos = { x: at.x, y: at.y, z: at.z };
      p.prev = { ...p.pos };
      p.renderPos = p.pos;
      p.vel = { x: 0, y: 0, z: 0 };
      p.onGround = false;
      p.fallStart = p.lastGroundY = at.y;
      p.exhaustion += 0.1;
      p.damage(5, "hit the ground too hard");
      this.game.audio.play("mob.enderman.portal", 1, 1, at);
      this.game.ui.refreshHUD();
    }
    this.remove(a, this.pearls);
  }
  tick() {
    const { world: w, player: p, entities } = this.game;
    p.enderPearlCooldown = Math.max(0, (p.enderPearlCooldown || 0) - 1);
    for (const a of [...this.eyes]) {
      a.prev.copy(a.pos);
      a.age++;
      // Smooth ascent, then the characteristic suspended eye before drop or
      // shatter. A nearby eye descends toward the entrance rather than the room.
      const t = Math.min(1, a.age / 40),
        ease = t * (2 - t);
      a.pos.copy(a.origin).lerp(a.target, ease);
      if (a.age > 40) a.pos.y += Math.sin((a.age - 40) * 0.08) * 0.1;
      this.game.renderer.spriteParticles(
        "textures/particle/generic_0.png",
        a.pos,
        1,
        0xaa44cc,
      );
      if (a.age >= 80) {
        if (a.shatter) {
          this.game.audio.play("ender_eye.death", 1, 1, a.pos);
          this.game.renderer.spriteParticles(
            "textures/particle/generic_0.png",
            a.pos,
            8,
            0x668877,
          );
        } else
          entities.drop(
            "ender_eye",
            1,
            a.pos.clone(),
            new THREE.Vector3(0, 0.05, 0),
            10,
          );
        this.remove(a, this.eyes);
      }
    }
    for (const a of [...this.pearls]) {
      a.prev.copy(a.pos);
      a.age++;
      if (a.age > 1200 || a.pos.y < w.minY - 64) {
        this.remove(a, this.pearls);
        continue;
      }
      const length = a.velocity.length(),
        dir = a.velocity.clone().normalize();
      const wall = raycastWorld(w, a.pos, dir, length, false, true);
      let nearest = wall?.distance ?? length,
        target = null;
      for (const e of entities.mobs) {
        if (e.dead) continue;
        const [width, height] = entities.dimensions(e),
          hit = rayBox(
            a.pos,
            dir,
            [-width / 2, 0, -width / 2, width / 2, height, width / 2],
            e.pos.x,
            e.pos.y,
            e.pos.z,
          );
        if (hit && hit.distance < nearest) {
          nearest = hit.distance;
          target = e;
        }
      }
      if (target && target.type === "enderman") {
        entities.rangedHit(target, 0, a.velocity);
        target = null;
        // An enderman dodges a thrown pearl; the pearl continues its trajectory.
      }
      if (target || wall) {
        a.pos.addScaledVector(dir, target ? nearest : wall.distance);
        this.teleport(a, target ? null : wall);
        continue;
      }
      a.pos.add(a.velocity);
      a.velocity.multiplyScalar(
        w.get(a.pos.x, a.pos.y, a.pos.z) === B.WATER ? 0.8 : 0.99,
      );
      a.velocity.y -= 0.03;
    }
  }
  render(alpha) {
    for (const a of [...this.eyes, ...this.pearls])
      a.group.position.copy(a.prev).lerp(a.pos, alpha);
  }
  serialize() {
    return {
      eyes: this.eyes.map((a) => ({
        pos: a.pos.toArray(),
        origin: a.origin.toArray(),
        target: a.target.toArray(),
        age: a.age,
        shatter: a.shatter,
      })),
      pearls: this.pearls.map((a) => ({
        pos: a.pos.toArray(),
        velocity: a.velocity.toArray(),
        age: a.age,
      })),
    };
  }
  restore(data = {}) {
    this.clear();
    for (const a of data.eyes || [])
      this.eye(new THREE.Vector3(...a.pos), new THREE.Vector3(...a.target), {
        ...a,
        origin: new THREE.Vector3(...a.origin),
      });
    for (const a of data.pearls || [])
      this.pearl(
        new THREE.Vector3(...a.pos),
        new THREE.Vector3(...a.velocity),
        a,
      );
  }
}
