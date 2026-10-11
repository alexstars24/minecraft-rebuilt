import { B, blocks } from "./blocks.js";

// Wall is the direction from the torch to its support: north, west, south, east.
export const torchWalls = [
  [0, -1],
  [-1, 0],
  [0, 1],
  [1, 0],
];
const wallIndex = (s) =>
  Number.isInteger(s.wall) && s.wall >= 0 && s.wall < 4 ? s.wall : null;
export function torchSupported(
  world,
  x,
  y,
  z,
  state = world.states.get(`${x},${y},${z}`) || {},
) {
  const wall = wallIndex(state),
    [dx, dz] = wall === null ? [0, 0] : torchWalls[wall];
  const sy = y - (wall === null ? 1 : 0),
    id = world.get(x + dx, sy, z + dz),
    b = blocks[id];
  const support = world.states.get(`${x + dx},${sy},${z + dz}`) || {};
  if (!b?.solid || b.leaf || b.layer) return false;
  if (b.shape === "slab")
    return wall === null
      ? support.half === "top" || support.half === "double"
      : support.half === "double";
  if (b.shape === "stairs")
    return wall === null
      ? support.half === "top"
      : (support.facing || 0) === (wall + 2) % 4;
  if (b.shape === "fence") return wall === null;
  return !b.shape;
}
export function torchPlacement(world, x, y, z, normal) {
  const preferred = normal.x
    ? normal.x > 0
      ? 1
      : 3
    : normal.z
      ? normal.z > 0
        ? 0
        : 2
      : null;
  for (const wall of [preferred, null, 0, 1, 2, 3]) {
    const state = { wall };
    if (torchSupported(world, x, y, z, state)) return state;
  }
  return null;
}
export function torchPoint(v, state = {}, vector = false) {
  const wall = wallIndex(state);
  if (wall === null) return [...v];
  const angle = Math.PI / 8,
    c = Math.cos(angle),
    s = Math.sin(angle);
  let [x, y, z] = v;
  if (!vector) {
    x -= 0.5;
    z -= 0.5;
  }
  [y, z] = [y * c - z * s, y * s + z * c];
  if (!vector) {
    x += 0.5;
    y += 0.1875;
    z += 0.125;
  }
  for (let n = 0; n < wall; n++) [x, z] = vector ? [z, -x] : [z, 1 - x];
  return [x, y, z];
}
export function torchBox(state) {
  const points = [0.4375, 0.5625].flatMap((x) =>
    [0, 0.625].flatMap((y) =>
      [0.4375, 0.5625].map((z) => torchPoint([x, y, z], state)),
    ),
  );
  return [0, 1, 2]
    .map((a) => Math.min(...points.map((v) => v[a])))
    .concat([0, 1, 2].map((a) => Math.max(...points.map((v) => v[a]))));
}
export function updateWallTorches(world, x, y, z) {
  for (const [dx, dz] of torchWalls) {
    const tx = x + dx,
      tz = z + dz;
    if (
      (world.get(tx, y, tz, false) || world.edits?.get(`${tx},${y},${tz}`)) !==
        B.TORCH ||
      torchSupported(world, tx, y, tz)
    )
      continue;
    world.set(tx, y, tz, B.AIR);
    world.onDrop?.(B.TORCH, { x: tx + 0.5, y: y + 0.5, z: tz + 0.5 }, 1);
  }
}
