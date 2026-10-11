import { B, blocks, isSolid } from "./blocks.js";
import { stateAt } from "./shapes.js";
import { saplingSpecies, growTree, randomTickLeaf } from "./trees.js";
import { meltSnow } from "./snow.js";
import { snowLayers } from "./snow-state.js";
import { precipitationAt } from "./weather.js";
import { fireSupported, tickFire } from "./fire.js";
import { torchSupported } from "./torches.js";

export const crops = {
  [B.NETHER_WART]: {
    seed: "nether_wart",
    produce: "nether_wart",
    maxAge: 3,
    prefix: "nether_wart_stage",
  },
  [B.WHEAT]: {
    seed: "wheat_seeds",
    produce: "wheat",
    maxAge: 7,
    prefix: "wheat_stage",
  },
  [B.CARROTS]: {
    seed: "carrot",
    produce: "carrot",
    maxAge: 7,
    prefix: "carrots_stage",
  },
  [B.POTATOES]: {
    seed: "potato",
    produce: "potato",
    maxAge: 7,
    prefix: "potatoes_stage",
  },
  [B.BEETROOTS]: {
    seed: "beetroot_seeds",
    produce: "beetroot",
    maxAge: 3,
    prefix: "beetroots_stage",
  },
};
export const seedToCrop = Object.fromEntries(
  Object.entries(crops).map(([id, c]) => [c.seed, Number(id)]),
);
export function cropAge(world, x, y, z) {
  return stateAt(world, x, y, z).age || 0;
}
export function cropTexture(world, x, y, z, id) {
  const crop = crops[id],
    age = Math.min(crop.maxAge, cropAge(world, x, y, z));
  return (
    crop.prefix +
    (id === B.NETHER_WART
      ? age === 3
        ? 2
        : age > 0
          ? 1
          : 0
      : [B.CARROTS, B.POTATOES].includes(id)
        ? age === 7
          ? 3
          : Math.min(2, Math.floor(age / 2))
        : age)
  );
}
export function plantSupported(world, x, y, z, id = world.get(x, y, z)) {
  if (id === B.COBWEB) return true;
  const below = world.get(x, y - 1, z);
  if (id === B.TORCH) return torchSupported(world, x, y, z);
  if (id === B.FIRE) return fireSupported(world, x, y, z);
  if (id === B.NETHER_WART) return below === B.SOUL_SAND;
  if (crops[id]) return below === B.FARMLAND;
  if (id === B.SUGAR_CANE)
    return (
      below === id ||
      ([B.DIRT, B.GRASS, B.SAND].includes(below) &&
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dz]) => world.get(x + dx, y - 1, z + dz) === B.WATER))
    );
  if (saplingSpecies[id])
    return [B.DIRT, B.GRASS, B.FARMLAND, B.MOSS].includes(below);
  return isSolid(below);
}
export function cropDrops(world, x, y, z, id, rng = Math.random) {
  const c = crops[id];
  if (!c) return null;
  if (id === B.NETHER_WART)
    return [
      {
        id: "nether_wart",
        count: cropAge(world, x, y, z) === 3 ? 2 + Math.floor(rng() * 3) : 1,
      },
    ];
  if (cropAge(world, x, y, z) < c.maxAge) return [{ id: c.seed, count: 1 }];
  const bonus = Array.from({ length: 3 }, () => (rng() < 4 / 7 ? 1 : 0)).reduce(
    (a, b) => a + b,
    0,
  );
  if (id === B.WHEAT || id === B.BEETROOTS)
    return [
      { id: c.produce, count: 1 },
      { id: c.seed, count: 1 + bonus },
    ];
  const drops = [{ id: c.produce, count: 2 + bonus }];
  if (id === B.POTATOES && rng() < 0.02)
    drops.push({ id: "poisonous_potato", count: 1 });
  return drops;
}
export function hydrated(world, x, y, z) {
  if (precipitationAt(world, x, y + 1, z, "rain")) return true;
  for (let dx = -4; dx <= 4; dx++)
    for (let dz = -4; dz <= 4; dz++)
      for (let dy = 0; dy <= 1; dy++)
        if (world.get(x + dx, y + dy, z + dz) === B.WATER) return true;
  return false;
}
export function growthProbability(world, x, y, z, id) {
  let points = 1;
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++)
      if (world.get(x + dx, y - 1, z + dz) === B.FARMLAND)
        points +=
          (stateAt(world, x + dx, y - 1, z + dz).moisture > 0 ? 3 : 1) *
          (dx || dz ? 0.25 : 1);
  const northSouth =
      world.get(x, y, z - 1) === id || world.get(x, y, z + 1) === id,
    eastWest = world.get(x - 1, y, z) === id || world.get(x + 1, y, z) === id,
    diagonal = [-1, 1].some((dx) =>
      [-1, 1].some((dz) => world.get(x + dx, y, z + dz) === id),
    );
  if ((northSouth && eastWest) || diagonal) points /= 2;
  return 1 / (Math.floor(25 / points) + 1);
}
export function plantDrops(world, x, y, z, id, rng = Math.random) {
  const crop = cropDrops(world, x, y, z, id, rng);
  if (crop) return crop;
  if (id === B.TALL_GRASS)
    return rng() < 1 / 8 ? [{ id: "wheat_seeds", count: 1 }] : [];
  if (id === B.DEAD_BUSH) {
    const count = Math.floor(rng() * 3);
    return count ? [{ id: "stick", count }] : [];
  }
  return blocks[id]?.drop ? [{ id: blocks[id].drop, count: 1 }] : [];
}
function dropPlant(world, x, y, z, id) {
  const drops = plantDrops(world, x, y, z, id, () => world.random());
  world.set(x, y, z, 0);
  for (const s of drops)
    if (s.id && s.count)
      world.onDrop?.(s.id, { x: x + 0.5, y: y + 0.25, z: z + 0.5 }, s.count);
}
export function updatePlantSupport(world, x, y, z, id) {
  if (!plantSupported(world, x, y, z, id)) {
    dropPlant(world, x, y, z, id);
    return false;
  }
  return true;
}
export function boneMeal(world, x, y, z, rng = Math.random) {
  const id = world.get(x, y, z),
    c = crops[id];
  if (id === B.NETHER_WART) return false;
  if (c) {
    const age = cropAge(world, x, y, z);
    if (age >= c.maxAge) return false;
    const increment =
      id === B.BEETROOTS ? (rng() < 0.75 ? 1 : 0) : 2 + Math.floor(rng() * 4);
    world.setState(x, y, z, { age: Math.min(c.maxAge, age + increment) });
    return true;
  }
  if (saplingSpecies[id]) {
    if (rng() < 0.45) {
      if (stateAt(world, x, y, z).stage) growTree(world, x, y, z, rng);
      else world.setState(x, y, z, { stage: 1 });
    }
    return true;
  }
  if (id === B.GRASS) {
    for (let i = 0; i < 64; i++) {
      const dx = Math.floor(rng() * 9) - 4,
        dz = Math.floor(rng() * 9) - 4;
      if (
        world.get(x + dx, y, z + dz) === B.GRASS &&
        world.get(x + dx, y + 1, z + dz) === 0
      )
        world.set(
          x + dx,
          y + 1,
          z + dz,
          rng() < 0.1 ? (rng() < 0.5 ? B.POPPY : B.DANDELION) : B.TALL_GRASS,
        );
    }
    return true;
  }
  return false;
}
export function randomTickBlock(world, x, y, z, id, rng = Math.random) {
  if (id === B.FIRE) {
    tickFire(world, x, y, z, rng);
    return;
  }
  if (id === B.NETHER_WART) {
    if (updatePlantSupport(world, x, y, z, id)) {
      const age = cropAge(world, x, y, z);
      if (age < 3 && rng() < 0.1) world.setState(x, y, z, { age: age + 1 });
    }
    return;
  }
  if (id === B.SNOW) {
    meltSnow(world, x, y, z);
    return;
  }
  if (blocks[id]?.leaf) {
    randomTickLeaf(world, x, y, z, id, rng);
    return;
  }
  if (id === B.FARMLAND) {
    if (isSolid(world.get(x, y + 1, z))) {
      world.set(x, y, z, B.DIRT);
      return;
    }
    const moisture = stateAt(world, x, y, z).moisture || 0;
    if (hydrated(world, x, y, z)) {
      if (moisture !== 7) world.setState(x, y, z, { moisture: 7 });
    } else if (moisture > 0)
      world.setState(x, y, z, { moisture: moisture - 1 });
    else if (!crops[world.get(x, y + 1, z)]) world.set(x, y, z, B.DIRT);
    return;
  }
  const c = crops[id];
  if (c) {
    if (!updatePlantSupport(world, x, y, z, id)) return;
    const age = cropAge(world, x, y, z);
    if (
      age < c.maxAge &&
      world.lightAt(x, y, z) >= 9 &&
      rng() < growthProbability(world, x, y, z, id) &&
      (id !== B.BEETROOTS || rng() >= 1 / 3)
    )
      world.setState(x, y, z, { age: age + 1 });
    return;
  }
  if (id === B.SUGAR_CANE) {
    if (!updatePlantSupport(world, x, y, z, id) || world.get(x, y + 1, z))
      return;
    let height = 1;
    while (world.get(x, y - height, z) === id) height++;
    if (height >= 3) return;
    const age = stateAt(world, x, y, z).age || 0;
    if (age >= 15) {
      world.set(x, y + 1, z, id);
      world.setState(x, y, z, { age: 0 });
    } else world.setState(x, y, z, { age: age + 1 });
  } else if (
    saplingSpecies[id] &&
    world.lightAt(x, y + 1, z) >= 9 &&
    rng() < 1 / 7
  ) {
    if (stateAt(world, x, y, z).stage) growTree(world, x, y, z, rng);
    else world.setState(x, y, z, { stage: 1 });
  } else if (id === B.GRASS) {
    if (
      world.get(x, y + 1, z) === B.SNOW &&
      snowLayers(stateAt(world, x, y + 1, z)) > 1
    ) {
      world.set(x, y, z, B.DIRT);
      return;
    }
    if (
      world.lightAt(x, y + 1, z) < 4 &&
      blocks[world.get(x, y + 1, z)]?.opaque
    ) {
      world.set(x, y, z, B.DIRT);
      return;
    }
    if (world.lightAt(x, y + 1, z) >= 9)
      for (let i = 0; i < 4; i++) {
        const xx = x + Math.floor(rng() * 3) - 1,
          zz = z + Math.floor(rng() * 3) - 1,
          yy = y + Math.floor(rng() * 5) - 3;
        if (
          world.get(xx, yy, zz) === B.DIRT &&
          !blocks[world.get(xx, yy + 1, zz)]?.opaque &&
          world.lightAt(xx, yy + 1, zz) >= 4
        )
          world.set(xx, yy, zz, B.GRASS);
      }
  }
}
