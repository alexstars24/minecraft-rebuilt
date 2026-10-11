import { World } from "./world.js";
import { dimensionType } from "./dimension-types.js";

const sharedKeys = [
  "difficulty",
  "doDaylightCycle",
  "doWeatherCycle",
  "randomTickSpeed",
  "snowAccumulationHeight",
  "waterSourceConversion",
  "lavaSourceConversion",
  "playersNetherPortalDefaultDelay",
  "playersNetherPortalCreativeDelay",
];

// One save identity and player, with independent block/entity simulation records.
// Only the currently visited dimension retains generated chunks in memory.
export class Dimensions {
  constructor(world) {
    this.world = world;
    this.active = world.dimension;
    this.meta = { ...world.meta };
    this.records = new Map();
  }
  static restore(save) {
    const id =
      save.dimensions && save.dimensions[save.activeDimension]
        ? save.activeDimension
        : "overworld";
    const record = save.dimensions?.[id] || save;
    const world = new World({ ...record.meta, dimension: id });
    world.restore(record);
    const session = new Dimensions(world);
    session.meta = { ...save.meta };
    for (const [dimension, data] of Object.entries(
      save.dimensions || { overworld: save },
    ))
      session.records.set(dimension, structuredClone(data));
    return session;
  }
  capture() {
    for (const key of sharedKeys)
      if (this.world.meta[key] !== undefined)
        this.meta[key] = this.world.meta[key];
    this.meta.time = this.world.time;
    this.meta.day = this.world.day;
    const record = structuredClone(this.world.serialize());
    this.records.set(this.active, record);
    return record;
  }
  destination(id) {
    id = dimensionType(id).id;
    if (id === this.active) return this.world;
    const record = this.records.get(id);
    const meta = {
      ...this.meta,
      ...record?.meta,
      dimension: id,
      time: this.world.time,
      day: this.world.day,
    };
    // Entities/projectiles are local, never inherit the currently active set.
    if (!record) {
      delete meta.entities;
      delete meta.projectiles;
      delete meta.weatherState;
      delete meta.randomState;
      meta.weather = "clear";
    }
    for (const key of sharedKeys)
      if (this.world.meta[key] !== undefined) meta[key] = this.world.meta[key];
    const world = new World(meta);
    if (record) world.restore({ ...record, meta });
    return world;
  }
  enter(world) {
    this.capture();
    this.world = world;
    this.active = world.dimension;
  }
  serialize() {
    this.capture();
    const overworld = this.records.get("overworld");
    return {
      // Preserve the root metadata consumed by the world selection screen.
      meta: { ...overworld?.meta, ...this.meta, dimension: "overworld" },
      format: 2,
      activeDimension: this.active,
      dimensions: Object.fromEntries(this.records),
    };
  }
}
