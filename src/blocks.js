export const B = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  COBBLE: 4,
  OAK_LOG: 5,
  OAK_LEAVES: 6,
  OAK_PLANKS: 7,
  SAND: 8,
  WATER: 9,
  BEDROCK: 10,
  GRAVEL: 11,
  COAL_ORE: 12,
  IRON_ORE: 13,
  CRAFTING: 14,
  FURNACE: 15,
  GLASS: 16,
  BIRCH_LOG: 17,
  BIRCH_LEAVES: 18,
  BIRCH_PLANKS: 19,
  SPRUCE_LOG: 20,
  SPRUCE_LEAVES: 21,
  SPRUCE_PLANKS: 22,
  SNOW: 23,
  SNOW_BLOCK: 24,
  TALL_GRASS: 25,
  POPPY: 26,
  DANDELION: 27,
  LAVA: 28,
  DEEPSLATE: 29,
  DIAMOND_ORE: 30,
  GOLD_ORE: 31,
  REDSTONE_ORE: 32,
  LAPIS_ORE: 33,
  COPPER_ORE: 34,
  CLAY: 35,
  SANDSTONE: 36,
  CACTUS: 37,
  DEAD_BUSH: 38,
  TORCH: 39,
  CHEST: 40,
  WHITE_WOOL: 41,
  BRICKS: 42,
  STONE_BRICKS: 43,
  OBSIDIAN: 44,
  GLOWSTONE: 45,
  TNT: 46,
  BOOKSHELF: 47,
  MOSS: 48,
  FARMLAND: 49,
  WHEAT: 50,
  OAK_SAPLING: 51,
  ACACIA_LOG: 52,
  ACACIA_LEAVES: 53,
  ACACIA_PLANKS: 54,
  COAL_BLOCK: 55,
  IRON_BLOCK: 56,
  GOLD_BLOCK: 57,
  DIAMOND_BLOCK: 58,
  EMERALD_BLOCK: 59,
  NETHERRACK: 60,
  END_STONE: 61,
  PRISMARINE: 62,
  SEA_LANTERN: 63,
  CHERRY_LOG: 64,
  CHERRY_LEAVES: 65,
  CHERRY_PLANKS: 66,
  PUMPKIN: 67,
  MELON: 68,
  BROWN_MUSHROOM: 69,
  RED_MUSHROOM: 70,
  BIRCH_SAPLING: 87,
  SPRUCE_SAPLING: 88,
  ACACIA_SAPLING: 89,
  CHERRY_SAPLING: 90,
  NETHER_PORTAL: 91,
  SOUL_SAND: 92,
  SOUL_SOIL: 93,
  BASALT: 94,
  BLACKSTONE: 95,
  CRIMSON_NYLIUM: 96,
  WARPED_NYLIUM: 97,
  CRIMSON_STEM: 98,
  WARPED_STEM: 99,
  NETHER_WART_BLOCK: 100,
  WARPED_WART_BLOCK: 101,
  SHROOMLIGHT: 102,
  NETHER_QUARTZ_ORE: 103,
  NETHER_GOLD_ORE: 104,
  NETHER_BRICKS: 105,
  NETHER_BRICK_STAIRS: 106,
  NETHER_BRICK_FENCE: 107,
  SPAWNER: 108,
  NETHER_WART: 109,
  FIRE: 110,
  END_PORTAL_FRAME: 111,
  END_PORTAL: 112,
  MOSSY_STONE_BRICKS: 113,
  CRACKED_STONE_BRICKS: 114,
  STONE_BRICK_STAIRS: 115,
  IRON_BARS: 116,
  DRAGON_EGG: 117,
  COBWEB: 118,
};
export const blocks = [];
function def(id, key, name, tex, opts = {}) {
  blocks[id] = {
    id,
    key,
    name,
    texture: tex,
    solid: true,
    opaque: true,
    hardness: 1.5,
    drop: id,
    stack: 64,
    sound: "stone",
    ...opts,
  };
}
def(0, "air", "Air", null, {
  solid: false,
  opaque: false,
  hardness: 0,
  drop: 0,
});
def(
  1,
  "grass_block",
  "Grass Block",
  { top: "grass_block_top", side: "grass_block_side", bottom: "dirt" },
  { hardness: 0.6, drop: 2, tool: "shovel", sound: "grass" },
);
def(2, "dirt", "Dirt", "dirt", {
  hardness: 0.5,
  tool: "shovel",
  sound: "gravel",
});
def(3, "stone", "Stone", "stone", { drop: 4, tool: "pickaxe", requires: 0 });
def(4, "cobblestone", "Cobblestone", "cobblestone", {
  hardness: 2,
  tool: "pickaxe",
  requires: 0,
});
for (const [log, leaf, plank, wood] of [
  [5, 6, 7, "oak"],
  [17, 18, 19, "birch"],
  [20, 21, 22, "spruce"],
  [52, 53, 54, "acacia"],
  [64, 65, 66, "cherry"],
]) {
  const title = wood[0].toUpperCase() + wood.slice(1);
  def(
    log,
    wood + "_log",
    title + " Log",
    { top: wood + "_log_top", side: wood + "_log", bottom: wood + "_log_top" },
    { hardness: 2, tool: "axe", sound: "wood", log: true },
  );
  def(leaf, wood + "_leaves", title + " Leaves", wood + "_leaves", {
    hardness: 0.2,
    opaque: false,
    cutout: true,
    sound: "grass",
    drop: 0,
    leaf: true,
    tool: "hoe",
    randomTick: true,
  });
  def(plank, wood + "_planks", title + " Planks", wood + "_planks", {
    hardness: 2,
    tool: "axe",
    sound: "wood",
  });
}
def(8, "sand", "Sand", "sand", {
  hardness: 0.5,
  tool: "shovel",
  gravity: true,
  sound: "sand",
});
def(9, "water", "Water", "water_still", {
  solid: false,
  opaque: false,
  fluid: true,
  hardness: Infinity,
  drop: 0,
});
def(10, "bedrock", "Bedrock", "bedrock", { hardness: Infinity, drop: 0 });
def(11, "gravel", "Gravel", "gravel", {
  hardness: 0.6,
  tool: "shovel",
  gravity: true,
  sound: "gravel",
});
for (const [id, key, name, drop, requires] of [
  [12, "coal", "Coal", "coal", 0],
  [13, "iron", "Iron", "raw_iron", 1],
  [30, "diamond", "Diamond", "diamond", 2],
  [31, "gold", "Gold", "raw_gold", 2],
  [32, "redstone", "Redstone", "redstone", 2],
  [33, "lapis", "Lapis Lazuli", "lapis_lazuli", 1],
  [34, "copper", "Copper", "raw_copper", 1],
])
  def(id, key + "_ore", name + " Ore", key + "_ore", {
    hardness: 3,
    tool: "pickaxe",
    requires,
    drop,
  });
