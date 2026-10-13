import { B, items, woodPlanks, woodShapes, colors, colored } from "./blocks.js";
export const sameStack = (a, b) =>
  !!a && !!b && a.id === b.id && a.durability === b.durability;
export function catalogStack(id, full = true) {
  const item = items[id];
  if (!item) return null;
  return {
    id,
    count: full ? item.stack || 64 : 1,
    ...(item.durability ? { durability: item.durability } : {}),
  };
}
const stackLimit = (stack, ref) =>
  Math.min(items[stack.id]?.stack || 64, ref?.opts?.limit ?? 64);
const sameSlot = (a, b) =>
  a.key && b.key ? a.key === b.key : a.arr === b.arr && a.i === b.i;
export function canDistribute(stack, ref) {
  if (
    !stack ||
    !ref ||
    ref.opts?.output ||
    ref.opts?.furnaceOutput ||
    ref.opts?.creative
  )
    return false;
  if (ref.opts?.accept && !ref.opts.accept(stack.id)) return false;
  const target = ref.arr[ref.i];
  return (
    (!target || sameStack(stack, target)) &&
    (target?.count || 0) < stackLimit(stack, ref)
  );
}
// A drag is a preview until release. Returning a plan keeps saves, screen
// changes and incoming container updates from committing ghost items.
export function distributionPlan(
  cursor,
  references,
  button = 0,
  creative = false,
) {
  const slots = [];
  if (!cursor || ![0, 1, 2].includes(button) || (button === 1 && !creative))
    return { slots, remaining: cursor?.count || 0 };
  for (const ref of references)
    if (
      canDistribute(cursor, ref) &&
      !slots.some(({ ref: prior }) => sameSlot(prior, ref)) &&
      (button === 1 || slots.length < cursor.count)
    )
      slots.push({ ref });
  const share =
    button === 2 ? 1 : Math.floor(cursor.count / Math.max(1, slots.length));
  let remaining = cursor.count;
  for (const slot of slots) {
    const target = slot.ref.arr[slot.ref.i],
      previous = target?.count || 0,
      limit = stackLimit(cursor, slot.ref),
      count = button === 1 ? limit : Math.min(limit, previous + share);
    slot.stack = { ...(target || cursor), count };
    slot.added = count - previous;
    if (button !== 1) remaining -= slot.added;
  }
  return { slots, remaining };
}
export class Inventory {
  constructor() {
    this.slots = Array(36).fill(null);
    this.selected = 0;
    this.offhand = null;
    this.armor = Array(4).fill(null);
    this.cursor = null;
    this.grid = Array(9).fill(null);
  }
  get held() {
    return this.slots[this.selected];
  }
  capacity(id) {
    const max = items[id]?.stack || 64;
    return this.slots.reduce(
      (n, s) => n + (!s ? max : s.id === id ? max - s.count : 0),
      0,
    );
  }
  transfer(source, index, destination, accept = () => true) {
    const s = source[index];
    if (!s || !accept(s.id)) return false;
    let left = s.count;
    const max = items[s.id]?.stack || 64;
    for (const t of destination)
      if (t?.id === s.id && t.count < max) {
        const n = Math.min(left, max - t.count);
        t.count += n;
        left -= n;
      }
    for (let i = 0; i < destination.length && left; i++)
      if (!destination[i]) {
        const n = Math.min(left, max);
        destination[i] = { ...s, count: n };
        left -= n;
      }
    source[index] = left ? { ...s, count: left } : null;
    return left !== s.count;
  }
  pick(id, creative = false) {
    const index = this.slots.findIndex((s) => s?.id === id);
    if (index >= 0 && index < 9) {
      this.selected = index;
      return true;
    }
    if (index >= 9) {
      [this.slots[index], this.slots[this.selected]] = [
        this.slots[this.selected],
        this.slots[index],
      ];
      return true;
    }
    if (!creative || !items[id]) return false;
    const empty = this.slots.slice(0, 9).findIndex((s) => !s);
    if (this.held && empty >= 0) this.selected = empty;
    this.slots[this.selected] = {
      id,
      count: 1,
      ...(items[id].durability ? { durability: items[id].durability } : {}),
    };
    return true;
  }
  add(id, count = 1, extra = {}) {
    if (!items[id]) return count;
    const max = items[id].stack || 64;
    for (const s of this.slots)
      if (s?.id === id && s.count < max) {
        const n = Math.min(count, max - s.count);
        s.count += n;
        count -= n;
        if (!count) return 0;
      }
    for (let i = 0; i < 36; i++)
      if (!this.slots[i]) {
        const n = Math.min(count, max);
        this.slots[i] = {
          id,
          count: n,
          ...(items[id].durability ? { durability: items[id].durability } : {}),
          ...extra,
        };
        count -= n;
        if (!count) return 0;
      }
    return count;
  }
  removeSelected(n = 1) {
    const s = this.held;
    if (!s) return;
    const out = { ...s, count: Math.min(n, s.count) };
    s.count -= n;
    if (s.count <= 0) this.slots[this.selected] = null;
    return out;
  }
  damageHeld() {
    const s = this.held;
    if (s?.durability !== undefined) {
      s.durability--;
      if (s.durability <= 0) this.slots[this.selected] = null;
    }
  }
  catalogClick(stack, button = 0, shift = false) {
    const item = items[stack?.id];
    if (!item || ![0, 2].includes(button)) return false;
    const picked = catalogStack(stack.id, false);
    if (this.cursor && !sameStack(this.cursor, picked)) this.cursor = null;
    else if (!this.cursor)
      this.cursor = { ...picked, count: shift ? stackLimit(picked) : 1 };
    else {
      this.cursor.count = shift
        ? stackLimit(picked)
        : Math.min(
            stackLimit(picked),
            this.cursor.count + (button === 2 ? -1 : 1),
          );
      if (!this.cursor.count) this.cursor = null;
    }
    return true;
  }
  distribute(references, button = 0, creative = false) {
    const plan = distributionPlan(this.cursor, references, button, creative);
    if (!plan.slots.length) return false;
    for (const { ref, stack } of plan.slots) {
      ref.arr[ref.i] = stack;
      ref.opts?.onChange?.();
    }
    if (button !== 1) {
      this.cursor.count = plan.remaining;
      if (!plan.remaining) this.cursor = null;
    }
    return true;
  }
  collect(references) {
    if (!this.cursor) return false;
    const max = stackLimit(this.cursor),
      visited = [];
    let moved = 0;
    // Gather partial stacks before taking from full stacks. Output previews
    // are recipes, not stored items, and must never enter this collection.
    for (const partial of [true, false])
      for (const ref of references) {
        if (
          ref.opts?.output ||
          ref.opts?.creative ||
          visited.some((r) => sameSlot(r, ref))
        )
          continue;
        const stack = ref.arr[ref.i];
        if (!sameStack(this.cursor, stack) || stack.count < max !== partial)
          continue;
        visited.push(ref);
        const n = Math.min(max - this.cursor.count, stack.count);
        if (!n) return moved > 0;
        this.cursor.count += n;
        stack.count -= n;
        if (!stack.count) ref.arr[ref.i] = null;
        ref.opts?.onChange?.();
        moved += n;
      }
    return moved > 0;
  }
  take(arr, index, right = false) {
    const stack = arr[index],
      cursor = this.cursor;
    if (!stack || (cursor && !sameStack(cursor, stack))) return false;
    const space = (items[stack.id]?.stack || 64) - (cursor?.count || 0),
      amount = Math.min(
        space,
        !cursor && right ? Math.ceil(stack.count / 2) : stack.count,
      );
    if (!amount) return false;
    if (cursor) cursor.count += amount;
    else this.cursor = { ...stack, count: amount };
    stack.count -= amount;
    if (!stack.count) arr[index] = null;
    return true;
  }
  click(arr, index, right = false, shift = false) {
    const s = arr[index],
      c = this.cursor;
    if (shift && s) {
      if (arr !== this.slots) {
        const left = this.add(
          s.id,
          s.count,
          s.durability === undefined ? {} : { durability: s.durability },
        );
        arr[index] = left ? { ...s, count: left } : null;
      } else {
        const start = index < 9 ? 9 : 0,
          end = index < 9 ? 36 : 9;
        let left = s.count;
        for (let i = start; i < end; i++) {
          const t = arr[i];
          if (t?.id === s.id) {
            const n = Math.min(left, (items[s.id].stack || 64) - t.count);
            t.count += n;
            left -= n;
          }
        }
        for (let i = start; i < end && left; i++)
          if (!arr[i]) {
            arr[i] = { ...s, count: left };
            left = 0;
          }
        arr[index] = left ? { ...s, count: left } : null;
      }
      return;
    }
    if (right) {
      if (!c && s) {
        const n = Math.ceil(s.count / 2);
        this.cursor = { ...s, count: n };
        s.count -= n;
        if (!s.count) arr[index] = null;
      } else if (
        c &&
        (!s || (sameStack(s, c) && s.count < (items[c.id].stack || 64)))
      ) {
        if (s) s.count++;
        else arr[index] = { ...c, count: 1 };
        c.count--;
        if (!c.count) this.cursor = null;
      } else if (c && s && !sameStack(c, s)) {
        arr[index] = c;
        this.cursor = s;
      }
      return;
    }
    if (sameStack(c, s)) {
      const n = Math.min(c.count, (items[c.id].stack || 64) - s.count);
      s.count += n;
      c.count -= n;
      if (!c.count) this.cursor = null;
    } else {
      arr[index] = c;
      this.cursor = s;
    }
  }
  close() {
    const overflow = [];
    if (this.cursor) {
      const left = this.add(
        this.cursor.id,
        this.cursor.count,
        this.cursor.durability === undefined
          ? {}
          : { durability: this.cursor.durability },
      );
      if (left) overflow.push({ ...this.cursor, count: left });
      this.cursor = null;
    }
    for (let i = 0; i < 9; i++)
      if (this.grid[i]) {
        const left = this.add(
          this.grid[i].id,
          this.grid[i].count,
          this.grid[i].durability === undefined
            ? {}
            : { durability: this.grid[i].durability },
        );
        if (left) overflow.push({ ...this.grid[i], count: left });
        this.grid[i] = null;
      }
    return overflow;
  }
  serialize() {
    return {
      slots: this.slots,
      selected: this.selected,
      offhand: this.offhand,
      armor: this.armor,
      grid: this.grid,
      cursor: this.cursor,
    };
  }
  empty() {
    const stacks = [
      ...this.slots,
      ...this.armor,
      ...this.grid,
      this.offhand,
      this.cursor,
    ]
      .filter(Boolean)
      .map((s) => ({ ...s }));
    this.slots = Array(36).fill(null);
    this.armor = Array(4).fill(null);
    this.grid = Array(9).fill(null);
    this.offhand = this.cursor = null;
    return stacks;
  }
  restore(d) {
    Object.assign(this, d);
  }
}
export const recipes = [];
function shaped(out, count, pattern, keys) {
  recipes.push({ out, count, pattern, keys });
}
function shapeless(out, count, input) {
  recipes.push({ out, count, input });
}
for (const [log, plank] of [
  [5, 7],
  [17, 19],
  [20, 22],
  [52, 54],
  [64, 66],
])
  shapeless(plank, 4, [log]);
