import { B } from "./blocks.js";
import { hash } from "./math.js";

// Independently authored village layout: a well at the center, gravel roads
// following the terrain, and houses, farms and lamps that face the roads.
// Every decision is a pure function of the seed and village cell, so each
// chunk builds its own slice of the same village.
const CELL = 192,
  DIRS = [
    [0, -1],
    [-1, 0],
    [0, 1],
    [1, 0],
  ];
const facingOf = (dx, dz) => DIRS.findIndex(([x, z]) => x === dx && z === dz);
const palettes = {
  Plains: {
    planks: B.OAK_PLANKS,
    log: B.OAK_LOG,
    roof: B.OAK_STAIRS,
    ridge: B.OAK_SLAB,
  },
  Savanna: {
    planks: B.ACACIA_PLANKS,
    log: B.ACACIA_LOG,
    roof: B.OAK_STAIRS,
    ridge: B.OAK_SLAB,
  },
  Taiga: {
    planks: B.SPRUCE_PLANKS,
    log: B.SPRUCE_LOG,
    roof: B.COBBLE_STAIRS,
    ridge: B.STONE_SLAB,
  },
  "Snowy Plains": {
    planks: B.SPRUCE_PLANKS,
    log: B.SPRUCE_LOG,
    roof: B.COBBLE_STAIRS,
    ridge: B.STONE_SLAB,
  },
  Desert: {
    planks: B.SANDSTONE,
    log: B.SANDSTONE,
    roof: null,
    ridge: B.SANDSTONE,
    flat: true,
  },
};

export function villageCenter(world, gx, gz) {
  if (hash(gx, 0, gz, world.seed + 900) > 0.18) return null;
  const x = gx * CELL + 64,
    z = gz * CELL + 64,
    col = world.column(x, z),
    palette = palettes[col.biome];
  if (!palette || col.height < 65) return null;
  return { x, z, y: col.height, palette, gx, gz };
}

// Plan a village once; plans are cached because every chunk it overlaps asks.
export function villagePlan(world, gx, gz) {
  world.villagePlans ??= new Map();
  const key = gx * 65536 + gz;
  if (world.villagePlans.has(key)) return world.villagePlans.get(key);
  const center = villageCenter(world, gx, gz);
  const plan = center ? planVillage(world, center) : null;
  if (world.villagePlans.size > 64) world.villagePlans.clear();
  world.villagePlans.set(key, plan);
  return plan;
}

function planVillage(world, c) {
  const rand = (i) => hash(c.gx, i, c.gz, world.seed + 901);
  const roads = [],
    sites = [],
    taken = [];
  const overlaps = (b) =>
    taken.some(
      (o) => b.x0 <= o.x1 && b.x1 >= o.x0 && b.z0 <= o.z1 && b.z1 >= o.z0,
    );
  taken.push({ x0: c.x - 3, x1: c.x + 2, z0: c.z - 3, z1: c.z + 2 });
  let n = 10;
  for (let arm = 0; arm < 4; arm++) {
    const [dx, dz] = DIRS[arm],
      length = 18 + Math.floor(rand(arm) * 22);
    roads.push({ dx, dz, from: 3, length });
    // Roads run along the arm's center line and are three blocks wide.
    for (let along = 8; along < length - 2; along += 0) {
      const kind = rand(n++),
        side = rand(n++) < 0.5 ? 1 : -1,
        type =
          kind < 0.42
            ? "house"
            : kind < 0.66
              ? "big_house"
              : kind < 0.9
                ? "farm"
                : "lamp";
      const size =
        type === "house"
          ? [5, 5]
          : type === "big_house"
            ? [7, 6]
            : type === "farm"
              ? [9, 7]
              : [1, 1];
      const [w, d] = size,
        // Perpendicular to the road, toward the chosen side.
        px = -dz * side,
        pz = dx * side,
        setback = type === "lamp" ? 2 : 3,
        // Front-center of the building, beside the road.
        fx = c.x + dx * (along + Math.floor(w / 2)) + px * setback,
        fz = c.z + dz * (along + Math.floor(w / 2)) + pz * setback;
      const site = placeSite(world, c, type, fx, fz, px, pz, w, d);
      if (site && !overlaps(site.bounds)) {
        sites.push(site);
        taken.push(site.bounds);
      }
      along += w + 2 + Math.floor(rand(n++) * 3);
    }
  }
  return { center: c, roads, sites };
}