def(
  14,
  "crafting_table",
  "Crafting Table",
  {
    top: "crafting_table_top",
    side: "crafting_table_side",
    bottom: "oak_planks",
    front: "crafting_table_front",
  },
  { hardness: 2.5, tool: "axe", sound: "wood", interact: "crafting" },
);
def(
  15,
  "furnace",
  "Furnace",
  {
    top: "furnace_top",
    side: "furnace_side",
    bottom: "furnace_top",
    front: "furnace_front",
  },
  { hardness: 3.5, tool: "pickaxe", requires: 0, interact: "furnace" },
);
def(16, "glass", "Glass", "glass", {
  opaque: false,
  cutout: true,
  hardness: 0.3,
  drop: 0,
  sound: "glass",
});
def(23, "snow", "Snow", "snow", {
  solid: false,
  opaque: false,
  layer: 0.125,
  hardness: 0.1,
  drop: "snowball",
  tool: "shovel",
  requires: 0,
  sound: "snow",
  randomTick: true,
});
def(24, "snow_block", "Snow Block", "snow", {
  hardness: 0.2,
  tool: "shovel",
  requires: 0,
  drop: "snowball",
  sound: "snow",
});
for (const [id, key, name] of [
  [25, "short_grass", "Short Grass"],
  [26, "poppy", "Poppy"],
  [27, "dandelion", "Dandelion"],
  [38, "dead_bush", "Dead Bush"],
  [50, "wheat", "Wheat Crop"],
  [51, "oak_sapling", "Oak Sapling"],
  [87, "birch_sapling", "Birch Sapling"],
  [88, "spruce_sapling", "Spruce Sapling"],
  [89, "acacia_sapling", "Acacia Sapling"],
  [90, "cherry_sapling", "Cherry Sapling"],
  [69, "brown_mushroom", "Brown Mushroom"],
  [70, "red_mushroom", "Red Mushroom"],
])
  def(id, key, name, id === 50 ? "wheat_stage7" : key, {
    solid: false,
    opaque: false,
    plant: true,
    hardness: 0,
    drop: id === 25 ? 0 : id === 50 ? "wheat" : id,
    sound: "grass",
  });
