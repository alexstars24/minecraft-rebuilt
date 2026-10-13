import * as THREE from "three";
import { B } from "./blocks.js";
import { raycastWorld, rayBox } from "./shapes.js";
import { igniteFire } from "./fire.js";
import { EndProjectiles } from "./end-projectiles.js";

export function bowPower(ticks) {
  const t = Math.max(0, ticks) / 20;
  return Math.min(1, (t * t + 2 * t) / 3);
}
export class Projectiles {
  constructor(game) {
    this.game = game;
    this.arrows = [];
    this.fireballs = [];
    this.end = new EndProjectiles(game);
  }
  clear() {
    this.end.clear();
    for (const arrow of [...this.arrows]) this.remove(arrow);
    for (const a of [...this.fireballs]) this.removeFireball(a);
  }
  removeFireball(a) {
    a.group.removeFromParent();
    a.group.traverse((m) => {
      m.geometry?.dispose();
      m.material?.dispose();
    });
    const at = this.fireballs.indexOf(a);
    if (at >= 0) this.fireballs.splice(at, 1);
  }
  smallFireball(
    pos,
    direction,
    { age = 0, velocity = new THREE.Vector3() } = {},
  ) {
    const material = new THREE.SpriteMaterial({
      map: this.game.renderer.texture("textures/item/fire_charge.png"),
      transparent: true,
      alphaTest: 0.1,
    });
    const group = new THREE.Sprite(material);
    group.scale.set(0.3125, 0.3125, 0.3125);
    group.position.copy(pos);
    this.game.renderer.scene.add(group);
    const a = {
      group,
      pos: pos.clone(),
      prev: pos.clone(),
      direction: direction.clone().normalize(),
      velocity: velocity.clone(),
      age,
    };
    this.fireballs.push(a);
    return a;
  }
  tickFireballs() {
    const { world: w, player: p, entities } = this.game;
    for (const a of [...this.fireballs]) {
      a.prev.copy(a.pos);
      if (++a.age >= 600) {
        this.removeFireball(a);
        continue;
      }
      a.velocity.addScaledVector(a.direction, 0.1).multiplyScalar(0.95);
      const length = a.velocity.length(),
        dir = a.velocity.clone().normalize(),
        wall = raycastWorld(w, a.pos, dir, length, false, true);
      const playerHit =
        p.dead || p.mode === "Spectator"
          ? null
          : rayBox(
              a.pos,
              dir,
              [
                -p.width / 2,
                0,
                -p.width / 2,
                p.width / 2,
                p.height,
                p.width / 2,
              ],
              p.pos.x,
              p.pos.y,
              p.pos.z,
            );
      let target =
        playerHit &&
        playerHit.distance <= length &&
        playerHit.distance < (wall?.distance ?? Infinity)
          ? p
          : null;
      let nearest = target ? playerHit.distance : (wall?.distance ?? length);
      for (const e of entities.mobs) {
        if (e.dead || e.type === "blaze" || e.type === "enderman") continue;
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
      if (target) {
        if (target === p) {
          p.damage(5, "was fireballed");
          if (!p.creative) p.fireTicks = Math.max(p.fireTicks || 0, 100);
          this.game.ui.refreshHUD();
        } else entities.environmentHit(target, 5);
        this.removeFireball(a);
        continue;
      }
      if (wall) {
        igniteFire(
          w,
          wall.x + wall.normal.x,
          wall.y + wall.normal.y,
          wall.z + wall.normal.z,
        );
        this.removeFireball(a);
        continue;
      }
      a.pos.add(a.velocity);
      if (w.get(a.pos.x, a.pos.y, a.pos.z, false) === B.WATER) {
        this.removeFireball(a);
        continue;
      }
      if (w.tickCount % 2 === 0)
        this.game.renderer.spriteParticles(
          "textures/particle/generic_0.png",
          a.pos,
          1,
          0x666666,
        );
    }
  }
  remove(a) {
    a.group.removeFromParent();
    a.group.children.forEach((m) => {
      m.geometry.dispose();
      m.material.dispose();
    });
    const at = this.arrows.indexOf(a);
    if (at >= 0) this.arrows.splice(at, 1);
  }
  arrow(
    pos,
    velocity,
    {
      critical = false,
      pickup = true,
      age = 0,
      block = null,
      shooter = null,
    } = {},
  ) {
    const group = new THREE.Group(),
      texture = this.game.renderer.texture(
        "textures/entity/projectiles/arrow.png",
      );
    for (const rotation of [0, Math.PI / 2]) {
      const g = new THREE.PlaneGeometry(0.9, 0.05625),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) * 0.5, 1 - ((1 - uv.getY(i)) * 5) / 32);
      const m = new THREE.Mesh(
        g,
        new THREE.MeshBasicMaterial({
          map: texture,
          alphaTest: 0.3,
          side: THREE.DoubleSide,
        }),
      );
      m.rotation.x = rotation;
      group.add(m);
    }
    const a = {
      group,
      pos: pos.clone(),
      prev: pos.clone(),
      velocity: velocity.clone(),
      critical,
      shooter,
      pickup,
      age,
      block,
    };
    group.position.copy(pos);
    this.orient(a);
    this.game.renderer.scene.add(group);
    this.arrows.push(a);
    return a;
  }
  orient(a) {
    if (a.velocity.lengthSq())
      a.group.quaternion.setFromUnitVectors(
        new THREE.Vector3(1, 0, 0),
        a.velocity.clone().normalize(),
      );
  }
  fire(player, ticks) {
    const power = bowPower(ticks);
    if (power < 0.1) return false;
    const inventory = player.inventory,
      ammo =
        inventory.offhand?.id === "arrow"
          ? inventory.offhand
          : inventory.slots.find((s) => s?.id === "arrow");
    if (!ammo && !player.creative) return false;
    if (!player.creative) {
      ammo.count--;
      if (!ammo.count) {
        if (ammo === inventory.offhand) inventory.offhand = null;
        else inventory.slots[inventory.slots.indexOf(ammo)] = null;
      }
      inventory.damageHeld();
    }
    const velocity = new THREE.Vector3(0, 0, -1).applyEuler(
      new THREE.Euler(player.pitch, player.yaw, 0, "YXZ"),
    );
    // Small independent launch spread, then inherited player motion.
    const gaussian = () =>
      Math.sqrt(-2 * Math.log(Math.max(1e-8, Math.random()))) *
      Math.cos(2 * Math.PI * Math.random());
    velocity
      .add(
        new THREE.Vector3(gaussian(), gaussian(), gaussian()).multiplyScalar(
          0.0075,
        ),
      )
      .normalize()
      .multiplyScalar(power * 3);
    velocity.add(
      new THREE.Vector3(
        player.vel.x,
        player.onGround ? 0 : player.vel.y,
        player.vel.z,
      ),
    );
    this.arrow(
      new THREE.Vector3(
        player.pos.x,
        player.pos.y + player.eye - 0.1,
        player.pos.z,
      ),
      velocity,
      { critical: power === 1, pickup: !player.creative },
    );
    this.game.audio.play(
      "bow.shoot",
      1,
      1 / (Math.random() * 0.4 + 1.2) + power * 0.5,
    );
    return true;
  }
  tick() {
    this.end.tick();
    this.tickFireballs();
    const { world, player, entities } = this.game;
    for (const a of [...this.arrows]) {
      a.prev.copy(a.pos);
      a.age++;
      if (a.age >= 1200) {
        this.remove(a);
        continue;
      }
      if (a.block) {
        if (world.get(...a.block.position) !== a.block.id) {
          a.block = null;
          a.velocity.multiplyScalar(0.2);
        } else {
          if (
            a.pickup &&
            a.age > 5 &&
            a.pos.distanceTo(
              new THREE.Vector3(player.pos.x, player.pos.y + 0.8, player.pos.z),
            ) < 1.5 &&
            !player.inventory.add("arrow")
          ) {
            this.remove(a);
            this.game.audio.play("pop", 0.25, 1.5);
            this.game.ui.refreshHUD();
          }
          continue;
        }
      }
      const length = a.velocity.length(),
        direction = a.velocity.clone().normalize(),
        wall = raycastWorld(world, a.pos, direction, length);
      let nearest = wall?.distance ?? length,
        target = null;
      for (const mob of entities.mobs) {
        if (mob.dead || mob === a.shooter) continue;
        const [w, h] = entities.dimensions(mob),
          p = mob.pos || mob.group.position,
          hit = rayBox(
            a.pos,
            direction,
            [-w / 2, 0, -w / 2, w / 2, h, w / 2],
            p.x,
            p.y,
            p.z,
          );
        if (hit && hit.distance <= nearest) {
          nearest = hit.distance;
          target = mob;
        }
      }
      const endHit = entities.endFight?.trace(
        a.pos,
        direction,
        nearest,
        wall?.distance ?? Infinity,
      );
      if (endHit) {
        target = endHit.target;
        nearest = endHit.distance;
      }
      // Arrows from mobs can hit the player (0.6 x 1.8 box).
      let hitsPlayer = false;
      if (a.shooter && !player.dead && player.mode !== "Spectator") {
        const hit = rayBox(
          a.pos,
          direction,
          [-0.3, 0, -0.3, 0.3, player.height, 0.3],
          player.pos.x,
          player.pos.y,
          player.pos.z,
        );
        if (hit && hit.distance <= nearest) hitsPlayer = true;
      }
      if (hitsPlayer) {
        player.damage(Math.ceil(length * 2), "was shot by Skeleton");
        this.remove(a);
        this.game.audio.play("bow.hit", 1);
        this.game.ui.refreshHUD();
        continue;
      }
      if (target) {
        const base = Math.ceil(length * 2),
          damage =
            base +
            (a.critical ? Math.floor(Math.random() * (base / 2 + 2)) : 0);
        if (entities.rangedHit(target, damage, direction) !== false) {
          this.remove(a);
          this.game.audio.play("bow.hit", 1);
          continue;
        }
      }
      if (wall) {
        a.pos.addScaledVector(direction, Math.max(0, wall.distance - 0.04));
        a.block = { position: [wall.x, wall.y, wall.z], id: wall.id };
        this.game.audio.play("bow.hit", 1);
        continue;
      }
      a.pos.add(a.velocity);
      a.velocity.multiplyScalar(
        world.get(a.pos.x, a.pos.y, a.pos.z) === B.WATER ? 0.6 : 0.99,
      );
      a.velocity.y -= 0.05;
      this.orient(a);
    }
  }
  render(alpha) {
    this.end.render(alpha);
    for (const a of this.arrows)
      a.group.position.copy(a.prev).lerp(a.pos, alpha);
    for (const a of this.fireballs)
      a.group.position.copy(a.prev).lerp(a.pos, alpha);
  }
  serialize() {
    const arrows = this.arrows.map((a) => ({
      pos: a.pos.toArray(),
      velocity: a.velocity.toArray(),
      critical: a.critical,
      pickup: a.pickup,
      age: a.age,
      block: a.block,
    }));
    return this.fireballs.length ||
      this.end.eyes.length ||
      this.end.pearls.length
      ? {
          arrows,
          ...this.end.serialize(),
          fireballs: this.fireballs.map((a) => ({
            pos: a.pos.toArray(),
            direction: a.direction.toArray(),
            velocity: a.velocity.toArray(),
            age: a.age,
          })),
        }
      : arrows;
  }
  restore(data = []) {
    this.clear();
    this.end.restore(data);
    for (const a of Array.isArray(data) ? data : data.arrows || [])
      this.arrow(
        new THREE.Vector3(...a.pos),
        new THREE.Vector3(...a.velocity),
        a,
      );
    for (const a of data.fireballs || [])
      this.smallFireball(
        new THREE.Vector3(...a.pos),
        new THREE.Vector3(...a.direction),
        { age: a.age, velocity: new THREE.Vector3(...a.velocity) },
      );
  }
  throwEye(player) {
    return this.end.throwEye(player);
  }
  throwPearl(player) {
    return this.end.throwPearl(player);
  }
}
