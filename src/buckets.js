import { B, blocks } from "./blocks.js";
import { MIN_Y, MAX_Y } from "./world.js";
import { fluidLevel, fluidReplaceable, placeFluid } from "./fluids.js";
import { raycastWorld } from "./shapes.js";
function exchange(player, filled) {
  const inventory = player.inventory;
  if (player.creative) {
    if (!inventory.slots.some((s) => s?.id === filled)) inventory.add(filled);
    return;
  }
  if (inventory.held.count === 1)
    inventory.slots[inventory.selected] = { id: filled, count: 1 };
  else {
    inventory.removeSelected();
    if (inventory.add(filled))
      player.world.onDrop?.(
        filled,
        {
          x: player.pos.x,
          y: player.pos.y + player.eye * 0.5,
          z: player.pos.z,
        },
        1,
      );
  }
}
export function fillBucket(player, origin, direction, reach = 5) {
  if (player.inventory.held?.id !== "bucket") return null;
  const world = player.world;
  const hit = raycastWorld(
    world,
    origin,
    direction,
    reach,
    true,
    false,
    (id, x, y, z) => !blocks[id]?.fluid || fluidLevel(world, x, y, z) === 0,
  );
  if (!hit || !blocks[hit.id]?.fluid) return null;
  world.set(hit.x, hit.y, hit.z, 0);
  exchange(player, hit.id === B.WATER ? "water_bucket" : "lava_bucket");
  return {
    x: hit.x,
    y: hit.y,
    z: hit.z,
    fluid: hit.id,
    sound: hit.id === B.WATER ? "bucket.fill" : "bucket.fill_lava",
  };
}
export function emptyBucket(player, hit) {
  const held = player.inventory.held;
  if (!hit || !["water_bucket", "lava_bucket"].includes(held?.id)) return null;
  const world = player.world,
    id = held.id === "water_bucket" ? B.WATER : B.LAVA;
  const replace = fluidReplaceable(hit.id) || blocks[hit.id]?.fluid;
  const x = hit.x + (replace ? 0 : hit.normal.x),
    y = hit.y + (replace ? 0 : hit.normal.y),
    z = hit.z + (replace ? 0 : hit.normal.z);
  const old = world.get(x, y, z);
  if (
    y < (world.minY ?? MIN_Y) ||
    y > (world.maxY ?? MAX_Y) ||
    (!fluidReplaceable(old) && !blocks[old]?.fluid)
  )
    return null;
  if (
    (world.dimension === "nether" || world.meta.dimension === "Nether") &&
    id === B.WATER
  ) {
    if (!player.creative) exchange(player, "bucket");
    return { x, y, z, fluid: id, sound: "fizz", evaporated: true };
  }
  placeFluid(world, x, y, z, id);
  if (!player.creative) exchange(player, "bucket");
  return {
    x,
    y,
    z,
    fluid: id,
    sound: id === B.WATER ? "bucket.empty" : "bucket.empty_lava",
  };
}
