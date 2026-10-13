import * as THREE from "three";
import { gameRuleValue } from "./game-rules.js";
import { skyState } from "./sky.js";
import { bodyCollides, clipBodyMotion, suffocating } from "./body-collision.js";
import { skinBox } from "./render.js";
import { EndFight } from "./end-fight.js";
import { B, blocks, items, isSolid } from "./blocks.js";
import { hash } from "./math.js";
import { boxesFor, raycastWorld, rayBox } from "./shapes.js";
import { fluidImmersion } from "./fluid-surface.js";
import {
  tickProgressionMob,
  teleportEnderman,
  tickBlazeSpawners,
  populateProgressionMobs,
  spawnSpace,
} from "./progression-mobs.js";
import {
  attachEntityLighting,
  updateEntityLighting,
  EntityShadow,
  advanceMobPose,
  renderMobPose,
} from "./entity-visuals.js";
export const breedingFood = {
  cow: ["wheat"],
  sheep: ["wheat"],
  pig: ["carrot", "potato", "beetroot"],
  chicken: ["wheat_seeds", "beetroot_seeds"],
};
const mobInfo = {
  silverfish: {
    skin: "silverfish",
    health: 8,
    drop: null,
    xp: 5,
    hostile: true,
  },
  pig: { skin: "pig/temperate_pig", health: 10, drop: "porkchop", xp: 2 },
  cow: { skin: "cow/temperate_cow", health: 10, drop: "beef", xp: 2 },
  sheep: { skin: "sheep/sheep", health: 8, drop: "mutton", xp: 2 },
  chicken: {
    skin: "chicken/temperate_chicken",
    health: 4,
    drop: "chicken",
    xp: 1,
  },
  zombie: {
    skin: "zombie/zombie",
    health: 20,
    drop: "rotten_flesh",
    xp: 5,
    hostile: true,
  },
  skeleton: {
    skin: "skeleton/skeleton",
    health: 20,
    drop: "bone",
    xp: 5,
    hostile: true,
  },
  spider: {
    skin: "spider/spider",
    health: 16,
    drop: "string",
    xp: 5,
    hostile: true,
  },
  creeper: {
    skin: "creeper/creeper",
    health: 20,
    drop: "gunpowder",
    xp: 5,
    hostile: true,
  },
  blaze: {
    skin: "blaze",
    health: 20,
    drop: "blaze_rod",
    xp: 10,
    hostile: true,
  },
  enderman: {
    skin: "enderman/enderman",
    health: 40,
    drop: "ender_pearl",
    xp: 5,
    hostile: true,
  },
};
export function collidesEntity(world, pos, width, height) {
  return bodyCollides(world, pos, width, height);
}
export class Entities {
  constructor(game) {
    this.game = game;
    this.renderer = game.renderer;
    this.scene = this.renderer.scene;
    this.mobs = [];
    this.drops = [];
    this.primed = [];
    this.spawned = new Set();
    this.sleepingMobs = new Map();
    this.sleepingDrops = new Map();
    this.sleepingPrimed = new Map();
    this.lastNight = 0;
    this.spawnerModels = new Map();
    this.endFight = new EndFight(this);
  }
  clear() {
    this.endFight?.clear();
    for (const e of [...this.mobs, ...this.drops, ...this.primed])
      this.dispose(e);
    this.mobs = [];
    this.drops = [];
    this.primed = [];
    this.spawned.clear();
    this.sleepingMobs.clear();
    this.sleepingDrops.clear();
    this.sleepingPrimed.clear();
    for (const model of this.spawnerModels.values()) this.dispose(model);
    this.spawnerModels.clear();
  }
  dispose(e) {
    e.shadow?.dispose();
    e.group.removeFromParent();
    const geometries = new Set(),
      materials = new Set();
    e.group.traverse((part) => {
      part.userData.disposed = true;
      if (part.geometry && !part.isSprite) geometries.add(part.geometry);
      if (part.material)
        [part.material].flat().forEach((m) => materials.add(m));
      this.renderer.animatedItemMeshes?.delete(part);
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  }
  mob(type, pos, age = 0) {
    const info = mobInfo[type],
      tex = this.renderer.texture("textures/entity/" + info.skin + ".png"),
      group = new THREE.Group(),
      legs = [];
    const add = (dims, uv, pixels, p, rot) => {
      const m = skinBox(
        ...dims,
        tex,
        ...uv,
        pixels,
        64,
        ["zombie", "cow", "pig"].includes(type) ? 64 : 32,
      );
      // Mob movement and snouts face local -Z. The shared skin cuboid uses
      // +Z for the front, so rotate its geometry before posing the part.
      m.geometry.rotateY(Math.PI);
      m.position.set(...p);
      if (rot) m.rotation.set(...rot);
      group.add(m);
      return m;
    };
    const addLeg = (dims, uv, pixels, p) => {
      const mesh = add(dims, uv, pixels, p),
        pivot = new THREE.Group();
      pivot.position.set(p[0], p[1] + dims[1] / 2, p[2]);
      mesh.position.set(0, -dims[1] / 2, 0);
      pivot.add(mesh);
      group.add(pivot);
      legs.push(pivot);
      return pivot;
    };
    const attachHead = (part) => {
      part.position.sub(head.position);
      head.add(part);
      return part;
    };
    let head, body, rods, flames;
    if (type === "blaze") {
      head = add([0.5, 0.5, 0.5], [0, 0], [8, 8, 8], [0, 1.5, 0]);
      rods = [];
      for (let ring = 0; ring < 3; ring++)
        for (let n = 0; n < 4; n++) {
          const rod = add(
            [0.125, 0.5, 0.125],
            [0, 16],
            [2, 8, 2],
            [0, 1 - ring * 0.3, 0],
          );
          rods.push({ mesh: rod, ring, n });
        }
      if (this.renderer.animatedPlane) {
        flames = new THREE.Group();
        for (let n = 0; n < 5; n++) {
          const plane = this.renderer.animatedPlane(
            "fire_0",
            1.05 - n * 0.1,
            0.65,
          );
          plane.position.set(0, 0.3 + n * 0.27, -n * 0.015);
          flames.add(plane);
        }
        flames.visible = false;
        group.add(flames);
      }
    } else if (type === "silverfish") {
      const sizes = [
        [3, 2, 2],
        [4, 3, 2],
        [6, 4, 3],
        [3, 3, 3],
        [2, 2, 3],
        [2, 1, 2],
        [1, 1, 2],
      ];
      const uvs = [
        [0, 0],
        [0, 4],
        [0, 9],
        [0, 16],
        [0, 22],
        [11, 0],
        [13, 4],
      ];
      let z = -0.55;
      for (let n = 0; n < sizes.length; n++) {
        const [x, y, d] = sizes[n];
        z += d / 32;
        const segment = add([x / 16, y / 16, d / 16], uvs[n], sizes[n], [
          0,
          y / 32 + 0.015,
          z,
        ]);
        if (n === 0) head = segment;
        z += d / 32;
      }
    } else if (type === "enderman") {
      head = add([0.5, 0.5, 0.5], [0, 0], [8, 8, 8], [0, 2.875, 0]);
      body = add([0.5, 0.75, 0.25], [32, 16], [8, 12, 4], [0, 2.25, 0]);
      for (const x of [-0.125, 0.125])
        addLeg([0.125, 1.875, 0.125], [0, 16], [2, 30, 2], [x, 0.9375, 0]);
      for (const x of [-0.3125, 0.3125])
        addLeg([0.125, 1.875, 0.125], [56, 0], [2, 30, 2], [x, 1.6875, 0]);
      const eyes = skinBox(
        0.502,
        0.502,
        0.502,
        this.renderer.texture("textures/entity/enderman/enderman_eyes.png"),
        0,
        0,
        [8, 8, 8],
        64,
        32,
      );
      eyes.geometry.rotateY(Math.PI);
      eyes.position.set(0, 0, 0);
      for (const material of [eyes.material].flat()) {
        material.userData.fullBright = true;
        material.transparent = true;
        material.depthWrite = false;
      }
      head.add(eyes);
      const eyeMap = eyes.material.map;
      eyes.material.dispose();
      eyes.material = new THREE.MeshBasicMaterial({
        map: eyeMap,
        alphaTest: 0.1,
        transparent: true,
        depthWrite: false,
      });
      eyes.material.userData.fullBright = true;
    } else if (type === "zombie") {
      head = add([0.5, 0.5, 0.5], [0, 0], [8, 8, 8], [0, 1.75, 0]);
      body = add([0.5, 0.75, 0.25], [16, 16], [8, 12, 4], [0, 1.125, 0]);
      for (const x of [-0.16, 0.16]) {
        const pivot = new THREE.Group();
        pivot.position.set(x, 0.75, 0);
        const m = skinBox(0.25, 0.75, 0.25, tex, 0, 16, [4, 12, 4], 64, 64);
        m.geometry.rotateY(Math.PI);
        m.position.y = -0.375;
        pivot.add(m);
        group.add(pivot);
        legs.push(pivot);
      }
      for (const x of [-0.38, 0.38]) {
        const m = add(
          [0.25, 0.75, 0.25],
          [40, 16],
          [4, 12, 4],
          [x, 1.375, -0.3],
          [Math.PI / 2, 0, 0],
        );
      }
    } else if (type === "skeleton") {
      // Zombie proportions with 2-pixel limbs, arms raised to aim a bow.
      head = add([0.5, 0.5, 0.5], [0, 0], [8, 8, 8], [0, 1.75, 0]);
      body = add([0.5, 0.75, 0.25], [16, 16], [8, 12, 4], [0, 1.125, 0]);
      for (const x of [-0.125, 0.125])
        addLeg([0.125, 0.75, 0.125], [0, 16], [2, 12, 2], [x, 0.375, 0]);
      for (const x of [-0.3125, 0.3125]) {
        const arm = add(
          [0.125, 0.75, 0.125],
          [40, 16],
          [2, 12, 2],
          [x, 1.375, -0.3],
          [Math.PI / 2, 0, 0],
        );
        if (x < 0 && this.renderer.spriteItemMesh) {
          const bow = this.renderer.spriteItemMesh(
            "textures/item/bow.png",
            0.6,
          );
          bow.position.set(0, 0.42, 0.05);
          bow.rotation.set(-Math.PI / 2, Math.PI / 2, 0);
          arm.add(bow);
        }
      }
    } else if (type === "spider") {
      // Java spider: head, small thorax, large abdomen and eight legs.
      head = add([0.5, 0.5, 0.5], [32, 4], [8, 8, 8], [0, 0.5625, -0.5]);
      body = add([0.375, 0.375, 0.375], [0, 0], [6, 6, 6], [0, 0.5625, 0]);
      add([0.625, 0.5, 0.75], [0, 12], [10, 8, 12], [0, 0.5625, 0.5625]);
      for (const [i, z] of [0.125, 0.0625, 0, -0.0625].entries())
        for (const side of [-1, 1]) {
          const pivot = new THREE.Group();
          pivot.position.set(side * 0.25, 0.5625, z);
          const leg = skinBox(1, 0.125, 0.125, tex, 18, 0, [16, 2, 2], 64, 32);
          leg.position.x = side * 0.5;
          pivot.add(leg);
          pivot.rotation.set(
            0,
            side * [0.785, 0.393, -0.393, -0.785][i],
            side * -0.6,
          );
          pivot.userData.spiderLeg = { side, i };
          group.add(pivot);
          legs.push(pivot);
        }
    } else if (type === "creeper") {
      head = add([0.5, 0.5, 0.5], [0, 0], [8, 8, 8], [0, 1.375, 0]);
      body = add([0.5, 0.75, 0.25], [16, 16], [8, 12, 4], [0, 0.75, 0]);
      for (const x of [-0.125, 0.125])
        for (const z of [-0.25, 0.25]) {
          addLeg([0.25, 0.375, 0.25], [0, 16], [4, 6, 4], [x, 0.1875, z]);
        }
    } else if (type === "chicken") {
      head = add([0.25, 0.375, 0.1875], [0, 0], [4, 6, 3], [0, 0.66, -0.18]);
      body = add(
        [0.375, 0.5, 0.375],
        [0, 9],
        [6, 8, 6],
        [0, 0.4375, 0.0625],
        [Math.PI / 2, 0, 0],
      );
      attachHead(
        add([0.25, 0.125, 0.125], [14, 0], [4, 2, 2], [0, 0.6, -0.34]),
      );
      attachHead(
        add([0.125, 0.125, 0.125], [14, 4], [2, 2, 2], [0, 0.45, -0.3]),
      );
      for (const x of [-0.125, 0.125])
        addLeg(
          [0.1875, 0.3125, 0.1875],
          [26, 0],
          [3, 5, 3],
          [x, 0.15625, 0.0625],
        );
      for (const x of [-0.21875, 0.21875])
        add([0.0625, 0.25, 0.375], [24, 13], [1, 4, 6], [x, 0.4375, 0.0625]);
    } else {
      const cow = type === "cow",
        sheep = type === "sheep",
        h = cow || sheep ? 0.75 : 0.375;
      head = add(
        cow ? [0.5, 0.5, 0.375] : sheep ? [0.375, 0.375, 0.5] : [0.5, 0.5, 0.5],
        [0, 0],
        cow ? [8, 8, 6] : sheep ? [6, 6, 8] : [8, 8, 8],
        [0, cow ? 1.15 : sheep ? 1.125 : 0.75, -0.55],
      );
      body = add(
        [
          cow ? 0.75 : sheep ? 0.5 : 0.625,
          cow ? 1.125 : 1,
          cow ? 0.625 : sheep ? 0.375 : 0.5,
        ],
        [cow ? 18 : 28, cow ? 4 : 8],
        cow ? [12, 18, 10] : sheep ? [8, 16, 6] : [10, 16, 8],
        [0, cow ? 1 : sheep ? 0.875 : 0.625, 0.06],
        [Math.PI / 2, 0, 0],
      );
      for (const x of [-0.22, 0.22])
        for (const z of [-0.32, 0.36])
          addLeg(
            [0.25, h, 0.25],
            [0, 16],
            [4, cow || sheep ? 12 : 6, 4],
            [x, h / 2, z],
          );
      if (type === "pig")
        attachHead(
          add([0.25, 0.1875, 0.0625], [16, 16], [4, 3, 1], [0, 0.72, -0.83]),
        );
      if (cow)
        for (const x of [-0.28125, 0.28125])
          attachHead(
            add(
              [0.0625, 0.1875, 0.0625],
              [22, 0],
              [1, 3, 1],
              [x, 1.375, -0.55],
            ),
          );
      if (sheep) {
        const wool = this.renderer.texture(
          "textures/entity/sheep/sheep_wool.png",
        );
        const coat = skinBox(
          0.71875,
          1.21875,
          0.59375,
          wool,
          28,
          8,
          [8, 16, 6],
          64,
          32,
        );
        coat.geometry.rotateY(Math.PI);
        coat.rotation.x = Math.PI / 2;
        coat.position.set(0, 0.875, 0.06);
        coat.userData.wool = true;
        group.add(coat);
        for (const leg of legs) {
          const fleece = skinBox(
            0.3125,
            0.4375,
            0.3125,
            wool,
            0,
            16,
            [4, 6, 4],
            64,
            32,
          );
          fleece.geometry.rotateY(Math.PI);
          fleece.position.y = -0.1875;
          fleece.userData.wool = true;
          leg.add(fleece);
        }
      }
    }
    group.position.set(pos.x, pos.y, pos.z);
    this.scene.add(group);
    const mob = {
      type,
      info,
      group,
      head,
      body,
      rods,
      flames,
      legs,
      health: info.health,
      velX: 0,
      velZ: 0,
      velY: 0,
      yaw: Math.random() * 6.28,
      wander: Math.random() * 100,
      flee: 0,
      hurt: 0,
      attack: 0,
      fuse: 0,
      prevFuse: 0,
      dead: false,
      deathTime: 0,
      prevDeathTime: 0,
      walkPhase: 0,
      walkAmplitude: 0,
      pose: { legs: legs.map(() => 0), headYaw: 0, headPitch: 0 },
      prevPose: { legs: legs.map(() => 0), headYaw: 0, headPitch: 0 },
      lighting: attachEntityLighting(group, this.renderer.sunlight),
      shadow: new EntityShadow(this.renderer),
      pos: group.position.clone(),
      prev: group.position.clone(),
      prevYaw: 0,
      age,
      love: 0,
      court: 0,
      eggTime: 6000 + Math.floor(Math.random() * 6000),
      ambientTime: 80 + Math.floor(Math.random() * 240),
      stepDistance: 0,
      anger: 0,
      blazeTimer: 0,
      blazeShots: 0,
      charged: false,
      orbit: 0,
      fromSpawner: false,
      sheared: false,
    };
    mob.prevYaw = mob.yaw;
    this.ageModel(mob);
    group.traverse((m) => (m.userData.mob = mob));
    this.mobs.push(mob);
    return mob;
  }
  ageModel(e) {
    const baby = e.age < 0;
    e.group.scale.setScalar(baby ? 0.5 : 1);
    e.head.scale.setScalar(baby ? 1.5 : 1);
  }
  dimensions(e) {
    if (e.type === "tnt") return [0.98, 0.98];
    const scale = e.age < 0 ? 0.5 : 1;
    return [
      (["pig", "cow", "sheep"].includes(e.type)
        ? 0.9
        : e.type === "chicken"
          ? 0.4
          : e.type === "silverfish"
            ? 0.4
            : e.type === "spider"
              ? 1.4
              : 0.6) * scale,
      (e.type === "chicken"
        ? 0.7
        : e.type === "pig"
          ? 0.9
          : e.type === "cow"
            ? 1.4
            : e.type === "sheep"
              ? 1.3
              : e.type === "zombie" || e.type === "skeleton"
                ? 1.95
                : e.type === "spider"
                  ? 0.9
                  : e.type === "enderman"
                    ? 2.9
                    : e.type === "blaze"
                      ? 1.8
                      : e.type === "silverfish"
                        ? 0.3
                        : 1.7) * scale,
    ];
  }
  collides(e, pos) {
    const [width, height] = this.dimensions(e);
    return collidesEntity(this.game.world, pos, width, height);
  }

  move(e, axis, amount) {
    if (!amount) return true;
    if (Math.abs(amount) > 0.4) {
      const steps = Math.ceil(Math.abs(amount) / 0.4);
      for (let n = 0; n < steps; n++)
        if (!this.move(e, axis, amount / steps)) return false;
      return true;
    }
    const probe = e.pos.clone();
    if (this.collides(e, e.pos)) {
      const [width, height] = this.dimensions(e);
      const moved = clipBodyMotion(
        this.game.world,
        e.pos,
        width,
        height,
        axis,
        amount,
      );
      e.pos[axis] += moved;
      if (Math.abs(moved - amount) < 1e-8) return true;
      if (axis === "y") {
        e.velY = 0;
        if (amount < 0) e.onGround = true;
      }
      return false;
    }
    probe[axis] += amount;
    if (!this.collides(e, probe)) {
      e.pos.copy(probe);
      return true;
    }
    if (axis !== "y" && e.onGround) {
      for (const h of [0.5, 0.6]) {
        const step = probe.clone();
        step.y += h;
        if (!this.collides(e, step)) {
          e.pos.copy(step);
          return true;
        }
      }
    }
    let lo = 0,
      hi = 1;
    for (let n = 0; n < 14; n++) {
      const t = (lo + hi) / 2;
      probe.copy(e.pos);
      probe[axis] += amount * t;
      if (this.collides(e, probe)) hi = t;
      else lo = t;
    }
    e.pos[axis] += amount * lo;
    if (axis === "y") {
      if (amount < 0) e.onGround = true;
      e.velY = 0;
    }
    return false;
  }
  sight(e, target, targetEye = 1.62) {
    const from = e.pos
      .clone()
      .add(new THREE.Vector3(0, this.dimensions(e)[1] * 0.85, 0));
    const direction = new THREE.Vector3(
      target.x,
      target.y + targetEye,
      target.z,
    ).sub(from);
    const reach = direction.length();
    return (
      !reach ||
      !raycastWorld(
        this.game.world,
        from,
        direction.divideScalar(reach),
        reach,
        false,
        true,
      )
    );
  }
  pick(origin, direction, reach, blockDistance = Infinity) {
    let closest = Math.min(reach, blockDistance),
      target = null;
    for (const e of this.mobs) {
      if (e.dead || !e.group.visible) continue;
      const [width, height] = this.dimensions(e);
      const p = e.group.position;
      const hit = rayBox(
        origin,
        direction,
        [-width / 2, 0, -width / 2, width / 2, height, width / 2],
        p.x,
        p.y,
        p.z,
      );
      if (hit && hit.distance <= closest && hit.distance < blockDistance) {
        target = e;
        closest = hit.distance;
      }
    }
    const end = this.endFight?.trace(origin, direction, closest, blockDistance);
    return end?.target || target;
  }
  knockback(e, x, z, strength = 0.4) {
    const length = Math.hypot(x, z);
    if (!length) return;
    e.velX = e.velX * 0.5 + (x / length) * strength;
    e.velZ = e.velZ * 0.5 + (z / length) * strength;
    if (e.onGround) e.velY = Math.min(0.4, e.velY * 0.5 + strength);
  }
  physics(e) {
    const friction = e.onGround ? 0.6 : 0.91;
    if (!this.move(e, "x", e.velX)) e.velX = 0;
    if (!this.move(e, "z", e.velZ)) e.velZ = 0;
    e.velX *= friction;
    e.velZ *= friction;
    e.velY =
      e.type === "blaze" && !e.dead
        ? (e.velY - 0.006) * 0.9
        : (e.velY - 0.08) * 0.98;
    if (e.type === "chicken" && e.velY < 0) e.velY *= 0.6;
    e.onGround = false;
    this.move(e, "y", e.velY);
  }
  moveDrop(e, axis, amount) {
    if (!amount) return;
    const steps = Math.ceil(Math.abs(amount) / 0.2);
    const segment = amount / steps;
    const collides = (p) =>
      collidesEntity(
        this.game.world,
        { x: p.x, y: p.y - 0.125, z: p.z },
        0.25,
        0.25,
      );
    for (let n = 0; n < steps; n++) {
      const probe = e.pos.clone();
      probe[axis] += segment;
      if (!collides(probe)) {
        e.pos.copy(probe);
        continue;
      }
      let low = 0,
        high = 1;
      for (let k = 0; k < 14; k++) {
        const middle = (low + high) / 2;
        probe.copy(e.pos);
        probe[axis] += segment * middle;
        if (collides(probe)) high = middle;
        else low = middle;
      }
      e.pos[axis] += segment * low;
      e.vel[axis] = 0;
      if (axis === "y" && amount < 0) e.onGround = true;
      break;
    }
  }
  hearts(e, count = 7) {
    this.renderer.spriteParticles(
      "textures/particle/heart.png",
      e.pos.clone().add(new THREE.Vector3(0, this.dimensions(e)[1] * 0.75, 0)),
      count,
    );
  }
  feed(e) {
    const p = this.game.player,
      id = p.inventory.held?.id;
    if (e.dead || p.mode === "Spectator" || !breedingFood[e.type]?.includes(id))
      return false;
    if (e.age < 0) {
      const amount = Math.floor((-e.age / 20) * 0.1) * 20;
      if (!amount) return false;
      e.age = Math.min(0, e.age + amount);
      this.renderer.spriteParticles(
        "textures/particle/generic_0.png",
        e.pos.clone().add(new THREE.Vector3(0, 0.5, 0)),
        7,
        0x58b23b,
      );
      this.ageModel(e);
    } else {
      if (e.age > 0 || e.love) return false;
      e.love = 600;
      e.court = 0;
      this.hearts(e);
    }
    if (!p.creative) p.inventory.removeSelected();
    this.renderer.swingHand();
    this.game.ui.refreshHUD();
    return true;
  }
  breed(a, b) {
    a.love = b.love = 0;
    a.court = b.court = 0;
    a.age = b.age = 6000;
    const child = this.mob(
      a.type,
      a.pos.clone().add(b.pos).multiplyScalar(0.5),
      -24000,
    );
    this.hearts(child);
    this.game.player.xp += 1 + Math.floor(Math.random() * 7);
    this.game.ui.refreshHUD();
    return child;
  }
  render(alpha) {
    this.endFight?.render(alpha);
    this.renderSpawners(alpha);
    for (const e of this.mobs) {
      if (!this.renderVisible(e)) continue;
      e.group.position.lerpVectors(e.prev, e.pos, alpha);
      const turn = Math.atan2(
        Math.sin(e.yaw - e.prevYaw),
        Math.cos(e.yaw - e.prevYaw),
      );
      e.group.rotation.y = e.prevYaw + turn * alpha;
      renderMobPose(e, alpha);
      updateEntityLighting(
        e.lighting,
        this.game.world,
        e.group.position,
        this.dimensions(e)[1],
      );
      if (e.type === "blaze") e.lighting.entityBlock.value = 1;
      if (e.fireTicks > 0 && !e.burnFx && this.renderer.animatedPlane) {
        const [width, height] = this.dimensions(e);
        e.burnFx = new THREE.Group();
        for (let n = 0; n < 3; n++) {
          const plane = this.renderer.animatedPlane(
            "fire_0",
            width * 1.4,
            height * 0.55,
          );
          plane.position.set(0, height * (0.25 + n * 0.3), -n * 0.02);
          e.burnFx.add(plane);
        }
        e.group.add(e.burnFx);
      }
      if (e.burnFx) {
        e.burnFx.visible = e.fireTicks > 0 && !e.dead;
        e.burnFx.rotation.y =
          this.renderer.camera.rotation.y - e.group.rotation.y;
      }
      if (e.flames) {
        e.flames.visible = e.charged && !e.dead;
        e.flames.rotation.y =
          this.renderer.camera.rotation.y - e.group.rotation.y;
      }
      const radius = ["pig", "cow", "sheep"].includes(e.type)
        ? 0.7
        : e.type === "chicken"
          ? 0.3
          : 0.5;
      e.shadow.update(
        this.game.world,
        e.group.position,
        radius * (e.age < 0 ? 0.5 : 1),
        e.group.visible && !e.dead,
      );
    }
    for (const e of this.drops) {
      if (!this.renderVisible(e)) continue;
      e.group.position.lerpVectors(e.prev, e.pos, alpha);
      updateEntityLighting(e.lighting, this.game.world, e.group.position, 0.25);
      e.shadow.update(this.game.world, e.group.position, 0.15);
    }
    for (const e of this.primed) {
      if (!this.renderVisible(e)) continue;
      e.group.position.lerpVectors(e.prev, e.pos, alpha);
      e.lighting.entityFlash.value = Math.floor(e.fuse / 5) % 2 === 0 ? 1 : 0;
      const swell = 1 + 0.3 * Math.max(0, 1 - (e.fuse - alpha) / 10) ** 4;
      e.visual.scale.setScalar(swell);
      updateEntityLighting(e.lighting, this.game.world, e.group.position, 0.98);
      e.shadow.update(this.game.world, e.group.position, 0.5);
    }
  }
  renderSpawners(alpha) {
    const { world: w, player: p } = this.game,
      wanted = new Set();
    if (!["nether", "overworld"].includes(w.dimension)) {
      for (const e of this.spawnerModels.values()) this.dispose(e);
      this.spawnerModels.clear();
      return;
    }
    for (const [key, state] of w.states) {
      if (!["blaze", "silverfish"].includes(state.mob)) continue;
      const [x, y, z] = key.split(",").map(Number);
      if (
        Math.hypot(x - p.pos.x, y - p.pos.y, z - p.pos.z) > 48 ||
        !w.chunks.has(`${Math.floor(x / 16)},${Math.floor(z / 16)}`) ||
        w.get(x, y, z, false) !== B.SPAWNER
      )
        continue;
      wanted.add(key);
      let e = this.spawnerModels.get(key);
      if (!e) {
        e = this.mob(state.mob, { x: x + 0.5, y: y + 0.1, z: z + 0.5 });
        this.mobs.splice(this.mobs.indexOf(e), 1);
        e.shadow.dispose();
        e.shadow = null;
        this.spawnerModels.set(key, e);
      }
      e.orbit = w.tickCount + alpha;
      renderMobPose(e, 1);
      e.group.scale.setScalar(0.22);
      e.group.rotation.y = (w.tickCount + alpha) * 0.025;
      e.group.visible = true;
      e.lighting.entityBlock.value = 1;
    }
    for (const [key, e] of this.spawnerModels)
      if (!wanted.has(key)) {
        this.dispose(e);
        this.spawnerModels.delete(key);
      }
  }
  inRange(pos, radius = 128) {
    const p = this.game.player.pos;
    return Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z) <= radius;
  }
  renderVisible(e) {
    e.group.visible = this.inRange(e.pos);
    if (!e.group.visible) e.shadow?.update(this.game.world, e.pos, 0, false);
    return e.group.visible;
  }
  sleepRecord(bucket, record) {
    const key = `${Math.floor(record.pos.x / 16)},${Math.floor(record.pos.z / 16)}`;
    if (!bucket.has(key)) bucket.set(key, []);
    bucket.get(key).push(record);
  }
  sleepMob(m) {
    this.sleepRecord(this.sleepingMobs, this.mobRecord(m));
    this.dispose(m);
  }
  wakeRecords(bucket, restore) {
    const p = this.game.player.pos,
      cx = Math.floor(p.x / 16),
      cz = Math.floor(p.z / 16);
    for (let z = -8; z <= 8; z++)
      for (let x = -8; x <= 8; x++) {
        const key = `${cx + x},${cz + z}`,
          records = bucket.get(key);
        if (!records) continue;
        const waiting = [];
        for (const record of records) {
          if (this.inRange(record.pos, 112)) restore(record);
          else waiting.push(record);
        }
        if (waiting.length) bucket.set(key, waiting);
        else bucket.delete(key);
      }
  }
  wakeNearby() {
    this.wakeRecords(this.sleepingMobs, (record) => this.restoreMob(record));
    this.wakeRecords(this.sleepingDrops, (record) => this.restoreDrop(record));
    this.wakeRecords(this.sleepingPrimed, (record) =>
      this.prime(
        new THREE.Vector3(record.pos.x, record.pos.y, record.pos.z),
        record.fuse,
        record.vel,
      ),
    );
  }
  populate() {
    this.wakeNearby();
    // /gamerule doMobSpawning false stops natural spawning, as in Java;
    // spawners and existing mobs are unaffected.
    if (!gameRuleValue(this.game.world.meta, "doMobSpawning")) return;
    populateProgressionMobs(this);
    if (
      this.game.world.dimension !== "overworld" ||
      this.game.player.mode === "Spectator"
    )
      return;
    const p = this.game.player,
      w = this.game.world,
      cx = Math.floor(p.pos.x / 16),
      cz = Math.floor(p.pos.z / 16);
    let localAnimals = this.mobs.filter(
      (m) =>
        !m.info.hostile &&
        !m.dead &&
        Math.hypot(m.pos.x - p.pos.x, m.pos.y - p.pos.y, m.pos.z - p.pos.z) <=
          128,
    ).length;
    for (let z = -3; z <= 3; z++)
      for (let x = -3; x <= 3; x++) {
        const key = `${cx + x},${cz + z}`;
        if (this.spawned.has(key)) continue;
        const r = hash(cx + x, 0, cz + z, w.seed + 321);
        if (r > 0.22) {
          this.spawned.add(key);
          continue;
        }
        if (localAnimals >= 24) continue;
        this.spawned.add(key);
        const wx = (cx + x) * 16 + 8,
          wz = (cz + z) * 16 + 8,
          col = w.column(wx, wz);
        if (
          (col.height < 64 && w.meta.type !== "Superflat") ||
          col.biome === "Desert"
        )
          continue;
        const types = ["pig", "cow", "sheep", "chicken"],
          type = types[Math.floor(r * 23) % 4];
        for (let i = 0; i < 2; i++)
          this.mob(type, { x: wx + i * 2, y: w.height(wx + i * 2, wz), z: wz });
        localAnimals += 2;
      }
    this.spawnMonsters();
  }
  // Java-style monster spawning: dark spots anywhere around the player
  // (caves by day too), block light 0, sky light darkened by night.
  // Light after night darkening, as Java uses for spiders and spawning.
  effectiveLight(x, y, z) {
    const w = this.game.world,
      sky = w.skyLightAt(Math.floor(x), Math.floor(y), Math.floor(z)) ?? 0,
      block = w.blockLightAt(Math.floor(x), Math.floor(y), Math.floor(z)) ?? 0,
      darken = Math.round(
        (1 -
          skyState(w.time, w.weather !== "clear", w.weather === "thunder")
            .daylight) *
          11,
      );
    return Math.max(block, sky - darken);
  }
  spawnMonsters() {
    const p = this.game.player,
      w = this.game.world;
    if (
      w.meta.difficulty === "Peaceful" ||
      w.tickCount % 20 !== 0 ||
      this.mobs.filter((m) => m.info.hostile && !m.dead).length >= 30
    )
      return;
    const sky = skyState(
        w.time,
        w.weather !== "clear",
        w.weather === "thunder",
      ),
      skyDarken = Math.round((1 - sky.daylight) * 11);
    for (let attempt = 0; attempt < 6; attempt++) {
      const a = Math.random() * Math.PI * 2,
        r = 24 + Math.random() * 40,
        x = Math.floor(p.pos.x + Math.cos(a) * r),
        z = Math.floor(p.pos.z + Math.sin(a) * r);
      if (!w.chunks.has(`${Math.floor(x / 16)},${Math.floor(z / 16)}`))
        continue;
      let y = Math.floor(p.pos.y + (Math.random() - 0.5) * 48);
      y = Math.max(w.minY + 1, Math.min(w.maxY - 2, y));
      // Settle onto a floor with two open blocks above it.
      let found = false;
      for (let k = 0; k < 24 && y > w.minY + 1; k++, y--)
        if (
          blocks[w.get(x, y - 1, z, false)]?.opaque &&
          !isSolid(w.get(x, y, z, false)) &&
          !isSolid(w.get(x, y + 1, z, false)) &&
          !blocks[w.get(x, y, z, false)]?.fluid
        ) {
          found = true;
          break;
        }
      if (!found) continue;
      const block = w.blockLightAt(x, y, z),
        skyLight = w.skyLightAt(x, y, z);
      if (block === null || skyLight === null) continue;
      if (skyLight > Math.floor(Math.random() * 32) || block > 0) continue;
      if (Math.max(skyLight - skyDarken, block) > Math.floor(Math.random() * 8))
        continue;
      const pos = { x: x + 0.5, y, z: z + 0.5 };
      if (Math.hypot(pos.x - p.pos.x, pos.y - p.pos.y, pos.z - p.pos.z) < 24)
        continue;
      // Java overworld weights: zombie 95, skeleton, spider and creeper 100,
      // enderman 10.
      const roll = Math.random() * 405,
        type =
          roll < 95
            ? "zombie"
            : roll < 195
              ? "skeleton"
              : roll < 295
                ? "spider"
                : roll < 395
                  ? "creeper"
                  : "enderman";
      if (type === "enderman" && !spawnSpace(this, pos, "enderman")) continue;
      this.mob(type, pos);
    }
  }
  tick() {
    this.endFight?.tick();
    const p = this.game.player,
      w = this.game.world;
    if (w.tickCount % 20 === 0) this.wakeNearby();
    tickBlazeSpawners(this);
    for (const e of [...this.primed]) {
      if (!this.inRange(e.pos)) {
        this.sleepRecord(this.sleepingPrimed, this.primedRecord(e));
        this.dispose(e);
        this.primed.splice(this.primed.indexOf(e), 1);
        continue;
      }
      e.prev.copy(e.pos);
      this.physics(e);
      if (--e.fuse <= 0) this.explode(e, 4);
      else if (e.pos.y < w.minY - 64) {
        this.dispose(e);
        this.primed.splice(this.primed.indexOf(e), 1);
      }
    }
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const e = this.mobs[i],
        pos = e.pos,
        dist = pos.distanceTo(new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z));
      e.prev.copy(pos);
      e.prevYaw = e.yaw;
      e.prevFuse = e.fuse;
      e.prevDeathTime = e.deathTime;
      if (e.info.hostile && w.meta.difficulty === "Peaceful") {
        this.dispose(e);
        this.mobs.splice(i, 1);
        continue;
      }
      // Java: monsters vanish beyond 128 blocks, and beyond 32 blocks have a
      // 1 in 800 chance each tick.
      if (
        dist > 128 ||
        (e.info.hostile &&
          !e.fromSpawner &&
          dist > 32 &&
          Math.random() < 1 / 800)
      ) {
        if (e.info.hostile) this.dispose(e);
        else this.sleepMob(e);
        this.mobs.splice(i, 1);
        continue;
      }
      if (e.dead) {
        this.physics(e);
        e.deathTime++;
        if (e.deathTime >= 20) {
          this.renderer.spriteParticles(
            "textures/particle/generic_0.png",
            pos
              .clone()
              .add(new THREE.Vector3(0, this.dimensions(e)[1] * 0.5, 0)),
            20,
          );
          this.dispose(e);
          this.mobs.splice(i, 1);
        }
        continue;
      }
      e.group.visible = true;
      if (--e.ambientTime <= 0) {
        if (e.type !== "creeper")
          this.game.audio.play(
            "mob." +
              e.type +
              (e.type === "blaze"
                ? ".breathe"
                : e.type === "enderman"
                  ? e.anger
                    ? ".scream"
                    : ".idle"
                  : ".say"),
            0.8,
            e.age < 0 ? 1.5 : 1,
            pos,
          );
        e.ambientTime = 80 + Math.floor(Math.random() * 240);
      }
      const wasBaby = e.age < 0;
      e.age += e.age < 0 ? 1 : e.age > 0 ? -1 : 0;
      if (wasBaby && e.age === 0) this.ageModel(e);
      e.love = Math.max(0, e.love - 1);
      if (e.love && w.tickCount % 10 === 0) this.hearts(e, 1);
      // Sheared sheep regrow their wool by grazing on grass.
      if (
        e.sheared &&
        Math.random() < 1 / 1000 &&
        w.get(Math.floor(pos.x), Math.floor(pos.y) - 1, Math.floor(pos.z)) ===
          B.GRASS
      ) {
        w.set(
          Math.floor(pos.x),
          Math.floor(pos.y) - 1,
          Math.floor(pos.z),
          B.DIRT,
        );
        this.setSheared(e, false);
      }
      if (e.type === "chicken" && e.age >= 0 && --e.eggTime <= 0) {
        this.drop("egg", 1, pos.clone());
        e.eggTime = 6000 + Math.floor(Math.random() * 6000);
      }
      e.hurt = Math.max(0, e.hurt - 1);
      const [bodyWidth, bodyHeight] = this.dimensions(e);
      if (!e.hurt && suffocating(w, pos, bodyHeight * 0.85, bodyWidth)) {
        this.environmentHit(e, 1);
        if (e.dead) continue;
      }
      // Zombies catch fire in daylight under open sky (8 seconds, 1 damage
      // per second), as in Java.
      if (["zombie", "skeleton"].includes(e.type) && e.age >= 0) {
        const head = Math.floor(pos.y + bodyHeight * 0.9);
        if (
          w.dimension === "overworld" &&
          w.weather === "clear" &&
          skyState(w.time).daylight > 0.5 &&
          w.canSeeSky(Math.floor(pos.x), head, Math.floor(pos.z)) &&
          !blocks[w.get(pos.x, pos.y + 0.5, pos.z, false)]?.fluid &&
          Math.random() * 30 < 1.2
        )
          e.fireTicks = Math.max(e.fireTicks || 0, 160);
      }
      if (e.fireTicks > 0) {
        if (blocks[w.get(pos.x, pos.y + 0.5, pos.z, false)]?.fluid)
          e.fireTicks = 0;
        else if (--e.fireTicks % 20 === 0) {
          this.environmentHit(e, 1);
          if (e.dead) continue;
        }
      }
      e.attack = Math.max(0, e.attack - 1);
      e.flee = Math.max(0, e.flee - 1);
      e.wander--;
      const special = tickProgressionMob(this, e, dist);
      if (e.dead) continue;
      let moving = false;
      let following = false;
      const mate =
        e.love && !e.flee
          ? this.mobs
              .filter(
                (m) =>
                  m !== e &&
                  !m.dead &&
                  m.type === e.type &&
                  m.age === 0 &&
                  m.love > 0 &&
                  !m.flee &&
                  m.pos.distanceTo(pos) < 8,
              )
              .sort(
                (a, b) =>
                  a.pos.distanceToSquared(pos) - b.pos.distanceToSquared(pos),
              )[0]
          : null;
      const canTarget =
        !p.creative && !p.dead && w.meta.difficulty !== "Peaceful";
      const seesPlayer = canTarget && dist < 24 && this.sight(e, p.pos, p.eye);
      if (e.type === "creeper") {
        const arming = seesPlayer && (dist < 3 || (e.fuse > 0 && dist < 7));
        if (arming && e.fuse === 0) this.game.audio.play("fuse", 1, 1, pos);
        e.fuse = Math.max(0, Math.min(30, e.fuse + (arming ? 1 : -1)));
        if (e.fuse >= 30) {
          this.explode(e, 3);
          continue;
        }
      }
      if (special) {
        // Their distinct movement and targeting are handled above.
      } else if (
        e.type === "spider" &&
        !e.flee &&
        !e.provoked &&
        (this.effectiveLight(pos.x, pos.y + 0.5, pos.z) >= 9 ||
          !canTarget ||
          dist >= 16)
      ) {
        // Java spiders are neutral in bright light unless hit.
        if (e.wander <= 0) {
          e.yaw = Math.random() * Math.PI * 2;
          e.wander = 40 + Math.random() * 120;
        }
        moving = e.wander > 50;
      } else if (
        e.type === "skeleton" &&
        canTarget &&
        dist < 16 &&
        seesPlayer
      ) {
        // Keep range, strafe a little and loose an arrow every 2 seconds
        // (1 on Hard).
        e.yaw = Math.atan2(-(p.pos.x - pos.x), -(p.pos.z - pos.z));
        moving = dist > 8;
        if (dist < 5) {
          e.yaw += Math.PI;
          moving = true;
        }
        e.bowTimer = (e.bowTimer ?? 30) - 1;
        if (e.bowTimer <= 0) {
          e.bowTimer = w.meta.difficulty === "Hard" ? 20 : 40;
          const from = new THREE.Vector3(pos.x, pos.y + 1.6, pos.z),
            dx = p.pos.x - pos.x,
            dz = p.pos.z - pos.z,
            dy = p.pos.y + p.height / 3 - from.y,
            horizontal = Math.hypot(dx, dz),
            spread =
              14 - { Easy: 1, Normal: 2, Hard: 3 }[w.meta.difficulty] * 4;
          const velocity = new THREE.Vector3(dx, dy + horizontal * 0.2, dz)
            .normalize()
            .add(
              new THREE.Vector3(
                Math.random() - 0.5,
                Math.random() - 0.5,
                Math.random() - 0.5,
              ).multiplyScalar(0.015 * spread),
            )
            .normalize()
            .multiplyScalar(1.6);
          this.game.projectiles.arrow(from, velocity, {
            pickup: false,
            shooter: e,
          });
          this.game.audio.play("bow.shoot", 1, 0.8 + Math.random() * 0.4, pos);
        }
      } else if (e.info.hostile && dist < 24 && canTarget) {
        e.yaw = Math.atan2(-(p.pos.x - pos.x), -(p.pos.z - pos.z));
        moving = dist > 1.35 && !e.fuse;
        // Spiders leap at a nearby target.
        if (
          e.type === "spider" &&
          e.onGround &&
          dist > 2 &&
          dist < 6 &&
          Math.random() < 0.1
        ) {
          e.velY = 0.4;
          e.velX = -Math.sin(e.yaw) * 0.4;
          e.velZ = -Math.cos(e.yaw) * 0.4;
        }
        if (
          dist < 1.65 &&
          seesPlayer &&
          e.attack === 0 &&
          ["zombie", "silverfish", "spider"].includes(e.type)
        ) {
          p.damage(
            e.type === "silverfish"
              ? 1
              : e.type === "spider"
                ? w.meta.difficulty === "Hard"
                  ? 3
                  : 2
                : w.meta.difficulty === "Hard"
                  ? 4
                  : 3,
          );
          e.attack = 20;
          this.game.audio.play("hurt");
        }
      } else if (mate) {
        const distance = pos.distanceTo(mate.pos);
        e.yaw = Math.atan2(-(mate.pos.x - pos.x), -(mate.pos.z - pos.z));
        following = true;
        moving = distance > 1.1;
        const from = pos.clone().add(new THREE.Vector3(0, 0.5, 0)),
          to = mate.pos.clone().add(new THREE.Vector3(0, 0.5, 0)),
          direction = to.sub(from);
        if (
          distance < 3 &&
          !raycastWorld(w, from, direction.normalize(), distance, false, true)
        ) {
          if (++e.court >= 60) this.breed(e, mate);
        } else e.court = 0;
      } else if (
        !e.info.hostile &&
        !e.flee &&
        breedingFood[e.type]?.includes(p.inventory.held?.id) &&
        dist < 10 &&
        !p.dead &&
        p.mode !== "Spectator"
      ) {
        e.yaw = Math.atan2(-(p.pos.x - pos.x), -(p.pos.z - pos.z));
        following = true;
        moving = dist > 2.5;
      } else if (e.age < 0 && !e.flee) {
        const parent = this.mobs
          .filter(
            (m) =>
              m !== e &&
              !m.dead &&
              m.type === e.type &&
              m.age >= 0 &&
              m.pos.distanceTo(pos) < 16,
          )
          .sort(
            (a, b) =>
              a.pos.distanceToSquared(pos) - b.pos.distanceToSquared(pos),
          )[0];
        if (parent) {
          e.yaw = Math.atan2(-(parent.pos.x - pos.x), -(parent.pos.z - pos.z));
          following = true;
          moving = parent.pos.distanceTo(pos) > 3;
        }
      } else {
        if (e.wander <= 0) {
          e.yaw = Math.random() * Math.PI * 2;
          e.wander = 40 + Math.random() * 120;
        }
        moving = e.wander > 50 || e.flee > 0;
        if (e.flee > 0) e.yaw = Math.atan2(p.pos.x - pos.x, p.pos.z - pos.z);
      }
      const speed = e.info.hostile
          ? 0.1
          : e.flee
            ? 0.15
            : following
              ? 0.075
              : 0.035,
        dx = -Math.sin(e.yaw) * speed,
        dz = -Math.cos(e.yaw) * speed;
      if (moving) {
        const movedX = this.move(e, "x", dx),
          movedZ = this.move(e, "z", dz);
        if ((!movedX || !movedZ) && e.onGround) {
          const jump = pos.clone();
          jump.y += 1.05;
          jump.x += dx * 5;
          jump.z += dz * 5;
          if (e.type === "spider") e.velY = 0.2;
          else if (!this.collides(e, jump)) e.velY = 0.42;
          else if (!following) e.yaw += 0.3;
        }
      }
      this.physics(e);
      const distance = Math.hypot(pos.x - e.prev.x, pos.z - e.prev.z);
      e.stepDistance += distance;
      if (e.onGround && e.stepDistance >= 5 / 3) {
        e.stepDistance %= 5 / 3;
        this.game.audio.play("mob." + e.type + ".step", 0.15, 1, pos);
      }
      advanceMobPose(
        e,
        distance,
        dist < 8 && !p.dead && p.mode !== "Spectator" ? p.pos : null,
        p.eye,
      );
      renderMobPose(e, 1);
      e.group.traverse((m) => {
        if (m.material?.color)
          m.material.color.setRGB(1, e.hurt ? 0.45 : 1, e.hurt ? 0.45 : 1);
      });
      if (e.health <= 0) this.kill(e);
    }
    // Living entities push apart, including a newborn between its parents.
    for (let i = 0; i < this.mobs.length; i++)
      for (let j = i + 1; j < this.mobs.length; j++) {
        const a = this.mobs[i],
          b = this.mobs[j];
        if (
          a.dead ||
          b.dead ||
          !a.group.visible ||
          !b.group.visible ||
          Math.abs(a.pos.y - b.pos.y) > 1
        )
          continue;
        const dx = b.pos.x - a.pos.x,
          dz = b.pos.z - a.pos.z,
          dist = Math.hypot(dx, dz),
          width = (this.dimensions(a)[0] + this.dimensions(b)[0]) / 2;
        if (dist >= width || dist < 0.0001) continue;
        const push = Math.min(0.025, (width - dist) * 0.1);
        this.move(a, "x", (-dx / dist) * push);
        this.move(a, "z", (-dz / dist) * push);
        this.move(b, "x", (dx / dist) * push);
        this.move(b, "z", (dz / dist) * push);
      }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const e = this.drops[i];
      if (!this.inRange(e.pos)) {
        this.sleepRecord(this.sleepingDrops, this.dropRecord(e));
        this.dispose(e);
        this.drops.splice(i, 1);
        continue;
      }
      e.prev.copy(e.pos);
      e.age++;
      const body = { x: e.pos.x, y: e.pos.y - 0.125, z: e.pos.z },
        wet = fluidImmersion(this.game.world, body, 0.25, 0.25),
        hot = fluidImmersion(this.game.world, body, 0.25, 0.25, B.LAVA);
      if (
        hot.depth > 0 &&
        !String(items[e.id]?.key || e.id).startsWith("netherite_")
      ) {
        this.game.audio.play("fizz", 0.4, 1.8 + Math.random() * 0.6, e.pos);
        this.dispose(e);
        this.drops.splice(i, 1);
        continue;
      }
      if (wet.depth > 0.125 || hot.depth > 0.125) {
        e.vel.x *= 0.99;
        e.vel.z *= 0.99;
        if (e.vel.y < 0.06) e.vel.y += 0.0005;
      } else e.vel.y -= 0.04;
      e.vel.multiplyScalar(0.98);
      if (wet.depth > 0) {
        e.vel.x += wet.current.x;
        e.vel.y += wet.current.y;
        e.vel.z += wet.current.z;
      }
      this.moveDrop(e, "x", e.vel.x);
      this.moveDrop(e, "z", e.vel.z);
      e.onGround = false;
      this.moveDrop(e, "y", e.vel.y);
      if (e.onGround) {
        e.vel.x *= 0.6;
        e.vel.z *= 0.6;
      }
      e.visual.rotation.y += 0.04;
      e.visual.position.y = Math.sin(e.age * 0.1) * 0.05;
      e.delay--;
      if (
        e.delay <= 0 &&
        !p.dead &&
        p.mode !== "Spectator" &&
        e.pos.distanceTo(new THREE.Vector3(p.pos.x, p.pos.y + 0.8, p.pos.z)) <
          1.6
      ) {
        const remaining = p.inventory.add(e.id, e.count, e.extra);
        if (!remaining) {
          this.dispose(e);
          this.drops.splice(i, 1);
          this.game.audio.play("pop", 0.25, 1.5);
          this.game.ui.refreshHUD();
        } else e.count = remaining;
      } else if (e.age >= 6000 || e.pos.y < -65) {
        this.dispose(e);
        this.drops.splice(i, 1);
      }
    }
  }
  hit(e) {
    const p = this.game.player;
    if (e.endFight) {
      if (p.mode === "Spectator") return;
      const it = items[p.inventory.held?.id],
        damage = (it?.damage || 1) * (0.2 + 0.8 * p.attackCooldown ** 2);
      if (e.endFight.hit(e, damage)) {
        p.attackCooldown = 0;
        p.exhaustion += 0.1;
        if (!p.creative) p.inventory.damageHeld();
        this.renderer.swingHand();
      }
      return;
    }
    if (e.dead || e.hurt || p.mode === "Spectator") return;
    const it = items[p.inventory.held?.id],
      damage = (it?.damage || 1) * (0.2 + 0.8 * p.attackCooldown ** 2);
    e.health -= damage;
    e.hurt = 10;
    e.flee = 100;
    if (e.type === "spider") e.provoked = true;
    e.love = 0;
    if (e.type === "enderman") e.anger = 400 + Math.floor(Math.random() * 400);
    this.knockback(e, -Math.sin(p.yaw), -Math.cos(p.yaw));
    p.attackCooldown = 0;
    p.exhaustion += 0.1;
    p.stats.kills += e.health <= 0 ? 1 : 0;
    if (!p.creative) p.inventory.damageHeld();
    this.renderer.swingHand();
    if (e.health > 0)
      this.game.audio.play(
        "mob." + e.type + ".hurt",
        1,
        e.age < 0 ? 1.5 : 1,
        e.pos,
      );
    if (e.health <= 0) this.kill(e);
  }
  rangedHit(e, damage, direction) {
    if (e.endFight) return e.endFight.hit(e, damage, true);
    if (e.type === "enderman" && !e.dead) {
      teleportEnderman(this, e);
      return false;
    }
    if (e.dead || e.hurt) return;
    e.health -= damage;
    e.hurt = 10;
    e.flee = 100;
    if (e.type === "spider") e.provoked = true;
    e.love = 0;
    this.knockback(e, direction.x, direction.z);
    this.game.player.stats.kills += e.health <= 0 ? 1 : 0;
    if (e.health > 0)
      this.game.audio.play(
        "mob." + e.type + ".hurt",
        1,
        e.age < 0 ? 1.5 : 1,
        e.pos,
      );
    if (e.health <= 0) this.kill(e);
    return true;
  }
  environmentHit(e, damage) {
    if (e.endFight) return e.endFight.hit(e, damage);
    if (e.dead || e.hurt) return;
    e.health -= damage;
    e.hurt = 10;
    if (e.health <= 0) this.kill(e, false);
    else
      this.game.audio.play(
        "mob." + e.type + ".hurt",
        1,
        e.age < 0 ? 1.5 : 1,
        e.pos,
      );
  }
  kill(e, credited = true) {
    if (e.dead) return;
    e.dead = true;
    e.health = 0;
    e.deathTime = e.prevDeathTime = 0;
    e.fuse = e.prevFuse = 0;
    e.love = 0;
    this.game.audio.play(
      "mob." + e.type + ".death",
      1,
      e.age < 0 ? 1.5 : 1,
      e.pos,
    );
    const pos = e.pos.clone();
    if (e.age >= 0) {
      const count = ["blaze", "enderman"].includes(e.type)
        ? Math.floor(Math.random() * 2)
        : 1 + Math.floor(Math.random() * 3);
      if (count && e.info.drop && (e.type !== "blaze" || credited))
        this.drop(e.info.drop, count, pos);
      if (e.type === "cow") this.drop("leather", 1, pos);
      if (e.type === "sheep") this.drop(B.WHITE_WOOL, 1, pos);
      if (e.type === "chicken") this.drop("feather", 1, pos);
      // Java: skeletons drop 0-2 arrows too, spiders a spider eye 1 in 3.
      if (e.type === "skeleton")
        this.drop("arrow", Math.floor(Math.random() * 3), pos);
      if (e.type === "spider" && Math.random() < 1 / 3)
        this.drop("spider_eye", 1, pos);
      if (credited) this.game.player.xp += e.info.xp;
    }
  }
  explode(e, radius) {
    const w = this.game.world,
      p = this.game.player,
      pos = (e.pos || e.group.position).clone();
    this.endFight?.explosion(pos, radius, e.type);
    for (const mob of this.mobs) {
      if (mob === e || mob.dead) continue;
      const distance = mob.pos.distanceTo(pos);
      if (distance < radius * 2)
        this.environmentHit(mob, Math.ceil((radius * 2 - distance) * 3));
    }
    for (let z = -radius; z <= radius; z++)
      for (let y = -radius; y <= radius; y++)
        for (let x = -radius; x <= radius; x++) {
          if (x * x + y * y + z * z > radius * radius) continue;
          const wx = Math.floor(pos.x) + x,
            wy = Math.floor(pos.y) + y,
            wz = Math.floor(pos.z) + z,
            id = w.get(wx, wy, wz);
          if (blocks[id]?.hardness < 5) {
            if (id === B.TNT)
              this.prime(
                new THREE.Vector3(wx + 0.5, wy, wz + 0.5),
                10 + Math.floor(Math.random() * 21),
              );
            else if (Math.random() < 0.3 && blocks[id].drop)
              this.drop(
                blocks[id].drop,
                1,
                new THREE.Vector3(wx + 0.5, wy + 0.5, wz + 0.5),
              );
            w.set(wx, wy, wz, 0);
          }
        }
    const distance = pos.distanceTo(
      new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z),
    );
    if (distance < radius * 2)
      p.damage(
        Math.ceil((radius * 2 - distance) * 3),
        e.type === "bed"
          ? "was killed by [Intentional Game Design]"
          : e.type === "tnt" || e.type === "end_crystal"
            ? "was blown up"
            : "was blown up by a Creeper",
      );
    this.renderer.debris({ x: pos.x, y: pos.y, z: pos.z, id: B.DIRT }, 50);
    if (e.group) this.dispose(e);
    if (this.mobs.includes(e)) this.mobs.splice(this.mobs.indexOf(e), 1);
    if (this.primed.includes(e)) this.primed.splice(this.primed.indexOf(e), 1);
    this.game.audio.play("explode", 1);
  }
  prime(pos, fuse = 80, velocity = null) {
    const group = new THREE.Group(),
      visual = this.renderer.blockItemMesh(B.TNT, 0.98);
    visual.position.y = 0.49;
    group.add(visual);
    group.position.copy(pos);
    this.scene.add(group);
    const angle = Math.random() * Math.PI * 2;
    const e = {
      type: "tnt",
      group,
      visual,
      pos: pos.clone(),
      prev: pos.clone(),
      fuse,
      velX: velocity?.x ?? Math.cos(angle) * 0.02,
      velY: velocity?.y ?? 0.2,
      velZ: velocity?.z ?? Math.sin(angle) * 0.02,
      lighting: attachEntityLighting(group, this.renderer.sunlight),
      shadow: new EntityShadow(this.renderer),
    };
    this.primed.push(e);
    return e;
  }
  drop(id, count, pos, velocity = null, delay = 10, extra = {}) {
    if (!items[id]) return;
    const group = new THREE.Group(),
      path =
        id === "white_bed"
          ? "assets/icons/white_bed.png"
          : typeof id === "number"
            ? blocks[id]?.shape === "door"
              ? `textures/item/${blocks[id].key}.png`
              : blocks[id]?.shape === "ladder"
                ? "textures/block/ladder.png"
                : `assets/icons/${id}.png`
            : `textures/${items[id].icon}`,
      visual =
        typeof id === "number" &&
        !blocks[id]?.plant &&
        !["door", "ladder"].includes(blocks[id]?.shape)
          ? this.renderer.blockItemMesh(id, 0.25)
          : this.renderer.spriteItemMesh(path, 0.3);
    group.add(visual);
    group.position.copy(pos);
    this.scene.add(group);
    this.drops.push({
      id,
      count,
      extra,
      group,
      visual,
      lighting: attachEntityLighting(group, this.renderer.sunlight),
      shadow: new EntityShadow(this.renderer),
      pos: pos.clone(),
      prev: pos.clone(),
      vel:
        velocity ||
        new THREE.Vector3(
          (Math.random() - 0.5) * 0.1,
          0.15,
          (Math.random() - 0.5) * 0.1,
        ),
      age: 0,
      delay,
    });
  }
  primedRecord(e) {
    return {
      pos: { x: e.pos.x, y: e.pos.y, z: e.pos.z },
      fuse: e.fuse,
      vel: { x: e.velX, y: e.velY, z: e.velZ },
    };
  }
  dropRecord(e) {
    return {
      id: e.id,
      count: e.count,
      pos: { x: e.pos.x, y: e.pos.y, z: e.pos.z },
      age: e.age,
      delay: e.delay,
      vel: { x: e.vel.x, y: e.vel.y, z: e.vel.z },
      extra: structuredClone(e.extra),
    };
  }
  restoreDrop(saved) {
    this.drop(
      saved.id,
      saved.count,
      new THREE.Vector3(saved.pos.x, saved.pos.y, saved.pos.z),
      saved.vel
        ? new THREE.Vector3(saved.vel.x, saved.vel.y, saved.vel.z)
        : null,
      saved.delay ?? 10,
      saved.extra || {},
    );
    this.drops.at(-1).age = saved.age;
  }
  mobRecord(m) {
    return {
      type: m.type,
      pos: {
        x: m.pos.x,
        y: m.pos.y,
        z: m.pos.z,
      },
      health: m.health,
      yaw: m.yaw,
      dead: m.dead,
      deathTime: m.deathTime,
      fuse: m.fuse,
      velX: m.velX,
      velY: m.velY,
      velZ: m.velZ,
      age: m.age,
      love: m.love,
      court: m.court,
      eggTime: m.eggTime,
      anger: m.anger,
      blazeTimer: m.blazeTimer,
      blazeShots: m.blazeShots,
      charged: m.charged,
      fromSpawner: m.fromSpawner,
      sheared: m.sheared,
    };
  }
  restoreMob(saved) {
    const m = this.mob(saved.type, saved.pos, saved.age || 0);
    m.health = saved.health;
    m.yaw = saved.yaw;
    m.prevYaw = m.yaw;
    m.dead = !!saved.dead || saved.health <= 0;
    m.deathTime = m.prevDeathTime = saved.deathTime || 0;
    m.fuse = m.prevFuse = saved.fuse || 0;
    m.velX = saved.velX || 0;
    m.velY = saved.velY || 0;
    m.velZ = saved.velZ || 0;
    m.love = saved.love || 0;
    m.court = saved.court || 0;
    m.eggTime = saved.eggTime ?? m.eggTime;
    m.anger = saved.anger || 0;
    m.blazeTimer = saved.blazeTimer || 0;
    m.blazeShots = saved.blazeShots || 0;
    m.charged = !!saved.charged;
    m.fromSpawner = !!saved.fromSpawner;
    if (saved.sheared) this.setSheared(m, true);
  }
  setSheared(e, sheared) {
    e.sheared = sheared;
    e.group.traverse((m) => {
      if (m.userData.wool) m.visible = !sheared;
    });
  }
  // Shears take one to three white wool from an adult, unsheared sheep.
  shear(e) {
    const p = this.game.player;
    if (e.type !== "sheep" || e.dead || e.sheared || e.age < 0) return false;
    if (p.inventory.held?.id !== "shears" || p.mode === "Spectator")
      return false;
    this.setSheared(e, true);
    this.drop(
      B.WHITE_WOOL,
      1 + Math.floor(Math.random() * 3),
      e.pos.clone().add(new THREE.Vector3(0, 1, 0)),
    );
    if (!p.creative) p.inventory.damageHeld();
    this.game.audio.play("mob.sheep.shear", 1, 1, e.pos);
    this.renderer.swingHand();
    this.game.ui.refreshHUD();
    return true;
  }
  serialize() {
    return {
      spawned: [...this.spawned],
      primed: [
        ...this.primed.map((e) => this.primedRecord(e)),
        ...structuredClone([...this.sleepingPrimed.values()].flat()),
      ],
      mobs: [
        ...this.mobs.map((m) => this.mobRecord(m)),
        ...structuredClone([...this.sleepingMobs.values()].flat()),
      ],
      drops: [
        ...this.drops.map((e) => this.dropRecord(e)),
        ...structuredClone([...this.sleepingDrops.values()].flat()),
      ],
    };
  }
  restore(data) {
    this.clear();
    this.spawned = new Set(data.spawned || []);
    for (const e of data.primed || []) {
      if (!this.inRange(e.pos))
        this.sleepRecord(this.sleepingPrimed, structuredClone(e));
      else
        this.prime(new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z), e.fuse, e.vel);
    }
    for (const saved of data.mobs || []) {
      const p = this.game.player.pos;
      if (
        !mobInfo[saved.type]?.hostile &&
        Math.hypot(saved.pos.x - p.x, saved.pos.y - p.y, saved.pos.z - p.z) >
          128
      ) {
        const key = `${Math.floor(saved.pos.x / 16)},${Math.floor(saved.pos.z / 16)}`;
        if (!this.sleepingMobs.has(key)) this.sleepingMobs.set(key, []);
        this.sleepingMobs.get(key).push(structuredClone(saved));
      } else this.restoreMob(saved);
    }
    for (const saved of data.drops || []) {
      if (!this.inRange(saved.pos))
        this.sleepRecord(this.sleepingDrops, structuredClone(saved));
      else this.restoreDrop(saved);
    }
  }
}
