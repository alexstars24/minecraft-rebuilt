import { B, blocks } from "./blocks.js";
import { stateAt } from "./shapes.js";

export const treeSpecies = {
  oak: { log: B.OAK_LOG, leaf: B.OAK_LEAVES, sapling: B.OAK_SAPLING },
  birch: { log: B.BIRCH_LOG, leaf: B.BIRCH_LEAVES, sapling: B.BIRCH_SAPLING },
  spruce: {
    log: B.SPRUCE_LOG,
    leaf: B.SPRUCE_LEAVES,
    sapling: B.SPRUCE_SAPLING,
  },
  acacia: {
    log: B.ACACIA_LOG,
    leaf: B.ACACIA_LEAVES,
    sapling: B.ACACIA_SAPLING,
  },
  cherry: {
    log: B.CHERRY_LOG,
    leaf: B.CHERRY_LEAVES,
    sapling: B.CHERRY_SAPLING,
  },
};
export const saplingSpecies = Object.fromEntries(
  Object.entries(treeSpecies).map(([name, s]) => [s.sapling, name]),
);
const leafSpecies = Object.fromEntries(
  Object.entries(treeSpecies).map(([name, s]) => [s.leaf, name]),
);
const neighbors = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export function leafDrops(id, rng = Math.random) {
  const name = leafSpecies[id];
  if (!name) return [];
  const drops = [];
  if (rng() < 0.05) drops.push({ id: treeSpecies[name].sapling, count: 1 });
  if (rng() < 0.02)
    drops.push({ id: "stick", count: 1 + Math.floor(rng() * 2) });
  if (name === "oak" && rng() < 0.005) drops.push({ id: "apple", count: 1 });
  return drops;
}

// Search only face-connected leaves, counting edges to any supported log.
// A diagonal log does not sustain leaves and the seventh edge is too far.
export function leafDistance(world, x, y, z, loadedOnly = false) {
  const queue = [[x, y, z, 0]],
    seen = new Set([`${x},${y},${z}`]);
  let unknown = false;
  for (let i = 0; i < queue.length; i++) {
    const [px, py, pz, d] = queue[i];
    for (const [dx, dy, dz] of neighbors) {
      const nx = px + dx,
        ny = py + dy,
        nz = pz + dz,
        key = `${nx},${ny},${nz}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (
        loadedOnly &&
        ny >= -64 &&
        ny <= 319 &&
        world.chunks &&
        !world.chunks.has(`${Math.floor(nx / 16)},${Math.floor(nz / 16)}`) &&
        world.meta.type !== "Superflat"
      ) {
        unknown = true;
        continue;
      }
      const id = world.get(nx, ny, nz, !loadedOnly);
      if (blocks[id]?.log) return d + 1;
      if (d < 5 && blocks[id]?.leaf) queue.push([nx, ny, nz, d + 1]);
    }
  }
  return unknown ? null : 7;
}
export function updateLeafDistance(world, x, y, z) {
  const state = stateAt(world, x, y, z),
    distance = leafDistance(world, x, y, z, true);
  if (distance === null) return null;
  if (state.distance === distance) return distance;
  // Distance changes do not alter the mesh; avoid rebuilding a canopy merely
  // because a log was removed. Persist the state and notify connected leaves.
  world.states.set(`${x},${y},${z}`, { ...state, distance });
  world.changeCount++;
  return distance;
}
// A log/leaf edit can affect only leaves within six edges. Do not propagate
// initial distance discovery through an entire connected forest or generate
// chunks just to queue their leaves.
export function scheduleLeafUpdates(world, x, y, z) {
  const queue = [[x, y, z, 0]],
    seen = new Set([`${x},${y},${z}`]);
  for (let i = 0; i < queue.length; i++) {
    const [px, py, pz, d] = queue[i];
    if (d === 6) continue;
    for (const [dx, dy, dz] of neighbors) {
      const nx = px + dx,
        ny = py + dy,
        nz = pz + dz,
        key = `${nx},${ny},${nz}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!blocks[world.get(nx, ny, nz, false)]?.leaf) continue;
      world.schedule(nx, ny, nz);
      queue.push([nx, ny, nz, d + 1]);
    }
  }
}
export function randomTickLeaf(world, x, y, z, id, rng = Math.random) {
  if (stateAt(world, x, y, z).persistent) return;
  const distance = updateLeafDistance(world, x, y, z);
  if (distance === null || distance < 7) return;
  world.set(x, y, z, 0);
  for (const stack of leafDrops(id, rng))
    world.onDrop?.(
      stack.id,
      { x: x + 0.5, y: y + 0.5, z: z + 0.5 },
      stack.count,
    );
}

