import { B, blocks, isSolid, items } from "./blocks.js";
import { clamp } from "./math.js";
import { Inventory } from "./inventory.js";
import { boxesFor } from "./shapes.js";
import { shouldAutoJump } from "./auto-jump.js";
import { bedWakePosition, respawnPosition } from "./sleep.js";
import { clipBodyMotion, suffocating } from "./body-collision.js";
import { fluidAtPoint, fluidImmersion } from "./fluid-surface.js";
export class Player {
  constructor(world, pos, mode = "Survival") {
    this.world = world;
    this.pos = { ...pos };
    this.prev = { ...pos };
    this.spawn = { ...pos };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.eye = 1.62;
    this.prevEye = this.eye;
    this.height = 1.8;
    this.width = 0.6;
    this.onGround = false;
    this.mode = mode;
    this.flying = false;
    this.sprinting = false;
    this.sneaking = false;
    this.health = 20;
    this.hunger = 20;
    this.saturation = 5;
    this.exhaustion = 0;
    this.air = 300;
    this.xp = 0;
    this.inventory = new Inventory();
    this.fallStart = pos.y;
    this.hurtTime = 0;
    this.dead = false;
    this.stats = { mined: 0, placed: 0, distance: 0, crafted: 0, kills: 0 };
    this.lastSpace = -Infinity;
    this.lastForward = -Infinity;
    this.sprintRequested = false;
    this.jumpHeld = false;
    this.jumpCooldown = 0;
    this.jumpBuffer = 0;
    this.regenTicks = 0;
    this.lastGroundY = pos.y;
    this.attackCooldown = 0;
    this.consumeTime = 0;
    this.usingItem = false;
    this.bowDrawTicks = 0;
    this.fireTicks = 0;
  }
  get creative() {
    return this.mode === "Creative" || this.mode === "Spectator";
  }
  intersects(x, y, z, height = 1) {
    const p = this.pos,
      r = 0.3;
    return (
      height > 0 &&
      p.x + r > x &&
      p.x - r < x + 1 &&
      p.z + r > z &&
      p.z - r < z + 1 &&
      p.y + this.height > y &&
      p.y < y + height
    );
  }
  collides(x, y, z) {
    if (this.mode === "Spectator") return false;
    const r = this.width / 2,
      e = 1e-6;
    for (let bz = Math.floor(z - r + e); bz <= Math.floor(z + r - e); bz++)
      for (
        let by = Math.floor(y + e) - 1;
        by <= Math.floor(y + this.height - e);
        by++
      )
        for (let bx = Math.floor(x - r + e); bx <= Math.floor(x + r - e); bx++)
          if (
            isSolid(this.world.get(bx, by, bz)) ||
            this.world.get(bx, by, bz) === B.SNOW
          )
            for (const box of boxesFor(
              this.world,
              bx,
              by,
              bz,
              undefined,
              true,
            )) {
              if (
                x + r - e > bx + box[0] &&
                x - r + e < bx + box[3] &&
                y + this.height - e > by + box[1] &&
                y + e < by + box[4] &&
                z + r - e > bz + box[2] &&
                z - r + e < bz + box[5]
              )
                return true;
            }
    return false;
  }
  supported(x, y, z) {
    return this.collides(x, y - 0.6, z);
  }
  upwardClearance(maximum) {
    if (!this.collides(this.pos.x, this.pos.y + maximum, this.pos.z))
      return maximum;
    let lo = 0,
      hi = maximum;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (this.collides(this.pos.x, this.pos.y + mid, this.pos.z)) hi = mid;
      else lo = mid;
    }
    return lo;
  }
  move(axis, amount) {
    if (!amount) return;
    if (Math.abs(amount) > 0.45) {
      const n = Math.ceil(Math.abs(amount) / 0.4);
      for (let i = 0; i < n; i++) {
        this.move(axis, amount / n);
        if (this.vel[axis] === 0) break;
      }
      return;
    }
    // Blocks may land around a player. Sweep from the existing overlap so the
    // player can escape it while still colliding with new obstacles ahead.
    if (this.collides(this.pos.x, this.pos.y, this.pos.z)) {
      const moved = clipBodyMotion(
        this.world,
        this.pos,
        this.width,
        this.height,
        axis,
        amount,
      );
      this.pos[axis] += moved;
      if (Math.abs(moved - amount) > 1e-8) {
        this.vel[axis] = 0;
        if (axis === "y" && amount < 0) this.onGround = true;
      }
      return;
    }
    const next = { ...this.pos };
    next[axis] += amount;
    if (!this.collides(next.x, next.y, next.z)) {
      this.pos[axis] = next[axis];
      return;
    }
    if (axis !== "y" && this.onGround && !this.flying) {
      const rise = this.upwardClearance(0.6);
      const raised = { ...next, y: this.pos.y + rise };
      if (!this.collides(raised.x, raised.y, raised.z)) {
        this.pos = raised;
        this.move("y", -rise);
        return;
      }
    }
    let low = 0,
      high = 1;
    for (let i = 0; i < 16; i++) {
      const middle = (low + high) / 2,
        probe = { ...this.pos };
      probe[axis] += amount * middle;
      if (this.collides(probe.x, probe.y, probe.z)) high = middle;
      else low = middle;
    }
    this.pos[axis] +=
      amount * low -
      Math.sign(amount) * Math.min(0.00001, Math.abs(amount * low));
    this.vel[axis] = 0;
    if (axis === "y" && amount < 0) this.onGround = true;
  }

  tick(keys, settings = {}) {
    if (this.dead) return;
    this.prev = { ...this.pos };
    this.prevEye = this.eye;
    this.hurtTime = Math.max(0, this.hurtTime - 1);
    if (this.sleeping) {
      this.vel = { x: 0, y: 0, z: 0 };
      this.tickVitals(false, false);
      return;
    }
    this.attackCooldown = Math.min(
      1,
      this.attackCooldown +
        0.05 *
          (items[this.inventory.held?.id]?.tool === "sword"
            ? 1.6
            : items[this.inventory.held?.id]?.tool === "axe"
              ? 1
              : 4),
    );
    const wet = fluidImmersion(this.world, this.pos, this.width, this.height),
      hot = fluidImmersion(
        this.world,
        this.pos,
        this.width,
        this.height,
        B.LAVA,
      ),
      water = wet.depth > 0,
      lava = hot.depth > 0;
    // Java sprint-swimming: sprinting forward with the eyes underwater
    // starts it; it lasts while sprinting forward in water.
    const eyeInWater =
      this.world.get(this.pos.x, this.pos.y + this.eye, this.pos.z) === B.WATER;
    const forwardHeld = keys.has("KeyW");
    if (this.flying || !water) this.swimming = false;
    else if (this.swimming) this.swimming = this.sprintRequested && forwardHeld;
    else
      this.swimming =
        this.sprintRequested &&
        forwardHeld &&
        eyeInWater &&
        (this.creative || this.hunger > 6);
    this.sneaking =
      !this.swimming && (keys.has("ShiftLeft") || keys.has("ShiftRight"));
    this.height = this.swimming ? 0.6 : this.sneaking ? 1.5 : 1.8;
    // Releasing sneak (or leaving a swim) under a low ceiling must not force
    // the player into it: crouch if that fits, otherwise stay low.
    if (!this.swimming && this.collides(this.pos.x, this.pos.y, this.pos.z)) {
      const standing = this.height;
      this.height = 1.5;
      if (!this.collides(this.pos.x, this.pos.y, this.pos.z))
        this.sneaking = true;
      else if (this.lowPose) this.height = 0.6;
      else this.height = standing;
    }
    this.lowPose = this.height < 1;
    this.jumpCooldown = Math.max(0, this.jumpCooldown - 1);
    this.eye +=
      ((this.lowPose ? 0.4 : this.sneaking ? 1.27 : 1.62) - this.eye) * 0.5;
    if (
      keys.has("ControlLeft") ||
      keys.has("ControlRight") ||
      keys.has("Sprint")
    )
      this.sprintRequested = true;
    if (
      !keys.has("KeyW") ||
      this.sneaking ||
      this.usingItem ||
      (!this.creative && this.hunger <= 6)
    )
      this.sprintRequested = false;
    this.sprinting = this.sprintRequested;
    let forward = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0),
      strafe = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0),
      len = Math.hypot(forward, strafe);
    if (len > 1) {
      forward /= len;
      strafe /= len;
    }
    // Sprint-swimming settles near 5.6 blocks/s, as in Java.
    const speed = this.swimming
        ? 1
        : this.flying
          ? this.sprinting
            ? 2
            : 1
          : this.sneaking
            ? 0.3
            : this.sprinting
              ? 1.3
              : 1,
      acc = this.swimming
        ? 0.02806
        : this.flying
          ? 0.049
          : water || lava
            ? 0.02
            : this.onGround
              ? 0.098
              : 0.02;
    const dx =
        (strafe * Math.cos(this.yaw) - forward * Math.sin(this.yaw)) *
        acc *
        speed *
        (this.usingItem ? 0.2 : 1),
      dz =
        (-forward * Math.cos(this.yaw) - strafe * Math.sin(this.yaw)) *
        acc *
        speed *
        (this.usingItem ? 0.2 : 1);
    const friction = this.swimming
      ? 0.9
      : this.flying
        ? 0.91
        : lava
          ? 0.5
          : water
            ? 0.8
            : this.onGround
              ? 0.546
              : 0.91;
    // Java damps each tick's motion by the friction of the ground it was on
    // during that tick, so last tick's friction applies to the carried
    // velocity (a jump's sprint boost is damped by the ground it left).
    const carried = this.lastFriction ?? friction;
    this.lastFriction = friction;
    this.vel.x = this.vel.x * carried + dx;
    this.vel.z = this.vel.z * carried + dz;
    if (
      !this.flying &&
      this.onGround &&
      this.world.get(this.pos.x, this.pos.y - 0.1, this.pos.z) === B.SOUL_SAND
    ) {
      this.vel.x *= 0.4;
      this.vel.z *= 0.4;
    }
    if (!this.flying && water) {
      this.vel.x += wet.current.x;
      this.vel.z += wet.current.z;
    }
    this.autoJumped = false;
    const automatic =
      settings.autoJump &&
      !water &&
      !lava &&
      !keys.has("Space") &&
      !this.jumpBuffer &&
      shouldAutoJump(this, dx, dz);
    const space = keys.has("Space") || this.jumpBuffer > 0 || automatic;
    this.jumpBuffer = Math.max(0, this.jumpBuffer - 1);
    if (this.flying) {
      // Each tick adds 0.15 and vertical flight drag keeps 60%, settling at
      // 0.375 blocks/tick (7.5 blocks/s) like Java. Sprint is horizontal only.
      this.vel.y =
        this.vel.y * 0.6 + (space ? 0.15 : 0) - (this.sneaking ? 0.15 : 0);
    } else if (this.swimming) {
      // Swimmers follow their view up and down, but only rise while there
      // is water above their head, so they glide along the surface.
      const lookY = Math.sin(this.pitch),
        above = this.world.get(
          this.pos.x,
          this.pos.y + this.height + 0.1,
          this.pos.z,
        );
      const target = lookY > 0 && above !== B.WATER ? 0 : lookY * 0.2806;
      this.vel.y += (target - this.vel.y) * (lookY < -0.2 ? 0.085 : 0.06);
      this.vel.y *= 0.95;
    } else if (water || lava) {
      this.vel.y = this.vel.y * (lava ? 0.5 : 0.8) - 0.02;
      if (space) this.vel.y += 0.04;
      this.vel.y = clamp(this.vel.y, -0.2, 0.2);
    } else {
      if (space && this.onGround && this.jumpCooldown === 0) {
        this.jumpCooldown = 10;
        this.vel.y = 0.42;
        this.onGround = false;
        this.autoJumped = !!automatic;
        if (!this.creative) this.exhaustion += this.sprinting ? 0.2 : 0.05;
        if (this.sprinting) {
          this.vel.x -= Math.sin(this.yaw) * 0.2;
          this.vel.z -= Math.cos(this.yaw) * 0.2;
        }
      }
    }
    this.jumpHeld = space;
    if (!this.flying && water) this.vel.y += wet.current.y;
    const wasGround = this.onGround;
    this.onGround = false;
    if (this.sneaking && wasGround && !this.flying) {
      const reduce = (value) =>
        Math.sign(value) * Math.max(0, Math.abs(value) - 0.05);
      while (
        this.vel.x &&
        !this.supported(this.pos.x + this.vel.x, this.pos.y, this.pos.z)
      )
        this.vel.x = reduce(this.vel.x);
      while (
        this.vel.z &&
        !this.supported(this.pos.x, this.pos.y, this.pos.z + this.vel.z)
      )
        this.vel.z = reduce(this.vel.z);
      while (
        (this.vel.x || this.vel.z) &&
        !this.supported(
          this.pos.x + this.vel.x,
          this.pos.y,
          this.pos.z + this.vel.z,
        )
      ) {
        this.vel.x = reduce(this.vel.x);
        this.vel.z = reduce(this.vel.z);
      }
    }
    let inWeb = false;
    if (this.mode !== "Spectator")
      for (
        let x = Math.floor(this.pos.x - this.width / 2);
        x <= Math.floor(this.pos.x + this.width / 2);
        x++
      )
        for (
          let z = Math.floor(this.pos.z - this.width / 2);
          z <= Math.floor(this.pos.z + this.width / 2);
          z++
        )
          for (
            let y = Math.floor(this.pos.y);
            y <= Math.floor(this.pos.y + this.height - 0.001);
            y++
          )
            if (this.world.get(x, y, z, false) === B.COBWEB) inWeb = true;
    if (inWeb) {
      this.vel.x *= 0.25;
      this.vel.y *= 0.05;
      this.vel.z *= 0.25;
    }
    // Ladders (Java): slow falls to 0.15/tick and horizontal drift to 0.15;
    // sneaking holds the player in place.
    const climbing =
      !this.flying &&
      (blocks[this.world.get(this.pos.x, this.pos.y, this.pos.z, false)]
        ?.climbable ||
        blocks[this.world.get(this.pos.x, this.pos.y + 1, this.pos.z, false)]
          ?.climbable);
    if (climbing) {
      this.vel.x = clamp(this.vel.x, -0.15, 0.15);
      this.vel.z = clamp(this.vel.z, -0.15, 0.15);
      this.vel.y = Math.max(this.vel.y, this.sneaking ? 0 : -0.15);
    }
    const horizontalMotion = { x: this.vel.x, z: this.vel.z };
    this.move("y", this.vel.y);
    this.move("x", this.vel.x);
    this.move("z", this.vel.z);
    if (
      !this.flying &&
      (water || lava) &&
      space &&
      ((horizontalMotion.x && !this.vel.x) ||
        (horizontalMotion.z && !this.vel.z)) &&
      !this.collides(
        this.pos.x + horizontalMotion.x,
        this.pos.y + 0.6,
        this.pos.z + horizontalMotion.z,
      )
    )
      this.vel.y = 0.3;
    if (inWeb) {
      this.vel.x = 0;
      this.vel.y = 0;
      this.vel.z = 0;
    }
    // Pushing into the ladder or jumping climbs at 0.2 before gravity,
    // about 2.35 blocks/s.
    if (
      climbing &&
      (space ||
        (horizontalMotion.x && !this.vel.x) ||
        (horizontalMotion.z && !this.vel.z))
    )
      this.vel.y = 0.2;
    if (!this.flying && !water && !lava)
      this.vel.y = (this.vel.y - 0.08) * 0.98;
    // Lava dissipates accumulated falling distance while the body is immersed.
    if (lava)
      this.lastGroundY =
        this.pos.y + Math.max(0, this.lastGroundY - this.pos.y) * 0.5;
    if (this.onGround) {
      const fall = this.lastGroundY - this.pos.y;
      if (
        fall > 0.5 &&
        Math.random() < fall - 0.5 &&
        this.world.get(this.pos.x, this.pos.y - 0.1, this.pos.z) === B.FARMLAND
      )
        this.world.set(
          Math.floor(this.pos.x),
          Math.floor(this.pos.y - 0.1),
          Math.floor(this.pos.z),
          B.DIRT,
        );
      if (fall > 3 && !water)
        this.damage(Math.ceil(fall - 3), "hit the ground too hard");
      this.lastGroundY = this.pos.y;
    } else if (
      this.pos.y > this.lastGroundY ||
      water ||
      this.flying ||
      climbing
    )
      this.lastGroundY = this.pos.y;
    const distance = Math.hypot(
      this.pos.x - this.prev.x,
      this.pos.z - this.prev.z,
    );
    this.stats.distance += distance;
    if (!this.creative && this.sprinting) this.exhaustion += distance * 0.1;
    if (!this.creative && water) this.exhaustion += distance * 0.01;
    // Crossing the surface must hurt and ignite on this tick, not the next one.
    const nowWater =
        fluidImmersion(this.world, this.pos, this.width, this.height).depth > 0,
      nowLava =
        fluidImmersion(this.world, this.pos, this.width, this.height, B.LAVA)
          .depth > 0;
    this.tickVitals(nowWater, nowLava);
  }
  tickVitals(water, lava) {
    if (water || this.creative) this.fireTicks = 0;
    else {
      if (lava) this.fireTicks = Math.max(this.fireTicks, 300);
      for (
        let y = Math.floor(this.pos.y);
        y <= Math.floor(this.pos.y + this.height);
        y++
      )
        if (this.world.get(this.pos.x, y, this.pos.z, false) === B.FIRE)
          this.fireTicks = Math.max(this.fireTicks, 160);
      if (this.fireTicks > 0 && !this.sleeping) {
        this.fireTicks--;
        if (this.fireTicks % 20 === 0) this.damage(1, "burned to death");
      }
    }
    if (suffocating(this.world, this.pos, this.eye, this.width))
      this.damage(1, "suffocated in a wall");
    const submerged = fluidAtPoint(
      this.world,
      this.pos.x,
      this.pos.y + this.eye,
      this.pos.z,
    );
    if (submerged && !this.sleeping) {
      this.air--;
      if (this.air <= -20) {
        this.air = 0;
        this.damage(2, "drowned");
      }
    } else this.air = Math.min(300, this.air + 4);
    if (lava && !this.sleeping) this.damage(4, "tried to swim in lava");
    if (this.pos.y < (this.world.minY ?? -64) - 64)
      this.damage(4, "fell out of the world");
    if (this.creative) {
      this.health = 20;
      this.hunger = 20;
      return;
    }
    while (this.exhaustion >= 4) {
      this.exhaustion -= 4;
      if (this.saturation > 0)
        this.saturation = Math.max(0, this.saturation - 1);
      else if (this.world.meta.difficulty !== "Peaceful")
        this.hunger = Math.max(0, this.hunger - 1);
    }
    // Java: a full bar with saturation heals every half second, otherwise
    // 18+ hunger heals every 4 seconds.
    if (this.hunger >= 18 && this.health < 20) {
      this.regenTicks++;
      if (
        this.regenTicks >= (this.hunger === 20 && this.saturation > 0 ? 10 : 80)
      ) {
        this.health = Math.min(20, this.health + 1);
        this.exhaustion += 6;
        this.regenTicks = 0;
      }
    } else if (this.hunger === 0) {
      this.regenTicks++;
      if (this.regenTicks >= 80) {
        // Starving stops at 5 hearts on Easy and half a heart on Normal.
        const floor = { Easy: 10, Normal: 1, Hard: 0 }[
          this.world.meta.difficulty
        ];
        if (this.health > (floor ?? 1)) this.damage(1, "starved to death");
        this.regenTicks = 0;
      }
    } else this.regenTicks = 0;
    if (this.world.meta.difficulty === "Peaceful") {
      if (this.world.tickCount % 20 === 0) {
        this.health = Math.min(20, this.health + 1);
        this.hunger = Math.min(20, this.hunger + 1);
      }
    }
  }
  damage(n, cause = "was slain") {
    if (this.creative || this.hurtTime || this.dead) return;
    if (
      [
        "was slain",
        "was slain by Ender Dragon",
        "was killed by [Intentional Game Design]",
        "was blown up",
        "was blown up by a Creeper",
        "tried to swim in lava",
        "was fireballed",
        "was shot by Skeleton",
      ].includes(cause)
    ) {
      const rawDamage = n;
      const armor = this.inventory.armor.reduce(
          (sum, s) => sum + (items[s?.id]?.armor || 0),
          0,
        ),
        toughness = this.inventory.armor.reduce(
          (sum, s) => sum + (items[s?.id]?.toughness || 0),
          0,
        );
      n *=
        1 -
        Math.min(20, Math.max(armor / 5, armor - n / (2 + toughness / 4))) / 25;
      for (let i = 0; i < 4; i++) {
        const s = this.inventory.armor[i];
        if (s?.durability) {
          s.durability -= Math.max(1, Math.floor(rawDamage / 4));
          if (s.durability <= 0) this.inventory.armor[i] = null;
        }
      }
    }
    this.health = Math.max(0, this.health - n);
    // Java: every hit taken costs 0.1 exhaustion.
    this.exhaustion += 0.1;
    this.hurtSequence = (this.hurtSequence || 0) + 1;
    this.hurtTime = 10;
    this.deathCause = cause;
    if (this.health === 0) this.dead = true;
  }
  respawn() {
    const spawn = respawnPosition(this.world, this);
    this.dead = false;
    this.sleeping = null;
    this.height = 1.8;
    this.eye = this.prevEye = 1.62;
    this.pos = spawn.position;
    this.prev = { ...this.pos };
    this.renderPos = { ...this.pos };
    this.vel = { x: 0, y: 0, z: 0 };
    this.health = 20;
    this.hunger = 20;
    this.saturation = 5;
    this.exhaustion = 0;
    this.air = 300;
    this.fireTicks = 0;
    this.lastGroundY = this.pos.y;
    this.fallStart = this.pos.y;
    this.hurtTime = 20;
    if (spawn.bed) {
      this.yaw = Math.atan2(
        -(spawn.bed.head.x + 0.5 - this.pos.x),
        -(spawn.bed.head.z + 0.5 - this.pos.z),
      );
      this.pitch = 0;
    }
    return spawn;
  }
  spacePress(now = performance.now()) {
    this.jumpBuffer = 2;
    if (this.creative && now - this.lastSpace < 300) {
      this.flying = !this.flying;
      this.vel.y = 0;
      this.lastGroundY = this.pos.y;
    }
    this.lastSpace = now;
  }
  forwardPress(now = performance.now()) {
    if (now - this.lastForward < 350) this.sprintRequested = true;
    this.lastForward = now;
  }
  eat() {
    const s = this.inventory.held,
      it = items[s?.id];
    if (!it?.food || (this.hunger >= 20 && !this.creative)) return false;
    this.hunger = Math.min(20, this.hunger + it.food);
    this.saturation = Math.min(this.hunger, this.saturation + it.saturation);
    if (!this.creative) {
      this.inventory.removeSelected();
      if (["beetroot_soup", "mushroom_stew"].includes(s.id))
        this.inventory.add("bowl");
    }
    return true;
  }
  serialize() {
    const position = this.sleeping
      ? bedWakePosition(
          this.world,
          this,
          this.sleeping,
          this.respawnBed?.yaw,
        ) || this.spawn
      : this.pos;
    const yaw = this.sleeping
      ? Math.atan2(
          -(this.sleeping.head.x + 0.5 - position.x),
          -(this.sleeping.head.z + 0.5 - position.z),
        )
      : this.yaw;
    return {
      pos: position,
      yaw,
      pitch: this.sleeping ? 0 : this.pitch,
      spawn: this.spawn,
      respawnBed: this.respawnBed,
      portalCooldown: this.portalCooldown || 0,
      enderPearlCooldown: this.enderPearlCooldown || 0,
      fireTicks: this.fireTicks || 0,
      dimension: this.world.dimension,
      mode: this.mode,
      flying: this.flying,
      health: this.health,
      hunger: this.hunger,
      saturation: this.saturation,
      exhaustion: this.exhaustion,
      air: this.air,
      xp: this.xp,
      seenCredits: !!this.seenCredits,
      deathScore: this.deathScore,
      deathCause: this.deathCause,
      deathLooted: this.deathLooted,
      inventory: this.inventory.serialize(),
      stats: this.stats,
    };
  }
  restore(d) {
    Object.assign(this, d);
    this.inventory = new Inventory();
    this.inventory.restore(d.inventory);
    this.vel = { x: 0, y: 0, z: 0 };
    this.prev = { ...this.pos };
    this.dead = this.health <= 0;
    this.lastGroundY = this.pos.y;
  }
}
