import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Inventory,
  distributionPlan,
  takeCraftingResult,
} from "../src/inventory.js";
import { B } from "../src/blocks.js";
import { UI } from "../src/ui.js";
const references = (arr, indices, opts = {}) =>
  indices.map((i) => ({ arr, i, opts }));
const outputController = (inv, ref, size = 2) => {
  const drops = [],
    ui = Object.create(UI.prototype);
  Object.assign(ui, {
    game: {
      player: { inventory: inv, stats: { crafted: 0 } },
      drop: (stack) => {
        assert.ok(stack && stack.count > 0);
        drops.push(structuredClone(stack));
      },
    },
    craftSize: size,
    hoveredSlot: () => ref,
    cancelInventoryDrag() {},
    inventory() {},
    refreshHUD() {},
  });
  const key = (code, ctrlKey = false) => {
    let prevented = false;
    assert.equal(
      ui.inventoryKey({
        code,
        ctrlKey,
        preventDefault() {
          prevented = true;
        },
      }),
      true,
    );
    assert.equal(prevented, true);
  };
  return { ui, key, drops };
};

test("crafting result shortcuts consume one recipe into empty hotbar/offhand slots without disturbing carried items", () => {
  const inv = new Inventory(),
    result = [{ id: B.OAK_PLANKS, count: 4 }],
    ref = { arr: result, i: 0, opts: { output: true } };
  inv.grid[0] = { id: B.OAK_LOG, count: 3 };
  inv.cursor = { id: B.DIRT, count: 64 };
  const { ui, key } = outputController(inv, ref);
  key("Digit9");
  key("KeyF");
  assert.deepEqual(inv.slots[8], { id: B.OAK_PLANKS, count: 4 });
  assert.deepEqual(inv.offhand, { id: B.OAK_PLANKS, count: 4 });
  assert.deepEqual(inv.grid[0], { id: B.OAK_LOG, count: 1 });
  assert.deepEqual(inv.cursor, { id: B.DIRT, count: 64 });
  assert.equal(inv.selected, 0);
  assert.equal(ui.game.player.stats.crafted, 2);
  assert.deepEqual(
    result[0],
    { id: B.OAK_PLANKS, count: 4 },
    "a preview must never store transferred items",
  );
});

test("occupied result destinations including matching partial stacks cannot swap back or consume ingredients", () => {
  for (const crafting of [true, false]) {
    const inv = new Inventory(),
      result = [{ id: B.OAK_PLANKS, count: 4 }],
      ref = {
        arr: result,
        i: 0,
        opts: crafting ? { output: true } : { furnaceOutput: true },
      };
    inv.grid[0] = { id: B.OAK_LOG, count: 2 };
    inv.slots[0] = { id: B.OAK_PLANKS, count: 1 };
    inv.offhand = { id: "iron_pickaxe", count: 1, durability: 37 };
    const before = structuredClone(inv.serialize()),
      { key, drops } = outputController(inv, ref);
    key("Digit1");
    key("KeyF");
    assert.deepEqual(inv.serialize(), before);
    assert.deepEqual(result[0], { id: B.OAK_PLANKS, count: 4 });
    assert.deepEqual(drops, []);
  }
});

