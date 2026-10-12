require("./browser-policy.cjs")();
const enterWorld = require("./enter-world.cjs");
const {
  chromium,
} = require("/Users/alexchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: [
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=metal",
      "--enable-unsafe-swiftshader",
    ],
  });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.stack));
  p.on("response", (r) => {
    if (r.status() === 404) errors.push("404 " + r.url());
  });
  const playing = () =>
    p.waitForFunction(() => game.locked && game.ui.state === "playing");
  const cmd = async (text) => {
    await p.keyboard.press("Slash");
    await p.locator(".chat-input").fill(text);
    await p.keyboard.press("Enter");
    await playing();
  };
  try {
    await p.goto("http://127.0.0.1:4173");
    await p.waitForFunction(() => window.game?.renderer?.chunks.size > 10);
    await p.getByRole("button", { name: "Singleplayer", exact: true }).click();
    await p.getByLabel("World Name").fill("Container QA");
    await p.getByRole("button", { name: "World", exact: true }).click();
    await p.getByRole("button", { name: "World Type: Default" }).click();
    await p.getByRole("button", { name: "Game", exact: true }).click();
    await p.getByRole("button", { name: "Allow Commands: OFF" }).click();
    await p
      .getByRole("button", { name: "Create New World", exact: true })
      .click();
    await enterWorld(p);
    await playing();
    await cmd("/give @s raw_iron 3");
    await cmd("/give @s coal 1");
    await cmd("/setblock 0 4 -3 furnace");
    await cmd("/tp @s 0.5 4 0.5 180 20");
    await p.waitForTimeout(150);
    await p.mouse.down({ button: "right" });
    await p.mouse.up({ button: "right" });
    await p.waitForFunction(() => game.ui.inventoryType === "furnace");
    await p.locator('[data-area="inventory"][data-index="0"]').click();
    await p.locator('[data-area="input"]').click();
    await p.locator('[data-area="inventory"][data-index="1"]').click();
    await p.locator('[data-area="fuel"]').click();
    await p.waitForFunction(
      () => game.ui.container.slots[2]?.id === "iron_ingot",
      { timeout: 30000 },
    );
    assert.equal(await p.evaluate(() => game.ui.container.slots[0].count), 2);
    await p.screenshot({ path: "tests/results/furnace.png" });
    await p.locator('[data-area="output"]').click();
    await p.locator('[data-area="inventory"][data-index="0"]').click();
    await p.keyboard.press("KeyE");
    await playing();
    await cmd("/setblock 0 4 -3 chest");
    await p.waitForTimeout(250);
    await p.mouse.down({ button: "right" });
    await p.mouse.up({ button: "right" });
    await p.waitForFunction(() => game.ui.inventoryType === "chest");
    assert.equal(await p.locator('[data-area="chest"]').count(), 27);
    await p.locator('[data-area="inventory"][data-index="0"]').click();
    await p.locator('[data-area="chest"][data-index="0"]').click();
    await p.screenshot({ path: "tests/results/chest.png" });
    assert.equal(
      await p.evaluate(() => game.ui.container.slots[0]?.id),
      "iron_ingot",
    );
    await p.keyboard.press("KeyE");
    await playing();
    await cmd("/give @s iron_helmet");
    await p.keyboard.press("KeyE");
    const slot = await p.evaluate(() =>
      game.player.inventory.slots.findIndex((s) => s?.id === "iron_helmet"),
    );
    await p.locator(`[data-area="inventory"][data-index="${slot}"]`).click();
    await p.locator('[data-area="armor"][data-index="0"]').click();
    assert.equal(
      await p.evaluate(() => game.player.inventory.armor[0]?.id),
      "iron_helmet",
    );
    await p.keyboard.press("KeyE");
    await playing();
    await cmd("/summon zombie 0.5 4 -1.5");
    await p.waitForTimeout(200);
    await p.mouse.down({ button: "left" });
    await p.mouse.up({ button: "left" });
    await p.waitForTimeout(500);
    assert.ok(
      await p.evaluate(() =>
        game.entities.mobs.some((m) => m.type === "zombie" && m.health < 20),
      ),
      "left click damages a mob",
    );
    console.log(
      JSON.stringify(
        {
          errors,
          smelting: true,
          chest27: true,
          equipment: true,
          combat: true,
          fps: await p.evaluate(() => game.fps),
        },
        null,
        2,
      ),
    );
    assert.equal(errors.length, 0);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