def(28, "lava", "Lava", "lava_still", {
  solid: false,
  opaque: false,
  fluid: true,
  hardness: Infinity,
  drop: 0,
  emission: 15,
});
def(29, "deepslate", "Deepslate", "deepslate", {
  hardness: 3,
  tool: "pickaxe",
  requires: 0,
  drop: 4,
});
def(35, "clay", "Clay", "clay", {
  hardness: 0.6,
  tool: "shovel",
  drop: "clay_ball",
  sound: "gravel",
});
def(
  36,
  "sandstone",
  "Sandstone",
  { top: "sandstone_top", side: "sandstone", bottom: "sandstone_bottom" },
  { hardness: 0.8, tool: "pickaxe", requires: 0 },
);
def(
  37,
  "cactus",
  "Cactus",
  { top: "cactus_top", side: "cactus_side", bottom: "cactus_bottom" },
  { hardness: 0.4, opaque: false, sound: "wood" },
);
def(39, "torch", "Torch", "torch", {
  solid: false,
  opaque: false,
  plant: true,
  hardness: 0,
  emission: 14,
  sound: "wood",
});
def(
  40,
  "chest",
  "Chest",
  {
    top: "chest_top",
    side: "chest_side",
    front: "chest_front",
    bottom: "oak_planks",
  },
  { hardness: 2.5, tool: "axe", sound: "wood", interact: "chest" },
);
def(41, "white_wool", "White Wool", "white_wool", {
  hardness: 0.8,
  sound: "wool",
});
for (const [id, key, name, h] of [
  [42, "bricks", "Bricks", 2],
  [43, "stone_bricks", "Stone Bricks", 1.5],
  [44, "obsidian", "Obsidian", 50],
  [45, "glowstone", "Glowstone", 0.3],
  [46, "tnt", "TNT", 0],
  [47, "bookshelf", "Bookshelf", 1.5],
  [48, "moss_block", "Moss Block", 0.1],
  [55, "coal_block", "Block of Coal", 5],
  [56, "iron_block", "Block of Iron", 5],
  [57, "gold_block", "Block of Gold", 3],
  [58, "diamond_block", "Block of Diamond", 5],
  [59, "emerald_block", "Block of Emerald", 5],
  [60, "netherrack", "Netherrack", 0.4],
  [61, "end_stone", "End Stone", 3],
  [62, "prismarine", "Prismarine", 1.5],
  [63, "sea_lantern", "Sea Lantern", 0.3],
])
  def(id, key, name, key, {
    hardness: h,
    tool: [47, 46].includes(id) ? "axe" : "pickaxe",
    ...(id === 44 ? { requires: 3 } : {}),
    ...([45, 63].includes(id) ? { emission: 15 } : {}),
    ...(id === 47
      ? {
          texture: {
            side: "bookshelf",
            top: "oak_planks",
            bottom: "oak_planks",
          },
          sound: "wood",
        }
      : {}),
  });
blocks[46].texture = { top: "tnt_top", side: "tnt_side", bottom: "tnt_bottom" };
def(
  49,
  "farmland",
  "Farmland",
  { top: "farmland", side: "dirt", bottom: "dirt" },
  {
    shape: "farmland",
    opaque: false,
    randomTick: true,
    hardness: 0.6,
    tool: "shovel",
    drop: 2,
    sound: "gravel",
  },
);
def(
  67,
  "pumpkin",
  "Pumpkin",
  { top: "pumpkin_top", side: "pumpkin_side", bottom: "pumpkin_top" },
  { hardness: 1, tool: "axe", sound: "wood" },
);
def(
  68,
  "melon",
  "Melon",
  { top: "melon_top", side: "melon_side", bottom: "melon_top" },
  { hardness: 1, tool: "axe", drop: "melon_slice", sound: "wood" },
);
Object.assign(B, {
  OAK_STAIRS: 71,
  COBBLE_STAIRS: 72,
  OAK_SLAB: 73,
  STONE_SLAB: 74,
  OAK_DOOR: 75,
  OAK_DOOR_UPPER: 76,
  OAK_TRAPDOOR: 77,
  OAK_FENCE: 78,
  GLASS_PANE: 79,
  BED: 80,
  BED_HEAD: 81,
  CARROTS: 82,
  POTATOES: 83,
  BEETROOTS: 84,
  SUGAR_CANE: 85,
  HAY: 86,
});
for (const [id, key, name, texture] of [
  [82, "carrots", "Carrot Crop", "carrots_stage3"],
  [83, "potatoes", "Potato Crop", "potatoes_stage3"],
  [84, "beetroots", "Beetroot Crop", "beetroots_stage3"],
])
  def(id, key, name, texture, {
    solid: false,
    opaque: false,
    plant: true,
    crop: true,
    randomTick: true,
    hidden: true,
    hardness: 0,
    drop: 0,
    sound: "grass",
  });