const planks = [7, 19, 22, 54, 66];
shaped("stick", 4, ["P", "P"], { P: planks });
shaped(B.CRAFTING, 1, ["PP", "PP"], { P: planks });
shaped(B.CHEST, 1, ["PPP", "P P", "PPP"], { P: planks });
shaped(B.FURNACE, 1, ["CCC", "C C", "CCC"], { C: [4, 29] });
shaped(B.SNOW_BLOCK, 1, ["SS", "SS"], { S: ["snowball"] });
shaped(B.SNOW, 6, ["SSS"], { S: [B.SNOW_BLOCK] });
for (const [material, mats] of [
  ["wooden", planks],
  ["stone", [4, 29]],
  ["iron", ["iron_ingot"]],
  ["golden", ["gold_ingot"]],
  ["diamond", ["diamond"]],
]) {
  shaped(material + "_pickaxe", 1, ["MMM", " S ", " S "], {
    M: mats,
    S: ["stick"],
  });
  shaped(material + "_axe", 1, ["MM", "MS", " S"], { M: mats, S: ["stick"] });
  shaped(material + "_shovel", 1, ["M", "S", "S"], { M: mats, S: ["stick"] });
  shaped(material + "_hoe", 1, ["MM", " S", " S"], { M: mats, S: ["stick"] });
  shaped(material + "_sword", 1, ["M", "M", "S"], { M: mats, S: ["stick"] });
}
shaped(B.TORCH, 4, ["C", "S"], { C: ["coal", "charcoal"], S: ["stick"] });
shaped("bread", 1, ["WWW"], { W: ["wheat"] });
shapeless("bone_meal", 3, ["bone"]);
shaped(B.HAY, 1, ["WWW", "WWW", "WWW"], { W: ["wheat"] });
shapeless("wheat", 9, [B.HAY]);
shaped("bowl", 4, ["P P", " P "], { P: planks });
shapeless("sugar", 1, ["sugar_cane"]);
shaped("paper", 3, ["SSS"], { S: ["sugar_cane"] });
shapeless("book", 1, ["paper", "paper", "paper", "leather"]);
shaped(B.BOOKSHELF, 1, ["PPP", "BBB", "PPP"], {
  P: [
    B.OAK_PLANKS,
    B.BIRCH_PLANKS,
    B.SPRUCE_PLANKS,
    B.ACACIA_PLANKS,
    B.CHERRY_PLANKS,
  ],
  B: ["book"],
});
shaped(B.IRON_BARS, 16, ["III", "III"], { I: ["iron_ingot"] });
shaped(B.STONE_BRICK_STAIRS, 4, ["B  ", "BB ", "BBB"], { B: [B.STONE_BRICKS] });
shapeless("beetroot_soup", 1, [...Array(6).fill("beetroot"), "bowl"]);
shaped("bucket", 1, ["I I", " I "], { I: ["iron_ingot"] });
shaped("bow", 1, [" SR", "S R", " SR"], { S: ["stick"], R: ["string"] });
shaped("arrow", 4, ["F", "S", "E"], {
  F: ["flint"],
  S: ["stick"],
  E: ["feather"],
});
shapeless("flint_and_steel", 1, ["iron_ingot", "flint"]);
shapeless("fire_charge", 3, [
  "blaze_powder",
  ["coal", "charcoal"],
  "gunpowder",
]);
shaped("shears", 1, [" I", "I "], { I: ["iron_ingot"] });
shapeless("mushroom_stew", 1, [B.BROWN_MUSHROOM, B.RED_MUSHROOM, "bowl"]);
shapeless("pumpkin_pie", 1, [B.PUMPKIN, "sugar", "egg"]);
shaped("golden_apple", 1, ["GGG", "GAG", "GGG"], {
  G: ["gold_ingot"],
  A: ["apple"],
});
shaped("golden_carrot", 1, ["NNN", "NCN", "NNN"], {
  N: ["gold_nugget"],
  C: ["carrot"],
});
shaped("white_bed", 1, ["WWW", "PPP"], { W: [41], P: planks });
for (const [mat, id] of [
  ["coal", 55],
  ["iron_ingot", 56],
  ["gold_ingot", 57],
  ["diamond", 58],
  ["emerald", 59],
]) {
  shaped(id, 1, ["MMM", "MMM", "MMM"], { M: [mat] });
  shapeless(mat, 9, [id]);
}
shaped(42, 1, ["BB", "BB"], { B: ["brick"] });
shaped(43, 4, ["SS", "SS"], { S: [3] });
shaped(46, 1, ["GSG", "SGS", "GSG"], { G: ["gunpowder"], S: [8] });
for (const [material, ingredient] of [
  ["leather", "leather"],
  ["iron", "iron_ingot"],
  ["golden", "gold_ingot"],
  ["diamond", "diamond"],
]) {
  shaped(material + "_helmet", 1, ["MMM", "M M"], { M: [ingredient] });
  shaped(material + "_chestplate", 1, ["M M", "MMM", "MMM"], {
    M: [ingredient],
  });
  shaped(material + "_leggings", 1, ["MMM", "M M", "M M"], { M: [ingredient] });
  shaped(material + "_boots", 1, ["M M", "M M"], { M: [ingredient] });
}
shaped(B.COBBLE_STAIRS, 4, ["C  ", "CC ", "CCC"], { C: [4] });
shaped(B.STONE_SLAB, 6, ["SSS"], { S: [3] });
shaped(41, 1, ["SS", "SS"], { S: ["string"] });
shaped(B.DIORITE, 2, ["CQ", "QC"], { C: [4], Q: ["quartz"] });
shapeless(B.GRANITE, 1, [B.DIORITE, "quartz"]);
shapeless(B.ANDESITE, 2, [B.DIORITE, 4]);
for (const [rock, polished] of [
  [251, 254],
  [252, 255],
  [253, 256],
])
  shaped(polished, 4, ["RR", "RR"], { R: [rock] });
