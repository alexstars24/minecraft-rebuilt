import { B, blocks } from "./blocks.js";
import { MIN_Y, MAX_Y, HEIGHT, index } from "./world.js";

export function skyOpacity(id, state = {}) {
  const b = blocks[id];
  if (b?.opaque || (b?.shape === "slab" && state.half === "double")) return 15;
  return id === B.WATER || b?.leaf ? 1 : 0;
}

// Stateless per-id opacity/emission, built once blocks are registered.
let tables = null;
function lightTables() {
  if (tables?.size === blocks.length) return tables;
  const opacityOf = new Uint8Array(65536),
    emissionOf = new Uint8Array(65536);
  for (let id = 0; id < blocks.length; id++) {
    opacityOf[id] = skyOpacity(id);
    emissionOf[id] = blocks[id]?.emission || 0;
  }
  return (tables = { size: blocks.length, opacityOf, emissionOf });
}

// Include every cell that can illuminate a face in the central chunk. This
// makes boundaries independent of which neighboring mesh was built first.
export function computeLighting(chunk, world = null) {
  for (const step of lightingSteps(chunk, world)) {
  }
  return chunk;
}
export function* lightingSteps(chunk, world = null) {
  if (chunk.lightWorld === world && hasCurrentLighting(chunk)) return chunk;
  const halo = world ? 15 : 0,
    width = 16 + 2 * halo,
    plane = width * width;
  const originX = chunk.cx * 16 - halo,
    originZ = chunk.cz * 16 - halo;
  const columns = [];
  const sources = new Map([[chunk, chunk.version]]);
  let highestY = MIN_Y;
  for (let z = 0; z < width; z++) {
    for (let x = 0; x < width; x++) {
      const wx = originX + x,
        wz = originZ + z;
      const source = world
        ? world.generateSteps
          ? yield* world.generateSteps(Math.floor(wx / 16), Math.floor(wz / 16))
          : world.generate(Math.floor(wx / 16), Math.floor(wz / 16))
        : chunk;
      if (!sources.has(source)) sources.set(source, source.version);
      const lx = ((wx % 16) + 16) % 16,
        lz = ((wz % 16) + 16) % 16;
      let top = MAX_Y;
      while (top > MIN_Y && !source.data[index(lx, top, lz)]) top--;
      highestY = Math.max(highestY, top);
      columns.push({ source, lx, lz });
    }
    yield;
  }
  const topY = Math.min(MAX_Y, highestY + 1),
    height = topY - MIN_Y + 1;
  const N = plane * height,
    sky = new Uint8Array(N),
    light = new Uint8Array(N);
  const opacity = new Uint8Array(N),
    skyQueue = [],
    lightQueue = [];
  const overrides = new Map();
  if (world)
    for (const [pos, state] of world.states) {
      if (!state.lit && state.half !== "double") continue;
      const [x, y, z] = pos.split(",").map(Number),
        lx = x - originX,
        lz = z - originZ;
      if (
        lx >= 0 &&
        lx < width &&
        lz >= 0 &&
        lz < width &&
        y >= MIN_Y &&
        y <= topY
      )
        overrides.set((y - MIN_Y) * plane + lz * width + lx, state);
    }
  const { opacityOf, emissionOf } = lightTables();
  for (let p = 0; p < plane; p++) {
    if (p % width === 0) yield;
    const { source, lx, lz } = columns[p],
      data = source.data,
      base = lz * 16 + lx;
    let sun = world?.hasSky === false ? 0 : 15;
    for (let y = topY; y >= MIN_Y; y--) {
      const i = (y - MIN_Y) * plane + p,
        id = data[(y - MIN_Y) * 256 + base];
      const state = overrides.size ? overrides.get(i) : undefined;
      let emitted;
      if (state) {
        opacity[i] = skyOpacity(id, state);
        emitted =
          blocks[id]?.emission || (id === B.FURNACE && state.lit ? 13 : 0);
      } else {
        opacity[i] = opacityOf[id];
        emitted = emissionOf[id];
      }
      sun = Math.max(0, sun - opacity[i]);
      sky[i] = sun;
      if (emitted) {
        light[i] = emitted;
        lightQueue.push(i);
      }
    }
  }
  // Neighbor visits are inlined: this runs over every cell of a 46x46 halo.
  const lastX = width - 1,
    lastZ = width - 1,
    lastY = height - 1;
  const drops = (values, from, j) =>
    values[from] - (opacity[j] > 1 ? opacity[j] : 1);
  // Start at actual skylight frontiers instead of queuing the entire sky.
  for (let i = 0; i < N; i++) {
    if (i % 4096 === 0) yield;
    if (sky[i] <= 1) continue;
    const x = i % width,
      z = Math.floor(i / width) % width,
      y = Math.floor(i / plane);
    if (
      (x > 0 && sky[i - 1] < drops(sky, i, i - 1)) ||
      (x < lastX && sky[i + 1] < drops(sky, i, i + 1)) ||
      (z > 0 && sky[i - width] < drops(sky, i, i - width)) ||
      (z < lastZ && sky[i + width] < drops(sky, i, i + width)) ||
      (y > 0 && sky[i - plane] < drops(sky, i, i - plane)) ||
      (y < lastY && sky[i + plane] < drops(sky, i, i + plane))
    )
      skyQueue.push(i);
  }
  const flood = function* (values, queue) {
    const spread = (i, j) => {
      const next = drops(values, i, j);
      if (next > values[j]) {
        values[j] = next;
        queue.push(j);
      }
    };
    for (let head = 0; head < queue.length; head++) {
      if (head % 4096 === 0) yield;
      const i = queue[head];
      if (values[i] <= 1) continue;
      const x = i % width,
        z = Math.floor(i / width) % width,
        y = Math.floor(i / plane);
      if (x > 0) spread(i, i - 1);
      if (x < lastX) spread(i, i + 1);
      if (z > 0) spread(i, i - width);
      if (z < lastZ) spread(i, i + width);
      if (y > 0) spread(i, i - plane);
      if (y < lastY) spread(i, i + plane);
    }
  };
  yield* flood(sky, skyQueue);
  yield* flood(light, lightQueue);
  if ([...sources].some(([source, version]) => source.version !== version))
    return;
  chunk.sky = new Uint8Array(chunk.data.length).fill(
    world?.hasSky === false ? 0 : 15,
  );
  chunk.light = new Uint8Array(chunk.data.length);
  for (let y = MIN_Y; y <= topY; y++)
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const from = (y - MIN_Y) * plane + (z + halo) * width + x + halo;
        const to = index(x, y, z);
        chunk.sky[to] = sky[from];
        chunk.light[to] = light[from];
      }
  // Only retain the adjacent ring for face sampling, not the larger workspace.
  if (world) {
    const border = {
      sky: new Uint8Array(18 * 18 * HEIGHT).fill(
        world.hasSky === false ? 0 : 15,
      ),
      light: new Uint8Array(18 * 18 * HEIGHT),
    };
    for (let y = MIN_Y; y <= topY; y++)
      for (let z = -1; z <= 16; z++)
        for (let x = -1; x <= 16; x++) {
          const from = (y - MIN_Y) * plane + (z + halo) * width + x + halo;
          const to = (y - MIN_Y) * 324 + (z + 1) * 18 + x + 1;
          border.sky[to] = sky[from];
          border.light[to] = light[from];
        }
    chunk.lightBorder = border;
  } else chunk.lightBorder = null;
  chunk.lightVersion = chunk.version;
  chunk.lightWorld = world;
  chunk.lightSources = [...sources];
  return chunk;
}
export function hasCurrentLighting(chunk) {
  return (
    chunk.sky &&
    chunk.lightVersion === chunk.version &&
    chunk.lightSources.every(
      ([source, version]) =>
        source.version === version &&
        (!chunk.lightWorld?.chunks ||
          chunk.lightWorld.chunks.get(`${source.cx},${source.cz}`) === source),
    )
  );
}

export function sampleChunkLight(chunk, x, y, z) {
  if (y > MAX_Y) return [1, 0];
  if (y < MIN_Y) return [0, 0];
  if (x >= 0 && x < 16 && z >= 0 && z < 16) {
    const at = index(x, y, z);
    return [chunk.sky[at] / 15, chunk.light[at] / 15];
  }
  const at = (y - MIN_Y) * 324 + (z + 1) * 18 + x + 1;
  return [chunk.lightBorder.sky[at] / 15, chunk.lightBorder.light[at] / 15];
}