def(85, "sugar_cane", "Sugar Cane", "sugar_cane", {
  solid: false,
  opaque: false,
  plant: true,
  randomTick: true,
  hidden: true,
  hardness: 0,
  drop: "sugar_cane",
  sound: "grass",
});
def(
  86,
  "hay_block",
  "Hay Bale",
  { side: "hay_block_side", top: "hay_block_top", bottom: "hay_block_top" },
  { hardness: 0.5, tool: "hoe", sound: "grass" },
);
blocks[B.WHEAT].crop = true;
blocks[B.WHEAT].randomTick = true;
blocks[B.WHEAT].hidden = true;
blocks[B.OAK_SAPLING].randomTick = true;
for (const id of [87, 88, 89, 90]) blocks[id].randomTick = true;
blocks[B.GRASS].randomTick = true;
for (const [id, key, name, tex, shape, tool] of [
  [71, "oak_stairs", "Oak Stairs", "oak_planks", "stairs", "axe"],
  [
    72,
    "cobblestone_stairs",
    "Cobblestone Stairs",
    "cobblestone",
    "stairs",
    "pickaxe",
  ],
  [73, "oak_slab", "Oak Slab", "oak_planks", "slab", "axe"],
  [74, "stone_slab", "Stone Slab", "stone", "slab", "pickaxe"],
  [75, "oak_door", "Oak Door", "oak_door_bottom", "door", "axe"],
  [76, "oak_door_upper", "Oak Door", "oak_door_top", "door", "axe"],
  [77, "oak_trapdoor", "Oak Trapdoor", "oak_trapdoor", "trapdoor", "axe"],
  [78, "oak_fence", "Oak Fence", "oak_planks", "fence", "axe"],
  [79, "glass_pane", "Glass Pane", "glass", "pane", null],
])
  def(id, key, name, tex, {
    shape,
    tool,
    opaque: false,
    cutout: [75, 76, 77, 79].includes(id),
    hardness: tool === "axe" ? 2 : 1.5,
    sound: tool === "axe" ? "wood" : "stone",
    drop: id === 76 ? 75 : id,
    ...([75, 76, 77].includes(id) ? { interact: shape } : {}),
  });
// The 16 Java dye colors and their block families: wool (white is 41),
// concrete, terracotta, stained glass and concrete powder.
export const colors = [
  "white",
  "orange",
  "magenta",
  "light_blue",
  "yellow",
  "lime",
  "pink",
  "gray",
  "light_gray",
  "cyan",
  "purple",
  "blue",
  "brown",
  "green",
  "red",
  "black",
];
const titleCase = (key) =>
  key
    .split("_")
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
export const colored = {
  wool: {},
  concrete: {},
  terracotta: {},
  stained_glass: {},
  concrete_powder: {},
};
def(186, "terracotta", "Terracotta", "terracotta", {
  hardness: 1.25,
  tool: "pickaxe",
  requires: 0,
});
for (const [i, color] of colors.entries()) {
  const wool = color === "white" ? 41 : 150 + i;
  if (color !== "white")
    def(wool, `${color}_wool`, `${titleCase(color)} Wool`, `${color}_wool`, {
      hardness: 0.8,
      sound: "wool",
    });
  colored.wool[color] = wool;
  for (const [family, base, opts] of [
    ["concrete", 170, { hardness: 1.8, tool: "pickaxe", requires: 0 }],
    ["terracotta", 190, { hardness: 1.25, tool: "pickaxe", requires: 0 }],
    [
      "stained_glass",
      210,
      {
        opaque: false,
        cutout: true,
        translucent: true,
        hardness: 0.3,
        drop: 0,
        sound: "glass",
      },
    ],
    [
      "concrete_powder",
      230,
      { hardness: 0.5, tool: "shovel", gravity: true, sound: "sand" },
    ],
  ]) {
    const id = base + i,
      key = `${color}_${family}`;
    def(id, key, titleCase(key), key, opts);
    colored[family][color] = id;
  }
  blocks[colored.concrete_powder[color]].hardensTo = colored.concrete[color];
}
// Stone varieties found in underground blobs, and their polished forms.
for (const [id, key] of [
  [251, "granite"],
  [252, "diorite"],
  [253, "andesite"],
  [254, "polished_granite"],
  [255, "polished_diorite"],
  [256, "polished_andesite"],
])
  def(id, key, titleCase(key), key, {
    hardness: 1.5,
    tool: "pickaxe",
    requires: 0,
  });
