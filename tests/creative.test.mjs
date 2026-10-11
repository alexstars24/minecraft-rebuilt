import { test } from "node:test";
import assert from "node:assert/strict";
import { B, items } from "../src/blocks.js";
import { Inventory } from "../src/inventory.js";
import {
  creativeGroups,
  creativeIds,
  SavedHotbars,
  destroyCreativeItems,
} from "../src/creative.js";
import { UI } from "../src/ui.js";

const memoryStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
  };
};

test("Creative search finds every supported item exactly once while excluding fluid and crop internals", () => {
  const ids = creativeIds();
  assert.equal(ids.length, new Set(ids).size);
  assert.deepEqual(
    new Set(ids),
    new Set(
      Object.values(items)
        .filter((it) => !it.hidden && ![B.WATER, B.LAVA].includes(it.id))
        .map((it) => it.id),
    ),
  );
  assert.deepEqual(creativeIds("search", "minecraft:oak_planks"), [
    B.OAK_PLANKS,
  ]);
  assert.deepEqual(creativeIds("search", "iron pickaxe"), ["iron_pickaxe"]);
  assert.ok(creativeIds("natural").includes(B.OAK_LEAVES));
  assert.ok(!creativeIds("building").includes(B.OAK_LEAVES));
  assert.deepEqual(
    creativeGroups.filter((g) => g.row === "top").map((g) => g.id),
    [
      "building",
      "colored",
      "natural",
      "functional",
      "redstone",
      "saved",
      "search",
    ],
  );
});

test("saved hotbars persist across worlds, preserve damaged tools and counts, and never share mutable stacks", () => {
  const storage = memoryStorage(),
    saved = new SavedHotbars(storage),
    inv = new Inventory();
  inv.slots[0] = { id: "iron_pickaxe", count: 1, durability: 137 };
  inv.slots[8] = { id: B.OAK_PLANKS, count: 22 };
  inv.slots[9] = { id: B.DIRT, count: 9 };
  assert.equal(saved.save(8, inv), true);
  inv.slots[0].durability = 50;
  inv.slots[8].count = 1;
  const nextWorld = new Inventory(),
    reloaded = new SavedHotbars(storage);
  nextWorld.offhand = { id: B.STONE, count: 12 };
  nextWorld.slots[9] = { id: B.DIRT, count: 9 };
  reloaded.load(8, nextWorld);
  assert.equal(nextWorld.slots[0].durability, 137);
  assert.equal(nextWorld.slots[8].count, 22);
  assert.equal(nextWorld.slots[9].count, 9);
  assert.equal(nextWorld.offhand.count, 12);
  nextWorld.slots[0].durability = 42;
  assert.equal(reloaded.rows[8][0].durability, 137);
  assert.equal(reloaded.save(9, nextWorld), false);
  assert.equal(reloaded.load(1.5, nextWorld), false);
});

test("a failed hotbar save retains its previous row, and malformed storage cannot fabricate unknown items", () => {
  const inv = new Inventory(),
    storage = memoryStorage(),
    saved = new SavedHotbars(storage);
  inv.slots[0] = { id: B.DIRT, count: 5 };
  saved.save(0, inv);
  saved.storage = {
    setItem() {
      throw new Error("Quota full");
    },
  };
  inv.slots[0].count = 22;
  assert.equal(saved.save(0, inv), false);
  assert.equal(saved.rows[0][0].count, 5);
  const malformed = new SavedHotbars({
    getItem: () =>
      JSON.stringify([
        [
          { id: "missing", count: 64 },
          { id: B.STONE, count: 900 },
          { id: B.DIRT, count: -1 },
        ],
      ]),
  });
  assert.deepEqual(malformed.rows[0].slice(0, 3), [
    null,
    { id: B.STONE, count: 64 },
    null,
  ]);
});

test("Creative destroy clears carried items alone or all equipment and storage, without touching saved hotbars", () => {
  const inv = new Inventory(),
    saved = new SavedHotbars(memoryStorage());
  inv.slots[0] = { id: B.OAK_PLANKS, count: 22 };
  inv.offhand = { id: B.STONE, count: 8 };
  inv.armor[0] = { id: "iron_helmet", count: 1, durability: 130 };
  inv.cursor = { id: B.DIRT, count: 7 };
  saved.save(0, inv);
  destroyCreativeItems(inv);
  assert.equal(inv.cursor, null);
  assert.equal(inv.slots[0].count, 22);
  destroyCreativeItems(inv, true);
  assert.ok(inv.slots.every((s) => s === null));
  assert.ok(inv.armor.every((s) => s === null));
  assert.equal(inv.offhand, null);
  assert.equal(saved.rows[0][0].count, 22);
});

test("hotbar save and load chords require closed Creative inventory and retain the selected hotbar slot", () => {
  const inv = new Inventory(),
    fake = {
      state: "playing",
      game: { player: { creative: true, inventory: inv } },
      savedHotbars: new SavedHotbars(memoryStorage()),
      toast() {},
      refreshHUD() {},
    };
  inv.selected = 4;
  inv.slots[0] = { id: B.OAK_PLANKS, count: 22 };
  const e = { code: "Digit1", preventDefault() {} };
  assert.equal(
    UI.prototype.creativeHotbarKey.call(fake, e, new Set(["KeyC"])),
    true,
  );
  inv.slots[0] = null;
  assert.equal(
    UI.prototype.creativeHotbarKey.call(fake, e, new Set(["KeyX"])),
    true,
  );
  assert.equal(inv.slots[0].count, 22);
  assert.equal(inv.selected, 4);
  fake.state = "inventory";
  assert.equal(
    UI.prototype.creativeHotbarKey.call(fake, e, new Set(["KeyC"])),
    false,
  );
  fake.state = "playing";
  fake.game.player.creative = false;
  assert.equal(
    UI.prototype.creativeHotbarKey.call(fake, e, new Set(["KeyX"])),
    false,
  );
});

test("empty catalog cells and saved-hotbar instruction papers never accept number-key or offhand swaps", () => {
  const inv = new Inventory(),
    ref = { arr: [null], i: 0, opts: { creative: true } },
    fake = {
      game: { player: { inventory: inv } },
      hoveredSlot: () => ref,
    };
  inv.slots[0] = { id: B.DIRT, count: 8 };
  inv.offhand = { id: B.STONE, count: 9 };
  const before = structuredClone(inv.serialize());
  for (const code of ["Digit1", "KeyF", "KeyQ"])
    UI.prototype.inventoryKey.call(fake, { code });
  ref.arr[0] = { id: "paper", count: 1 };
  ref.opts.placeholder = true;
  for (const code of ["Digit1", "KeyF", "KeyQ"])
    UI.prototype.inventoryKey.call(fake, { code });
  assert.deepEqual(inv.serialize(), before);
  assert.equal(ref.arr[0].id, "paper");
});
