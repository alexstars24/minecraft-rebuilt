import { B, blocks } from "./blocks.js";
import { snowLayers } from "./snow-state.js";
import { snowSupported } from "./snow.js";

const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const timer = (value, fallback) =>
  Number.isInteger(value) && value >= 0 ? value : fallback();

// The rain and thunder counters run independently. Their overlap creates storms.
export class WeatherState {
  constructor(meta, random) {
    this.random = random;
    const saved = meta.weatherState || {};
    this.raining = saved.raining ?? ["rain", "thunder"].includes(meta.weather);
    this.thundering = saved.thundering ?? meta.weather === "thunder";
    this.clearTime = timer(saved.clearTime, () => 0);
    this.rainTime = timer(saved.rainTime, () => this.duration(this.raining));
    this.thunderTime = timer(saved.thunderTime, () =>
      this.duration(this.thundering, true),
    );
    this.rainStrength = clamp(saved.rainStrength ?? Number(this.raining));
    this.thunderStrength = clamp(
      saved.thunderStrength ?? Number(this.thundering && this.raining),
    );
  }
  duration(on, thunder = false) {
    const min = on && thunder ? 3600 : 12000;
    const max = on ? (thunder ? 15600 : 24000) : 180000;
    return min + Math.floor(this.random() * (max - min + 1));
  }
  get type() {
    return this.raining ? (this.thundering ? "thunder" : "rain") : "clear";
  }
  set(type, duration = null) {
    if (!["clear", "rain", "thunder"].includes(type)) return false;
    if (duration !== null && (!Number.isInteger(duration) || duration < 1))
      return false;
    this.raining = type !== "clear";
    this.thundering = type === "thunder";
    this.clearTime = type === "clear" ? (duration ?? this.duration(false)) : 0;
    this.rainTime = duration ?? this.duration(this.raining);
    this.thunderTime = duration ?? this.duration(this.thundering, true);
    return true;
  }
  clearAfterSleep() {
    if (!this.raining) return;
    this.raining = this.thundering = false;
    this.clearTime = 0;
    this.rainTime = this.duration(false);
    this.thunderTime = this.duration(false, true);
  }
  tick(cycle = true) {
    if (cycle) {
      if (this.clearTime > 0) {
        this.clearTime--;
        this.raining = this.thundering = false;
        // When the forced clear period expires, begin a fresh natural interval.
        if (this.clearTime === 0) {
          this.rainTime = this.duration(false);
          this.thunderTime = this.duration(false, true);
        }
      } else {
        if (--this.rainTime <= 0) {
          this.raining = !this.raining;
          this.rainTime = this.duration(this.raining);
        }
        if (--this.thunderTime <= 0) {
          this.thundering = !this.thundering;
          this.thunderTime = this.duration(this.thundering, true);
        }
      }
    }
    this.rainStrength = clamp(
      this.rainStrength + (this.raining ? 0.01 : -0.01),
    );
    this.thunderStrength = clamp(
      this.thunderStrength + (this.thundering && this.raining ? 0.01 : -0.01),
    );
  }
  serialize() {
    const {
      raining,
      thundering,
      clearTime,
      rainTime,
      thunderTime,
      rainStrength,
      thunderStrength,
    } = this;
    return {
      raining,
      thundering,
      clearTime,
      rainTime,
      thunderTime,
      rainStrength,
      thunderStrength,
    };
  }
}

export function weatherDuration(text) {
  if (text === undefined) return null;
  const match = /^(\d+(?:\.\d+)?|\.\d+)([tsd]?)$/.exec(text);
  if (!match) return NaN;
  const ticks = Math.round(
    Number(match[1]) * { t: 1, s: 20, d: 24000, "": 1 }[match[2]],
  );
  return ticks >= 1 && ticks <= 2147483647 ? ticks : NaN;
}

// The seven currently generated biomes use the Java precipitation rules. The
// original temperature noise is unavailable; our own seeded noise varies the
// Taiga snow line within its documented 153--168 range.
export function precipitationKind(world, x, y, z) {
  if (world.hasSky === false) return null;
  const biome = world.column(x, z).biome;
  if (["Desert", "Savanna"].includes(biome)) return null;
  return y >= snowLine(world, x, z, biome) ? "snow" : "rain";
}
export function snowLine(world, x, z, biome = world.column(x, z).biome) {
  if (biome === "Snowy Plains") return -Infinity;
  if (biome === "Taiga") {
    const variation = clamp(world.n?.n2(x / 8, z / 8) ?? 0, -1, 1);
    return Math.ceil(160.5 + variation * 7.5);
  }
  return Infinity;
}

export function blocksPrecipitation(id) {
  return (
    id !== B.SNOW &&
    !!(blocks[id]?.solid || blocks[id]?.fluid || blocks[id]?.leaf)
  );
}

export function precipitationAt(world, x, y, z, type = null) {
  if (!world || world.weather === "clear") return false;
  const surface = world.precipitationSurface(x, z, true);
  const kind = precipitationKind(world, x, y, z);
  return y >= surface.height && !!kind && (!type || kind === type);
}

export function accumulateSnow(world, x, z) {
  const limit = clamp(world.meta.snowAccumulationHeight ?? 1, 0, 8);
  if (!limit || world.weather === "clear") return false;
  const surface = world.precipitationSurface(x, z);
  if (!surface) return false;
  const y = surface.y + 1;
  if (y > 319 || precipitationKind(world, x, y, z) !== "snow") return false;
  const current = world.get(x, y, z, false);
  if (current !== 0 && current !== B.SNOW) return false;
  if (!snowSupported(world, x, y, z)) return false;
  const light = world.blockLightAt(x, y, z);
  if (light === null || light > 9) return false;
  const layers =
    current === B.SNOW ? snowLayers(world.states.get(`${x},${y},${z}`)) : 0;
  if (layers >= limit) return false;
  if (current === 0) world.set(x, y, z, B.SNOW);
  world.setState(x, y, z, { layers: layers + 1 });
  return true;
}

// Columns are rooted in block coordinates, so walking does not drag weather
// through the scenery. Roof clipping includes edits, foliage and water surfaces.
export function precipitationColumns(world, position, radius = 10) {
  if (
    !world ||
    (world.weatherState?.rainStrength ?? Number(world.weather !== "clear")) <= 0
  )
    return [];
  const columns = [];
  const cx = Math.floor(position.x),
    cz = Math.floor(position.z);
  for (let z = cz - radius; z <= cz + radius; z++)
    for (let x = cx - radius; x <= cx + radius; x++) {
      const distance = Math.hypot(x + 0.5 - position.x, z + 0.5 - position.z);
      if (distance > radius + 0.5) continue;
      const surface = world.precipitationSurface(x, z);
      if (!surface) continue;
      const bottom = Math.max(position.y - radius, surface.height),
        top = position.y + radius;
      if (bottom >= top) continue;
      const biome = world.column(x, z).biome;
      if (["Desert", "Savanna"].includes(biome)) continue;
      const line = snowLine(world, x, z, biome);
      const opacity = clamp(1 - distance ** 2 / (radius + 1) ** 2);
      if (bottom < line)
        columns.push({
          x,
          z,
          bottom,
          top: Math.min(top, line),
          kind: "rain",
          opacity,
        });
      if (top > line)
        columns.push({
          x,
          z,
          bottom: Math.max(bottom, line),
          top,
          kind: "snow",
          opacity,
        });
    }
  return columns;
}
