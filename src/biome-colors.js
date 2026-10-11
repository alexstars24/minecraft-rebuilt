// Climate values describe the supported Java Edition biomes. The palette is
// sampled from the supplied original grass/foliage colormaps by assets.py.
export const biomeClimate = {
  Plains: [0.8, 0.4],
  Forest: [0.7, 0.8],
  "Birch Forest": [0.6, 0.6],
  Taiga: [0.25, 0.8],
  "Snowy Plains": [0, 0.5],
  Savanna: [1.2, 0],
  Desert: [2, 0],
};

export class BiomeColors {
  constructor(palette, radius = 2) {
    this.palette = palette;
    this.radius = radius;
    this.world = null;
    this.cache = new Map();
  }
  bind(world) {
    this.world = world;
    this.cache.clear();
  }
  column(x, z) {
    const key = `${x},${z}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const grass = [0, 0, 0],
      foliage = [0, 0, 0];
    for (let dz = -this.radius; dz <= this.radius; dz++)
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const colors =
          this.palette[this.world.biome(x + dx, z + dz)] || this.palette.Plains;
        for (let c = 0; c < 3; c++) {
          grass[c] += colors.grass[c];
          foliage[c] += colors.foliage[c];
        }
      }
    const count = (this.radius * 2 + 1) ** 2;
    const result = {
      grass: grass.map((c) => Math.floor(c / count) / 255),
      foliage: foliage.map((c) => Math.floor(c / count) / 255),
    };
    this.cache.set(key, result);
    return result;
  }
  tint(tile, x, z) {
    if (tile === "birch_leaves") return [128, 167, 85].map((c) => c / 255);
    if (tile === "spruce_leaves") return [97, 153, 97].map((c) => c / 255);
    if (["oak_leaves", "acacia_leaves"].includes(tile))
      return this.column(x, z).foliage;
    if (
      ["grass_block_top", "grass_block_side_overlay", "short_grass"].includes(
        tile,
      )
    )
      return this.column(x, z).grass;
    return [1, 1, 1];
  }
}

// Log bark runs along the pillar axis; end grain occupies the two end faces.
// Returned coordinates are local to one original 16 x 16 texture tile.
export function logUV(axis, face, vertex) {
  const [x, y, z] = vertex;
  if (axis === "x") {
    if (face < 2) return [face === 0 ? 1 - z : z, y];
    if (face < 4) return [face === 2 ? 1 - z : z, x];
    return [face === 4 ? y : 1 - y, x];
  }
  if (axis === "z") {
    if (face > 3) return [face === 4 ? x : 1 - x, y];
    if (face < 2) return [face === 0 ? 1 - y : y, z];
    return [face === 2 ? x : 1 - x, z];
  }
  return null;
}
