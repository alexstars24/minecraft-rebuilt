import { B, blocks } from "./blocks.js";
import { fluidLevel, fluidReplaceable } from "./fluids.js";
const sides = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
export function fluidHeight(world, x, y, z, id = world.get(x, y, z)) {
  if (!blocks[id]?.fluid || world.get(x, y, z) !== id) return 0;
  if (world.get(x, y + 1, z) === id) return 1;
  const level = fluidLevel(world, x, y, z);
  return (level >= 8 ? 8 : 8 - level) / 9;
}
// Every vertex samples the same four columns, including across chunk edges.
// Full cells dominate the blend so a shore does not collapse into a thin sheet.
export function fluidCorner(world, x, y, z, id) {
  let sum = 0,
    weight = 0;
  for (const dx of [-1, 0])
    for (const dz of [-1, 0]) {
      const block = world.get(x + dx, y, z + dz);
      if (block === id) {
        const h = fluidHeight(world, x + dx, y, z + dz, id);
        if (h === 1) return 1;
        const w = h >= 0.8 ? 10 : 1;
        sum += h * w;
        weight += w;
      } else if (
        fluidReplaceable(block) &&
        (world.get(x + (dx === -1 ? 0 : -1), y, z + dz) === id ||
          world.get(x + dx, y, z + (dz === -1 ? 0 : -1)) === id)
      )
        weight++;
    }
  return weight ? sum / weight : 0;
}
export function fluidCorners(world, x, y, z, id = world.get(x, y, z)) {
  return [
    fluidCorner(world, x, y, z, id),
    fluidCorner(world, x + 1, y, z, id),
    fluidCorner(world, x + 1, y, z + 1, id),
    fluidCorner(world, x, y, z + 1, id),
  ];
}
export function fluidSurfaceAt(
  world,
  x,
  y,
  z,
  id = world.get(Math.floor(x), Math.floor(y), Math.floor(z)),
) {
  const bx = Math.floor(x),
    by = Math.floor(y),
    bz = Math.floor(z),
    fx = x - bx,
    fz = z - bz;
  const [nw, ne, se, sw] = fluidCorners(world, bx, by, bz, id);
  return fx + fz <= 1
    ? nw + (ne - nw) * fx + (sw - nw) * fz
    : se + (sw - se) * (1 - fx) + (ne - se) * (1 - fz);
}
export function fluidAtPoint(world, x, y, z, id = B.WATER) {
  const bx = Math.floor(x),
    by = Math.floor(y),
    bz = Math.floor(z);
  return (
    world?.get(bx, by, bz) === id &&
    y - by < fluidSurfaceAt(world, x, y, z, id) - 1e-6
  );
}
export function fluidFlow(world, x, y, z, id = world.get(x, y, z)) {
  if (!blocks[id]?.fluid) return { x: 0, y: 0, z: 0 };
  const own =
    fluidLevel(world, x, y, z) >= 8
      ? 8 / 9
      : (8 - fluidLevel(world, x, y, z)) / 9;
  let vx = 0,
    vz = 0;
  for (const [dx, dz] of sides) {
    const nx = x + dx,
      nz = z + dz,
      n = world.get(nx, y, nz);
    let difference = 0;
    if (n === id) {
      const level = fluidLevel(world, nx, y, nz);
      difference = own - (level >= 8 ? 8 : 8 - level) / 9;
    } else if (fluidReplaceable(n) && world.get(nx, y - 1, nz) === id) {
      const level = fluidLevel(world, nx, y - 1, nz);
      difference = own + 1 - (level >= 8 ? 8 : 8 - level) / 9;
    }
    vx += dx * difference;
    vz += dz * difference;
  }
  let length = Math.hypot(vx, vz);
  if (length) {
    vx /= length;
    vz /= length;
  }
  const falling = fluidLevel(world, x, y, z) >= 8;
  const wall =
    falling &&
    sides.some(([dx, dz]) =>
      [y, y + 1].some((yy) => blocks[world.get(x + dx, yy, z + dz)]?.solid),
    );
  const vy = wall ? -6 : 0;
  length = Math.hypot(vx, vy, vz);
  return length
    ? { x: vx / length, y: vy / length, z: vz / length }
    : { x: 0, y: 0, z: 0 };
}
export function fluidImmersion(world, pos, width, height, id = B.WATER) {
  const r = width / 2,
    e = 1e-5;
  let depth = 0,
    vx = 0,
    vy = 0,
    vz = 0;
  for (let y = Math.floor(pos.y + e); y <= Math.floor(pos.y + height - e); y++)
    for (let x = Math.floor(pos.x - r + e); x <= Math.floor(pos.x + r - e); x++)
      for (
        let z = Math.floor(pos.z - r + e);
        z <= Math.floor(pos.z + r - e);
        z++
      ) {
        if (world.get(x, y, z) !== id) continue;
        const sx = Math.max(x + e, Math.min(x + 1 - e, pos.x)),
          sz = Math.max(z + e, Math.min(z + 1 - e, pos.z));
        const submerged =
          Math.min(pos.y + height, y + fluidSurfaceAt(world, sx, y, sz, id)) -
          Math.max(pos.y, y);
        if (submerged <= e) continue;
        depth = Math.max(
          depth,
          Math.min(height, y + fluidSurfaceAt(world, sx, y, sz, id) - pos.y),
        );
        const flow = fluidFlow(world, x, y, z, id);
        vx += flow.x;
        vy += flow.y;
        vz += flow.z;
      }
  const length = Math.hypot(vx, vy, vz),
    scale = Math.min(1, depth / 0.4) * 0.014;
  return {
    depth,
    current: length
      ? {
          x: (vx / length) * scale,
          y: (vy / length) * scale,
          z: (vz / length) * scale,
        }
      : { x: 0, y: 0, z: 0 },
  };
}
