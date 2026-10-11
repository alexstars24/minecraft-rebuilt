import { B } from "./blocks.js";
import { hash } from "./math.js";

// Authored from the visible arena and player-facing rules. The seed shuffle is
// independent; it does not reproduce Mojang's placement algorithm.
export const FOUNTAIN = { x: 0, y: 64, z: 0 };
export function endSpikes(world) {
  const ranks = Array.from({ length: 10 }, (_, i) => i).sort(
    (a, b) => hash(a, 71, 0, world.seed) - hash(b, 71, 0, world.seed),
  );
  return ranks.map((rank, i) => {
    const angle = (i * Math.PI) / 5;
    return {
      id: i,
      rank,
      x: Math.round(Math.cos(angle) * 43),
      z: Math.round(Math.sin(angle) * 43),
      y: 76 + rank * 3,
      radius: 3 + Math.floor(rank / 3),
      caged: rank === 1 || rank === 2,
    };
  });
}
export function writeFountain(
  set,
  active = false,
  egg = false,
  state = () => {},
) {
  const y = FOUNTAIN.y;
  for (let x = -4; x <= 4; x++)
    for (let z = -4; z <= 4; z++) {
      const r = Math.hypot(x, z);
      if (r > 3.5) continue;
      for (let h = y; h <= y + 8; h++) set(x, h, z, B.AIR);
      set(x, y - 1, z, B.BEDROCK);
      if (r >= 2.5) set(x, y, z, B.BEDROCK);
      else if (active) set(x, y, z, B.END_PORTAL);
    }
  for (let h = y; h <= y + 3; h++) set(0, h, 0, B.BEDROCK);
  for (const [x, z, wall] of [
    [0, -1, 2],
    [-1, 0, 3],
    [0, 1, 0],
    [1, 0, 1],
  ]) {
    set(x, y + 2, z, B.TORCH);
    state(x, y + 2, z, { wall });
  }
  if (egg) set(0, y + 4, 0, B.DRAGON_EGG);
}
export function generateEndArena(world, cx, cz, set) {
  for (const spike of endSpikes(world)) {
    if (
      spike.x + spike.radius < cx * 16 ||
      spike.x - spike.radius > cx * 16 + 15 ||
      spike.z + spike.radius < cz * 16 ||
      spike.z - spike.radius > cz * 16 + 15
    )
      continue;
    for (let x = -spike.radius; x <= spike.radius; x++)
      for (let z = -spike.radius; z <= spike.radius; z++) {
        if (x * x + z * z >= spike.radius * spike.radius) continue;
        for (let y = 0; y < spike.y; y++)
          set(spike.x + x, y, spike.z + z, B.OBSIDIAN);
        for (let y = spike.y; y <= spike.y + 5; y++)
          set(spike.x + x, y, spike.z + z, B.AIR);
      }
    set(spike.x, spike.y, spike.z, B.BEDROCK);
    if (spike.caged)
      for (let x = -2; x <= 2; x++)
        for (let z = -2; z <= 2; z++)
          for (let y = 1; y <= 4; y++)
            if (Math.abs(x) === 2 || Math.abs(z) === 2 || y === 4)
              set(spike.x + x, spike.y + y, spike.z + z, B.IRON_BARS);
  }
  if (cx >= -1 && cx <= 0 && cz >= -1 && cz <= 0)
    writeFountain(
      set,
      !!world.meta.endFight?.defeated,
      false,
      (x, y, z, value) => {
        if (
          Math.floor(x / 16) === cx &&
          Math.floor(z / 16) === cz &&
          !world.states.has(`${x},${y},${z}`)
        )
          world.states.set(`${x},${y},${z}`, value);
      },
    );
}
