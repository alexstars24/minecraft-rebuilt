import { B } from "./blocks.js";
import { hash, lerp } from "./math.js";
import { generateFortresses } from "./fortresses.js";

export const netherBiomes = [
  "Nether Wastes",
  "Soul Sand Valley",
  "Crimson Forest",
  "Warped Forest",
  "Basalt Deltas",
];
const climates = [
  [0, 0],
  [0, -0.5],
  [0.45, 0],
  [-0.4, 0.35],
  [-0.4, -0.4],
];
export function netherBiome(world, x, z) {
  const temperature = world.n.fbm(x / 210 + 401, z / 210 - 921, 3) * 2;
  const humidity = world.n.fbm(x / 180 - 711, z / 180 + 187, 3) * 2;
  let best = 0,
    distance = Infinity;
  for (let i = 0; i < climates.length; i++) {
    const d =
      (temperature - climates[i][0]) ** 2 +
      (humidity - climates[i][1]) ** 2 +
      (i === 3 ? 0.025 : 0);
    if (d < distance) {
      best = i;
      distance = d;
    }
  }
  return netherBiomes[best];
}
// Coarse continuous density samples form connected caves, cliffs and shelves.
// This generator is independently designed; Minecraft seed parity is unresolved.
function densitySample(world, x, y, z) {
  return (
    world.n.n3(x / 47, y / 35, z / 47) * 0.8 +
    world.n.n3(x / 22 + 700, y / 18, z / 22 - 90) * 0.24 +
    0.07 +
    Math.max(0, (14 - y) / 14) +
    Math.max(0, (y - 107) / 20)
  );
}
// Lattice samples are cached per 4-block column over y 0..132. The cache is
// bounded and cleared wholesale, so long Nether trips do not grow memory.
const COLUMN_SAMPLES = 34,
  COLUMN_CACHE_LIMIT = 16384;