test("Q crafts a complete output batch and Ctrl+Q exhausts only the matching recipe even with a full inventory", () => {
  const inv = new Inventory(),
    ref = { arr: [{ id: "stick", count: 4 }], i: 0, opts: { output: true } };
  inv.slots = Array.from({ length: 36 }, () => ({ id: B.STONE, count: 64 }));
  inv.grid[0] = { id: B.OAK_PLANKS, count: 5 };
  inv.grid[2] = { id: B.BIRCH_PLANKS, count: 3 };
  inv.grid[8] = { id: "diamond", count: 2 };
  inv.cursor = { id: B.DIRT, count: 7 };
  const { key, drops } = outputController(inv, ref);
  key("KeyQ");
  assert.deepEqual(drops, [{ id: "stick", count: 4 }]);
  assert.equal(inv.grid[0].count, 4);
  assert.equal(inv.grid[2].count, 2);
  key("KeyQ", true);
  assert.equal(
    drops.reduce((n, s) => n + s.count, 0),
    12,
  );
  assert.equal(inv.grid[0].count, 2);
  assert.equal(inv.grid[2], null);
  assert.deepEqual(inv.grid[8], { id: "diamond", count: 2 });
  assert.deepEqual(inv.cursor, { id: B.DIRT, count: 7 });
  assert.ok(inv.slots.every((s) => s.id === B.STONE && s.count === 64));
  key("KeyQ", true);
  assert.equal(
    drops.length,
    3,
    "a stale output preview cannot duplicate a consumed recipe",
  );
});

test("freshly crafted tools transfer with full durability and cannot duplicate after recipe exhaustion", () => {
  const inv = new Inventory(),
    ref = {
      arr: [{ id: "iron_pickaxe", count: 1 }],
      i: 0,
      opts: { output: true },
    };
  for (const i of [0, 1, 2]) inv.grid[i] = { id: "iron_ingot", count: 2 };
  for (const i of [4, 7]) inv.grid[i] = { id: "stick", count: 2 };
  const { key } = outputController(inv, ref, 3);
  key("Digit3");
  key("KeyF");
  key("Digit4");
  for (const stack of [inv.slots[2], inv.offhand])
    assert.deepEqual(stack, { id: "iron_pickaxe", count: 1, durability: 250 });
  assert.equal(inv.slots[3], null);
  assert.ok(inv.grid.every((s) => s === null));
  const restored = new Inventory();
  restored.restore(structuredClone(inv.serialize()));
  assert.deepEqual(restored.slots[2], inv.slots[2]);
  assert.deepEqual(restored.offhand, inv.offhand);
  assert.equal(takeCraftingResult(restored, 3), null);
});

test("furnace keyboard transfers and drops conserve stored results and preserve the cursor", () => {
  const inv = new Inventory(),
    result = [null, null, { id: "iron_ingot", count: 7 }],
    ref = { arr: result, i: 2, opts: { furnaceOutput: true } };
  inv.cursor = { id: "coal", count: 3 };
  const { key, drops } = outputController(inv, ref);
  key("KeyQ");
  assert.equal(result[2].count, 6);
  key("Digit2");
  assert.deepEqual(inv.slots[1], { id: "iron_ingot", count: 6 });
  assert.equal(result[2], null);
  key("KeyQ", true);
  assert.equal(drops.length, 1);
  result[2] = { id: "iron_ingot", count: 9 };
  key("KeyF");
  assert.equal(inv.offhand.count, 9);
  result[2] = { id: "iron_ingot", count: 5 };
  key("KeyQ", true);
  assert.equal(result[2], null);
  assert.deepEqual(drops, [
    { id: "iron_ingot", count: 1 },
    { id: "iron_ingot", count: 5 },
  ]);
  assert.deepEqual(inv.cursor, { id: "coal", count: 3 });
});

test("left-drag divides equally, preserves its remainder and previews without altering saved storage", () => {
  const inv = new Inventory();
  inv.cursor = { id: B.OAK_PLANKS, count: 64 };
  const refs = references(inv.grid, [0, 1, 2]),
    saved = structuredClone(inv.serialize()),
    plan = distributionPlan(inv.cursor, refs);
  assert.deepEqual(
    plan.slots.map((slot) => slot.stack.count),
    [21, 21, 21],
  );
  assert.equal(plan.remaining, 1);
  assert.deepEqual(
    inv.serialize(),
    saved,
    "previews must not become autosaved ghost items",
  );
  assert.equal(inv.distribute(refs), true);
  assert.deepEqual(
    inv.grid.slice(0, 3).map((s) => s.count),
    [21, 21, 21],
  );
  assert.equal(inv.cursor.count, 1);
  const restored = new Inventory();
  restored.restore(structuredClone(inv.serialize()));
  restored.close();
  assert.equal(
    restored.slots.filter(Boolean).reduce((n, s) => n + s.count, 0),
    64,
  );
});