Object.assign(B, {
  GRANITE: 251,
  DIORITE: 252,
  ANDESITE: 253,
});
def(250, "ladder", "Ladder", "ladder", {
  shape: "ladder",
  opaque: false,
  cutout: true,
  climbable: true,
  hardness: 0.4,
  tool: "axe",
  sound: "wood",
});
B.LADDER = 250;
// Wood families beyond oak: stairs, slab, fence, door (two halves) and
// trapdoor for every plank type, numbered from 120 in groups of six.
export const woodPlanks = {
  oak: 7,
  birch: 19,
  spruce: 22,
  acacia: 54,
  cherry: 66,
};
export const woodShapes = {
  oak: {
    stairs: 71,
    slab: 73,
    door: 75,
    door_upper: 76,
    trapdoor: 77,
    fence: 78,
  },
};
for (const [i, wood] of ["spruce", "birch", "acacia", "cherry"].entries()) {
  const base = 120 + i * 6,
    title = wood[0].toUpperCase() + wood.slice(1),
    planks = wood + "_planks",
    ids = {
      stairs: base,
      slab: base + 1,
      fence: base + 2,
      door: base + 3,
      door_upper: base + 4,
      trapdoor: base + 5,
    };
  woodShapes[wood] = ids;
  const wooden = (id, key, name, tex, shape, extra = {}) =>
    def(id, key, name, tex, {
      shape,
      tool: "axe",
      opaque: false,
      hardness: shape === "door" || shape === "trapdoor" ? 3 : 2,
      sound: "wood",
      ...extra,
    });
  wooden(ids.stairs, `${wood}_stairs`, `${title} Stairs`, planks, "stairs");
  wooden(ids.slab, `${wood}_slab`, `${title} Slab`, planks, "slab");
  wooden(ids.fence, `${wood}_fence`, `${title} Fence`, planks, "fence");
  wooden(
    ids.door,
    `${wood}_door`,
    `${title} Door`,
    `${wood}_door_bottom`,
    "door",
    {
      cutout: true,
      interact: "door",
      doorUpper: ids.door_upper,
    },
  );
  wooden(
    ids.door_upper,
    `${wood}_door_upper`,
    `${title} Door`,
    `${wood}_door_top`,
    "door",
    {
      cutout: true,
      interact: "door",
      hidden: true,
      drop: ids.door,
      doorLower: ids.door,
    },
  );
  wooden(
    ids.trapdoor,
    `${wood}_trapdoor`,
    `${title} Trapdoor`,
    `${wood}_trapdoor`,
    "trapdoor",
    { cutout: true, interact: "trapdoor" },
  );
}
blocks[75].doorUpper = 76;
blocks[76].doorLower = 75;
for (const [id, key] of [
  [80, "white_bed"],
  [81, "white_bed_head"],
])
  def(
    id,
    key,
    "White Bed",
    {
      top: id === 80 ? "bed_foot_top" : "bed_head_top",
      side: "bed_side",
      bottom: "oak_planks",
    },
    {
      shape: "bed",
      tool: "axe",
      opaque: false,
      hardness: 0.2,
      drop: "white_bed",
      interact: "bed",
      sound: "wood",
    },
  );
blocks[76].hidden = true;
blocks[80].hidden = true;
blocks[81].hidden = true;
blocks[40].shape = "chest";
blocks[40].opaque = false;
def(B.NETHER_PORTAL, "nether_portal", "Nether Portal", "nether_portal", {
  shape: "portal",
  solid: false,
  opaque: false,
  emission: 11,
  hardness: Infinity,
  drop: 0,
  hidden: true,
});
def(B.SOUL_SAND, "soul_sand", "Soul Sand", "soul_sand", {
  shape: "soul_sand",
  hardness: 0.5,
  tool: "shovel",
  sound: "sand",
});
def(B.SOUL_SOIL, "soul_soil", "Soul Soil", "soul_soil", {
  hardness: 0.5,
  tool: "shovel",
  sound: "sand",
});
def(
  B.BASALT,
  "basalt",
  "Basalt",
  { top: "basalt_top", side: "basalt_side", bottom: "basalt_top" },
  { hardness: 1.25, tool: "pickaxe", requires: 0 },
);
def(
  B.BLACKSTONE,
  "blackstone",
  "Blackstone",
  { top: "blackstone_top", side: "blackstone", bottom: "blackstone_top" },
  { hardness: 1.5, tool: "pickaxe", requires: 0 },
);
for (const [id, name] of [
  [B.CRIMSON_NYLIUM, "crimson"],
  [B.WARPED_NYLIUM, "warped"],
])
  def(
    id,
    name + "_nylium",
    name[0].toUpperCase() + name.slice(1) + " Nylium",
    {
      top: name + "_nylium",
      side: name + "_nylium_side",
      bottom: "netherrack",
    },
    { hardness: 0.4, tool: "pickaxe", requires: 0, drop: B.NETHERRACK },
  );
for (const [id, name] of [
  [B.CRIMSON_STEM, "crimson"],
  [B.WARPED_STEM, "warped"],
])
  def(
    id,
    name + "_stem",
    name[0].toUpperCase() + name.slice(1) + " Stem",
    {
      top: name + "_stem_top",
      side: name + "_stem",
      bottom: name + "_stem_top",
    },
    { hardness: 2, tool: "axe", sound: "wood", pillar: true },
  );