shaped(B.LADDER, 3, ["S S", "SSS", "S S"], { S: ["stick"] });
// Dyes from flowers, bone meal and lapis, then Java's dye mixes.
shapeless("white_dye", 1, ["bone_meal"]);
shapeless("red_dye", 1, [B.POPPY]);
shapeless("yellow_dye", 1, [B.DANDELION]);
shapeless("blue_dye", 1, ["lapis_lazuli"]);
for (const [out, count, input] of [
  ["orange_dye", 2, ["red_dye", "yellow_dye"]],
  ["pink_dye", 2, ["red_dye", "white_dye"]],
  ["light_blue_dye", 2, ["blue_dye", "white_dye"]],
  ["lime_dye", 2, ["green_dye", "white_dye"]],
  ["gray_dye", 2, ["black_dye", "white_dye"]],
  ["light_gray_dye", 2, ["gray_dye", "white_dye"]],
  ["light_gray_dye", 3, ["black_dye", "white_dye", "white_dye"]],
  ["cyan_dye", 2, ["blue_dye", "green_dye"]],
  ["purple_dye", 2, ["red_dye", "blue_dye"]],
  ["magenta_dye", 2, ["purple_dye", "pink_dye"]],
  ["magenta_dye", 3, ["blue_dye", "red_dye", "pink_dye"]],
  ["magenta_dye", 4, ["blue_dye", "red_dye", "red_dye", "white_dye"]],
])
  shapeless(out, count, input);
