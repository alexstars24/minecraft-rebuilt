import { items, colors } from "./blocks.js";

// Authored from the game's visible category layout and item roles. This is
// catalog data for the independently implemented blocks, not game source.
const wood = ["oak", "spruce", "birch", "acacia", "cherry"];
const materials = ["wooden", "stone", "iron", "golden", "diamond", "netherite"];
const keys = {
  building: [
    ...wood.flatMap((w) =>
      ["log", "planks", "stairs", "slab", "fence", "door", "trapdoor"].map(
        (s) => `${w}_${s}`,
      ),
    ),
    "stone",
    "granite",
    "polished_granite",
    "diorite",
    "polished_diorite",
    "andesite",
    "polished_andesite",
    "stone_stairs",
    "stone_slab",
    "cobblestone",
    "cobblestone_stairs",
    "stone_bricks",
    "mossy_stone_bricks",
    "cracked_stone_bricks",
    "stone_brick_stairs",
    "iron_bars",
    "deepslate",
    "sandstone",
    "bricks",
    "prismarine",
    "netherrack",
    "nether_bricks",
    "nether_brick_stairs",
    "nether_brick_fence",
    "basalt",
    "blackstone",
    "crimson_stem",
    "warped_stem",
    "nether_wart_block",
    "warped_wart_block",
    "end_stone",
    "coal_block",
    "iron_block",
    "gold_block",
    "diamond_block",
    "emerald_block",
  ],
  colored: [
    ...[
      "wool",
      "terracotta",
      "concrete",
      "concrete_powder",
      "stained_glass",
    ].flatMap((family) => colors.map((color) => `${color}_${family}`)),
    "terracotta",
    "glass",
    "glass_pane",
    "white_bed",
  ],
  natural: [
    "cobweb",
    "grass_block",
    "dirt",
    "moss_block",
    "stone",
    "deepslate",
    "granite",
    "diorite",
    "andesite",
    "sand",
    "sandstone",
    "gravel",
    "clay",
    "obsidian",
    "snow",
    "snow_block",
    "netherrack",
    "soul_sand",
    "soul_soil",
    "crimson_nylium",
    "warped_nylium",
    "nether_quartz_ore",
    "nether_gold_ore",
    "shroomlight",
    "end_stone",
    "bedrock",
    ...[
      "coal",
      "iron",
      "copper",
      "gold",
      "redstone",
      "emerald",
      "lapis",
      "diamond",
    ].map((m) => `${m}_ore`),
    ...wood.map((w) => `${w}_log`),
    ...wood.map((w) => `${w}_leaves`),
    ...wood.map((w) => `${w}_sapling`),
    "dandelion",
    "poppy",
    "short_grass",
    "dead_bush",
    "brown_mushroom",
    "red_mushroom",
    "sugar_cane",
    "cactus",
    "pumpkin",
    "melon",
    "hay_block",
    "wheat_seeds",
    "beetroot_seeds",
    "farmland",
  ],
  functional: [
    "ladder",
    "dragon_egg",
    "end_crystal",
    "book",
    "end_portal_frame",
    "torch",
    "glowstone",
    "sea_lantern",
    "crafting_table",
    "furnace",
    "chest",
    "bookshelf",
    "white_bed",
  ],
  redstone: ["redstone", "tnt", "chest", "oak_door", "oak_trapdoor"],
  tools: [
    "ender_pearl",
    "ender_eye",
    ...materials.flatMap((m) =>
      ["shovel", "pickaxe", "axe", "hoe"].map((t) => `${m}_${t}`),
    ),
    "flint_and_steel",
    "fire_charge",
    "shears",
    "bucket",
    "water_bucket",
    "lava_bucket",
    "bone_meal",
    "snowball",
  ],
  combat: [
    ...materials.map((m) => `${m}_sword`),
    ...materials.map((m) => `${m}_axe`),
    "bow",
    "arrow",
    "snowball",
    "egg",
    ...["leather", "iron", "golden", "diamond", "netherite"].flatMap((m) =>
      ["helmet", "chestplate", "leggings", "boots"].map((e) => `${m}_${e}`),
    ),
  ],
  food: [
    "apple",
    "melon_slice",
    "carrot",
    "potato",
    "baked_potato",
    "poisonous_potato",
    "beetroot",
    "beef",
    "cooked_beef",
    "porkchop",
    "cooked_porkchop",
    "mutton",
    "cooked_mutton",
    "chicken",
    "cooked_chicken",
    "rotten_flesh",
    "spider_eye",
    "bread",
    "pumpkin_pie",
    "mushroom_stew",
    "beetroot_soup",
    "golden_carrot",
    "golden_apple",
  ],
  ingredients: [
    ...colors.map((color) => `${color}_dye`),
    "ghast_tear",
    "nether_brick",
    "nether_wart",
    "blaze_rod",
    "blaze_powder",
    "coal",
    "charcoal",
    "raw_iron",
    "raw_copper",
    "raw_gold",
    "emerald",
    "lapis_lazuli",
    "diamond",
    "iron_ingot",
    "copper_ingot",
    "gold_ingot",
    "gold_nugget",
    "quartz",
    "stick",
    "flint",
    "wheat",
    "bone",
    "bone_meal",
    "string",
    "feather",
    "gunpowder",
    "leather",
    "clay_ball",
    "brick",
    "paper",
    "sugar",
    "egg",
    "bowl",
  ],
  eggs: [],
};
const byKey = new Map(Object.values(items).map((item) => [item.key, item.id]));
export const creativeGroups = [
  {
    id: "building",
    name: "Building Blocks",
    row: "top",
    column: 0,
    blockIcon: 42,
  },
  {
    id: "colored",
    name: "Colored Blocks",
    row: "top",
    column: 1,
    assetIcon: "creative_cyan_wool",
  },
  {
    id: "natural",
    name: "Natural Blocks",
    row: "top",
    column: 2,
    blockIcon: 1,
  },
  {
    id: "functional",
    name: "Functional Blocks",
    row: "top",
    column: 3,
    icon: "item/oak_sign.png",
  },
  {
    id: "redstone",
    name: "Redstone Blocks",
    row: "top",
    column: 4,
    icon: "item/redstone.png",
  },
  { id: "saved", name: "Saved Hotbars", row: "top", column: 5, blockIcon: 47 },
  {
    id: "search",
    name: "Search Items",
    row: "top",
    column: 6,
    icon: "item/compass_16.png",
  },
  {
    id: "tools",
    name: "Tools & Utilities",
    row: "bottom",
    column: 0,
    icon: "item/diamond_pickaxe.png",
  },
  {
    id: "combat",
    name: "Combat",
    row: "bottom",
    column: 1,
    icon: "item/netherite_sword.png",
  },
  {
    id: "food",
    name: "Food & Drinks",
    row: "bottom",
    column: 2,
    icon: "item/golden_apple.png",
  },
  {
    id: "ingredients",
    name: "Ingredients",
    row: "bottom",
    column: 3,
    icon: "item/iron_ingot.png",
  },
  {
    id: "eggs",
    name: "Spawn Eggs",
    row: "bottom",
    column: 4,
    icon: "item/creeper_spawn_egg.png",
  },
  {
    id: "survival",
    name: "Survival Inventory",
    row: "bottom",
    column: 6,
    blockIcon: 40,
  },
];
export function creativeIds(group = "search", query = "") {
  const ids =
    group === "search"
      ? [
          ...new Set(
            Object.values(keys)
              .flat()
              .map((key) => byKey.get(key))
              .filter((id) => id !== undefined),
          ),
        ]
      : (keys[group] || [])
          .map((key) => byKey.get(key))
          .filter((id) => id !== undefined);
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return ids.filter(
    (id) =>
      !items[id].hidden &&
      terms.every((term) =>
        `${items[id].name} minecraft:${items[id].key}`
          .toLowerCase()
          .includes(term),
      ),
  );
}

