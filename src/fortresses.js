import { B, isSolid } from "./blocks.js";
import { hash } from "./math.js";

// Independent layout grammar based on observable fortress rooms and bridges.
// Placement is reproducible, but intentionally does not claim vanilla seed parity.
const directions = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
const spacing = 432;
function random(seed, x, z, salt) {
  return hash(x, salt, z, seed + 1700);
}
export function fortressInRegion(world, rx, rz) {
  if (world.meta.structures === false || random(world.seed, rx, rz, 0) >= 0.4)
    return null;
  world.fortressLayouts ??= new Map();
  const key = `${rx},${rz}`;
  if (world.fortressLayouts.has(key)) return world.fortressLayouts.get(key);
  const x =
    rx * spacing +
    (4 + Math.floor(random(world.seed, rx, rz, 1) * 19)) * 16 +
    8;
  const z =
    rz * spacing +
    (4 + Math.floor(random(world.seed, rx, rz, 2) * 19)) * 16 +
    8;
  const y = 48 + Math.floor(random(world.seed, rx, rz, 3) * 22);
  const turn = Math.floor(random(world.seed, rx, rz, 4) * 4),
    pieces = [];
  const make = (kind, u, v, h, width, length, direction = turn, extra = {}) => {
    const [dx, dz] = directions[turn];
    const p = {
      kind,
      x: x + u * dz + v * dx,
      z: z - u * dx + v * dz,
      y: y + h,
      direction,
      width,
      length,
      ...extra,
    };
    const half = Math.floor(width / 2);
    const corners = [
      [-half, 0],
      [half, 0],
      [-half, length - 1],
      [half, length - 1],
    ].map(([a, b]) => local(p, a, 0, b));
    p.bounds = [
      Math.min(...corners.map((c) => c[0])),
      Math.min(...corners.map((c) => c[2])),
      Math.max(...corners.map((c) => c[0])),
      Math.max(...corners.map((c) => c[2])),
    ];
    pieces.push(p);
    return p;
  };
  make("cross", 0, -9, 0, 19, 19);
  const forwardLength = 19 + Math.floor(random(world.seed, rx, rz, 5) * 2) * 10;
  make("bridge", 0, 10, 0, 7, forwardLength);
  const first = make("spawner", 0, 10 + forwardLength, 0, 7, 9);
  make("bridge", 0, -10, 0, 7, 19, (turn + 2) % 4);
  const second = make("spawner", 0, -29, 0, 7, 9, (turn + 2) % 4);
  make("bridge", 10, 0, 0, 7, 19, (turn + 1) % 4);
  make("well", 35, -6, 0, 13, 13);
  make("corridor", 35, 7, 0, 5, 15);
  make("garden", 35, 22, 0, 13, 13);
  make("corridor", 35, 35, 5, 5, 15);
  make("crossroom", 35, 50, 5, 9, 9);
  make("corridor", 35, 59, 5, 5, 15);
  // Branches use the same floor elevation as their junction; entrances stay open.
  for (const side of [-1, 1]) {
    const direction = (turn + (side > 0 ? 1 : 3)) % 4;
    make("corridor", 35 + side * 5, 54, 5, 5, 15, direction, {
      chest: random(world.seed, rx, rz, 8 + side) < 0.6,
    });
    make("turnroom", 35 + side * 20, 54, 5, 7, 7, direction, { chest: true });
  }
  make("bridge", -10, 0, 0, 7, 30, (turn + 3) % 4);
  make("crossroom", -44, -4, 0, 9, 9);
  for (const direction of [turn, (turn + 2) % 4])
    make("corridor", -44, direction === turn ? 5 : -5, 0, 5, 15, direction, {
      chest: true,
    });
  const spawners = [first, second].map((p) => local(p, 0, 4, 6));
  const layout = { x, y, z, rx, rz, pieces, spawners };
  world.fortressLayouts.set(key, layout);
  return layout;
}
function local(p, u, h, v) {
  const [dx, dz] = directions[p.direction];
  return [p.x + u * dz + v * dx, p.y + h, p.z - u * dx + v * dz];
}
export function fortressesNear(world, x, z, radius = 160) {
  if (world.dimension !== "nether" || world.meta.structures === false)
    return [];
  const found = [];
  for (
    let rz = Math.floor((z - radius) / spacing) - 1;
    rz <= Math.floor((z + radius) / spacing) + 1;
    rz++
  )
    for (
      let rx = Math.floor((x - radius) / spacing) - 1;
      rx <= Math.floor((x + radius) / spacing) + 1;
      rx++
    ) {
      const f = fortressInRegion(world, rx, rz);
      if (
        f &&
        Math.abs(f.x - x) <= radius + 110 &&
        Math.abs(f.z - z) <= radius + 110
      )
        found.push(f);
    }
  return found;
}
export function inFortress(world, pos) {
  return fortressesNear(world, pos.x, pos.z, 0).some((f) =>
    f.pieces.some(
      (p) =>
        pos.x >= p.bounds[0] &&
        pos.x <= p.bounds[2] + 1 &&
        pos.z >= p.bounds[1] &&
        pos.z <= p.bounds[3] + 1 &&
        pos.y >= p.y &&
        pos.y <= p.y + 10,
    ),
  );
}
const loot = [
  ["diamond", 1, 3, 5],
  ["iron_ingot", 1, 5, 5],
  ["gold_ingot", 1, 3, 15],
  ["flint_and_steel", 1, 1, 5],
  ["nether_wart", 3, 7, 5],
  ["golden_sword", 1, 1, 5],
  [B.OBSIDIAN, 2, 4, 2],
];
function chestLoot(world, x, y, z) {
  const slots = Array(27).fill(null),
    total = loot.reduce((sum, l) => sum + l[3], 0);
  const rolls = 2 + Math.floor(random(world.seed, x, z, y) * 3);
  for (let i = 0; i < rolls; i++) {
    let pick = random(world.seed, x, z, y + i + 20) * total,
      entry = loot.at(-1);
    for (const candidate of loot) {
      pick -= candidate[3];
      if (pick < 0) {
        entry = candidate;
        break;
      }
    }
    let slot = Math.floor(random(world.seed, x, z, y + i + 40) * 27);
    while (slots[slot]) slot = (slot + 1) % 27;
    slots[slot] = {
      id: entry[0],
      count:
        entry[1] +
        Math.floor(
          random(world.seed, x, z, y + i + 60) * (entry[2] - entry[1] + 1),
        ),
    };
  }
  return { type: "chest", slots };
}
export function generateFortresses(world, cx, cz, set) {
  const minX = cx * 16,
    minZ = cz * 16;
  const belongs = (x, z) =>
    x >= minX && x < minX + 16 && z >= minZ && z < minZ + 16;
  for (const f of fortressesNear(world, minX + 8, minZ + 8, 16))
    for (const p of f.pieces) {
      if (
        p.bounds[2] < minX ||
        p.bounds[0] >= minX + 16 ||
        p.bounds[3] < minZ ||
        p.bounds[1] >= minZ + 16
      )
        continue;
      const put = (u, h, v, id, state) => {
        const [x, y, z] = local(p, u, h, v);
        if (!belongs(x, z)) return;
        set(x, y, z, id);
        const key = `${x},${y},${z}`;
        if (!world.edits.has(key) && !world.states.has(key) && state)
          world.states.set(key, state);
        if (
          id === B.CHEST &&
          !world.edits.has(key) &&
          !world.containers.has(key)
        )
          world.containers.set(key, chestLoot(world, x, y, z));
      };
      const half = Math.floor(p.width / 2),
        open = ["bridge", "cross", "spawner"].includes(p.kind);
      for (let v = 0; v < p.length; v++)
        for (let u = -half; u <= half; u++) {
          const cross = p.kind === "cross",
            walkway = !cross || Math.abs(u) <= 2 || Math.abs(v - 9) <= 2;
          if (!walkway) continue;
          const step =
            p.kind === "spawner"
              ? Math.min(3, v)
              : p.kind === "garden" && Math.abs(u) <= 1
                ? Math.min(5, Math.max(0, v - 3))
                : 0;
          for (let h = 0; h <= step; h++) put(u, h, v, B.NETHER_BRICKS);
          for (
            let h = step + 1;
            h <= (p.kind === "garden" ? 12 : step + (open ? 6 : 7));
            h++
          )
            put(u, h, v, B.AIR);
          if (p.kind === "spawner" && v < 3)
            put(u, step + 1, v, B.NETHER_BRICK_STAIRS, {
              facing: (p.direction + 2) % 4,
            });
          if (open) {
            const edge = cross
              ? (Math.abs(u) === 2 && Math.abs(v - 9) > 2) ||
                (Math.abs(v - 9) === 2 && Math.abs(u) > 2)
              : Math.abs(u) === half;
            if (edge) {
              put(u, step + 1, v, B.NETHER_BRICKS);
              if (p.kind === "spawner" || v % 5 === 1 || v % 5 === 2)
                put(u, step + 2, v, B.NETHER_BRICK_FENCE);
            }
          } else {
            const edge = Math.abs(u) === half;
            for (let h = 1; h <= (p.kind === "garden" ? 11 : 6); h++)
              if (edge)
                put(
                  u,
                  h,
                  v,
                  h === 3 ||
                    h === 4 ||
                    (p.kind === "garden" && (h === 8 || h === 9))
                    ? B.NETHER_BRICK_FENCE
                    : B.NETHER_BRICKS,
                );
            put(u, p.kind === "garden" ? 12 : 7, v, B.NETHER_BRICKS);
            if (p.kind === "garden") {
              if (
                Math.abs(u) >= 2 &&
                Math.abs(u) <= 4 &&
                v >= 2 &&
                v <= p.length - 3
              ) {
                put(u, 0, v, B.SOUL_SAND);
                put(u, 1, v, B.NETHER_WART, { age: 3 });
              }
              if (Math.abs(u) <= 1 && v >= 3 && v <= 7)
                put(u, step + 1, v, B.NETHER_BRICK_STAIRS, {
                  facing: (p.direction + 2) % 4,
                });
              if (v >= 8 && Math.abs(u) > 1) put(u, 5, v, B.NETHER_BRICKS);
            }
          }
          // Grounded pillars and bridge arches stop on the already generated terrain.
          if (
            (v === 1 || v === p.length - 2 || !open) &&
            (Math.abs(u) === half || !open)
          ) {
            const [x, , z] = local(p, u, 0, v);
            if (belongs(x, z))
              for (let y = p.y - 1; y >= 2; y--) {
                if (isSolid(world.get(x, y, z, false))) break;
                set(x, y, z, B.NETHER_BRICKS);
              }
          }
        }
      if (p.kind === "well") {
        put(0, 0, 6, B.LAVA);
        for (let h = -1; h >= -16; h--) put(0, h, 6, B.LAVA);
      }
      if (p.kind === "spawner")
        put(0, 4, 6, B.SPAWNER, { mob: "blaze", delay: 20 });
      if (p.chest)
        put(-half + 1, 1, Math.floor(p.length / 2), B.CHEST, {
          facing: p.direction,
        });
      // Open doors on all sides of junction rooms. Shared floor coordinates connect
      // adjacent pieces, so generating their chunks in either order is harmless.
      if (["crossroom", "turnroom", "well"].includes(p.kind))
        for (const v of [Math.floor(p.length / 2)])
          for (const u of [-half, half])
            for (let h = 1; h <= 3; h++) put(u, h, v, B.AIR);
    }
}