def(
  B.NETHER_WART_BLOCK,
  "nether_wart_block",
  "Nether Wart Block",
  "nether_wart_block",
  { hardness: 1, tool: "hoe", sound: "grass" },
);
def(
  B.WARPED_WART_BLOCK,
  "warped_wart_block",
  "Warped Wart Block",
  "warped_wart_block",
  { hardness: 1, tool: "hoe", sound: "grass" },
);
def(B.SHROOMLIGHT, "shroomlight", "Shroomlight", "shroomlight", {
  hardness: 1,
  tool: "hoe",
  emission: 15,
  sound: "wood",
});
def(
  B.NETHER_QUARTZ_ORE,
  "nether_quartz_ore",
  "Nether Quartz Ore",
  "nether_quartz_ore",
  { hardness: 3, tool: "pickaxe", requires: 0, drop: "quartz" },
);
def(
  B.NETHER_GOLD_ORE,
  "nether_gold_ore",
  "Nether Gold Ore",
  "nether_gold_ore",
  { hardness: 3, tool: "pickaxe", requires: 0, drop: "gold_nugget" },
);
def(B.NETHER_BRICKS, "nether_bricks", "Nether Bricks", "nether_bricks", {
  hardness: 2,
  tool: "pickaxe",
  requires: 0,
});
def(
  B.NETHER_BRICK_STAIRS,
  "nether_brick_stairs",
  "Nether Brick Stairs",
  "nether_bricks",
  { hardness: 2, tool: "pickaxe", requires: 0, shape: "stairs", opaque: false },
);
def(
  B.NETHER_BRICK_FENCE,
  "nether_brick_fence",
  "Nether Brick Fence",
  "nether_bricks",
  { hardness: 2, tool: "pickaxe", requires: 0, shape: "fence", opaque: false },
);
def(B.SPAWNER, "spawner", "Monster Spawner", "spawner", {
  hardness: 5,
  tool: "pickaxe",
  requires: 0,
  opaque: false,
  cutout: true,
  drop: 0,
  hidden: true,
});
def(B.NETHER_WART, "nether_wart_crop", "Nether Wart", "nether_wart_stage2", {
  hardness: 0,
  solid: false,
  opaque: false,
  plant: true,
  crop: true,
  randomTick: true,
  cutout: true,
  drop: "nether_wart",
  hidden: true,
  sound: "grass",
});
def(B.FIRE, "fire", "Fire", "fire_0", {
  hardness: 0,
  solid: false,
  opaque: false,
  plant: true,
  randomTick: true,
  cutout: true,
  drop: 0,
  hidden: true,
  emission: 15,
});
def(
  B.END_PORTAL_FRAME,
  "end_portal_frame",
  "End Portal Frame",
  {
    side: "end_portal_frame_side",
    top: "end_portal_frame_top",
    bottom: "end_stone",
  },
  {
    hardness: Infinity,
    opaque: false,
    shape: "end_frame",
    emission: 1,
    drop: 0,
  },
);
def(B.END_PORTAL, "end_portal", "End Portal", "end_stone", {
  hardness: Infinity,
  opaque: false,
  solid: false,
  shape: "end_portal",
  emission: 15,
  hidden: true,
  drop: 0,
});
def(
  B.MOSSY_STONE_BRICKS,
  "mossy_stone_bricks",
  "Mossy Stone Bricks",
  "mossy_stone_bricks",
  { tool: "pickaxe", requires: 0 },
);
def(
  B.CRACKED_STONE_BRICKS,
  "cracked_stone_bricks",
  "Cracked Stone Bricks",
  "cracked_stone_bricks",
  { tool: "pickaxe", requires: 0 },
);
def(
  B.STONE_BRICK_STAIRS,
  "stone_brick_stairs",
  "Stone Brick Stairs",
  "stone_bricks",
  { tool: "pickaxe", requires: 0, opaque: false, shape: "stairs" },
);
def(B.IRON_BARS, "iron_bars", "Iron Bars", "iron_bars", {
  tool: "pickaxe",
  requires: 0,
  opaque: false,
  shape: "pane",
  cutout: true,
  hardness: 5,
});
def(B.DRAGON_EGG, "dragon_egg", "Dragon Egg", "dragon_egg", {
  hardness: 3,
  opaque: false,
  shape: "dragon_egg",
  gravity: true,
});
def(B.COBWEB, "cobweb", "Cobweb", "cobweb", {
  hardness: 4,
  solid: false,
  opaque: false,
  plant: true,
  cutout: true,
  tool: "sword",
  requires: 0,
  drop: "string",
  sound: "wool",
});
export const items = {};
blocks[B.BOOKSHELF].drop = "book";
for (const [ids, sound] of [
  [[B.NETHERRACK, B.NETHER_QUARTZ_ORE, B.NETHER_GOLD_ORE], "netherrack"],
  [[B.SOUL_SAND], "soul_sand"],
  [[B.SOUL_SOIL], "soul_soil"],
  [[B.BASALT], "basalt"],
  [[B.CRIMSON_NYLIUM, B.WARPED_NYLIUM], "nylium"],
  [[B.CRIMSON_STEM, B.WARPED_STEM], "nether_wood"],
  [[B.SHROOMLIGHT], "shroomlight"],
])
  for (const id of ids) blocks[id].sound = sound;
