import { B, blocks, isSolid } from "./blocks.js";
import { MIN_Y } from "./world.js";
import { plantDrops } from "./agriculture.js";
const sides = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const key = (x, y, z) => `${x},${y},${z}`;
export const fluidLevel = (world, x, y, z) =>
  world.fluidLevels.get(key(x, y, z)) ?? 0;
export const fluidStep = (world, id) =>
  id === B.LAVA && !netherFluidRules(world) ? 2 : 1;
export const fluidDelay = (world, id) =>
  id === B.LAVA ? (netherFluidRules(world) ? 10 : 30) : 5;
const netherFluidRules = (world) =>
  world.dimension === "nether" || world.meta.dimension === "Nether";
export const fluidReplaceable = (id) =>
  id === 0 || !!blocks[id]?.plant || id === B.SNOW;
const sameSource = (w, x, y, z, id) =>
  w.get(x, y, z) === id && fluidLevel(w, x, y, z) === 0;
function accepts(world, x, y, z, id, level = 8) {
  const target = world.get(x, y, z);
  return (
    fluidReplaceable(target) ||
    (target === id && fluidLevel(world, x, y, z) > level)
  );
}
function flowPath(world, x, y, z, id) {
  const target = world.get(x, y, z);
  return (
    fluidReplaceable(target) ||
    (target === id && fluidLevel(world, x, y, z) > 0)
  );
}
export function coolLava(world, x, y, z) {
  if (world.get(x, y, z) !== B.LAVA) return false;
  if (
    ![
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0, 1, 0],
    ].some(([dx, dy, dz]) => world.get(x + dx, y + dy, z + dz) === B.WATER)
  )
    return false;
  const result = fluidLevel(world, x, y, z) === 0 ? B.OBSIDIAN : B.COBBLE;
  world.set(x, y, z, result);
  world.onFluidMix?.({ x: x + 0.5, y: y + 0.5, z: z + 0.5 });
  return true;
}
export function placeFluid(world, x, y, z, id, level = 0) {
  const old = world.get(x, y, z);
  if (old === id && fluidLevel(world, x, y, z) === level) return false;
  if (blocks[old]?.plant && world.meta.doTileDrops !== false)
    for (const s of plantDrops(world, x, y, z, old, () => world.random()))
      world.onDrop?.(s.id, { x: x + 0.5, y: y + 0.25, z: z + 0.5 }, s.count);
  world.set(x, y, z, id, true, level);
  return true;
}
export function incomingFluidLevel(world, x, y, z, id) {
  let best = 8,
    sources = 0;
  for (const [dx, dz] of sides)
    if (world.get(x + dx, y, z + dz) === id) {
      const n = fluidLevel(world, x + dx, y, z + dz);
      if (n === 0) sources++;
      best = Math.min(best, n >= 8 ? 0 : n);
    }
  const conversion =
    id === B.WATER
      ? world.meta.waterSourceConversion !== false
      : world.meta.lavaSourceConversion === true;
  if (
    conversion &&
    sources >= 2 &&
    (isSolid(world.get(x, y - 1, z)) || sameSource(world, x, y - 1, z, id))
  )
    return 0;
  if (world.get(x, y + 1, z) === id) return 8;
  const level = best + fluidStep(world, id);
  return level <= 7 ? level : null;
}
// Search paths, not a radius: a closer drop behind a wall must not win.
function dropDistance(world, x, y, z, id, limit, fromX, fromZ) {
  const queue = [[x, z, 0]],
    seen = new Set([`${fromX},${fromZ}`, `${x},${z}`]);
  for (let at = 0; at < queue.length; at++) {
    const [px, pz, d] = queue[at];
    if (
      y > (world.minY ?? MIN_Y) &&
      (fluidReplaceable(world.get(px, y - 1, pz)) ||
        (world.get(px, y - 1, pz) === id &&
          !sameSource(world, px, y - 1, pz, id)))
    )
      return d;
    if (d === limit) continue;
    for (const [dx, dz] of sides) {
      const nx = px + dx,
        nz = pz + dz,
        k = `${nx},${nz}`;
      if (seen.has(k) || !flowPath(world, nx, y, nz, id)) continue;
      seen.add(k);
      queue.push([nx, nz, d + 1]);
    }
  }
  return Infinity;
}
export function spreadDirections(world, x, y, z, id) {
  const candidates = [];
  let best = Infinity;
  const range = id === B.LAVA && !netherFluidRules(world) ? 2 : 4;
  for (const [dx, dz] of sides) {
    if (!flowPath(world, x + dx, y, z + dz, id)) continue;
    const distance = dropDistance(world, x + dx, y, z + dz, id, range, x, z);
    best = Math.min(best, distance);
    candidates.push({ dx, dz, distance });
  }
  return candidates.filter((c) => c.distance === best);
}
export function updateFluid(world, x, y, z) {
  const id = world.get(x, y, z);
  if (!blocks[id]?.fluid) return;
  if (id === B.LAVA && coolLava(world, x, y, z)) return;
  let level = fluidLevel(world, x, y, z);
  if (level !== 0) {
    const next = incomingFluidLevel(world, x, y, z, id);
    if (next === null) {
      world.set(x, y, z, 0);
      return;
    }
    placeFluid(world, x, y, z, id, next);
    level = next;
    if (world.get(x, y, z) !== id) return;
  }
  const below = world.get(x, y - 1, z);
  if (id === B.LAVA && below === B.WATER && y > (world.minY ?? MIN_Y)) {
    world.set(x, y - 1, z, B.STONE);
    world.onFluidMix?.({ x: x + 0.5, y: y - 0.5, z: z + 0.5 });
    return;
  }
  if (id === B.WATER && below === B.LAVA) {
    coolLava(world, x, y - 1, z);
    return;
  }
  if (y > (world.minY ?? MIN_Y) && accepts(world, x, y - 1, z, id, 8)) {
    // Sources form as soon as the new cell receives fluid, including pools
    // supported by another source. Otherwise the downward stream has level 8.
    const targetLevel =
      incomingFluidLevel(world, x, y - 1, z, id) === 0 ? 0 : 8;
    placeFluid(world, x, y - 1, z, id, targetLevel);
    return;
  }
  // Suspended sources spread sideways on the next update after flowing down;
  // an established waterfall continues down without opening branches in midair.
  if (level !== 0 && below === id && fluidLevel(world, x, y - 1, z) > 0) return;
  const next = (level >= 8 ? 0 : level) + fluidStep(world, id);
  if (next > 7) return;
  for (const { dx, dz } of spreadDirections(world, x, y, z, id)) {
    const target = incomingFluidLevel(world, x + dx, y, z + dz, id);
    if (target !== null) placeFluid(world, x + dx, y, z + dz, id, target);
  }
}
