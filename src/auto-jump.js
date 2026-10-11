import { B, blocks } from "./blocks.js";
import { boxesFor } from "./shapes.js";

const MAX_JUMP = 1.2522;
// Intersection of a horizontal movement segment with an expanded block shape.
function entry(x, z, dx, dz, box, radius) {
  let near = 0,
    far = 1;
  for (const [start, delta, lo, hi] of [
    [x, dx, box[0] - radius, box[3] + radius],
    [z, dz, box[2] - radius, box[5] + radius],
  ]) {
    if (Math.abs(delta) < 1e-8) {
      if (start <= lo || start >= hi) return null;
      continue;
    }
    const a = (lo - start) / delta,
      b = (hi - start) / delta;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  return near;
}

export function shouldAutoJump(player, inputX, inputZ) {
  if (
    !player.onGround ||
    player.sneaking ||
    player.flying ||
    player.mode === "Spectator" ||
    player.jumpCooldown
  )
    return false;
  const length = Math.hypot(inputX, inputZ);
  if (length < 1e-8) return false;
  const nx = inputX / length,
    nz = inputZ / length;
  if (-Math.sin(player.yaw) * nx - Math.cos(player.yaw) * nz < -0.15)
    return false;
  const distance = Math.max(
    0.65,
    Math.hypot(player.vel.x, player.vel.z) * 3 + 0.3,
  );
  const dx = nx * distance,
    dz = nz * distance,
    p = player.pos,
    radius = player.width / 2;
  let candidate = null;
  for (
    let z = Math.floor(Math.min(p.z, p.z + dz) - radius);
    z <= Math.floor(Math.max(p.z, p.z + dz) + radius);
    z++
  )
    for (
      let x = Math.floor(Math.min(p.x, p.x + dx) - radius);
      x <= Math.floor(Math.max(p.x, p.x + dx) + radius);
      x++
    )
      for (let y = Math.floor(p.y) - 1; y <= Math.floor(p.y + MAX_JUMP); y++) {
        const id = player.world.get(x, y, z);
        if (!blocks[id]?.solid && id !== B.SNOW) continue;
        for (const local of boxesFor(player.world, x, y, z, id, true)) {
          const rise = y + local[4] - p.y;
          if (rise <= 0.6 + 1e-5 || rise > MAX_JUMP + 1e-5) continue;
          const box = local.map((n, i) => n + [x, y, z][i % 3]);
          const at = entry(p.x, p.z, dx, dz, box, radius);
          if (at !== null && (!candidate || at < candidate.at))
            candidate = { at, rise };
        }
      }
  if (!candidate) return false;
  // Use the normal jump impulse, but first establish a clear upper route. This
  // rejects high walls, fences, low ceilings and blocked landing spaces.
  const landing = Math.min(1, candidate.at + (radius + 0.05) / distance);
  for (let t = 0; t <= landing + 1e-8; t += 0.08 / distance)
    if (
      player.collides(p.x + dx * t, p.y + candidate.rise + 1e-5, p.z + dz * t)
    )
      return false;
  return !player.collides(
    p.x + dx * landing,
    p.y + candidate.rise + 1e-5,
    p.z + dz * landing,
  );
}
