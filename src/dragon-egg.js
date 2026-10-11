import * as THREE from "three";
import { B } from "./blocks.js";

export function teleportDragonEgg(game, hit) {
  if (hit?.id !== B.DRAGON_EGG || game.player.mode === "Spectator")
    return false;
  const w = game.world;
  for (let n = 0; n < 1000; n++) {
    const x = hit.x + Math.floor(w.random() * 16) - Math.floor(w.random() * 16),
      y = hit.y + Math.floor(w.random() * 8) - Math.floor(w.random() * 8),
      z = hit.z + Math.floor(w.random() * 16) - Math.floor(w.random() * 16);
    if (y < w.minY || y > w.maxY || w.get(x, y, z) !== B.AIR) continue;
    w.set(hit.x, hit.y, hit.z, B.AIR);
    w.set(x, y, z, B.DRAGON_EGG);
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      game.renderer.spriteParticles(
        "textures/particle/generic_0.png",
        new THREE.Vector3(
          hit.x + (x - hit.x) * t + 0.5,
          hit.y + (y - hit.y) * t + 0.5,
          hit.z + (z - hit.z) * t + 0.5,
        ),
        4,
        0x9944cc,
      );
    }
    return true;
  }
  return true;
}