function densityColumn(world, x, z) {
  const cache = (world.netherDensity ??= new Map()),
    key = (x / 4 + 33554432) * 67108864 + (z / 4 + 33554432);
  let column = cache.get(key);
  if (!column) {
    if (cache.size >= COLUMN_CACHE_LIMIT) cache.clear();
    column = new Float64Array(COLUMN_SAMPLES);
    for (let i = 0; i < COLUMN_SAMPLES; i++)
      column[i] = densitySample(world, x, i * 4, z);
    cache.set(key, column);
  }
  return column;
}
function cachedSample(world, column, x, y, z) {
  const i = y / 4;
  return i >= 0 && i < COLUMN_SAMPLES
    ? column[i]
    : densitySample(world, x, y, z);
}
export function netherDensity(world, x, y, z) {
  const bx = Math.floor(x / 4) * 4,
    by = Math.floor(y / 4) * 4,
    bz = Math.floor(z / 4) * 4;
  const fx = (x - bx) / 4,
    fy = (y - by) / 4,
    fz = (z - bz) / 4;
  const c00 = densityColumn(world, bx, bz),
    c10 = densityColumn(world, bx + 4, bz),
    c01 = densityColumn(world, bx, bz + 4),
    c11 = densityColumn(world, bx + 4, bz + 4);
  const row = (yy, zz, a, b) =>
    lerp(
      cachedSample(world, a, bx, yy, zz),
      cachedSample(world, b, bx + 4, yy, zz),
      fx,
    );
  return lerp(
    lerp(row(by, bz, c00, c10), row(by + 4, bz, c00, c10), fy),
    lerp(row(by, bz + 4, c01, c11), row(by + 4, bz + 4, c01, c11), fy),
    fz,
  );
}
export function netherSurface(world, x, z) {
  for (let y = 100; y >= 32; y--)
    if (
      netherDensity(world, x, y, z) > 0 &&
      netherDensity(world, x, y + 1, z) <= 0 &&
      netherDensity(world, x, y + 2, z) <= 0
    )
      return y;
  return 31;
}
export function generateNether(world, cx, cz, set) {
  for (const step of generateNetherSteps(world, cx, cz, set)) {
  }
}
export function* generateNetherSteps(world, cx, cz, set) {
  for (let z = 0; z < 16; z++)
    for (let x = 0; x < 16; x++) {
      if ((x & 3) === 0) yield;
      const wx = cx * 16 + x,
        wz = cz * 16 + z,
        biome = netherBiome(world, wx, wz);
      let above = true;
      for (let y = 127; y >= 0; y--) {
        let id = 0;
        if (
          y <= Math.floor(hash(wx, y, wz, world.seed + 500) * 5) ||
          y >= 127 - Math.floor(hash(wx, y, wz, world.seed + 501) * 5)
        )
          id = B.BEDROCK;
        else if (netherDensity(world, wx, y, wz) > 0) {
          id =
            biome === "Basalt Deltas"
              ? hash(wx, y, wz, world.seed + 505) < 0.15
                ? B.BLACKSTONE
                : B.BASALT
              : B.NETHERRACK;
          if (!above && y > 31) {
            if (biome === "Soul Sand Valley")
              id =
                hash(wx, y, wz, world.seed + 502) < 0.5
                  ? B.SOUL_SAND
                  : B.SOUL_SOIL;
            if (biome === "Crimson Forest") id = B.CRIMSON_NYLIUM;
            if (biome === "Warped Forest") id = B.WARPED_NYLIUM;
          } else if (id === B.NETHERRACK && y > 10 && y < 117) {
            const ore = hash(wx, y, wz, world.seed + 503);
            if (ore < 0.014) id = B.NETHER_QUARTZ_ORE;
            else if (ore < 0.02) id = B.NETHER_GOLD_ORE;
          }
        } else if (y <= 31) id = B.LAVA;
        set(wx, y, wz, id);
        above = id !== 0;
      }
    }
  // Expanded feature region makes giant fungi and glowstone cross chunks intact.
  for (let z = cz * 16 - 4; z < cz * 16 + 20; z++)
    for (let x = cx * 16 - 4; x < cx * 16 + 20; x++) {
      if ((x & 7) === 0) yield;
      const chance = hash(x, 0, z, world.seed + 520),
        biome = netherBiome(world, x, z);
      if (
        chance < 0.015 &&
        ["Crimson Forest", "Warped Forest"].includes(biome)
      ) {
        const y = netherSurface(world, x, z),
          height = 5 + Math.floor(hash(x, 1, z, world.seed + 520) * 6);
        if (y <= 31 || netherDensity(world, x, y + height + 1, z) > 0) continue;
        const warped = biome === "Warped Forest";
        for (let h = 1; h <= height; h++)
          set(x, y + h, z, warped ? B.WARPED_STEM : B.CRIMSON_STEM);
        for (let h = height - 2; h <= height + 1; h++)
          for (let dz = -3; dz <= 3; dz++)
            for (let dx = -3; dx <= 3; dx++) {
              const radius = h === height + 1 ? 2 : 3;
              if (
                Math.abs(dx) > radius ||
                Math.abs(dz) > radius ||
                (dx === 0 && dz === 0 && h <= height) ||
                hash(x + dx, h, z + dz, world.seed + 521) < 0.12 ||
                netherDensity(world, x + dx, y + h, z + dz) > 0
              )
                continue;
              set(
                x + dx,
                y + h,
                z + dz,
                h === height - 2 &&
                  hash(x + dx, h, z + dz, world.seed + 522) < 0.12
                  ? B.SHROOMLIGHT
                  : warped
                    ? B.WARPED_WART_BLOCK
                    : B.NETHER_WART_BLOCK,
              );
            }
      }
      if (chance > 0.996) {
        let ceiling = 45;
        while (
          ceiling < 116 &&
          !(
            netherDensity(world, x, ceiling, z) > 0 &&
            netherDensity(world, x, ceiling - 1, z) <= 0
          )
        )
          ceiling++;
        if (ceiling >= 116) continue;
        for (let h = 1; h <= 4; h++)
          for (let dz = -2; dz <= 2; dz++)
            for (let dx = -2; dx <= 2; dx++)
              if (
                Math.abs(dx) + Math.abs(dz) + h < 6 &&
                hash(x + dx, ceiling - h, z + dz, world.seed + 523) > 0.18 &&
                netherDensity(world, x + dx, ceiling - h, z + dz) <= 0
              )
                set(x + dx, ceiling - h, z + dz, B.GLOWSTONE);
      }
    }
  generateFortresses(world, cx, cz, set);
}
