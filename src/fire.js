import { B, blocks, isSolid } from "./blocks.js";
import { precipitationAt } from "./weather.js";

const adjacent = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
export function flammable(id) {
  const b = blocks[id];
  return (
    !!b &&
    (b.leaf ||
      b.sound === "wood" ||
      [B.WHITE_WOOL, B.HAY, B.TALL_GRASS].includes(id))
  );
}
export function fireSupported(w, x, y, z) {
  return (
    isSolid(w.get(x, y - 1, z, false)) ||
    adjacent.some(([dx, dy, dz]) =>
      flammable(w.get(x + dx, y + dy, z + dz, false)),
    )
  );
}
export function igniteFire(w, x, y, z) {
  if (w.get(x, y, z, false) !== B.AIR || !fireSupported(w, x, y, z))
    return false;
  w.set(x, y, z, B.FIRE);
  w.setState(x, y, z, { age: 0 });
  return true;
}
export function tickFire(w, x, y, z, rng = Math.random) {
  if (!fireSupported(w, x, y, z)) {
    w.set(x, y, z, B.AIR);
    return;
  }
  const persistent =
    w.get(x, y - 1, z, false) === B.NETHERRACK ||
    (w.dimension === "end" && w.get(x, y - 1, z, false) === B.BEDROCK);
  const age = w.states.get(`${x},${y},${z}`)?.age || 0;
  if (
    !persistent &&
    (precipitationAt(w, x, y, z, "rain") || (age >= 15 && rng() < 0.25))
  ) {
    w.set(x, y, z, B.AIR);
    return;
  }
  if (w.meta.doFireTick === false) return;
  w.setState(x, y, z, { age: Math.min(15, age + Math.floor((rng() * 3) / 2)) });
  for (const [dx, dy, dz] of adjacent) {
    const bx = x + dx,
      by = y + dy,
      bz = z + dz,
      id = w.get(bx, by, bz, false);
    if (!flammable(id) || rng() > 0.08) continue;
    if (id === B.TNT) {
      w.onPrimeTNT?.(bx, by, bz);
      w.set(bx, by, bz, B.AIR);
    } else {
      w.set(bx, by, bz, B.AIR);
      if (rng() < 0.65) igniteFire(w, bx, by, bz);
    }
  }
  for (const [dx, , dz] of adjacent.filter((a) => a[1] === 0)) {
    if (rng() < 0.015) igniteFire(w, x + dx, y + 1, z + dz);
  }
}
