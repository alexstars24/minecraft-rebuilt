import { B } from "./blocks.js";
import { hash } from "./math.js";
import { endFrames } from "./end-portals.js";

// Independently authored room graph and masonry. The Java ring counts and
// player-visible room roles are references, not Mojang's seed algorithm.
const counts = [3, 6, 10, 15, 21, 28, 36, 9];
const directions = [
  [0, -1],
  [-1, 0],
  [0, 1],
  [1, 0],
];
export function strongholdPositions(world) {
  if (world.dimension !== "overworld" || world.meta.structures === false)
    return [];
  if (world.strongholdPositions) return world.strongholdPositions;
  const out = [];
  let index = 0;
  for (let ring = 0; ring < counts.length; ring++) {
    const angle = hash(ring, 0, 0, world.seed ^ 0x730c) * Math.PI * 2;
    for (let n = 0; n < counts[ring]; n++, index++) {
      const radius =
        1408 + ring * 3072 + hash(index, 1, ring, world.seed ^ 0x730c) * 1280;
      const a = angle + (n * Math.PI * 2) / counts[ring];
      out.push({
        index,
        ring,
        x: Math.floor((Math.cos(a) * radius) / 16) * 16 + 8,
        z: Math.floor((Math.sin(a) * radius) / 16) * 16 + 8,
      });
    }
  }
  world.strongholdPositions = out;
  return out;
}
export function nearestStronghold(world, pos) {
  let best = null,
    distance = Infinity;
  for (const s of strongholdPositions(world)) {
    const d = (s.x - pos.x) ** 2 + (s.z - pos.z) ** 2;
    if (d < distance) {
      best = s;
      distance = d;
    }
  }
  return best && strongholdLayout(world, best);
}
export function strongholdLayout(world, origin) {
  world.strongholdLayouts ??= new Map();
  if (world.strongholdLayouts.has(origin.index))
    return world.strongholdLayouts.get(origin.index);
  let state = (world.seed ^ Math.imul(origin.index + 1, 0x63d83595)) >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const floor =
    world.meta.type === "Superflat" ? 4 : -42 + Math.floor(random() * 58);
  const cells = [{ gx: 0, gz: 0, y: floor, type: "entrance", links: [] }];
  const occupied = new Map([["0,0", cells[0]]]);
  const total = 26 + Math.floor(random() * 24);
  for (let attempts = 0; cells.length < total && attempts < 2000; attempts++) {
    const from = cells[Math.floor(random() * cells.length)],
      dir = Math.floor(random() * 4),
      [dx, dz] = directions[dir];
    const gx = from.gx + dx,
      gz = from.gz + dz,
      k = `${gx},${gz}`;
    if (occupied.has(k) || Math.abs(gx) > 5 || Math.abs(gz) > 5) continue;
    const roll = random();
    const type =
      roll < 0.12
        ? "library"
        : roll < 0.26
          ? "prison"
          : roll < 0.44
            ? "store"
            : roll < 0.7
              ? "crossing"
              : "corridor";
    const cell = {
      gx,
      gz,
      y: Math.max(
        -48,
        Math.min(
          26,
          from.y + (random() < 0.26 ? (random() < 0.5 ? -3 : 3) : 0),
        ),
      ),
      type,
      links: [],
    };
    from.links.push({ dir, cell });
    cell.links.push({ dir: (dir + 2) % 4, cell: from });
    occupied.set(k, cell);
    cells.push(cell);
  }
  // A leaf room always receives a connected portal chamber.
  const portal = [...cells]
    .reverse()
    .find((c) => c.links.length === 1 && c !== cells[0]);
  portal.type = "portal";
  if (!cells.some((c) => c.type === "library")) cells[1].type = "library";
  const pieces = cells.map((c, i) => {
    const turn = c.type === "portal" ? c.links[0].dir : 0;
    const halfX =
      c.type === "portal"
        ? turn % 2
          ? 7
          : 5
        : c.type === "library"
          ? 7
          : c.type === "prison"
            ? 5
            : ["store", "entrance"].includes(c.type)
              ? 4
              : 3;
    const halfZ =
      c.type === "portal"
        ? turn % 2
          ? 5
          : 7
        : c.type === "library"
          ? 7
          : ["prison", "store", "entrance"].includes(c.type)
            ? 4
            : 3;
    return {
      ...c,
      i,
      turn,
      x: origin.x + c.gx * 17,
      z: origin.z + c.gz * 17,
      halfX,
      halfZ,
      height:
        c.type === "portal"
          ? 8
          : c.type === "entrance"
            ? 10
            : c.type === "library"
              ? 6
              : 5,
    };
  });
  for (const p of pieces)
    p.links = p.links.map((l) => ({
      dir: l.dir,
      index: cells.indexOf(l.cell),
    }));
  const room = pieces.find((p) => p.type === "portal");
  const away = directions[(room.turn + 2) % 4];
  const center = {
    x: room.x + away[0] * 3,
    y: room.y + 3,
    z: room.z + away[1] * 3,
  };
  const s = {
    ...origin,
    y: floor,
    pieces,
    portal: center,
    bounds: [
      Math.min(...pieces.map((p) => p.x - p.halfX)),
      Math.min(...pieces.map((p) => p.z - p.halfZ)),
      Math.max(...pieces.map((p) => p.x + p.halfX)),
      Math.max(...pieces.map((p) => p.z + p.halfZ)),
    ],
  };
  world.strongholdLayouts.set(origin.index, s);
  return s;
}
function masonry(world, x, y, z) {
  const r = hash(x, y, z, world.seed ^ 0x1947);
  return r < 0.2
    ? B.MOSSY_STONE_BRICKS
    : r < 0.5
      ? B.CRACKED_STONE_BRICKS
      : B.STONE_BRICKS;
}
export function generateStrongholds(world, cx, cz, set) {
  for (const origin of strongholdPositions(world)) {
    if (
      Math.abs(origin.x - cx * 16 - 8) > 104 ||
      Math.abs(origin.z - cz * 16 - 8) > 104
    )
      continue;
    const s = strongholdLayout(world, origin),
      b = s.bounds;
    if (
      cx * 16 > b[2] ||
      cx * 16 + 15 < b[0] ||
      cz * 16 > b[3] ||
      cz * 16 + 15 < b[1]
    )
      continue;
    const owns = (x, z) =>
      Math.floor(x / 16) === cx && Math.floor(z / 16) === cz;
    const state = (x, y, z, data) => {
      const key = `${x},${y},${z}`;
      if (owns(x, z) && !world.edits.has(key) && !world.states.has(key))
        world.states.set(key, data);
    };
    const chest = (x, y, z, room) => {
      set(x, y, z, B.CHEST);
      state(x, y, z, { facing: 0 });
      const key = `${x},${y},${z}`;
      if (!owns(x, z) || world.edits.has(key) || world.containers.has(key))
        return;
      const slots = Array(27).fill(null),
        pool =
          room === "library"
            ? ["book", "paper", "book", "paper"]
            : [
                "iron_ingot",
                "bread",
                "apple",
                "ender_pearl",
                "gold_ingot",
                "diamond",
                "iron_pickaxe",
              ];
      const rolls = 2 + Math.floor(hash(x, y, z, world.seed ^ 0x9218) * 3);
      for (let n = 0; n < rolls; n++) {
        const id =
          pool[Math.floor(hash(x, n, z, world.seed ^ 0x2398) * pool.length)];
        const count = ["diamond", "ender_pearl", "iron_pickaxe"].includes(id)
          ? 1
          : 1 + Math.floor(hash(x, n, z, world.seed ^ 0x4327) * 3);
        let slot = Math.floor(hash(x, n, z, world.seed ^ 0x1842) * 27);
        while (slots[slot]) slot = (slot + 1) % 27;
        slots[slot] = {
          id,
          count,
          ...(id === "iron_pickaxe" ? { durability: 250 } : {}),
        };
      }
      world.containers.set(key, { type: "chest", slots });
    };
    for (const p of s.pieces) {
      if (
        p.x + p.halfX < cx * 16 ||
        p.x - p.halfX > cx * 16 + 15 ||
        p.z + p.halfZ < cz * 16 ||
        p.z - p.halfZ > cz * 16 + 15
      )
        continue;
      for (let z = p.z - p.halfZ; z <= p.z + p.halfZ; z++)
        for (let x = p.x - p.halfX; x <= p.x + p.halfX; x++) {
          for (let dy = 0; dy <= p.height; dy++) {
            const edge =
              dy === 0 ||
              dy === p.height ||
              x === p.x - p.halfX ||
              x === p.x + p.halfX ||
              z === p.z - p.halfZ ||
              z === p.z + p.halfZ;
            set(x, p.y + dy, z, edge ? masonry(world, x, p.y + dy, z) : B.AIR);
          }
        }
      if (!["library", "portal"].includes(p.type))
        for (const [dx, wall] of [
          [-p.halfX + 1, 1],
          [p.halfX - 1, 3],
        ]) {
          set(p.x + dx, p.y + 3, p.z, B.TORCH);
          state(p.x + dx, p.y + 3, p.z, { wall });
        }
      if (p.type === "library") {
        // A guaranteed, naturally harvestable source of bow string before the
        // End. The webs use the supplied texture and ordinary mining rules.
        for (const x of [-2, 2])
          for (const z of [-3, 3]) set(p.x + x, p.y + 2, p.z + z, B.COBWEB);
        for (let x = -p.halfX + 1; x < p.halfX; x++)
          for (let z = -p.halfZ + 1; z < p.halfZ; z++)
            set(p.x + x, p.y, p.z + z, B.OAK_PLANKS);
        for (let z = -p.halfZ + 1; z < p.halfZ; z++)
          for (const x of [-p.halfX + 1, p.halfX - 1])
            for (let y = 1; y <= 4; y++)
              set(p.x + x, p.y + y, p.z + z, B.BOOKSHELF);
        for (const x of [-p.halfX + 1, p.halfX - 1])
          for (const z of [-4, 4]) {
            for (let y = 1; y <= 4; y++)
              set(p.x + x, p.y + y, p.z + z, B.OAK_PLANKS);
            const tx = p.x + x + (x < 0 ? 1 : -1);
            set(tx, p.y + 3, p.z + z, B.TORCH);
            state(tx, p.y + 3, p.z + z, { wall: x < 0 ? 1 : 3 });
          }
        for (const x of [-3, 0, 3])
          for (let z = -4; z <= 4; z++) {
            set(p.x + x, p.y, p.z + z, B.OAK_PLANKS);
            if (Math.abs(z) > 1)
              for (let y = 1; y <= 3; y++)
                set(p.x + x, p.y + y, p.z + z, B.BOOKSHELF);
          }
        chest(p.x + 5, p.y + 1, p.z + 5, "library");
      } else if (p.type === "prison") {
        for (const x of [-2, 2])
          for (let z = -3; z <= 3; z++)
            for (let y = 1; y <= 3; y++)
              if (z !== 0) set(p.x + x, p.y + y, p.z + z, B.IRON_BARS);
        for (const x of [-2, 2]) {
          set(p.x + x, p.y + 1, p.z, B.OAK_DOOR);
          set(p.x + x, p.y + 2, p.z, B.OAK_DOOR_UPPER);
          state(p.x + x, p.y + 1, p.z, { facing: x < 0 ? 3 : 1, open: false });
          state(p.x + x, p.y + 2, p.z, { facing: x < 0 ? 3 : 1, open: false });
        }
      } else if (p.type === "store") {
        for (const dx of [-2, 2])
          for (const dz of [-2, 2])
            for (let y = 1; y < 4; y++)
              set(p.x + dx, p.y + y, p.z + dz, B.COBBLE);
        chest(p.x - 2, p.y + 1, p.z + 1, "store");
        chest(p.x + 2, p.y + 1, p.z + 1, "store");
      } else if (p.type === "entrance") {
        const path = [
          [2, -2],
          [2, -1],
          [2, 0],
          [2, 1],
          [2, 2],
          [1, 2],
          [0, 2],
          [-1, 2],
          [-2, 2],
          [-2, 1],
          [-2, 0],
          [-2, -1],
          [-2, -2],
          [-1, -2],
          [0, -2],
          [1, -2],
        ];
        for (let n = 0; n < path.length; n++) {
          const [x, z] = path[n],
            y = p.y + Math.floor(n / 2) + 1;
          for (let h = p.y + 1; h < y; h++)
            set(p.x + x, h, p.z + z, B.STONE_BRICKS);
          set(p.x + x, y, p.z + z, B.STONE_BRICK_STAIRS);
          const [nx, nz] = path[(n + 1) % path.length];
          state(p.x + x, y, p.z + z, {
            facing: nx > x ? 3 : nx < x ? 1 : nz > z ? 2 : 0,
          });
        }
      } else if (p.type === "portal") {
        const at = (x, z) => {
          for (let n = 0; n < p.turn; n++) [x, z] = [z, -x];
          return [p.x + x, p.z + z];
        };
        for (let z = -5; z <= 5; z++)
          for (const x of [-4, 4]) {
            const [xx, zz] = at(x, z);
            set(xx, p.y, zz, B.LAVA);
            const [bx, bz] = at(Math.sign(x) * 5, z);
            if (z % 2 === 0)
              for (let y = 2; y <= 4; y++) set(bx, p.y + y, bz, B.IRON_BARS);
          }
        for (const x of [-4, 4])
          for (const z of [-3, 3]) {
            const [tx, tz] = at(x, z);
            set(tx, p.y + 3, tz, B.TORCH);
            state(tx, p.y + 3, tz, { wall: ((x < 0 ? 1 : 3) + p.turn) % 4 });
          }
        // Three stairs rise to the raised lava basin and twelve-frame ring.
        for (let n = 0; n < 3; n++)
          for (let x = -1; x <= 1; x++) {
            const [xx, zz] = at(x, -2 + n);
            for (let y = 1; y <= n; y++) set(xx, p.y + y, zz, B.STONE_BRICKS);
            set(xx, p.y + n + 1, zz, B.STONE_BRICK_STAIRS);
            state(xx, p.y + n + 1, zz, { facing: (p.turn + 2) % 4 });
          }
        for (let z = -2; z <= 2; z++)
          for (let x = -2; x <= 2; x++) {
            set(
              s.portal.x + x,
              s.portal.y - 1,
              s.portal.z + z,
              Math.abs(x) < 2 && Math.abs(z) < 2 ? B.LAVA : B.STONE_BRICKS,
            );
            set(s.portal.x + x, s.portal.y, s.portal.z + z, B.AIR);
          }
        let full = true;
        for (const f of endFrames(s.portal)) {
          const eye = hash(f.x, f.y, f.z, world.seed ^ 0x9012) < 0.1;
          full &&= eye;
          set(f.x, f.y, f.z, B.END_PORTAL_FRAME);
          state(f.x, f.y, f.z, { facing: f.facing, eye });
        }
        if (full)
          for (let x = -1; x <= 1; x++)
            for (let z = -1; z <= 1; z++)
              set(s.portal.x + x, s.portal.y, s.portal.z + z, B.END_PORTAL);
        const [sx, sz] = at(0, -4);
        set(sx, p.y + 1, sz, B.SPAWNER);
        state(sx, p.y + 1, sz, { mob: "silverfish", delay: 200 });
      } else if (p.type === "crossing") {
        for (const x of [-2, 2])
          for (const z of [-2, 2])
            for (let y = 1; y <= 3; y++)
              set(p.x + x, p.y + y, p.z + z, B.STONE_BRICKS);
      }
    }
    // Preserve door access through shelves and any decorative inner wall.
    for (const p of s.pieces)
      for (const link of p.links) {
        const [dx, dz] = directions[link.dir],
          r = dx ? p.halfX : p.halfZ;
        for (let t = r - 2; t <= r; t++)
          for (let across = -1; across <= 1; across++) {
            const x = p.x + dx * t + dz * across,
              z = p.z + dz * t + dx * across;
            set(x, p.y, z, masonry(world, x, p.y, z));
            for (let h = 1; h <= 3; h++) set(x, p.y + h, z, B.AIR);
          }
      }
    // Connect room floors only after carving their contents. Corridors slope
    // at most one block per step and every door has three blocks of headroom.
    for (const a of s.pieces)
      for (const link of a.links) {
        if (link.index < a.i) continue;
        const b = s.pieces[link.index],
          [dx, dz] = directions[link.dir];
        const ra = dx ? a.halfX : a.halfZ,
          rb = dx ? b.halfX : b.halfZ;
        const length = 17 - ra - rb;
        for (let t = 0; t <= length; t++) {
          const x = a.x + dx * (ra + t),
            z = a.z + dz * (ra + t),
            y = Math.round(a.y + ((b.y - a.y) * t) / length);
          for (let across = -2; across <= 2; across++)
            for (let h = 0; h <= 4; h++) {
              const xx = x + dz * across,
                zz = z + dx * across;
              set(
                xx,
                y + h,
                zz,
                h === 0 || h === 4 || Math.abs(across) === 2
                  ? masonry(world, xx, y + h, zz)
                  : B.AIR,
              );
            }
          if (t > 0 && t < length && a.y !== b.y)
            for (let across = -1; across <= 1; across++) {
              set(x + dz * across, y, z + dx * across, B.STONE_BRICK_STAIRS);
              state(x + dz * across, y, z + dx * across, {
                facing: (link.dir + (b.y > a.y ? 0 : 2)) % 4,
              });
            }
        }
      }
  }
}