test("dragging adds to matching partial stacks, caps each slot and leaves unused capacity on the cursor", () => {
  const inv = new Inventory();
  inv.cursor = { id: B.DIRT, count: 64 };
  inv.slots[0] = { id: B.DIRT, count: 63 };
  inv.slots[2] = { id: B.STONE, count: 12 };
  inv.slots[3] = { id: B.DIRT, count: 64 };
  inv.distribute(references(inv.slots, [0, 1, 2, 3, 1]));
  assert.equal(inv.slots[0].count, 64);
  assert.equal(inv.slots[1].count, 32);
  assert.equal(inv.slots[2].count, 12);
  assert.equal(inv.slots[3].count, 64);
  assert.equal(inv.cursor.count, 31);
});

test("right-drag places once per slot, skips restricted/results slots and never multiplies a visited slot", () => {
  const inv = new Inventory();
  inv.cursor = { id: B.OAK_PLANKS, count: 5 };
  inv.slots[0] = { id: B.OAK_PLANKS, count: 10 };
  const output = [null],
    fuel = [null],
    refs = [
      ...references(inv.slots, [0, 1, 1, 2]),
      ...references(output, [0], { furnaceOutput: true }),
      ...references(fuel, [0], { accept: (id) => id === "coal" }),
    ];
  inv.distribute(refs, 2);
  assert.deepEqual(
    inv.slots.slice(0, 3).map((s) => s.count),
    [11, 1, 1],
  );
  assert.equal(inv.cursor.count, 2);
  assert.equal(output[0], null);
  assert.equal(fuel[0], null);
  inv.cursor.count = 1;
  inv.distribute(references(inv.slots, [3, 4, 5]), 2);
  assert.equal(inv.slots[3].count, 1);
  assert.equal(inv.slots[4], null);
  assert.equal(inv.cursor, null);
});

test("Creative middle-drag fills slots but Survival cannot clone them; gear retains durability and slot limits", () => {
  const inv = new Inventory();
  inv.cursor = { id: B.DIRT, count: 64 };
  const refs = references(inv.slots, [0, 1]);
  assert.equal(inv.distribute(refs, 1), false);
  assert.equal(inv.slots[0], null);
  assert.equal(inv.distribute(refs, 1, true), true);
  assert.deepEqual(
    inv.slots.slice(0, 2).map((s) => s.count),
    [64, 64],
  );
  assert.equal(inv.cursor.count, 64);
  inv.cursor = { id: "iron_helmet", count: 1, durability: 18 };
  inv.distribute(
    references(inv.armor, [0], {
      limit: 1,
      accept: (id) => id === "iron_helmet",
    }),
  );
  assert.deepEqual(inv.armor[0], {
    id: "iron_helmet",
    count: 1,
    durability: 18,
  });
  assert.equal(inv.cursor, null);
});

test("Creative catalog selects one item, increments/decrements matching stacks, caps shift selections and clears different carried items", () => {
  const inv = new Inventory(),
    entry = { id: B.OAK_PLANKS, count: 1 };
  inv.catalogClick(entry);
  assert.deepEqual(inv.cursor, { id: B.OAK_PLANKS, count: 1 });
  inv.catalogClick(entry);
  assert.equal(inv.cursor.count, 2);
  inv.catalogClick(entry, 2);
  assert.equal(inv.cursor.count, 1);
  inv.catalogClick(entry, 2);
  assert.equal(inv.cursor, null);
  inv.catalogClick(entry, 0, true);
  assert.equal(inv.cursor.count, 64);
  inv.catalogClick(entry);
  assert.equal(inv.cursor.count, 64);
  inv.catalogClick({ id: B.DIRT, count: 1 });
  assert.equal(inv.cursor, null);
  inv.catalogClick({ id: "iron_pickaxe", count: 1 }, 0, true);
  assert.equal(inv.cursor.count, 1);
  assert.equal(inv.cursor.durability, 250);
  inv.catalogClick({ id: "iron_pickaxe", count: 1 });
  assert.equal(inv.cursor.count, 1);
  assert.deepEqual(entry, { id: B.OAK_PLANKS, count: 1 });
});