// Independent species geometry, using the original log and leaf artwork.
// Map cells so branches always take precedence over overlapping canopies.
export function treePattern(name, height, rng = Math.random) {
  const s = treeSpecies[name],
    cells = new Map();
  const leaf = (x, y, z) => {
    const key = `${x},${y},${z}`;
    if (!blocks[cells.get(key)?.id]?.log)
      cells.set(key, { x, y, z, id: s.leaf });
  };
  const log = (x, y, z, axis = "y") =>
    cells.set(`${x},${y},${z}`, { x, y, z, id: s.log, axis });
  const layer = (cx, cy, cz, r, rounded = true) => {
    for (let z = -r; z <= r; z++)
      for (let x = -r; x <= r; x++) {
        if (rounded && Math.abs(x) === r && Math.abs(z) === r) continue;
        leaf(cx + x, cy, cz + z);
      }
  };
  for (let y = 0; y < (name === "acacia" ? height - 2 : height); y++)
    log(0, y, 0);
  if (name === "spruce") {
    let radius = 0;
    for (let y = height; y >= 2; y--) {
      layer(0, y, 0, radius);
      radius = radius >= 2 ? 1 : radius + 1;
    }
  } else if (name === "acacia") {
    const [dx, dz] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ][Math.floor(rng() * 4)];
    for (let n = 1; n <= 2; n++) log(dx * n, height - 3 + n, dz * n);
    layer(dx * 2, height - 1, dz * 2, 3);
    layer(dx * 2, height, dz * 2, 2);
    if (rng() < 0.7) {
      for (let n = 1; n <= 2; n++)
        log(-dx * n, height - 3, -dz * n, dx ? "x" : "z");
      layer(-dx * 2, height - 2, -dz * 2, 2);
      layer(-dx * 2, height - 1, -dz * 2, 1);
    }
  } else if (name === "cherry") {
    for (const dir of [-1, 1]) {
      for (let n = 1; n <= 3; n++)
        log(dir * n, height - 3 + Math.floor(n / 2), 0, n === 2 ? "y" : "x");
      layer(dir * 3, height - 2, 0, 2);
      layer(dir * 3, height - 1, 0, 3);
      layer(dir * 3, height, 0, 2);
    }
  } else {
    for (let y = height - 2; y <= height + 1; y++) {
      const radius = y >= height ? 1 : 2;
      for (let z = -radius; z <= radius; z++)
        for (let x = -radius; x <= radius; x++) {
          if (
            Math.abs(x) === radius &&
            Math.abs(z) === radius &&
            (y === height + 1 || rng() < 0.5)
          )
            continue;
          leaf(x, y, z);
        }
    }
  }
  return [...cells.values()];
}
export function growTree(world, x, y, z, rng = Math.random) {
  const name = saplingSpecies[world.get(x, y, z)];
  if (
    !name ||
    ![B.DIRT, B.GRASS, B.FARMLAND, B.MOSS].includes(world.get(x, y - 1, z))
  )
    return false;
  const height =
      (name === "oak" ? 4 : name === "spruce" ? 6 : 5) + Math.floor(rng() * 3),
    cells = treePattern(name, height, rng);
  for (const cell of cells) {
    if (y + cell.y > 319) return false;
    const id = world.get(x + cell.x, y + cell.y, z + cell.z);
    if (id && !blocks[id]?.leaf && !blocks[id]?.plant) return false;
  }
  // Reserve a clear trunk and a block above it, including for short canopies.
  for (let yy = 0; yy <= height + 1; yy++) {
    const id = world.get(x, y + yy, z);
    if (id && !blocks[id]?.leaf && !blocks[id]?.plant) return false;
  }
  world.set(x, y, z, 0);
  for (const cell of cells) {
    world.set(x + cell.x, y + cell.y, z + cell.z, cell.id);
    if (blocks[cell.id]?.leaf)
      world.setState(x + cell.x, y + cell.y, z + cell.z, { persistent: false });
    if (cell.axis !== undefined)
      world.setState(x + cell.x, y + cell.y, z + cell.z, { axis: cell.axis });
  }
  world.set(x, y - 1, z, B.DIRT);
  return true;
}
