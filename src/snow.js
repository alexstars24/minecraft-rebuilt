import { B, blocks, blockDrop } from "./blocks.js";
import { boxesFor, stateAt } from "./shapes.js";
import { snowLayers } from "./snow-state.js";

// Java snow layers require a complete upper face (leaves also support snow).
export function snowSupported(world, x, y, z) {
  const id = world.get(x, y - 1, z),
    b = blocks[id];
  if (id === B.SNOW) return snowLayers(stateAt(world, x, y - 1, z)) === 8;
  if (b?.leaf) return true;
  if (!b?.solid) return false;
  if (!b.shape) return true;
  if (!["slab", "stairs", "trapdoor"].includes(b.shape)) return false;
  return boxesFor(world, x, y - 1, z, id).some(
    ([x0, , z0, x1, y1, z1]) =>
      x0 === 0 && z0 === 0 && x1 === 1 && y1 === 1 && z1 === 1,
  );
}

export function updateSnowSupport(world, x, y, z) {
  if (!snowSupported(world, x, y, z)) world.set(x, y, z, 0);
}

export function placeSnowLayer(world, hit, canOccupy = () => true) {
  let x = hit.x + hit.normal.x,
    y = hit.y + hit.normal.y,
    z = hit.z + hit.normal.z;
  if (
    hit.id === B.SNOW &&
    hit.normal.y > 0 &&
    snowLayers(stateAt(world, hit.x, hit.y, hit.z)) < 8
  ) {
    x = hit.x;
    y = hit.y;
    z = hit.z;
  }
  const current = world.get(x, y, z),
    layers = current === B.SNOW ? snowLayers(stateAt(world, x, y, z)) + 1 : 1;
  if (
    layers > 8 ||
    (current !== B.SNOW &&
      current &&
      !blocks[current]?.plant &&
      !blocks[current]?.fluid) ||
    !snowSupported(world, x, y, z) ||
    !canOccupy(x, y, z, (layers - 1) / 8)
  )
    return false;
  if (current !== B.SNOW && !world.set(x, y, z, B.SNOW)) return false;
  world.setState(x, y, z, { layers });
  return true;
}

export function snowDrops(id, state, tool) {
  if (!blockDrop(id, tool)) return [];
  return [{ id: "snowball", count: id === B.SNOW ? snowLayers(state) : 4 }];
}

export function meltSnow(world, x, y, z) {
  // Skylight never melts snow. Wait for a complete light map after edits,
  // rather than building a whole neighboring light volume inside a random tick.
  const light = world.blockLightAt(x, y, z);
  if (light !== null && light >= 12) world.set(x, y, z, 0);
}