// A building's front faces (fx, fz) -> (fx - px, fz - pz), i.e. the road.
function placeSite(world, c, type, fx, fz, px, pz, w, d) {
  const front = facingOf(-px, -pz),
    right = [pz, -px],
    origin = {
      x: fx - right[0] * Math.floor(w / 2),
      z: fz - right[1] * Math.floor(w / 2),
    };
  const at = (u, v) => ({
    x: origin.x + right[0] * u + px * v,
    z: origin.z + right[1] * u + pz * v,
  });
  let min = Infinity,
    max = -Infinity,
    sum = 0,
    count = 0;
  for (let v = 0; v < d; v += Math.max(1, d - 1))
    for (let u = 0; u < w; u += Math.max(1, w - 1)) {
      const p = at(u, v),
        h = world.column(p.x, p.z).height;
      min = Math.min(min, h);
      max = Math.max(max, h);
      sum += h;
      count++;
    }
  const y = Math.round(sum / count);
  if (max - min > 6 || y < 64) return null;
  const a = at(0, 0),
    b = at(w - 1, d - 1);
  return {
    type,
    w,
    d,
    y,
    front,
    origin,
    right,
    back: [px, pz],
    at,
    bounds: {
      x0: Math.min(a.x, b.x) - 1,
      x1: Math.max(a.x, b.x) + 1,
      z0: Math.min(a.z, b.z) - 1,
      z1: Math.max(a.z, b.z) + 1,
    },
    palette: c.palette,
  };
}

export function generateVillages(world, cx, cz, set, setState) {
  const sx = Math.floor(cx / 12),
    sz = Math.floor(cz / 12);
  for (let gz = sz - 1; gz <= sz + 1; gz++)
    for (let gx = sx - 1; gx <= sx + 1; gx++) {
      const plan = villagePlan(world, gx, gz);
      if (!plan) continue;
      const { x, z } = plan.center;
      if (Math.abs(x - (cx * 16 + 8)) > 80 || Math.abs(z - (cz * 16 + 8)) > 80)
        continue;
      buildVillage(world, plan, set, setState);
    }
}

function buildVillage(world, plan, set, setState) {
  const c = plan.center;
  const clear = (x, y0, z, height) => {
    for (let y = y0; y < y0 + height; y++) set(x, y, z, 0);
  };
  // Roads: gravel replacing the surface, planks where they cross water.
  const road = (x, z) => {
    const h = world.column(x, z).height;
    if (h < 63) set(x, 62, z, B.OAK_PLANKS);
    else {
      set(x, h, z, B.GRAVEL);
      set(x, h - 1, z, B.DIRT);
      clear(x, h + 1, z, 3);
    }
  };
  for (let dz = -2; dz <= 2; dz++)
    for (let dx = -2; dx <= 2; dx++) road(c.x + dx, c.z + dz);
  for (const r of plan.roads)
    for (let i = r.from; i <= r.length; i++)
      for (let k = -1; k <= 1; k++)
        road(c.x + r.dx * i - r.dz * k, c.z + r.dz * i + r.dx * k);
  buildWell(world, c, set);
  for (const site of plan.sites) {
    if (site.type === "farm") buildFarm(world, site, set, setState);
    else if (site.type === "lamp") buildLamp(world, site, set);
    else buildHouse(world, site, set, setState);
  }
}