for (const b of blocks)
  if (b && b.id && !b.hidden)
    items[b.id] = {
      ...b,
      tool: undefined,
      block: b.id,
      icon: `block/${typeof b.texture === "string" ? b.texture : b.texture.top || b.texture.side}.png`,
    };
function item(key, name, opts = {}) {
  items[key] = {
    id: key,
    key,
    name,
    stack: 64,
    icon: "item/" + key + ".png",
    ...opts,
  };
}
// Retain old saves containing the previously exposed crop block.
items[B.WHEAT] = {
  ...blocks[B.WHEAT],
  key: "wheat_crop",
  block: B.WHEAT,
  tool: undefined,
  icon: "block/wheat_stage7.png",
  hidden: true,
};
for (const [key, name] of [
  ["stick", "Stick"],
  ["coal", "Coal"],
  ["charcoal", "Charcoal"],
  ["raw_iron", "Raw Iron"],
  ["raw_copper", "Raw Copper"],
  ["raw_gold", "Raw Gold"],
  ["iron_ingot", "Iron Ingot"],
  ["gold_ingot", "Gold Ingot"],
  ["copper_ingot", "Copper Ingot"],
  ["diamond", "Diamond"],
  ["emerald", "Emerald"],
  ["redstone", "Redstone Dust"],
  ["lapis_lazuli", "Lapis Lazuli"],
  ["flint", "Flint"],
  ["clay_ball", "Clay Ball"],
  ["brick", "Brick"],
  ["snowball", "Snowball"],
  ["wheat", "Wheat"],
  ["wheat_seeds", "Wheat Seeds"],
  ["string", "String"],
  ["leather", "Leather"],
  ["feather", "Feather"],
  ["rotten_flesh", "Rotten Flesh"],
  ["gunpowder", "Gunpowder"],
  ["bone", "Bone"],
  ["bone_meal", "Bone Meal"],
  ["beetroot_seeds", "Beetroot Seeds"],
  ["bowl", "Bowl"],
  ["sugar", "Sugar"],
  ["paper", "Paper"],
  ["book", "Book"],
  ["egg", "Egg"],
  ["quartz", "Nether Quartz"],
  ["gold_nugget", "Gold Nugget"],
  ["nether_brick", "Nether Brick"],
  ["blaze_rod", "Blaze Rod"],
  ["blaze_powder", "Blaze Powder"],
  ["ender_pearl", "Ender Pearl"],
  ["ender_eye", "Eye of Ender"],
  ["nether_wart", "Nether Wart"],
])
  item(key, name);
items.ender_pearl.stack = 16;
for (const [material, tier, speed, durability] of [
  ["wooden", 0, 2, 59],
  ["stone", 1, 4, 131],
  ["iron", 2, 6, 250],
  ["diamond", 3, 8, 1561],
  ["golden", 0, 12, 32],
  ["netherite", 4, 9, 2031],
])
  for (const type of ["pickaxe", "axe", "shovel", "hoe", "sword"]) {
    const key = material + "_" + type;
    item(
      key,
      material[0].toUpperCase() +
        material.slice(1) +
        " " +
        type[0].toUpperCase() +
        type.slice(1),
      {
        stack: 1,
        tool: type,
        tier,
        speed,
        durability,
        damage:
          type === "sword"
            ? 4 + tier
            : type === "axe"
              ? tier === 0
                ? 7
                : tier === 4
                  ? 10
                  : 9
              : 1 + tier,
      },
    );
  }
for (const [key, name, food, saturation] of [
  ["apple", "Apple", 4, 2.4],
  ["bread", "Bread", 5, 6],
  ["porkchop", "Raw Porkchop", 3, 1.8],
  ["cooked_porkchop", "Cooked Porkchop", 8, 12.8],
  ["beef", "Raw Beef", 3, 1.8],
  ["cooked_beef", "Steak", 8, 12.8],
  ["chicken", "Raw Chicken", 2, 1.2],
  ["cooked_chicken", "Cooked Chicken", 6, 7.2],
  ["mutton", "Raw Mutton", 2, 1.2],
  ["cooked_mutton", "Cooked Mutton", 6, 9.6],
  ["melon_slice", "Melon Slice", 2, 1.2],
  ["carrot", "Carrot", 3, 3.6],
  ["potato", "Potato", 1, 0.6],
  ["baked_potato", "Baked Potato", 5, 6],
  ["poisonous_potato", "Poisonous Potato", 2, 1.2],
  ["beetroot", "Beetroot", 1, 1.2],
  ["beetroot_soup", "Beetroot Soup", 6, 7.2],
  ["mushroom_stew", "Mushroom Stew", 6, 7.2],
  ["pumpkin_pie", "Pumpkin Pie", 8, 4.8],
  ["golden_apple", "Golden Apple", 4, 9.6],
  ["golden_carrot", "Golden Carrot", 6, 14.4],
  ["spider_eye", "Spider Eye", 2, 3.2],
])
  item(key, name, { food, saturation });