const anyWool = Object.values(colored.wool);
for (const color of colors) {
  const dye = `${color}_dye`;
  // Any wool takes a new color from one dye; glass and terracotta dye eight.
  shapeless(colored.wool[color], 1, [
    dye,
    anyWool.filter((id) => id !== colored.wool[color]),
  ]);
  shaped(colored.stained_glass[color], 8, ["GGG", "GDG", "GGG"], {
    G: [16],
    D: [dye],
  });
  shaped(colored.terracotta[color], 8, ["TTT", "TDT", "TTT"], {
    T: [186],
    D: [dye],
  });
  shapeless(colored.concrete_powder[color], 8, [
    dye,
    ...Array(4).fill(8),
    ...Array(4).fill(11),
  ]);
}
// Each wood's shapes need planks of that wood, as in Java.
for (const [wood, ids] of Object.entries(woodShapes)) {
  const P = [woodPlanks[wood]];
  shaped(ids.stairs, 4, ["P  ", "PP ", "PPP"], { P });
  shaped(ids.slab, 6, ["PPP"], { P });
  shaped(ids.door, 3, ["PP", "PP", "PP"], { P });
  shaped(ids.trapdoor, 2, ["PPP", "PPP"], { P });
  shaped(ids.fence, 3, ["PSP", "PSP"], { P, S: ["stick"] });
}
shaped(B.GLASS_PANE, 16, ["GGG", "GGG"], { G: [16] });
shapeless("blaze_powder", 2, ["blaze_rod"]);
shapeless("ender_eye", 1, ["ender_pearl", "blaze_powder"]);
shaped("end_crystal", 1, ["GGG", "GEG", "GTG"], {
  G: [B.GLASS],
  E: ["ender_eye"],
  T: ["ghast_tear"],
});
shaped(B.NETHER_BRICKS, 1, ["BB", "BB"], { B: ["nether_brick"] });
shaped(B.NETHER_BRICK_STAIRS, 4, ["B  ", "BB ", "BBB"], {
  B: [B.NETHER_BRICKS],
});
shaped(B.NETHER_BRICK_FENCE, 6, ["BNB", "BNB"], {
  B: [B.NETHER_BRICKS],
  N: ["nether_brick"],
});
export function findRecipe(grid, size) {
  const g = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => grid[y * size + x]?.id ?? null),
  );
  const occupied = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) if (g[y][x] !== null) occupied.push([x, y]);
  if (!occupied.length) return null;
  const minx = Math.min(...occupied.map((p) => p[0])),
    maxx = Math.max(...occupied.map((p) => p[0])),
    miny = Math.min(...occupied.map((p) => p[1])),
    maxy = Math.max(...occupied.map((p) => p[1]));
  const ids = occupied.map((p) => g[p[1]][p[0]]);
  for (const r of recipes) {
    if (r.input) {
      const rem = [...ids];
      let ok = rem.length === r.input.length;
      for (const need of r.input) {
        const k = rem.findIndex((id) =>
          Array.isArray(need) ? need.includes(id) : id === need,
        );
        if (k < 0) {
          ok = false;
          break;
        }
        rem.splice(k, 1);
      }
      if (ok) return r;
    } else {
      const w = r.pattern[0].length,
        h = r.pattern.length;
      if (w !== maxx - minx + 1 || h !== maxy - miny + 1) continue;
      for (const flip of [false, true]) {
        let ok = true;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const ch = r.pattern[y][flip ? w - 1 - x : x],
              id = g[miny + y][minx + x];
            if (ch === " " ? id !== null : !r.keys[ch]?.includes(id))
              ok = false;
          }
        if (ok) return r;
      }
    }
  }
  return null;
}
const consumeRecipe = (inv, size, recipe, times) => {
  for (let i = 0; i < size * size; i++) {
    const stack = inv.grid[i];
    if (!stack) continue;
    stack.count -= times;
    if (!stack.count) inv.grid[i] = null;
  }
  return { ...catalogStack(recipe.out, false), count: recipe.count * times };
};
// The output slot is a preview. Only taking a complete recipe result may
// consume ingredients; keyboard transfers must never swap items into it.
export function takeCraftingResult(inv, size) {
  const recipe = findRecipe(inv.grid, size);
  if (!recipe) return null;
  return consumeRecipe(inv, size, recipe, 1);
}
export function craft(inv, size, all = false) {
  const r = findRecipe(inv.grid, size);
  if (!r) return false;
  const max = items[r.out].stack || 64;
  if (all) {
    const n = Math.min(
      ...inv.grid
        .slice(0, size * size)
        .filter(Boolean)
        .map((s) => s.count),
      Math.floor(inv.capacity(r.out) / r.count),
    );
    if (!n) return false;
    const result = consumeRecipe(inv, size, r, n);
    inv.add(result.id, result.count);
    return true;
  }
  if (inv.cursor) {
    if (inv.cursor.id !== r.out || max - inv.cursor.count < r.count)
      return false;
  }
  const result = consumeRecipe(inv, size, r, 1);
  if (inv.cursor) inv.cursor.count += result.count;
  else inv.cursor = result;
  return true;
}
export const smelting = {
  [B.NETHERRACK]: "nether_brick",
  13: "iron_ingot",
  34: "copper_ingot",
  31: "gold_ingot",
  raw_iron: "iron_ingot",
  raw_copper: "copper_ingot",
  raw_gold: "gold_ingot",
  5: "charcoal",
  17: "charcoal",
  20: "charcoal",
  4: 3,
  8: 16,
  clay_ball: "brick",
  beef: "cooked_beef",
  porkchop: "cooked_porkchop",
  chicken: "cooked_chicken",
  mutton: "cooked_mutton",
  potato: "baked_potato",
  35: 186,
  37: "green_dye",
};
export function fuelTime(id) {
  return id === "coal" || id === "charcoal"
    ? 80
    : id === 55
      ? 800
      : id === "lava_bucket"
        ? 1000
        : id === "stick"
          ? 5
          : [5, 7, 17, 19, 20, 22, 52, 54, 64, 66, 14, 40].includes(id)
            ? 15
            : 0;
}
