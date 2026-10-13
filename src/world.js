import { B, blocks, isSolid } from "./blocks.js";
import { Noise, hash, seedHash, clamp } from "./math.js";
import { updateFluid, fluidDelay, coolLava } from "./fluids.js";
import { updateSnowSupport, snowSupported } from "./snow.js";
import { skyOpacity, hasCurrentLighting } from "./lighting.js";
import { randomTickBlock, updatePlantSupport } from "./agriculture.js";
import {
  WeatherState,
  blocksPrecipitation,
  accumulateSnow,
  precipitationKind,
} from "./weather.js";
import { boxesFor } from "./shapes.js";
import { FallingBlocks } from "./falling-blocks.js";
import { dimensionType } from "./dimension-types.js";
import { netherBiome, netherSurface, generateNetherSteps } from "./nether.js";
import { endHeight, generateEndSteps } from "./end.js";
import { updatePortal } from "./portals.js";
import { generateStrongholds } from "./strongholds.js";
import { updateWallTorches } from "./torches.js";
import { generateVillages, nearVillage } from "./villages.js";
import {
  updateLeafDistance,
  treePattern,
  scheduleLeafUpdates,
} from "./trees.js";
export const SIZE = 16,
  MIN_Y = -64,
  MAX_Y = 319,
  HEIGHT = MAX_Y - MIN_Y + 1,
  SEA = 62;
