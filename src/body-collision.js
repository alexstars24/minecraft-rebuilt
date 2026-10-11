import { boxesFor } from "./shapes.js";
import { blocks } from "./blocks.js";

const epsilon = 0.00001;
export function suffocating(world, pos, eye, width) {
  const r = width * 0.4;
  const y = Math.floor(pos.y + eye);
  for (
    let x = Math.floor(pos.x - r + epsilon);
    x <= Math.floor(pos.x + r - epsilon);
    x++
  )
    for (
      let z = Math.floor(pos.z - r + epsilon);
      z <= Math.floor(pos.z + r - epsilon);
      z++
    ) {
      const block = blocks[world.get(x, y, z)];
      if (block?.solid && block?.opaque && !block?.shape) return true;
    }
  return false;
}
function* collisionBoxes(world, min, max) {
  for (let x = Math.floor(min.x); x <= Math.floor(max.x); x++)
    // Fences extend half a block beyond their owning cell.
    for (let y = Math.floor(min.y) - 1; y <= Math.floor(max.y); y++)
      for (let z = Math.floor(min.z); z <= Math.floor(max.z); z++)
        for (const b of boxesFor(world, x, y, z, world.get(x, y, z), true))
          yield [x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]];
}
export function bodyCollides(world, pos, width, height) {
  const r = width / 2;
  const min = { x: pos.x - r, y: pos.y, z: pos.z - r };
  const max = { x: pos.x + r, y: pos.y + height, z: pos.z + r };
  for (const b of collisionBoxes(world, min, max))
    if (
      ["x", "y", "z"].every(
        (a, i) => max[a] - epsilon > b[i] && min[a] + epsilon < b[i + 3],
      )
    )
      return true;
  return false;
}

// Clip the entire swept body against shapes, including at terminal fall speed.
export function clipBodyMotion(world, pos, width, height, axis, amount) {
  if (!amount) return 0;
  const r = width / 2;
  const min = { x: pos.x - r, y: pos.y, z: pos.z - r };
  const max = { x: pos.x + r, y: pos.y + height, z: pos.z + r };
  const sweptMin = { ...min, [axis]: min[axis] + Math.min(0, amount) };
  const sweptMax = { ...max, [axis]: max[axis] + Math.max(0, amount) };
  const axes = ["x", "y", "z"],
    at = axes.indexOf(axis);
  for (const b of collisionBoxes(world, sweptMin, sweptMax)) {
    if (
      !axes.every(
        (a, i) =>
          i === at || (max[a] - epsilon > b[i] && min[a] + epsilon < b[i + 3]),
      )
    )
      continue;
    if (amount > 0 && max[axis] <= b[at] + epsilon)
      amount = Math.min(amount, Math.max(0, b[at] - max[axis]));
    else if (amount < 0 && min[axis] >= b[at + 3] - epsilon)
      amount = Math.max(amount, Math.min(0, b[at + 3] - min[axis]));
  }
  return amount;
}
