import { B, blocks, isSolid } from "./blocks.js";
import { clamp } from "./math.js";
import { portalCoordinates } from "./dimension-types.js";
import { tickEndPortal } from "./end-portals.js";

const interior = (id) => id === B.AIR || id === B.NETHER_PORTAL;
const horizontal = (axis) => (axis === "x" ? [1, 0] : [0, 1]);
export function portalCell(rect, u, v) {
  return {
    x: rect.x + (rect.axis === "x" ? u : 0),
    y: rect.y + v,
    z: rect.z + (rect.axis === "z" ? u : 0),
  };
}
export function portalRectangle(world, x, y, z, axis) {
  const [dx, dz] = horizontal(axis);
  if (!interior(world.get(x, y, z))) return null;
  let down = 0;
  while (down < 21 && interior(world.get(x, y - 1, z))) {
    y--;
    down++;
  }
  if (world.get(x, y - 1, z) !== B.OBSIDIAN) return null;
  let left = 0;
  while (left < 21 && interior(world.get(x - dx, y, z - dz))) {
    x -= dx;
    z -= dz;
    left++;
  }
  if (world.get(x - dx, y, z - dz) !== B.OBSIDIAN) return null;
  let width = 0;
  while (width <= 21 && interior(world.get(x + dx * width, y, z + dz * width)))
    width++;
  if (
    width < 2 ||
    width > 21 ||
    world.get(x + dx * width, y, z + dz * width) !== B.OBSIDIAN
  )
    return null;
  for (let u = 0; u < width; u++)
    if (world.get(x + dx * u, y - 1, z + dz * u) !== B.OBSIDIAN) return null;
  let height = 0;
  for (; height <= 21; height++) {
    const row = Array.from({ length: width }, (_, u) =>
      world.get(x + dx * u, y + height, z + dz * u),
    );
    if (row.every((id) => id === B.OBSIDIAN)) break;
    if (
      !row.every(interior) ||
      world.get(x - dx, y + height, z - dz) !== B.OBSIDIAN ||
      world.get(x + dx * width, y + height, z + dz * width) !== B.OBSIDIAN
    )
      return null;
  }
  return height >= 3 && height <= 21 ? { x, y, z, axis, width, height } : null;
}
export function ignitePortal(world, x, y, z) {
  if (world.dimension === "end") return null;
  const rect =
    portalRectangle(world, x, y, z, "x") ||
    portalRectangle(world, x, y, z, "z");
  if (!rect) return null;
  for (let v = 0; v < rect.height; v++)
    for (let u = 0; u < rect.width; u++) {
      const p = portalCell(rect, u, v);
      world.set(p.x, p.y, p.z, B.NETHER_PORTAL);
      world.setState(p.x, p.y, p.z, { axis: rect.axis });
    }
  return rect;
}
export function updatePortal(world, x, y, z) {
  if (world.get(x, y, z) !== B.NETHER_PORTAL) return;
  const axis = world.states.get(`${x},${y},${z}`)?.axis || "x";
  const rect = portalRectangle(world, x, y, z, axis);
  if (rect) {
    let complete = true;
    for (let v = 0; v < rect.height; v++)
      for (let u = 0; u < rect.width; u++) {
        const p = portalCell(rect, u, v);
        if (world.get(p.x, p.y, p.z) !== B.NETHER_PORTAL) complete = false;
      }
    if (complete) return;
  }
  // Remove the connected sheet atomically, including across chunk boundaries.
  const pending = [[x, y, z]],
    seen = new Set();
  while (pending.length) {
    const [xx, yy, zz] = pending.pop(),
      key = `${xx},${yy},${zz}`;
    if (seen.has(key) || world.get(xx, yy, zz) !== B.NETHER_PORTAL) continue;
    seen.add(key);
    world.set(xx, yy, zz, B.AIR);
    const [dx, dz] = horizontal(axis);
    pending.push(
      [xx + dx, yy, zz + dz],
      [xx - dx, yy, zz - dz],
      [xx, yy + 1, zz],
      [xx, yy - 1, zz],
    );
  }
}
export function existingPortals(world) {
  const portals = new Map();
  const seen = new Set();
  for (const [pos, id] of world.edits) {
    if (id !== B.NETHER_PORTAL || seen.has(pos)) continue;
    const [x, y, z] = pos.split(",").map(Number);
    const axis = world.states.get(pos)?.axis || "x";
    const rect = portalRectangle(world, x, y, z, axis);
    if (rect) {
      let complete = true;
      for (let v = 0; v < rect.height; v++)
        for (let u = 0; u < rect.width; u++) {
          const p = portalCell(rect, u, v);
          seen.add(`${p.x},${p.y},${p.z}`);
          if (world.get(p.x, p.y, p.z) !== B.NETHER_PORTAL) complete = false;
        }
      if (complete) portals.set(`${rect.x},${rect.y},${rect.z},${axis}`, rect);
    }
  }
  return [...portals.values()];
}
export function findPortal(world, target) {
  const radius = world.dimension === "nether" ? 16 : 128;
  let closest = null,
    distance = Infinity;
  for (const rect of existingPortals(world)) {
    for (let u = 0; u < rect.width; u++)
      for (let v = 0; v < rect.height; v++) {
        const p = portalCell(rect, u, v);
        if (
          Math.abs(p.x - Math.floor(target.x)) > radius ||
          Math.abs(p.z - Math.floor(target.z)) > radius
        )
          continue;
        const d =
          (p.x + 0.5 - target.x) ** 2 +
          (p.y - target.y) ** 2 +
          (p.z + 0.5 - target.z) ** 2;
        if (d < distance || (d === distance && rect.y < closest.y)) {
          distance = d;
          closest = rect;
        }
      }
  }
  return closest;
}
function clearPortalSite(world, rect, wide) {
  for (let u = -1; u <= 2; u++)
    for (let d = -wide; d <= wide; d++) {
      const p = portalCell(rect, u, 0);
      const x = p.x + (rect.axis === "z" ? d : 0),
        z = p.z + (rect.axis === "x" ? d : 0);
      if (!blocks[world.get(x, rect.y - 1, z)]?.opaque) return false;
      for (let v = 0; v <= 3; v++)
        if (world.get(x, rect.y + v, z)) return false;
    }
  return true;
}
export function createPortal(world, target, axis = "x") {
  const top = world.dimension === "nether" ? 123 : world.maxY - 4;
  let best = null;
  for (const wide of [1, 0]) {
    let distance = Infinity;
    for (let dz = -16; dz <= 16; dz++)
      for (let dx = -16; dx <= 16; dx++) {
        const x = Math.floor(target.x) + dx,
          z = Math.floor(target.z) + dz;
        for (let y = top; y > world.minY; y--) {
          if (world.get(x, y, z) || !isSolid(world.get(x, y - 1, z))) continue;
          const rect = { x, y, z, width: 2, height: 3, axis };
          const d =
            (x + 0.5 - target.x) ** 2 +
            (y - target.y) ** 2 +
            (z + 0.5 - target.z) ** 2;
          if (d >= distance || !clearPortalSite(world, rect, wide)) continue;
          best = rect;
          distance = d;
        }
      }
    if (best) break;
  }
  if (!best) {
    best = {
      x: Math.floor(target.x),
      y: clamp(
        Math.floor(target.y),
        70,
        world.dimension === "nether" ? 118 : world.maxY - 9,
      ),
      z: Math.floor(target.z),
      axis,
      width: 2,
      height: 3,
    };
    for (let u = -1; u <= 2; u++)
      for (let d = -1; d <= 1; d++) {
        const p = portalCell(best, u, 0),
          x = p.x + (axis === "z" ? d : 0),
          z = p.z + (axis === "x" ? d : 0);
        world.set(x, best.y - 1, z, B.OBSIDIAN);
        for (let v = 0; v <= 3; v++) world.set(x, best.y + v, z, B.AIR);
      }
  }
  for (let v = -1; v <= 3; v++)
    for (let u = -1; u <= 2; u++) {
      const p = portalCell(best, u, v);
      if (v === -1 || v === 3 || u === -1 || u === 2)
        world.set(p.x, p.y, p.z, B.OBSIDIAN);
    }
  ignitePortal(world, best.x, best.y, best.z);
  return best;
}
export function portalArrival(source, destination, player) {
  const sourceU =
    source.axis === "x" ? player.pos.x - source.x : player.pos.z - source.z;
  const u =
    player.width / 2 +
    clamp((sourceU - player.width / 2) / (source.width - player.width), 0, 1) *
      (destination.width - player.width);
  const v =
    clamp((player.pos.y - source.y) / (source.height - player.height), 0, 1) *
    (destination.height - player.height);
  const position = {
    x: destination.x + (destination.axis === "x" ? u : 0.5),
    y: destination.y + v,
    z: destination.z + (destination.axis === "z" ? u : 0.5),
  };
  const turn = source.axis === destination.axis ? 0 : Math.PI / 2;
  return {
    position,
    yaw: player.yaw + turn,
    velocity: turn
      ? { x: -player.vel.z, y: player.vel.y, z: player.vel.x }
      : { ...player.vel },
  };
}
export function touchingPortal(world, player) {
  const r = player.width / 2;
  for (let y = Math.floor(player.pos.y); y < player.pos.y + player.height; y++)
    for (let z = Math.floor(player.pos.z - r); z < player.pos.z + r; z++)
      for (let x = Math.floor(player.pos.x - r); x < player.pos.x + r; x++) {
        if (world.get(x, y, z) !== B.NETHER_PORTAL) continue;
        const axis = world.states.get(`${x},${y},${z}`)?.axis || "x";
        const at = axis === "x" ? player.pos.z - z : player.pos.x - x;
        if (at + r <= 0.375 || at - r >= 0.625) continue;
        return portalRectangle(world, x, y, z, axis);
      }
  return null;
}
export class PortalController {
  constructor(game) {
    this.game = game;
    this.progress = 0;
    this.age = 0;
  }
  tick() {
    if (tickEndPortal(this.game)) return;
    const { world, player } = this.game;
    this.age++;
    if (this.game.renderer?.spriteParticles && this.age % 4 === 0) {
      if (
        world !== this.cachedWorld ||
        world.changeCount !== this.cachedChanges
      ) {
        this.cachedWorld = world;
        this.cachedChanges = world.changeCount;
        this.effects = existingPortals(world);
      }
      for (const rect of this.effects || []) {
        const center = portalCell(rect, rect.width / 2, rect.height / 2);
        if (
          Math.hypot(
            center.x - player.pos.x,
            center.y - player.pos.y,
            center.z - player.pos.z,
          ) > 16
        )
          continue;
        this.game.renderer.spriteParticles(
          "textures/particle/generic_0.png",
          {
            x: rect.x + (rect.axis === "x" ? Math.random() * rect.width : 0.5),
            y: rect.y + Math.random() * rect.height,
            z: rect.z + (rect.axis === "z" ? Math.random() * rect.width : 0.5),
          },
          1,
          0x9933cc,
        );
        if (this.age % 80 === 0 && Math.random() < 0.5)
          this.game.audio?.play(
            "portal.ambient",
            0.5,
            0.8 + Math.random() * 0.4,
            center,
          );
      }
    }
    const portal = touchingPortal(world, player);
    if (player.portalCooldown > 0) {
      player.portalCooldown = portal ? 300 : player.portalCooldown - 1;
      this.progress = 0;
      return;
    }
    if (!portal || player.dead || player.mode === "Spectator") {
      this.progress = Math.max(0, this.progress - 4);
      return;
    }
    if (!this.progress)
      this.game.audio?.play("portal.trigger", 0.25, 0.8 + Math.random() * 0.4);
    this.progress++;
    const delay = Math.max(
      1,
      world.meta[
        player.creative
          ? "playersNetherPortalCreativeDelay"
          : "playersNetherPortalDefaultDelay"
      ] ?? (player.creative ? 1 : 80),
    );
    if (this.progress >= delay && !this.game.changing) {
      player.portalCooldown = 300;
      this.progress = 0;
      const destination = world.dimension === "nether" ? "overworld" : "nether";
      this.game.travel(destination, {
        portal,
        target: portalCoordinates(player.pos, world.dimension, destination),
      });
    }
  }
}