export const chunkKey = (x, z) => `${x},${z}`;
export const index = (x, y, z) => ((y - MIN_Y) * 16 + z) * 16 + x;
export class World {
  constructor(meta = {}) {
    this.meta = meta;
    this.dimension = dimensionType(meta.dimension).id;
    this.type = dimensionType(this.dimension);
    this.minY = this.type.minY;
    this.maxY = this.type.maxY;
    this.hasSky = this.type.sky;
    this.seed = seedHash(meta.seed || "Minecraft");
    this.n = new Noise(this.seed);
    this.chunks = new Map();
    this.edits = new Map();
    this.dirty = new Set();
    this.containers = new Map();
    this.states = new Map();
    this.time = meta.time ?? 1000;
    this.day = meta.day ?? 0;
    this.fluidQueue = [];
    this.fluidPending = new Map();
    this.fluidLevels = new Map();
    this.tickCount = 0;
    this.falling = new FallingBlocks(this);
    this.changeCount = 0;
    this.randomState = meta.randomState ?? this.seed ^ 0x51f15e;
    this.weatherState = new WeatherState(meta, () => this.random());
  }
  get weather() {
    return this.weatherState.type;
  }
  set weather(type) {
    this.weatherState.set(type);
  }
  biome(x, z) {
    if (this.dimension === "nether") return netherBiome(this, x, z);
    if (this.dimension === "end")
      return Math.hypot(x, z) < 1000 ? "The End" : "End Highlands";
    if (this.meta.type === "Superflat") return "Plains";
    // Fractional offsets: at whole-number noise coordinates every octave hit
    // a lattice point, which made the spawn area unusually hot or cold.
    const temp = this.n.fbm(x / 330 + 100.37, z / 330 + 0.61, 3),
      wet = this.n.fbm(x / 270 - 299.58, z / 270 + 0.29, 3);
    // Thresholds keep land shares near Java's: desert and snowy plains are
    // each well under a tenth of the land, plains and forests dominate.
    return temp > 0.35
      ? "Desert"
      : temp > 0.15 && wet < -0.02
        ? "Savanna"
        : temp < -0.36
          ? "Snowy Plains"
          : temp < -0.2
            ? "Taiga"
            : wet > 0.12
              ? "Forest"
              : wet > 0.025
                ? "Birch Forest"
                : "Plains";
  }
  column(x, z) {
    if (this.dimension === "nether")
      return { height: netherSurface(this, x, z), biome: this.biome(x, z) };
    if (this.dimension === "end")
      return {
        height: endHeight(this, x, z) > 1 ? 66 : 0,
        biome: this.biome(x, z),
      };
    if (this.meta.type === "Superflat") return { height: 3, biome: "Plains" };
    const n = this.n,
      continent = n.fbm(x / 190, z / 190, 4),
      hills = n.fbm(x / 48 + 70, z / 48 - 20, 4),
      ridge = Math.max(0, n.fbm(x / 130 - 55, z / 130 + 80, 3) - 0.13);
    const river = Math.abs(n.n2(x / 115 + 900, z / 115 + 900));
    let h = 65 + continent * 28 + hills * 10 + ridge * 90;
    if (river < 0.23) {
      const blend = 1 - river / 0.23;
      h += (Math.min(h, 59 + river * 90) - h) * blend * blend * (3 - 2 * blend);
    }
    return { height: clamp(Math.floor(h), 42, 130), biome: this.biome(x, z) };
  }
  generate(cx, cz) {
    const iterator = this.generateSteps(cx, cz);
    for (;;) {
      const step = iterator.next();
      if (step.done) return step.value;
    }
  }
  *generateSteps(cx, cz) {
    const key = chunkKey(cx, cz);
    // Post-generation support checks read the already published chunk while
    // the generator is finishing; they must not re-enter its active iterator.
    if (this.chunks.has(key)) return this.chunks.get(key);
    this.generationJobs ??= new Map();
    let job = this.generationJobs.get(key);
    if (!job) {
      job = { iterator: this.generateTerrainSteps(cx, cz), done: false };
      this.generationJobs.set(key, job);
    }
    // Synchronous collision queries can finish the same pending job. Never
    // publish partly generated terrain or overwrite a player's intervening edit.
    while (!job.done) {
      const step = job.iterator.next();
      if (step.done) {
        job.done = true;
        this.generationJobs.delete(key);
        return step.value;
      }
      yield;
    }
    if (job.cancelled) return yield* this.generateSteps(cx, cz);
    return this.chunks.get(key);
  }
  *generateTerrainSteps(cx, cz) {
    const key = chunkKey(cx, cz);
    if (this.chunks.has(key)) return this.chunks.get(key);
    if (this.dimension !== "overworld")
      return yield* this.generateDimensionSteps(cx, cz);
    const data = new Uint16Array(16 * 16 * HEIGHT),
      tops = new Int16Array(256),
      biomes = [],
      randomSections = new Set();
    const n = this.n,
      seed = this.seed;
    const rawSet = (wx, y, wz, id) => {
      const x = wx - cx * 16,
        z = wz - cz * 16;
      if (x >= 0 && x < 16 && z >= 0 && z < 16 && y >= MIN_Y && y <= MAX_Y) {
        data[index(x, y, z)] = id;
        const existingChunk = this.chunks.get(key);
        if (existingChunk?.weatherValid)
          existingChunk.weatherValid[z * 16 + x] = 0;
        if (blocks[id]?.randomTick)
          randomSections.add(Math.floor((y - MIN_Y) / 16));
      }
    };
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        if ((x & 3) === 0) yield;
        const wx = cx * 16 + x,
          wz = cz * 16 + z,
          { height: h, biome } = this.column(wx, wz);
        tops[z * 16 + x] = h;
        biomes[z * 16 + x] = biome;
        for (let y = MIN_Y; y <= Math.max(SEA, h); y++) {
          let id = 0;
          if (this.meta.type === "Superflat") {
            id =
              y === 0
                ? B.BEDROCK
                : y > 0 && y < 3
                  ? B.DIRT
                  : y === 3
                    ? B.GRASS
                    : 0;
          } else if (y <= MIN_Y + Math.floor(hash(wx, y, wz, seed) * 4))
            id = B.BEDROCK;
          else if (y > h) id = B.WATER;
          else if (y === h)
            id = biome === "Desert" || h < SEA + 2 ? B.SAND : B.GRASS;
          else if (y > h - 4)
            id = biome === "Desert" || h < SEA + 2 ? B.SAND : B.DIRT;
          else if (biome === "Desert" && y > h - 8) id = B.SANDSTONE;
          else {
            id = y < 0 ? B.DEEPSLATE : B.STONE;
            const cave =
              y < h - 5 &&
              y > -60 &&
              ((Math.abs(n.n3(wx * 0.038, y * 0.052, wz * 0.038)) < 0.062 &&
                Math.abs(n.n3(wx * 0.06 + 600, y * 0.045, wz * 0.06 - 400)) <
                  0.15) ||
                (y < h - 12 &&
                  n.n3(wx * 0.028 - 200, y * 0.04, wz * 0.028 + 500) > 0.56));
            if (cave) id = y < -54 ? B.LAVA : 0;
            else {
              const ore = hash(wx, y, wz, seed + 56);
              if (ore < 0.025 && y > 0) id = B.COAL_ORE;
              else if (ore < 0.041 && y < 65) id = B.IRON_ORE;
              else if (ore < 0.049 && y > 0 && y < 64) id = B.COPPER_ORE;
              else if (ore < 0.053 && y < 32) id = B.GOLD_ORE;
              else if (ore < 0.056 && y < 16) id = B.REDSTONE_ORE;
              else if (ore < 0.058 && y < 0) id = B.DIAMOND_ORE;
              else if (ore < 0.06 && y < 30) id = B.LAPIS_ORE;
            }
          }
          data[index(x, y, z)] = id;
          if (blocks[id]?.randomTick)
            randomSections.add(Math.floor((y - MIN_Y) / 16));
        }
        if (h >= SEA + 2 && h < 128 && this.meta.type !== "Superflat") {
          const r = hash(wx, 0, wz, seed + 2);
          if (precipitationKind(this, wx, h + 1, wz) === "snow")
            rawSet(wx, h + 1, wz, B.SNOW);
          else if (biome === "Desert") {
            if (r < 0.018)
              for (let y = 1; y < 2 + Math.floor(r * 100); y++)
                rawSet(wx, h + y, wz, B.CACTUS);
            else if (r < 0.035) rawSet(wx, h + 1, wz, B.DEAD_BUSH);
          } else if (r < 0.16) rawSet(wx, h + 1, wz, B.TALL_GRASS);
          else if (r < 0.167) rawSet(wx, h + 1, wz, B.POPPY);
          else if (r < 0.174) rawSet(wx, h + 1, wz, B.DANDELION);
        }
      }
    // Check an expanded region, so tree canopies agree at every chunk boundary.
    if (this.meta.type !== "Superflat")
      for (let wz = cz * 16 - 5; wz < cz * 16 + 21; wz++)
        for (let wx = cx * 16 - 5; wx < cx * 16 + 21; wx++) {
          if ((wx & 7) === 0) yield;
          const { height: h, biome } = this.column(wx, wz);
          const density =
            biome === "Forest"
              ? 0.052
              : biome === "Birch Forest"
                ? 0.036
                : biome === "Taiga"
                  ? 0.042
                  : biome === "Savanna"
                    ? 0.008
                    : biome === "Desert"
                      ? 0
                      : 0.0055;
          if (h <= SEA + 2 || hash(wx, 0, wz, seed + 100) > density) continue;
          if (this.meta.structures !== false && nearVillage(this, wx, wz))
            continue;
          const birch =
              biome === "Birch Forest" || hash(wx, 0, wz, seed + 101) > 0.8,
            spruce = biome === "Taiga",
            acacia = biome === "Savanna";
          const species = spruce
              ? "spruce"
              : acacia
                ? "acacia"
                : birch
                  ? "birch"
                  : "oak",
            height =
              (spruce ? 6 : birch || acacia ? 5 : 4) +
              Math.floor(hash(wx, 1, wz, seed) * 3);
          let sequence = 0;
          for (const cell of treePattern(species, height, () =>
            hash(wx, ++sequence, wz, seed + 102),
          )) {
            const x = wx + cell.x,
              y = h + 1 + cell.y,
              z = wz + cell.z,
              lx = x - cx * 16,
              lz = z - cz * 16;
            if (
              lx < 0 ||
              lx >= 16 ||
              lz < 0 ||
              lz >= 16 ||
              y < MIN_Y ||
              y > MAX_Y
            )
              continue;
            const existing = blocks[data[index(lx, y, lz)]];
            // A neighboring canopy must not cut through a trunk or hillside.
            if (existing?.log && blocks[cell.id]?.leaf) continue;
            if (existing?.solid && !existing.leaf && !existing.log) continue;
            rawSet(x, y, z, cell.id);
            // Natural trunks begin on dirt, as grown saplings already do.
            // Leaving thousands of covered grass blocks to decay after spawn
            // otherwise keeps entire forest chunks rebuilding for minutes.
            if (
              blocks[cell.id]?.log &&
              y > MIN_Y &&
              data[index(lx, y - 1, lz)] === B.GRASS
            )
              rawSet(x, y - 1, z, B.DIRT);
            if (
              cell.axis &&
              cell.axis !== "y" &&
              x >= cx * 16 &&
              x < cx * 16 + 16 &&
              z >= cz * 16 &&
              z < cz * 16 + 16
            ) {
              const pos = `${x},${y},${z}`;
              if (!this.states.has(pos) && !this.edits.has(pos))
                this.states.set(pos, { axis: cell.axis });
            }
          }
        }
    // Granite, diorite and andesite replace stone in blobs (Java: about two
    // 64-block blobs of each per chunk between y 0 and 60). Blobs from the
    // neighboring chunks are applied too, so they cross chunk borders.
    if (this.meta.type !== "Superflat")
      for (let nz = cz - 1; nz <= cz + 1; nz++)
        for (let nx = cx - 1; nx <= cx + 1; nx++)
          for (const [k, rock] of [B.GRANITE, B.DIORITE, B.ANDESITE].entries())
            for (let n = 0; n < 2; n++) {
              const r = (i) => hash(nx, k * 8 + n * 3 + i, nz, seed + 700),
                bx = nx * 16 + r(0) * 16,
                by = r(1) * 60,
                bz = nz * 16 + r(2) * 16,
                radius = 2 + r(3) * 1.6;
              for (let y = Math.floor(by - radius); y <= by + radius; y++)
                for (let z = Math.floor(bz - radius); z <= bz + radius; z++)
                  for (let x = Math.floor(bx - radius); x <= bx + radius; x++) {
                    const lx = x - cx * 16,
                      lz = z - cz * 16;
                    if (lx < 0 || lx > 15 || lz < 0 || lz > 15 || y < 0)
                      continue;
                    const d =
                      ((x + 0.5 - bx) ** 2 + (z + 0.5 - bz) ** 2) /
                        radius ** 2 +
                      (y + 0.5 - by) ** 2 / (radius * 0.75) ** 2;
                    if (d > 1) continue;
                    const at = index(lx, y, lz);
                    if (data[at] === B.STONE) data[at] = rock;
                  }
            }
    const ch = {
      cx,
      cz,
      data,
      tops,
      biomes,
      randomSections,
      mesh: null,
      version: 0,
    };
    this.chunks.set(key, ch);
    if (this.meta.structures !== false) {
      if (this.meta.type !== "Superflat") this.structures(cx, cz, rawSet);
      generateStrongholds(this, cx, cz, rawSet);
    }
    // Coat exposed canopies and structure roofs after their blocks exist. Doing
    // this before trees left snowy forests with bare leaf tops.
    if (this.meta.type !== "Superflat") {
      for (let z = 0; z < 16; z++)
        for (let x = 0; x < 16; x++) {
          const wx = cx * 16 + x,
            wz = cz * 16 + z;
          if (precipitationKind(this, wx, MAX_Y, wz) !== "snow") continue;
          const surface = this.precipitationSurface(wx, wz);
          const y = surface.y + 1;
          if (y > MAX_Y || precipitationKind(this, wx, y, wz) !== "snow")
            continue;
          if (!this.get(wx, y, wz, false) && snowSupported(this, wx, y, wz))
            rawSet(wx, y, wz, B.SNOW);
        }
    }
    for (const [pos, id] of this.edits) {
      const [x, y, z] = pos.split(",").map(Number);
      if (Math.floor(x / 16) === cx && Math.floor(z / 16) === cz)
        rawSet(x, y, z, id);
    }
    for (const [pos, id] of this.edits) {
      const [x, y, z] = pos.split(",").map(Number);
      if (Math.floor(x / 16) !== cx || Math.floor(z / 16) !== cz) continue;
      if (id === B.SNOW) updateSnowSupport(this, x, y, z);
      if (this.get(x, y + 1, z, false) === B.SNOW)
        updateSnowSupport(this, x, y + 1, z);
    }
    this.dirty.add(key);
    return ch;
  }
  *generateDimensionSteps(cx, cz) {
    const key = chunkKey(cx, cz),
      ch = {
        cx,
        cz,
        data: new Uint16Array(16 * 16 * HEIGHT),
        tops: new Int16Array(256),
        biomes: [],
        randomSections: new Set(),
        mesh: null,
        version: 0,
      };
    const set = (x, y, z, id) => {
      const lx = x - cx * 16,
        lz = z - cz * 16;
      if (
        lx < 0 ||
        lx >= 16 ||
        lz < 0 ||
        lz >= 16 ||
        y < this.minY ||
        y > this.maxY
      )
        return;
      ch.data[index(lx, y, lz)] = id;
      if (blocks[id]?.randomTick)
        ch.randomSections.add(Math.floor((y - MIN_Y) / 16));
    };
    yield* (
      this.dimension === "nether" ? generateNetherSteps : generateEndSteps
    )(this, cx, cz, set);
    this.chunks.set(key, ch);
    for (const [pos, id] of this.edits) set(...pos.split(",").map(Number), id);
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const wx = cx * 16 + x,
          wz = cz * 16 + z;
        ch.biomes[z * 16 + x] = this.biome(wx, wz);
        let y = this.dimension === "nether" ? 120 : this.maxY;
        while (y > this.minY && !isSolid(ch.data[index(x, y, z)])) y--;
        ch.tops[z * 16 + x] = y;
      }
    this.dirty.add(key);
    return ch;
  }
  structures(cx, cz, set) {
    const setState = (x, y, z, state) => {
      if (Math.floor(x / 16) !== cx || Math.floor(z / 16) !== cz) return;
      const key = `${x},${y},${z}`;
      if (!this.states.has(key) && !this.edits.has(key))
        this.states.set(key, state);
    };
    generateVillages(this, cx, cz, set, setState);
  }
  get(x, y, z, generate = true) {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    if (y < this.minY) return 0;
    if (y > this.maxY) return 0;
    const cx = Math.floor(x / 16),
      cz = Math.floor(z / 16),
      ch =
        this.chunks.get(chunkKey(cx, cz)) ||
        (generate ? this.generate(cx, cz) : null);
    return ch ? ch.data[index(x - cx * 16, y, z - cz * 16)] : 0;
  }
  set(x, y, z, id, record = true, fluidDepth = undefined) {
    if (y < this.minY || y > this.maxY) return false;
    const cx = Math.floor(x / 16),
      cz = Math.floor(z / 16),
      ch = this.generate(cx, cz);
    const pos = `${x},${y},${z}`;
    const i = index(x - cx * 16, y, z - cz * 16),
      previous = ch.data[i],
      previousState = this.states.get(pos);
    ch.data[i] = id;
    if (ch.weatherValid) ch.weatherValid[(z - cz * 16) * 16 + x - cx * 16] = 0;
    if (blocks[id]?.randomTick)
      ch.randomSections.add(Math.floor((y - MIN_Y) / 16));
    if (previous !== id && this.containers.has(pos)) {
      const container = this.containers.get(pos);
      this.containers.delete(pos);
      for (const stack of container.slots)
        if (stack)
          this.onDrop?.(
            stack.id,
            { x: x + 0.5, y: y + 0.5, z: z + 0.5 },
            stack.count,
            stack.durability === undefined
              ? {}
              : { durability: stack.durability },
          );
    }
    if (previous !== id) {
      const half = blocks[previous];
      if (half?.doorUpper && this.get(x, y + 1, z) === half.doorUpper)
        this.set(x, y + 1, z, 0);
      if (half?.doorLower && this.get(x, y - 1, z) === half.doorLower)
        this.set(x, y - 1, z, 0);
      if (blocks[previous]?.shape === "bed" && previousState?.partner) {
        const [px, py, pz] = previousState.partner;
        if (blocks[this.get(px, py, pz)]?.shape === "bed")
          this.set(px, py, pz, 0);
      }
    }
    this.fluidLevels.delete(pos);
    if (blocks[id]?.fluid && fluidDepth !== undefined)
      this.fluidLevels.set(
        pos,
        Math.max(0, Math.min(15, Math.floor(fluidDepth))),
      );
    this.states.delete(pos);
    if (previous !== id) this.fluidPending.delete(pos);
    if (
      blocks[previous]?.log ||
      blocks[previous]?.leaf ||
      blocks[id]?.log ||
      blocks[id]?.leaf
    )
      scheduleLeafUpdates(this, x, y, z);
    ch.version++;
    if (record) {
      this.edits.set(`${x},${y},${z}`, id);
      this.changeCount++;
    }
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++)
        this.dirty.add(chunkKey(cx + dx, cz + dz));
    for (const [dx, dy, dz] of [
      [0, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
    ])
      this.schedule(x + dx, y + dy, z + dz);
    if (previous !== id && this.get(x, y + 1, z) === B.SNOW)
      updateSnowSupport(this, x, y + 1, z);
    if (previous !== id && blocks[this.get(x, y + 1, z)]?.plant)
      updatePlantSupport(this, x, y + 1, z, this.get(x, y + 1, z));
    if (previous !== id) updateWallTorches(this, x, y, z);
    // A ladder whose wall is gone drops as an item.
    if (previous !== id && !isSolid(id))
      [
        [0, -1],
        [-1, 0],
        [0, 1],
        [1, 0],
      ].forEach(([dx, dz], facing) => {
        const lx = x - dx,
          lz = z - dz;
        if (
          this.get(lx, y, lz, false) === B.LADDER &&
          (this.states.get(`${lx},${y},${lz}`)?.facing || 0) === facing
        ) {
          this.set(lx, y, lz, 0);
          this.onDrop?.(
            B.LADDER,
            { x: lx + 0.5, y: y + 0.5, z: lz + 0.5 },
            1,
            {},
          );
        }
      });
    // Concrete powder hardens wherever it touches water.
    if (previous !== id) {
      const touches = (px, py, pz) =>
        [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ].some(
          ([dx, dy, dz]) =>
            this.get(px + dx, py + dy, pz + dz, false) === B.WATER,
        );
      if (blocks[id]?.hardensTo && touches(x, y, z))
        this.set(x, y, z, blocks[id].hardensTo, record);
      else if (id === B.WATER)
        for (const [dx, dy, dz] of [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ]) {
          const n = blocks[this.get(x + dx, y + dy, z + dz, false)];
          if (n?.hardensTo)
            this.set(x + dx, y + dy, z + dz, n.hardensTo, record);
        }
    }
    if (blocks[id]?.fluid) {
      for (const [dx, dy, dz] of [
        [0, 0, 0],
        [1, 0, 0],
        [-1, 0, 0],
        [0, 0, 1],
        [0, 0, -1],
        [0, -1, 0],
      ])
        coolLava(this, x + dx, y + dy, z + dz);
    }
    return true;
  }
  setState(x, y, z, state) {
    const key = `${x},${y},${z}`;
    this.states.set(key, { ...(this.states.get(key) || {}), ...state });
    if (blocks[this.get(x, y, z)]?.fluid && state.level !== undefined) {
      this.fluidLevels.set(
        key,
        Math.max(0, Math.min(15, Math.floor(state.level))),
      );
      for (const [dx, dy, dz] of [
        [0, 0, 0],
        [1, 0, 0],
        [-1, 0, 0],
        [0, 0, 1],
        [0, 0, -1],
        [0, -1, 0],
      ]) {
        this.schedule(x + dx, y + dy, z + dz);
        coolLava(this, x + dx, y + dy, z + dz);
      }
    }
    const chunkID = chunkKey(Math.floor(x / 16), Math.floor(z / 16));
    const chunk = this.chunks.get(chunkID);
    if (chunk) {
      chunk.version++;
      if (chunk.weatherValid)
        chunk.weatherValid[
          (((z % 16) + 16) % 16) * 16 + (((x % 16) + 16) % 16)
        ] = 0;
    }
    this.dirty.add(chunkID);
    if (
      state.lit !== undefined ||
      state.half !== undefined ||
      state.layers !== undefined ||
      state.level !== undefined
    ) {
      const cx = Math.floor(x / 16),
        cz = Math.floor(z / 16);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++)
          this.dirty.add(chunkKey(cx + dx, cz + dz));
    }
    if (this.get(x, y + 1, z, false) === B.SNOW)
      updateSnowSupport(this, x, y + 1, z);
    if (state.half !== undefined || state.facing !== undefined) {
      updateWallTorches(this, x, y, z);
      if (this.get(x, y + 1, z, false) === B.TORCH)
        updatePlantSupport(this, x, y + 1, z, B.TORCH);
    }
    this.changeCount++;
  }
  height(x, z) {
    const col = this.column(x, z);
    for (let y = Math.min(this.maxY, col.height + 14); y >= this.minY; y--)
      if (isSolid(this.get(x, y, z))) return y + 1;
    return col.height + 1;
  }
  spawn() {
    if (this.dimension !== "overworld")
      return { x: 0.5, y: this.height(0, 0) + 0.01, z: 0.5 };
    if (this.meta.type === "Superflat") return { x: 0.5, y: 4.01, z: 0.5 };
    // Like Java, take the first dry land near the origin in any biome.
    for (let r = 0; r < 1024; r += r < 80 ? 4 : 16)
      for (let a = 0; a < 16; a++) {
        const x = Math.round(Math.cos((a * Math.PI) / 8) * r),
          z = Math.round(Math.sin((a * Math.PI) / 8) * r);
        const c = this.column(x, z);
        if (c.height > SEA + 2) {
          const y = c.height + 1;
          // Open sky keeps the player out of tree trunks and canopies.
          if (
            (!isSolid(this.get(x, y, z)) || this.get(x, y, z) === B.SNOW) &&
            !isSolid(this.get(x, y + 1, z)) &&
            this.canSeeSky(x, y + 1, z)
          )
            return { x: x + 0.5, y: y + 0.01, z: z + 0.5 };
        }
      }
    return { x: 0.5, y: this.height(0, 0) + 0.01, z: 0.5 };
  }
  schedule(x, y, z) {
    const k = `${x},${y},${z}`;
    if (this.fluidPending.has(k) || y < this.minY || y > this.maxY) return;
    const id = this.get(x, y, z),
      delay = blocks[id]?.fluid
        ? fluidDelay(this, id)
        : blocks[id]?.gravity
          ? 2
          : 1,
      due = this.tickCount + delay;
    this.fluidPending.set(k, due);
    this.fluidQueue.push([x, y, z, due]);
  }
  canSeeSky(x, y, z) {
    if (!this.hasSky) return false;
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    const ch = this.generate(Math.floor(x / 16), Math.floor(z / 16)),
      lx = ((x % 16) + 16) % 16,
      lz = ((z % 16) + 16) % 16;
    for (let yy = y; yy <= MAX_Y; yy++)
      if (isSolid(ch.data[index(lx, yy, lz)])) return false;
    return true;
  }
  lightAt(x, y, z) {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    if (y > this.maxY) return this.hasSky ? 15 : 0;
    if (y < this.minY) return 0;
    const ch = this.generate(Math.floor(x / 16), Math.floor(z / 16)),
      lx = ((x % 16) + 16) % 16,
      lz = ((z % 16) + 16) % 16,
      i = index(lx, y, lz);
    if (hasCurrentLighting(ch)) return Math.max(ch.sky[i], ch.light[i]);
    let sky = this.hasSky ? 15 : 0;
    for (let yy = MAX_Y; yy >= y; yy--) {
      sky = Math.max(
        0,
        sky -
          skyOpacity(
            ch.data[index(lx, yy, lz)],
            this.states.get(`${x},${yy},${z}`),
          ),
      );
      if (!sky) break;
    }
    return Math.max(sky, blocks[ch.data[i]]?.emission || 0);
  }
  precipitationSurface(x, z, generate = false) {
    x = Math.floor(x);
    z = Math.floor(z);
    const cx = Math.floor(x / 16),
      cz = Math.floor(z / 16);
    const ch =
      this.chunks.get(chunkKey(cx, cz)) ||
      (generate ? this.generate(cx, cz) : null);
    if (!ch) return null;
    const lx = x - cx * 16,
      lz = z - cz * 16,
      at = lz * 16 + lx;
    ch.weatherTops ??= new Int16Array(256);
    ch.weatherValid ??= new Uint8Array(256);
    if (!ch.weatherValid[at]) {
      let y = MAX_Y;
      while (y >= MIN_Y && !blocksPrecipitation(ch.data[index(lx, y, lz)])) y--;
      ch.weatherTops[at] = y;
      ch.weatherValid[at] = 1;
    }
    const y = ch.weatherTops[at];
    const id = y < MIN_Y ? 0 : ch.data[index(lx, y, lz)];
    const height =
      y < MIN_Y
        ? MIN_Y
        : y + Math.max(...boxesFor(this, x, y, z, id).map((box) => box[4]), 0);
    return { y, height, id };
  }
  random() {
    this.randomState =
      (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0;
    return this.randomState / 4294967296;
  }
  skyLightAt(x, y, z) {
    if (y > MAX_Y) return this.hasSky ? 15 : 0;
    if (y < MIN_Y) return 0;
    const chunk = this.chunks.get(
      chunkKey(Math.floor(x / 16), Math.floor(z / 16)),
    );
    if (!chunk || !hasCurrentLighting(chunk)) return null;
    return chunk.sky[index(((x % 16) + 16) % 16, y, ((z % 16) + 16) % 16)];
  }
  blockLightAt(x, y, z) {
    if (y < MIN_Y || y > MAX_Y) return 0;
    const chunk = this.chunks.get(
      chunkKey(Math.floor(x / 16), Math.floor(z / 16)),
    );
    if (!chunk || !hasCurrentLighting(chunk)) return null;
    return chunk.light[index(((x % 16) + 16) % 16, y, ((z % 16) + 16) % 16)];
  }
  randomTick(near = null) {
    const speed = this.meta.randomTickSpeed ?? 3;
    for (const ch of [...this.chunks.values()]) {
      if (
        near &&
        Math.hypot(ch.cx * 16 + 8 - near.x, ch.cz * 16 + 8 - near.z) > 128
      )
        continue;
      for (const section of [...ch.randomSections])
        for (let n = 0; n < speed; n++) {
          const at = Math.floor(this.random() * 4096),
            x = at % 16,
            z = (at >> 4) % 16,
            y = MIN_Y + section * 16 + (at >> 8),
            id = ch.data[index(x, y, z)];
          if (blocks[id]?.randomTick)
            randomTickBlock(this, ch.cx * 16 + x, y, ch.cz * 16 + z, id, () =>
              this.random(),
            );
        }
    }
  }
  tick(near = null) {
    this.tickCount++;
    if (this.meta.doDaylightCycle !== false) {
      this.time = (this.time + 1) % 24000;
      if (this.time === 0) this.day++;
    }
    if (this.hasSky) this.weatherState.tick(this.meta.doWeatherCycle !== false);
    this.falling.tick();
    const count = Math.min(256, this.fluidQueue.length);
    for (let i = 0; i < count; i++) {
      const entry = this.fluidQueue.shift(),
        [x, y, z, due] = entry;
      if (due > this.tickCount) {
        this.fluidQueue.push(entry);
        continue;
      }
      const key = `${x},${y},${z}`;
      if (this.fluidPending.get(key) !== due) continue;
      this.fluidPending.delete(key);
      const id = this.get(x, y, z);
      if (blocks[id]?.gravity) this.falling.start(x, y, z);
      else if (id === B.NETHER_PORTAL) updatePortal(this, x, y, z);
      else if (blocks[id]?.fluid) updateFluid(this, x, y, z);
      else if (blocks[id]?.plant) updatePlantSupport(this, x, y, z, id);
      else if (blocks[id]?.leaf) updateLeafDistance(this, x, y, z);
      else if (id === B.SNOW) updateSnowSupport(this, x, y, z);
    }
    this.randomTick(near);
    if (this.weather !== "clear" && (this.meta.randomTickSpeed ?? 3) > 0) {
      for (const ch of this.chunks.values()) {
        if (
          near &&
          Math.hypot(ch.cx * 16 + 8 - near.x, ch.cz * 16 + 8 - near.z) > 128
        )
          continue;
        for (let n = 0; n < (this.meta.randomTickSpeed ?? 3); n++) {
          if (this.random() >= 1 / 48) continue;
          const at = Math.floor(this.random() * 256);
          accumulateSnow(this, ch.cx * 16 + (at % 16), ch.cz * 16 + (at >> 4));
        }
      }
    }
  }
  serialize() {
    const scheduledPositions = new Set();
    return {
      meta: {
        ...this.meta,
        time: this.time,
        day: this.day,
        weather: this.weather,
        weatherState: this.weatherState.serialize(),
        randomState: this.randomState,
      },
      edits: [...this.edits],
      containers: [...this.containers],
      states: [...this.states],
      fluidLevels: [...this.fluidLevels],
      falling: this.falling.serialize(),
      scheduled: {
        tickCount: this.tickCount,
        updates: this.fluidQueue.filter(([x, y, z, due]) => {
          const pos = `${x},${y},${z}`;
          if (this.fluidPending.get(pos) !== due || scheduledPositions.has(pos))
            return false;
          scheduledPositions.add(pos);
          return true;
        }),
      },
    };
  }
  restore(save) {
    this.randomState = save.meta?.randomState ?? this.randomState;
    if (save.meta) {
      this.time = save.meta.time ?? this.time;
      this.day = save.meta.day ?? this.day;
      this.weatherState = new WeatherState(save.meta, () => this.random());
    }
    this.edits = new Map(save.edits || []);
    this.containers = new Map(save.containers || []);
    this.states = new Map(save.states || []);
    // Earlier versions saved placed leaves with the generic placement state.
    // Preserve those player builds when enabling natural leaf decay.
    for (const [pos, id] of this.edits) {
      const state = this.states.get(pos);
      if (
        blocks[id]?.leaf &&
        state?.persistent === undefined &&
        state?.facing !== undefined
      )
        this.states.set(pos, { ...state, persistent: true });
    }
    this.fluidLevels = new Map(save.fluidLevels || []);
    this.falling.restore(save.falling);
    this.fluidQueue = [];
    this.fluidPending.clear();
    this.tickCount = save.scheduled?.tickCount ?? 0;
    if (save.scheduled) {
      for (const entry of save.scheduled.updates || []) {
        const [x, y, z, due] = entry;
        const key = `${x},${y},${z}`;
        if (
          entry.length !== 4 ||
          !entry.every(Number.isFinite) ||
          y < MIN_Y ||
          y > MAX_Y ||
          this.fluidPending.has(key)
        )
          continue;
        this.fluidPending.set(key, due);
        this.fluidQueue.push([...entry]);
      }
    } else {
      // Old saves had no scheduled updates. Resume edited gravity blocks and
      // source fluids too; do not disturb naturally generated floating sand.
      for (const [p, id] of this.edits) {
        const [x, y, z] = p.split(",").map(Number);
        if (blocks[id]?.gravity || blocks[id]?.fluid) this.schedule(x, y, z);
        for (const [dx, dy, dz] of [
          [0, 1, 0],
          [0, -1, 0],
          [1, 0, 0],
          [-1, 0, 0],
          [0, 0, 1],
          [0, 0, -1],
        ])
          if (blocks[this.get(x + dx, y + dy, z + dz)]?.gravity)
            this.schedule(x + dx, y + dy, z + dz);
      }
      for (const [p] of this.fluidLevels)
        this.schedule(...p.split(",").map(Number));
    }
  }
}