function buildWell(world, c, set) {
  const y = c.y;
  for (let dz = -2; dz <= 1; dz++)
    for (let dx = -2; dx <= 1; dx++) {
      const x = c.x + dx,
        z = c.z + dz,
        inner = dx >= -1 && dx <= 0 && dz >= -1 && dz <= 0;
      for (let yy = y - 4; yy <= y; yy++)
        set(x, yy, z, inner && yy > y - 4 ? B.WATER : B.COBBLE);
      set(x, y + 1, z, inner ? 0 : B.COBBLE);
      const post = (dx === -2 || dx === 1) && (dz === -2 || dz === 1);
      set(x, y + 2, z, post ? B.OAK_FENCE : 0);
      set(x, y + 3, z, post ? B.OAK_FENCE : 0);
      set(x, y + 4, z, B.COBBLE);
      set(x, y + 5, z, 0);
    }
}

function foundation(world, x, z, y, set, id = B.COBBLE) {
  const ground = world.column(x, z).height;
  for (let yy = Math.min(ground, y) - 1; yy <= y; yy++) set(x, yy, z, id);
}

function buildLamp(world, site, set) {
  const { x, z } = site.at(0, 0),
    y = world.column(x, z).height;
  set(x, y + 1, z, B.OAK_FENCE);
  set(x, y + 2, z, B.OAK_FENCE);
  set(x, y + 3, z, B.TORCH);
}

function buildFarm(world, site, set, setState) {
  const { w, d, y, palette } = site;
  const cropOf = (u) =>
    [B.WHEAT, B.CARROTS, B.POTATOES, B.BEETROOTS][
      Math.floor(hash(site.origin.x, u, site.origin.z, world.seed + 905) * 4)
    ];
  const mid = Math.floor(d / 2);
  for (let v = 0; v < d; v++)
    for (let u = 0; u < w; u++) {
      const { x, z } = site.at(u, v),
        border = u === 0 || u === w - 1 || v === 0 || v === d - 1;
      foundation(world, x, z, y - 1, set, B.DIRT);
      for (let yy = y + 1; yy < y + 4; yy++) set(x, yy, z, 0);
      if (border) {
        const log = palette.log === B.SANDSTONE ? B.OAK_LOG : palette.log;
        set(x, y, z, log);
        const along = v === 0 || v === d - 1 ? site.right : site.back;
        setState(x, y, z, { axis: along[0] ? "x" : "z" });
      } else if (v === mid) set(x, y, z, B.WATER);
      else {
        set(x, y, z, B.FARMLAND);
        setState(x, y, z, { moisture: 7 });
        const crop = cropOf(u),
          max = crop === B.BEETROOTS ? 3 : 7;
        set(x, y + 1, z, crop);
        setState(x, y + 1, z, {
          age: Math.floor(hash(x, y, z, world.seed + 906) * (max + 1) * 0.999),
        });
      }
    }
}

