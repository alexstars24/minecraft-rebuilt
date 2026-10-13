import { B, blocks, isSolid } from "./blocks.js";
import { raycast } from "./math.js";
import { snowLayers } from "./snow-state.js";
import { torchBox } from "./torches.js";
const key = (x, y, z) => `${x},${y},${z}`;
export function stateAt(world, x, y, z) {
  return world.states.get(key(x, y, z)) || {};
}
export function rotatePoint(v, facing) {
  let [x, y, z] = v;
  for (let i = 0; i < (facing || 0); i++) [x, z] = [z, 1 - x];
  return [x, y, z];
}
function rotateBox(b, rotation) {
  const a = rotatePoint(b.slice(0, 3), rotation),
    c = rotatePoint(b.slice(3), rotation);
  return [
    Math.min(a[0], c[0]),
    a[1],
    Math.min(a[2], c[2]),
    Math.max(a[0], c[0]),
    c[1],
    Math.max(a[2], c[2]),
  ];
}
export function boxesFor(
  world,
  x,
  y,
  z,
  id = world.get(x, y, z),
  collision = false,
) {
  const b = blocks[id],
    s = stateAt(world, x, y, z);
  if (!b) return [];
  if (id === B.COBWEB) return collision ? [] : [[0, 0, 0, 1, 1, 1]];
  if (id === B.SNOW) {
    const height = (snowLayers(s) - (collision ? 1 : 0)) / 8;
    return height > 0 ? [[0, 0, 0, 1, height, 1]] : [];
  }
  if (id === B.NETHER_WART)
    return collision
      ? []
      : [
          [
            0,
            0,
            0,
            1,
            [5 / 16, 8 / 16, 8 / 16, 14 / 16][Math.min(3, s.age || 0)],
            1,
          ],
        ];
  if (collision && !b.solid) return [];
  if (id === B.TORCH) return [torchBox(s)];
  let boxes;
  switch (b.shape) {
    case "dragon_egg":
      return [
        [0.1875, 0, 0.1875, 0.8125, 0.125, 0.8125],
        [0.125, 0.125, 0.125, 0.875, 0.6875, 0.875],
        [0.1875, 0.6875, 0.1875, 0.8125, 0.8125, 0.8125],
        [0.25, 0.8125, 0.25, 0.75, 0.9375, 0.75],
        [0.375, 0.9375, 0.375, 0.625, 1, 0.625],
      ];
    case "end_frame":
      return s.eye
        ? [
            [0, 0, 0, 1, 0.8125, 1],
            [0.25, 0.8125, 0.25, 0.75, 1, 0.75],
          ]
        : [[0, 0, 0, 1, 0.8125, 1]];
    case "end_portal":
      return [[0, 0, 0, 1, 0.75, 1]];
    case "portal":
      return s.axis === "z"
        ? [[0.375, 0, 0, 0.625, 1, 1]]
        : [[0, 0, 0.375, 1, 1, 0.625]];
    case "soul_sand":
      return [[0, 0, 0, 1, collision ? 0.875 : 1, 1]];
    case "slab":
      boxes = [
        s.half === "double"
          ? [0, 0, 0, 1, 1, 1]
          : s.half === "top"
            ? [0, 0.5, 0, 1, 1, 1]
            : [0, 0, 0, 1, 0.5, 1],
      ];
      break;
    case "farmland":
      boxes = [[0, 0, 0, 1, 0.9375, 1]];
      break;
    case "stairs":
      boxes =
        s.half === "top"
          ? [
              [0, 0.5, 0, 1, 1, 1],
              [0, 0, 0, 1, 0.5, 0.5],
            ]
          : [
              [0, 0, 0, 1, 0.5, 1],
              [0, 0.5, 0, 1, 1, 0.5],
            ];
      break;
    case "ladder":
      // facing is the wall it hangs on: north, west, south, east.
      return [rotateBox([0, 0, 0, 1, 1, 0.1875], s.facing || 0)];
    case "door":
      boxes = [[0, 0, 0, 1, 1, 0.1875]];
      return boxes.map((box) =>
        rotateBox(box, (s.facing || 0) + (s.open ? 1 : 0)),
      );
    case "trapdoor":
      boxes = s.open
        ? [[0, 0, 0, 1, 1, 0.1875]]
        : [
            s.half === "top"
              ? [0, 0.8125, 0, 1, 1, 1]
              : [0, 0, 0, 1, 0.1875, 1],
          ];
      break;
    case "fence": {
      boxes = [[0.375, 0, 0.375, 0.625, collision ? 1.5 : 1, 0.625]];
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const n = world.get(x + dx, y, z + dz);
        if (!isSolid(n) && blocks[n]?.shape !== "fence") continue;
        const a = dx > 0 ? 0.5 : dx < 0 ? 0 : 0.4375,
          c = dx > 0 ? 1 : dx < 0 ? 0.5 : 0.5625,
          d = dz > 0 ? 0.5 : dz < 0 ? 0 : 0.4375,
          f = dz > 0 ? 1 : dz < 0 ? 0.5 : 0.5625;
        if (collision) boxes.push([a, 0, d, c, 1.5, f]);
        else {
          boxes.push([a, 0.375, d, c, 0.5625, f], [a, 0.75, d, c, 0.9375, f]);
        }
      }
      return boxes;
    }
    case "pane": {
      boxes = [[0.4375, 0, 0.4375, 0.5625, 1, 0.5625]];
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const n = world.get(x + dx, y, z + dz);
        if (!isSolid(n) && blocks[n]?.shape !== "pane") continue;
        boxes.push([
          dx > 0 ? 0.5 : dx < 0 ? 0 : 0.4375,
          0,
          dz > 0 ? 0.5 : dz < 0 ? 0 : 0.4375,
          dx > 0 ? 1 : dx < 0 ? 0.5 : 0.5625,
          1,
          dz > 0 ? 1 : dz < 0 ? 0.5 : 0.5625,
        ]);
      }
      return boxes;
    }
    case "chest":
      boxes = [[0.0625, 0, 0.0625, 0.9375, 0.875, 0.9375]];
      break;
    case "bed":
      boxes = collision
        ? [[0, 0, 0, 1, 0.5625, 1]]
        : [
            [0, 0.1875, 0, 1, 0.5625, 1],
            [0.0625, 0, 0.0625, 0.1875, 0.1875, 0.1875],
            [0.8125, 0, 0.8125, 0.9375, 0.1875, 0.9375],
          ];
      break;
    default:
      if (b.layer) boxes = [[0, 0, 0, 1, b.layer, 1]];
      else if (b.crop) {
        const age = s.age || 0,
          height =
            id === B.CARROTS || id === B.POTATOES
              ? (age + 2) / 16
              : (age + 1) / 8;
        boxes = [[0, 0, 0, 1, Math.min(1, height), 1]];
      } else if (b.plant) boxes = [[0.1, 0, 0.1, 0.9, 0.85, 0.9]];
      else boxes = [[0, 0, 0, 1, 1, 1]];
  }
  return boxes.map((box) => rotateBox(box, s.facing || 0));
}
export function rayBox(origin, dir, box, x = 0, y = 0, z = 0) {
  const o = [origin.x - x, origin.y - y, origin.z - z],
    d = [dir.x, dir.y, dir.z];
  let near = -Infinity,
    far = Infinity,
    axis = 0,
    sign = 0;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-10) {
      if (o[a] < box[a] || o[a] > box[a + 3]) return null;
      continue;
    }
    let t1 = (box[a] - o[a]) / d[a],
      t2 = (box[a + 3] - o[a]) / d[a],
      n = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      n = 1;
    }
    if (t1 > near) {
      near = t1;
      axis = a;
      sign = n;
    }
    far = Math.min(far, t2);
    if (near > far) return null;
  }
  if (far < 0) return null;
  const normal = { x: 0, y: 0, z: 0 };
  normal[["x", "y", "z"][axis]] = sign;
  return { distance: Math.max(0, near), normal };
}
export function raycastWorld(
  world,
  origin,
  dir,
  reach = 5,
  fluids = false,
  collision = false,
  filter = null,
) {
  let shapeHit;
  const hit = raycast(
    (x, y, z) => world.get(x, y, z),
    origin,
    dir,
    reach,
    (id, x, y, z) => {
      if (
        !id ||
        (blocks[id]?.fluid && !fluids) ||
        (filter && !filter(id, x, y, z))
      )
        return false;
      let nearest = null;
      for (const box of boxesFor(world, x, y, z, id, collision)) {
        const h = rayBox(origin, dir, box, x, y, z);
        if (
          h &&
          h.distance <= reach &&
          (!nearest || h.distance < nearest.distance)
        )
          nearest = h;
      }
      shapeHit = nearest;
      return !!nearest;
    },
  );
  return hit
    ? {
        ...hit,
        ...shapeHit,
        point: {
          x: origin.x + dir.x * shapeHit.distance,
          y: origin.y + dir.y * shapeHit.distance,
          z: origin.z + dir.z * shapeHit.distance,
        },
      }
    : null;
}