const hotbarKey = "mc-saved-hotbars";
export class SavedHotbars {
  constructor(storage) {
    this.storage = storage;
    this.rows = Array.from({ length: 9 }, () => Array(9).fill(null));
    try {
      const saved = JSON.parse(storage?.getItem(hotbarKey) || "[]");
      for (let row = 0; row < 9; row++)
        for (let col = 0; col < 9; col++) {
          const stack = saved[row]?.[col];
          if (
            items[stack?.id] &&
            Number.isInteger(stack.count) &&
            stack.count > 0
          )
            this.rows[row][col] = {
              ...stack,
              count: Math.min(stack.count, items[stack.id].stack || 64),
            };
        }
    } catch {
      /* Malformed preferences do not prevent world loading. */
    }
  }
  save(row, inventory) {
    if (!Number.isInteger(row) || row < 0 || row > 8) return false;
    const candidate = this.rows.map((slots) =>
      slots.map((s) => (s ? { ...s } : null)),
    );
    candidate[row] = inventory.slots
      .slice(0, 9)
      .map((s) => (s ? { ...s } : null));
    // Publish only after storage succeeds, retaining the previous saved row if
    // browser storage is unavailable or full.
    try {
      this.storage?.setItem(hotbarKey, JSON.stringify(candidate));
    } catch {
      return false;
    }
    this.rows = candidate;
    return true;
  }
  load(row, inventory) {
    if (!Number.isInteger(row) || row < 0 || row > 8) return false;
    inventory.slots.splice(
      0,
      9,
      ...this.rows[row].map((s) => (s ? { ...s } : null)),
    );
    return true;
  }
}

export function destroyCreativeItems(inventory, all = false) {
  inventory.cursor = null;
  if (all) {
    inventory.slots.fill(null);
    inventory.armor.fill(null);
    inventory.offhand = null;
  }
}
