import { B } from "./blocks.js";
import { hash } from "./math.js";
import { generateEndArena } from "./end-arena.js";

// Independent island generator, followed by the independently authored arena.
export function endHeight(world, x, z) {
  const distance = Math.hypot(x, z);
  if (distance < 100)
    return Math.max(
      0,
      (35 + world.n.fbm(x / 35, z / 35, 3) * 13) * (1 - distance / 100),
    );
  if (distance < 1000) return 0;
  let height = 0;
  const gx = Math.floor(x / 160),
    gz = Math.floor(z / 160);
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const sx = gx + dx,
        sz = gz + dz;
      if (hash(sx, 0, sz, world.seed + 670) < 0.3) continue;
      const cx = sx * 160 + hash(sx, 1, sz, world.seed + 670) * 100 + 30;
      const cz = sz * 160 + hash(sx, 2, sz, world.seed + 670) * 100 + 30;
      const radius = 35 + hash(sx, 3, sz, world.seed + 670) * 60;
      height = Math.max(
        height,
        (1 - Math.hypot(x - cx, z - cz) / radius) * 28 +
          world.n.fbm(x / 24, z / 24, 3) * 8,
      );
    }
  return Math.max(0, height);
}
export function generateEnd(world, cx, cz, set) {
  for (const step of generateEndSteps(world, cx, cz, set)) {
  }
}
export function* generateEndSteps(world, cx, cz, set) {
  for (let z = 0; z < 16; z++)
    for (let x = 0; x < 16; x++) {
      if ((x & 3) === 0) yield;
      const wx = cx * 16 + x,
        wz = cz * 16 + z,
        thickness = endHeight(world, wx, wz);
      if (thickness < 1) continue;
      const top = Math.floor(
        54 + Math.min(12, thickness / 2) + world.n.n2(wx / 20, wz / 20) * 3,
      );
      for (let y = Math.floor(top - thickness); y <= top; y++)
        set(wx, y, wz, B.END_STONE);
    }
  generateEndArena(world, cx, cz, set);
}
