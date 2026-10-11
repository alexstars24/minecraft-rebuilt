import { B } from "./blocks.js";
import { respawnPosition } from "./sleep.js";

// Facing 0 is north, 1 west, 2 south, 3 east in this engine.
export function endFrames({ x, y, z }) {
  const out = [];
  for (let n = -1; n <= 1; n++)
    out.push(
      { x: x + n, y, z: z - 2, facing: 2 },
      { x: x + n, y, z: z + 2, facing: 0 },
      { x: x - 2, y, z: z + n, facing: 3 },
      { x: x + 2, y, z: z + n, facing: 1 },
    );
  return out;
}
export function completeEndFrame(world, center) {
  return endFrames(center).every((f) => {
    const s = world.states.get(`${f.x},${f.y},${f.z}`);
    return (
      world.get(f.x, f.y, f.z) === B.END_PORTAL_FRAME &&
      s?.eye === true &&
      s.facing === f.facing
    );
  });
}
export function activateEndPortal(world, x, y, z) {
  for (const offset of endFrames({ x: 0, y: 0, z: 0 })) {
    const center = { x: x - offset.x, y, z: z - offset.z };
    if (!completeEndFrame(world, center)) continue;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        world.set(center.x + dx, y, center.z + dz, B.END_PORTAL);
    return center;
  }
  return null;
}
export function fillEndFrame(game, hit) {
  const { world: w, player: p } = game;
  if (hit?.id !== B.END_PORTAL_FRAME || p.inventory.held?.id !== "ender_eye")
    return false;
  const s = w.states.get(`${hit.x},${hit.y},${hit.z}`) || {};
  if (s.eye) return false;
  w.setState(hit.x, hit.y, hit.z, { eye: true });
  if (!p.creative) p.inventory.removeSelected();
  game.audio.play("end_portal.fill", 1, 0.9 + Math.random() * 0.2, {
    x: hit.x + 0.5,
    y: hit.y + 0.8,
    z: hit.z + 0.5,
  });
  const portal = activateEndPortal(w, hit.x, hit.y, hit.z);
  if (portal) game.audio.play("end_portal.open", 1, 1);
  return true;
}
export function prepareEndArrival(world) {
  for (let x = 98; x <= 102; x++)
    for (let z = -2; z <= 2; z++) {
      world.set(x, 48, z, B.OBSIDIAN);
      for (let y = 49; y <= 51; y++) {
        const id = world.get(x, y, z);
        world.set(x, y, z, B.AIR);
        // Existing player-built blocks are removed by arrival, as in the game.
        // Item transport and automatic drop harvesting will follow entity travel.
      }
    }
  return {
    position: { x: 100.5, y: 49, z: 0.5 },
    yaw: Math.PI / 2,
    pitch: 0,
    velocity: { x: 0, y: 0, z: 0 },
  };
}
export function touchingEndPortal(world, player) {
  const r = player.width / 2;
  for (
    let y = Math.floor(player.pos.y);
    y <= Math.floor(player.pos.y + player.height);
    y++
  )
    for (
      let z = Math.floor(player.pos.z - r);
      z <= Math.floor(player.pos.z + r);
      z++
    )
      for (
        let x = Math.floor(player.pos.x - r);
        x <= Math.floor(player.pos.x + r);
        x++
      )
        if (
          world.get(x, y, z, false) === B.END_PORTAL &&
          player.pos.y < y + 0.75 &&
          player.pos.y + player.height > y
        )
          return true;
  return false;
}
export function tickEndPortal(game) {
  if (
    game.changing ||
    game.player.dead ||
    game.player.mode === "Spectator" ||
    !touchingEndPortal(game.world, game.player)
  )
    return false;
  if (game.world.dimension === "end") {
    if (game.world.meta.endFight && !game.world.meta.endFight.defeated)
      return false;
    const destination = game.dimensions.destination("overworld");
    const spawn = respawnPosition(destination, game.player);
    if (game.completeEnd) game.completeEnd(spawn.position);
    else
      game.travel("overworld", { position: spawn.position, endPortal: true });
  } else game.travel("end", { endPortal: true });
  return true;
}