function buildHouse(world, site, set, setState) {
  const { w, d, y, palette, front, at } = site;
  const back = (front + 2) % 4,
    wallTop = y + 3;
  const put = (u, v, yy, id, state) => {
    const p = at(u, v);
    set(p.x, yy, p.z, id);
    if (state) setState(p.x, yy, p.z, state);
  };
  // Clear the volume, including overhangs, and lay the foundation and floor.
  for (let v = -1; v <= d; v++)
    for (let u = -1; u <= w; u++) {
      const p = at(u, v);
      for (let yy = y + 1; yy <= y + 4 + Math.ceil(d / 2); yy++)
        set(p.x, yy, p.z, 0);
      if (u >= 0 && u < w && v >= 0 && v < d)
        foundation(world, p.x, p.z, y, set);
    }
  for (let v = 1; v < d - 1; v++)
    for (let u = 1; u < w - 1; u++) put(u, v, y, palette.planks);
  // Walls with log corners, a centered door and pane windows.
  const door = Math.floor(w / 2);
  for (let v = 0; v < d; v++)
    for (let u = 0; u < w; u++) {
      const edgeU = u === 0 || u === w - 1,
        edgeV = v === 0 || v === d - 1;
      if (!edgeU && !edgeV) continue;
      for (let yy = y + 1; yy <= wallTop; yy++) {
        const corner = edgeU && edgeV;
        let id = corner ? palette.log : palette.planks;
        if (!corner && yy === y + 2) {
          const midU = u === door && edgeV,
            midV = v === Math.floor(d / 2) && edgeU;
          if ((midU && v === d - 1) || midV) id = B.GLASS_PANE;
          if (w >= 7 && edgeV && (u === 1 || u === w - 2) && v === 0)
            id = B.GLASS_PANE;
        }
        put(u, v, yy, id);
      }
    }
  put(door, 0, y + 1, B.OAK_DOOR, { facing: back, open: false });
  put(door, 0, y + 2, B.OAK_DOOR_UPPER, { facing: back, open: false });
  put(door, -1, y, palette.planks === B.SANDSTONE ? B.SANDSTONE : B.COBBLE);
  // Roof: stair slopes meeting at a ridge, or a flat roof in deserts.
  if (palette.flat) {
    for (let v = 0; v < d; v++)
      for (let u = 0; u < w; u++) put(u, v, wallTop + 1, palette.ridge);
  } else {
    for (let k = 0; ; k++) {
      const fv = k - 1,
        bv = d - k,
        yy = wallTop + k;
      if (fv > bv) break;
      for (let u = -1; u <= w; u++) {
        if (fv === bv) put(u, fv, yy, palette.ridge, { half: "bottom" });
        else {
          put(u, fv, yy, palette.roof, { facing: back, half: "bottom" });
          put(u, bv, yy, palette.roof, { facing: front, half: "bottom" });
        }
      }
      // Fill the gable ends beneath the slopes.
      if (k >= 1)
        for (let v = fv + 1; v < bv; v++) {
          put(0, v, yy, palette.planks);
          put(w - 1, v, yy, palette.planks);
        }
    }
  }
  // Furnishings against the back wall, and light.
  const bedU = 1;
  const foot = at(bedU, d - 3),
    head = at(bedU, d - 2);
  set(foot.x, y + 1, foot.z, B.BED);
  set(head.x, y + 1, head.z, B.BED_HEAD);
  setState(foot.x, y + 1, foot.z, {
    facing: back,
    partner: [head.x, y + 1, head.z],
  });
  setState(head.x, y + 1, head.z, {
    facing: back,
    partner: [foot.x, y + 1, foot.z],
  });
  put(w - 2, d - 2, y + 1, B.CRAFTING);
  if (site.type === "big_house") {
    put(w - 2, 1, y + 1, B.FURNACE, { facing: back });
    put(w - 3, d - 2, y + 1, B.CHEST, { facing: front });
    put(1, 1, y + 1, B.BOOKSHELF);
  }
  put(door, d - 2, y + 3, B.TORCH, { wall: back });
  // An outside torch beside the door lights the road at night.
  put(door + 1, -1, y + 2, B.TORCH, { wall: back });
}

// Trees are planted before structures, so they ask whether a trunk would
// stand on a road, building or farm (with a margin for canopies).
export function nearVillage(world, x, z, margin = 3) {
  const plan = villagePlan(world, Math.floor(x / CELL), Math.floor(z / CELL));
  if (!plan) return false;
  const c = plan.center;
  if (Math.abs(x - c.x) <= 3 + margin && Math.abs(z - c.z) <= 3 + margin)
    return true;
  for (const r of plan.roads) {
    const along = (x - c.x) * r.dx + (z - c.z) * r.dz,
      across = Math.abs((x - c.x) * r.dz - (z - c.z) * r.dx);
    if (along >= r.from - margin && along <= r.length + margin)
      if (across <= 1 + margin) return true;
  }
  return plan.sites.some(
    ({ bounds: b }) =>
      x >= b.x0 - margin &&
      x <= b.x1 + margin &&
      z >= b.z0 - margin &&
      z <= b.z1 + margin,
  );
}