item("bucket", "Bucket", { stack: 16 });
for (const color of colors) item(`${color}_dye`, `${titleCase(color)} Dye`);
item("water_bucket", "Water Bucket", { stack: 1 });
item("lava_bucket", "Lava Bucket", { stack: 1 });
item("flint_and_steel", "Flint and Steel", { stack: 1, durability: 64 });
item("fire_charge", "Fire Charge");
item("shears", "Shears", { stack: 1, durability: 238, tool: "shears" });
item("bow", "Bow", { stack: 1, durability: 384 });
item("arrow", "Arrow");
item("end_crystal", "End Crystal");
item("ghast_tear", "Ghast Tear");
item("sugar_cane", "Sugar Cane", {
  block: B.SUGAR_CANE,
  icon: "block/sugar_cane.png",
});
items.egg.stack = 16;
items.beetroot_soup.stack = 1;
items.mushroom_stew.stack = 1;
item("white_bed", "White Bed", { stack: 1, block: B.BED });
for (const [material, points, durability, toughness] of [
  ["leather", [1, 3, 2, 1], 55, 0],
  ["iron", [2, 6, 5, 2], 165, 0],
  ["golden", [2, 5, 3, 1], 77, 0],
  ["diamond", [3, 8, 6, 3], 363, 2],
  ["netherite", [3, 8, 6, 3], 407, 3],
])
  for (const [i, piece] of [
    "helmet",
    "chestplate",
    "leggings",
    "boots",
  ].entries())
    item(
      material + "_" + piece,
      material[0].toUpperCase() +
        material.slice(1) +
        " " +
        piece[0].toUpperCase() +
        piece.slice(1),
      {
        stack: 1,
        equipment: piece,
        armor: points[i],
        toughness,
        durability: Math.round(durability * [1, 1.45, 1.36, 1.18][i]),
      },
    );
export function textureNames() {
  const s = new Set([
    "torch_side",
    "torch_top",
    "water_flow",
    "lava_flow",
    "furnace_front_on",
    "grass_block_side_overlay",
    "grass_block_snow",
  ]);
  for (const b of blocks)
    if (b?.texture) {
      if (typeof b.texture === "string") s.add(b.texture);
      else Object.values(b.texture).forEach((t) => s.add(t));
    }
  for (let i = 0; i < 10; i++) s.add("destroy_stage_" + i);
  s.add("farmland_moist");
  for (let i = 0; i < 8; i++) s.add("wheat_stage" + i);
  for (const prefix of ["carrots_stage", "potatoes_stage", "beetroots_stage"])
    for (let i = 0; i < 4; i++) s.add(prefix + i);
  return [...s];
}
export function faceTexture(id, face, axis = "y") {
  const t = blocks[id]?.texture;
  if (typeof t === "string") return t;
  if (blocks[id]?.log || blocks[id]?.pillar) {
    const along =
      axis === "x"
        ? face < 2
        : axis === "z"
          ? face > 3
          : face === 2 || face === 3;
    return along ? t.top : t.side;
  }
  return face === 2
    ? t.top
    : face === 3
      ? t.bottom
      : face === 5
        ? t.front || t.side
        : t.side;
}
export function miningTime(id, itemId, underwater = false, onGround = true) {
  const b = blocks[id];
  if (!b || b.hardness === Infinity) return Infinity;
  const it = items[itemId],
    correct = !!it?.tool && it.tool === b.tool,
    harvest = b.requires === undefined || (correct && it.tier >= b.requires);
  let speed = id === B.COBWEB && correct ? 15 : correct ? it.speed || 1 : 1;
  if (it?.tool === "shears")
    speed = b.leaf || id === B.COBWEB ? 15 : id === B.WHITE_WOOL ? 5 : 1;
  if (underwater) speed /= 5;
  if (!onGround) speed /= 5;
  // Java breaks blocks in whole ticks: ceil(hardness x 30 (or 100) / speed).
  const seconds = (b.hardness * (harvest ? 1.5 : 5)) / speed;
  return Math.max(0.05, Math.ceil(seconds * 20 - 1e-6) / 20);
}
export function blockDrop(id, held, random = Math.random) {
  const b = blocks[id],
    it = items[held];
  // Shears collect leaves, cobwebs and plants as themselves.
  if (
    it?.tool === "shears" &&
    (b.leaf || [B.COBWEB, B.TALL_GRASS, B.DEAD_BUSH].includes(id))
  )
    return id;
  if (
    b.requires !== undefined &&
    !(it?.tool === b.tool && it.tier >= b.requires)
  )
    return null;
  if (id === B.GRAVEL && random() < 0.1) return "flint";
  return b.drop || null;
}
export const isSolid = (id) => blocks[id]?.solid || false;
