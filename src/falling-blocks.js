import { B, blocks } from "./blocks.js";
import { snowLayers } from "./snow-state.js";
import { bodyCollides, clipBodyMotion } from "./body-collision.js";

const width = 0.98,
  height = 0.98;
export function gravityReplaceable(world, x, y, z) {
  const id = world.get(x, y, z);
  return (
    id === 0 ||
    !!blocks[id]?.fluid ||
    id === B.TALL_GRASS ||
    id === B.DEAD_BUSH ||
    (id === B.SNOW && snowLayers(world.states.get(`${x},${y},${z}`)) === 1)
  );
}

export class FallingBlocks {
  constructor(world) {
    this.world = world;
    this.entries = [];
    this.nextId = 1;
  }
  start(x, y, z) {
    const block = this.world.get(x, y, z);
    if (!blocks[block]?.gravity || !gravityReplaceable(this.world, x, y - 1, z))
      return false;
    this.world.set(x, y, z, 0);
    const pos = { x: x + 0.5, y: y + 0.01, z: z + 0.5 };
    this.entries.push({
      id: this.nextId++,
      block,
      pos,
      prev: { ...pos },
      vel: { x: 0, y: 0, z: 0 },
      age: 0,
    });
    return true;
  }
  drop(e) {
    if (this.world.meta.doEntityDrops !== false)
      this.world.onDrop?.(e.block, { ...e.pos, y: e.pos.y + height / 2 }, 1);
  }
  tick() {
    const survivors = [];
    for (const e of this.entries) {
      e.prev = { ...e.pos };
      e.age++;
      e.vel.y -= 0.04;
      let landed = false;
      for (const axis of ["y", "x", "z"]) {
        const requested = e.vel[axis];
        const moved = clipBodyMotion(
          this.world,
          e.pos,
          width,
          height,
          axis,
          requested,
        );
        e.pos[axis] += moved;
        if (Math.abs(moved - requested) > 1e-8) {
          if (axis === "y" && requested < 0) landed = true;
          e.vel[axis] = 0;
        }
      }
      e.vel.x *= 0.99;
      e.vel.y *= 0.98;
      e.vel.z *= 0.99;
      if (landed) {
        const x = Math.floor(e.pos.x),
          y = Math.floor(e.pos.y + 0.00001),
          z = Math.floor(e.pos.z);
        // A cell at a partial surface can already contain a slab/snow/torch.
        // Even an empty cell may overlap a fence extending from underneath.
        if (
          y >= -64 &&
          y <= 319 &&
          gravityReplaceable(this.world, x, y, z) &&
          !gravityReplaceable(this.world, x, y - 1, z) &&
          !bodyCollides(this.world, { x: x + 0.5, y, z: z + 0.5 }, 1, 1)
        )
          this.world.set(x, y, z, e.block);
        else this.drop(e);
      } else if (
        e.age > 600 ||
        (e.age > 100 && (e.pos.y < -64 || e.pos.y > 320))
      ) {
        this.drop(e);
      } else survivors.push(e);
    }
    this.entries = survivors;
  }
  serialize() {
    return {
      nextId: this.nextId,
      entries: this.entries.map(({ prev, ...e }) => ({
        ...e,
        pos: { ...e.pos },
        vel: { ...e.vel },
      })),
    };
  }
  restore(saved) {
    this.entries = (saved?.entries || [])
      .filter(
        (e) =>
          blocks[e.block]?.gravity &&
          [
            e.pos?.x,
            e.pos?.y,
            e.pos?.z,
            e.vel?.x,
            e.vel?.y,
            e.vel?.z,
            e.age,
            e.id,
          ].every(Number.isFinite),
      )
      .map((e) => ({
        ...e,
        pos: { ...e.pos },
        prev: { ...e.pos },
        vel: { ...e.vel },
      }));
    this.nextId = Math.max(
      saved?.nextId || 1,
      ...this.entries.map((e) => e.id + 1),
    );
  }
}