test("Creative catalog keyboard shortcuts clone full stacks and tool durability without changing the catalog or cursor", () => {
  const inv = new Inventory(),
    catalog = [{ id: B.OAK_PLANKS, count: 1 }],
    drops = [];
  inv.cursor = { id: B.DIRT, count: 3 };
  const ref = { arr: catalog, i: 0, opts: { creative: true } },
    ui = {
      hoveredSlot: () => ref,
      game: { player: { inventory: inv }, drop: (s) => drops.push(s) },
      cancelInventoryDrag() {},
      inventory() {},
      refreshHUD() {},
    },
    event = (code) => ({ code, preventDefault() {} });
  UI.prototype.inventoryKey.call(ui, event("KeyF"));
  assert.deepEqual(inv.offhand, { id: B.OAK_PLANKS, count: 64 });
  UI.prototype.inventoryKey.call(ui, { ...event("KeyQ"), ctrlKey: true });
  assert.deepEqual(drops.pop(), { id: B.OAK_PLANKS, count: 64 });
  UI.prototype.inventoryKey.call(ui, event("KeyQ"));
  assert.deepEqual(drops.pop(), { id: B.OAK_PLANKS, count: 1 });
  assert.deepEqual(catalog[0], { id: B.OAK_PLANKS, count: 1 });
  catalog[0] = { id: "iron_pickaxe", count: 1 };
  UI.prototype.inventoryKey.call(ui, event("KeyF"));
  UI.prototype.inventoryKey.call(ui, event("Digit5"));
  UI.prototype.inventoryKey.call(ui, event("KeyQ"));
  for (const stack of [inv.offhand, inv.slots[4], drops.pop()])
    assert.deepEqual(stack, { id: "iron_pickaxe", count: 1, durability: 250 });
  assert.deepEqual(inv.cursor, { id: B.DIRT, count: 3 });
  assert.deepEqual(catalog[0], { id: "iron_pickaxe", count: 1 });
});

test("double-click collection gathers partial stacks before full stacks and excludes recipe previews", () => {
  const inv = new Inventory();
  inv.cursor = { id: B.OAK_PLANKS, count: 2 };
  inv.slots[0] = { id: B.OAK_PLANKS, count: 64 };
  inv.slots[1] = { id: B.OAK_PLANKS, count: 8 };
  inv.grid[0] = { id: B.OAK_PLANKS, count: 3 };
  const result = [{ id: B.OAK_PLANKS, count: 4 }],
    refs = [
      ...references(inv.slots, [0, 1, 1]),
      ...references(inv.grid, [0]),
      ...references(result, [0], { output: true }),
    ];
  assert.equal(inv.collect(refs), true);
  assert.equal(inv.cursor.count, 64);
  assert.equal(inv.slots[1], null);
  assert.equal(inv.grid[0], null);
  assert.equal(inv.slots[0].count, 13);
  assert.equal(result[0].count, 4);
});

test("furnace results split with an empty right-click and combine only into matching available cursor space", () => {
  const inv = new Inventory(),
    result = [{ id: "iron_ingot", count: 7 }];
  assert.equal(inv.take(result, 0, true), true);
  assert.equal(inv.cursor.count, 4);
  assert.equal(result[0].count, 3);
  inv.cursor = { id: "iron_ingot", count: 63 };
  assert.equal(inv.take(result, 0), true);
  assert.equal(inv.cursor.count, 64);
  assert.equal(result[0].count, 2);
  assert.equal(inv.take(result, 0), false);
  inv.cursor = { id: "coal", count: 1 };
  assert.equal(inv.take(result, 0), false);
  assert.deepEqual(result[0], { id: "iron_ingot", count: 2 });
});

