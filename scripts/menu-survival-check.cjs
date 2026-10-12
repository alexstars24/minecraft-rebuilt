require("./browser-policy.cjs")();
const enterWorld = require("./enter-world.cjs");
const {
  chromium,
} = require("/Users/alexchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-webgl", "--use-gl=angle", "--use-angle=metal"],
  });
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } }),
    errors = [],
    checks = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  const locked = () =>
    p.waitForFunction(() => game.locked && game.ui.state === "playing");
  const cmd = async (text) => {
    await p.waitForTimeout(500);
    await p.keyboard.press("Slash");
    await p.locator(".chat-input").fill(text);
    await p.keyboard.press("Enter");
    await locked();
  };
  const kill = async () => {
    await p.waitForTimeout(500);
    await p.keyboard.press("Slash");
    await p.locator(".chat-input").fill("/kill");
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => game.ui.state === "death");
  };
  try {
    await p.goto("http://127.0.0.1:4173");
    await p.waitForFunction(() => window.game?.renderer?.chunks.size > 10);
    await p.getByRole("button", { name: "Options...", exact: true }).click();
    await p
      .getByRole("button", { name: "Video Settings...", exact: true })
      .click();
    await p.locator('input[type="range"]').first().click();
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".screen-title").innerText(), "Options");
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Singleplayer", exact: true }).click();
    await p.getByLabel("World Name").fill("Menu and Survival audit");
    await p
      .getByRole("button", { name: "Allow Commands: OFF", exact: true })
      .click();
    await p.getByRole("button", { name: "World", exact: true }).click();
    await p.getByRole("button", { name: "World Type: Default" }).click();
    await p
      .getByRole("button", { name: "Create New World", exact: true })
      .click();
    await enterWorld(p);
    await locked();
    let id = await p.evaluate(() => game.id);
    for (const label of ["Statistics", "Advancements"]) {
      await p.waitForTimeout(500);
      await p.keyboard.press("Escape");
      await p.getByRole("button", { name: label, exact: true }).click();
      await p.keyboard.press("Escape");
      assert.equal(await p.evaluate(() => game.ui.state), "pause");
      assert.equal(await p.evaluate(() => game.active && game.id), id);
      await p
        .getByRole("button", { name: "Back to Game", exact: true })
        .click();
      await locked();
    }
    checks.push("Escape returns through nested settings and pause submenus");
    await cmd("/gamemode creative");
    await p.keyboard.press("KeyE");
    await p.getByLabel("Search Items").fill("diamond pickaxe");
    await p.locator('[data-area="catalog"]').first().click();
    await p.keyboard.press("KeyE");
    await locked();
    assert.ok(
      await p.evaluate(() =>
        game.player.inventory.slots.some(
          (s) => s?.id === "diamond_pickaxe" && s.durability === 1561,
        ),
      ),
    );
    await cmd("/gamemode survival");
    checks.push("Creative tools keep durability when taken into Survival");
    await p.keyboard.press("KeyE");
    await p.evaluate(async () => {
      game.player.inventory.empty();
      game.player.inventory.grid[0] = { id: 5, count: 16 };
      game.player.inventory.cursor = {
        id: "wooden_pickaxe",
        count: 1,
        durability: 12,
      };
      await game.save();
    });
    await p.reload();
    await p.waitForFunction(() => window.game?.renderer?.chunks.size > 10);
    await p.getByRole("button", { name: "Singleplayer", exact: true }).click();
    await p
      .getByRole("button", { name: "Play Selected World", exact: true })
      .click();
    await enterWorld(p);
    await locked();
    assert.ok(
      await p.evaluate(() =>
        game.player.inventory.slots.some((s) => s?.id === 5 && s.count === 16),
      ),
    );
    assert.ok(
      await p.evaluate(() =>
        game.player.inventory.slots.some(
          (s) => s?.id === "wooden_pickaxe" && s.durability === 12,
        ),
      ),
    );
    assert.equal(await p.evaluate(() => game.player.inventory.cursor), null);
    id = await p.evaluate(() => game.id);
    checks.push(
      "autosaving inside inventory restores cursor and crafting stacks after a browser reload",
    );
    await cmd("/tp @s 30.5 4 30.5 180 0");
    // Set a precise death inventory so every storage area and damaged item can
    // be checked, including an item on the cursor when a mob could kill you.
    await p.evaluate(() => {
      game.entities.clear();
      game.entities.populate = () => {};
      const inv = game.player.inventory;
      inv.empty();
      inv.slots[0] = { id: 5, count: 16 };
      inv.slots[1] = { id: "wooden_pickaxe", count: 1, durability: 12 };
      inv.armor[0] = { id: "iron_helmet", count: 1, durability: 100 };
      inv.offhand = { id: 39, count: 8 };
      inv.grid[0] = { id: 7, count: 5 };
      inv.cursor = { id: "wooden_axe", count: 1, durability: 20 };
      game.player.xp = 70;
    });
    await kill();
    const loot = await p.evaluate(() =>
      game.entities.drops.map((e) => ({
        id: e.id,
        count: e.count,
        extra: e.extra,
      })),
    );
    assert.equal(
      loot.reduce((n, s) => n + s.count, 0),
      32,
    );
    assert.ok(
      loot.some((s) => s.id === "wooden_pickaxe" && s.extra.durability === 12),
    );
    assert.ok(
      loot.some((s) => s.id === "iron_helmet" && s.extra.durability === 100),
    );
    assert.equal(await p.evaluate(() => game.player.xp), 0);
    await p.getByRole("button", { name: "Title Screen", exact: true }).click();
    await p.getByRole("button", { name: "Singleplayer", exact: true }).click();
    await p
      .getByRole("button", { name: "Play Selected World", exact: true })
      .click();
    await enterWorld(p);
    await p.waitForFunction(() => game.ui.state === "death");
    assert.equal(
      await p.evaluate(() =>
        game.entities.drops.reduce((n, s) => n + s.count, 0),
      ),
      32,
      "death reload never duplicates loot",
    );
    assert.equal(await p.evaluate(() => game.player.deathScore), 70);
    await p.getByRole("button", { name: "Respawn", exact: true }).click();
    await locked();
    assert.equal(await p.evaluate(() => game.player.health), 20);
    assert.equal(
      await p.evaluate(
        () => game.player.inventory.slots.filter(Boolean).length,
      ),
      0,
    );
    assert.equal(
      await p.evaluate(
        () => game.player.inventory.armor.filter(Boolean).length,
      ),
      0,
    );
    assert.equal(
      await p.evaluate(() =>
        game.entities.drops.reduce((n, s) => n + s.count, 0),
      ),
      32,
    );
    checks.push(
      "death drops all inventory and equipment with damage preserved; saves do not duplicate it; respawn resets experience",
    );
    // A failed write must leave the live world available for recovery.
    await p.waitForTimeout(500);
    await p.keyboard.press("Escape");
    await p.evaluate(() => {
      window.auditTransaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function () {
        throw new Error("Injected save failure");
      };
    });
    await p
      .getByRole("button", { name: "Save and Quit to Title", exact: true })
      .click();
    await p.waitForFunction(() => game.ui.state === "pause" && !game.changing);
    assert.equal(
      await p.evaluate(() => game.active),
      true,
      "save failure keeps the live world",
    );
    assert.ok(
      await p
        .locator("#toast")
        .innerText()
        .then((s) => s.includes("World save failed")),
    );
    await p.evaluate(() => {
      IDBDatabase.prototype.transaction = window.auditTransaction;
      delete window.auditTransaction;
    });
    await p.getByRole("button", { name: "Back to Game", exact: true }).click();
    await locked();
    // Force the same event-loop race as clicking Quit during an autosave: the
    // old snapshot is queued before this inventory change and the final quit.
    await p.evaluate(async () => {
      const pending = game.save();
      await Promise.resolve();
      game.player.inventory.add("diamond", 2);
      await game.quit();
      await pending;
    });
    await p.getByRole("button", { name: "Singleplayer", exact: true }).click();
    await p
      .getByRole("button", { name: "Play Selected World", exact: true })
      .click();
    await enterWorld(p);
    await locked();
    assert.ok(
      await p.evaluate(() =>
        game.player.inventory.slots.some(
          (s) => s?.id === "diamond" && s.count === 2,
        ),
      ),
      "quit flushes changes made during an existing save",
    );
    checks.push(
      "failed saving preserves the live world; quitting during an existing save flushes the final inventory",
    );
    await p.waitForTimeout(500);
    await p.keyboard.press("Escape");
    await p
      .getByRole("button", { name: "Save and Quit to Title", exact: true })
      .click();
    await p.getByRole("button", { name: "Singleplayer", exact: true }).click();
    await p
      .getByRole("button", { name: "Create New World", exact: true })
      .click();
    await p.getByRole("button", { name: "Game Mode: Survival" }).click();
    await p
      .getByRole("button", { name: "Allow Commands: OFF", exact: true })
      .click();
    await p.getByRole("button", { name: "World", exact: true }).click();
    await p.getByRole("button", { name: "World Type: Default" }).click();
    await p
      .getByRole("button", { name: "Create New World", exact: true })
      .click();
    await enterWorld(p);
    await locked();
    await p.evaluate(() => {
      game.entities.clear();
      game.entities.populate = () => {};
    });
    await cmd("/tp @s 8.5 4 8.5 180 45");
    await kill();
    await p
      .getByRole("button", { name: "Spectate World", exact: true })
      .click();
    await locked();
    assert.equal(await p.evaluate(() => game.player.mode), "Spectator");
    assert.equal(await p.evaluate(() => game.player.flying), true);
    assert.ok(
      await p.evaluate(() => game.player.pos.x > 8 && game.player.pos.z > 8),
      "spectating starts at the death position",
    );
    await p.waitForTimeout(150);
    const target = await p.evaluate(() => game.target);
    assert.ok(target);
    await p.mouse.down({ button: "left" });
    await p.waitForTimeout(500);
    await p.mouse.up({ button: "left" });
    assert.equal(
      await p.evaluate((h) => game.world.get(h.x, h.y, h.z), target),
      target.id,
      "spectators cannot destroy blocks",
    );
    await p.evaluate(() => {
      game.player.inventory.slots[0] = { id: 7, count: 10 };
      game.entities.drop(5, 1, game.renderer.camera.position.clone(), null, 0);
    });
    await p.mouse.down({ button: "right" });
    await p.mouse.up({ button: "right" });
    await p.waitForTimeout(1000);
    assert.equal(
      await p.evaluate(() => game.player.inventory.slots[0].count),
      10,
      "spectators cannot place blocks",
    );
    assert.ok(
      await p.evaluate(() => game.entities.drops.some((d) => d.id === 5)),
      "spectators cannot collect dropped items",
    );
    checks.push(
      "Hardcore death enters flying Spectator at the death position and prevents world/item interactions",
    );
    await p.screenshot({ path: "tests/results/survival-audit.png" });
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ errors, checks }));
  } catch (e) {
    console.error(e);
    console.log(
      await p
        .evaluate(() => ({
          state: game?.ui.state,
          screen: document.querySelector("#screens").innerText,
          mode: game?.player.mode,
        }))
        .catch(() => ({})),
    );
    await p.screenshot({ path: "tests/results/survival-failure.png" });
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
