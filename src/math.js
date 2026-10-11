export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export function seedHash(str) {
  let h = 2166136261;
  for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h | 0;
}
export function hash(x, y = 0, z = 0, s = 0) {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(y | 0, 668265263) ^
    Math.imul(z | 0, 2147483647) ^
    s;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export class Noise {
  constructor(seed) {
    this.seed = seed | 0;
  }
  n2(x, z) {
    const ix = Math.floor(x),
      iz = Math.floor(z),
      fx = smooth(x - ix),
      fz = smooth(z - iz),
      s = this.seed;
    return (
      lerp(
        lerp(hash(ix, 0, iz, s), hash(ix + 1, 0, iz, s), fx),
        lerp(hash(ix, 0, iz + 1, s), hash(ix + 1, 0, iz + 1, s), fx),
        fz,
      ) *
        2 -
      1
    );
  }
  n3(x, y, z) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z),
      a = smooth(x - ix),
      b = smooth(y - iy),
      c = smooth(z - iz),
      s = this.seed;
    let v = [];
    for (let k = 0; k < 2; k++)
      v[k] = lerp(
        lerp(hash(ix, iy, iz + k, s), hash(ix + 1, iy, iz + k, s), a),
        lerp(hash(ix, iy + 1, iz + k, s), hash(ix + 1, iy + 1, iz + k, s), a),
        b,
      );
    return lerp(v[0], v[1], c) * 2 - 1;
  }
  fbm(x, z, oct = 4) {
    let sum = 0,
      amp = 0.5;
    for (let i = 0; i < oct; i++) {
      sum += this.n2(x, z) * amp;
      x = x * 2.03 + 31;
      z = z * 2.03 - 17;
      amp *= 0.5;
    }
    return sum;
  }
}
export function raycast(
  get,
  origin,
  dir,
  reach = 5,
  accept = (id) => id !== 0 && id !== 9,
) {
  let x = Math.floor(origin.x),
    y = Math.floor(origin.y),
    z = Math.floor(origin.z);
  const sx = Math.sign(dir.x),
    sy = Math.sign(dir.y),
    sz = Math.sign(dir.z);
  const dx = Math.abs(1 / dir.x),
    dy = Math.abs(1 / dir.y),
    dz = Math.abs(1 / dir.z);
  let tx = dir.x === 0 ? Infinity : ((sx > 0 ? x + 1 : x) - origin.x) / dir.x,
    ty = dir.y === 0 ? Infinity : ((sy > 0 ? y + 1 : y) - origin.y) / dir.y,
    tz = dir.z === 0 ? Infinity : ((sz > 0 ? z + 1 : z) - origin.z) / dir.z,
    dist = 0,
    normal = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 256 && dist <= reach; i++) {
    const id = get(x, y, z);
    if (accept(id, x, y, z)) return { x, y, z, id, normal, distance: dist };
    if (tx < ty && tx < tz) {
      dist = tx;
      tx += dx;
      x += sx;
      normal = { x: -sx, y: 0, z: 0 };
    } else if (ty < tz) {
      dist = ty;
      ty += dy;
      y += sy;
      normal = { x: 0, y: -sy, z: 0 };
    } else {
      dist = tz;
      tz += dz;
      z += sz;
      normal = { x: 0, y: 0, z: -sz };
    }
  }
  return null;
}