test("Shift double-click transfers only the original inventory section and leaves the carried item untouched", () => {
  const inv = new Inventory();
  inv.slots[0] = { id: B.DIRT, count: 5 };
  inv.slots[1] = { id: B.DIRT, count: 6 };
  inv.slots[9] = { id: B.DIRT, count: 10 };
  inv.cursor = { id: B.STONE, count: 1 };
  const ui = {
    game: { player: { inventory: inv } },
    inventoryType: "inventory",
    quickMove: UI.prototype.quickMove,
  };
  UI.prototype.quickMoveMatching.call(
    ui,
    { arr: inv.slots, i: 0, opts: {} },
    { id: B.DIRT, count: 5 },
  );
  assert.equal(inv.slots[0], null);
  assert.equal(inv.slots[1], null);
  assert.equal(inv.slots[9].count, 21);
  assert.deepEqual(inv.cursor, { id: B.STONE, count: 1 });
});

test("closing a screen or changing the cursor during a held drag cannot commit stale items", () => {
  const inv = new Inventory();
  inv.cursor = { id: B.DIRT, count: 8 };
  const origin = { arr: inv.slots, i: 0, opts: {}, key: "inventory:0" },
    ui = {
      state: "playing",
      game: { player: { inventory: inv } },
      inventoryDrag: {
        origin,
        cursor: { ...inv.cursor },
        references: [origin],
        button: 0,
        moved: true,
      },
      inventory() {},
      refreshHUD() {},
    };
  UI.prototype.finishInventoryDrag.call(ui, { button: 0 });
  assert.equal(inv.slots[0], null);
  assert.equal(inv.cursor.count, 8);
  ui.state = "inventory";
  ui.inventoryDrag = {
    origin,
    cursor: { ...inv.cursor },
    references: [origin],
    button: 0,
    moved: true,
  };
  inv.cursor = { id: B.STONE, count: 3 };
  UI.prototype.finishInventoryDrag.call(ui, { button: 0 });
  assert.equal(inv.slots[0], null);
  assert.deepEqual(inv.cursor, { id: B.STONE, count: 3 });
});

test("double-click gathers a full stack both with an empty cursor and after the first click places carried items", () => {
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({ style: {}, dataset: {}, setAttribute() {} }),
  };
  try {
    for (const carried of [0, 10]) {
      const inv = new Inventory(),
        nodes = [],
        ui = Object.create(UI.prototype);
      for (const [i, count] of [
        [9, 12],
        [10, 20],
        [11, 32],
      ])
        inv.slots[i] = { id: B.OAK_PLANKS, count };
      inv.slots[12] = { id: B.STONE, count: 5 };
      inv.cursor = carried ? { id: B.OAK_PLANKS, count: carried } : null;
      Object.assign(ui, {
        game: { player: { inventory: inv, creative: false } },
        root: { querySelectorAll: () => nodes },
        state: "inventory",
        inventoryType: "inventory",
        icon() {},
        inventory() {},
        refreshHUD() {},
        previewInventoryDrag() {},
      });
      for (const i of [9, 10, 11, 12])
        ui.slot(inv.slots, i, 0, 0, { append: (node) => nodes.push(node) });
      const event = { button: 0, preventDefault() {}, stopPropagation() {} };
      nodes[0].onmousedown(event);
      ui.finishInventoryDrag(event);
      nodes[0].onmousedown(event);
      ui.finishInventoryDrag(event);
      assert.deepEqual(inv.cursor, { id: B.OAK_PLANKS, count: 64 });
      assert.equal(inv.slots[9], null);
      assert.equal(inv.slots[10], null);
      assert.equal(inv.slots[11]?.count || 0, carried);
      assert.deepEqual(inv.slots[12], { id: B.STONE, count: 5 });
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
