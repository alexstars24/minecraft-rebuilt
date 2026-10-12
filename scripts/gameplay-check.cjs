require("./browser-policy.cjs")();
const enterWorld = require("./enter-world.cjs");
const {
  chromium,
} = require("/Users/alexchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const assert = require("node:assert/strict");
let qaBrowser, qaPage;
(async () => {
  const browser = (qaBrowser = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: [
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  }));
  const page = (qaPage = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  }));
  const errors = [],
    failed = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("requestfailed", (r) => failed.push(r.url()));
  page.on("response", (r) => {
    if (r.status() === 404) failed.push(r.url());
  });
  await page.goto("http://127.0.0.1:4173");
  await page.waitForFunction(() => window.game?.renderer?.chunks.size >= 10);
  await page.getByRole("button", { name: "Singleplayer", exact: true }).click();
  await page.getByLabel("World Name").fill("Gameplay QA");
  await page.getByRole("button", { name: "World", exact: true }).click();
  await page.getByLabel("Seed for the world generator").fill("meadow");
  await page
    .getByRole("button", { name: "World Type: Default", exact: true })
    .click();
  await page.getByRole("button", { name: "Game", exact: true }).click();
  await page
    .getByRole("button", { name: "Allow Commands: OFF", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Create New World", exact: true })
    .click();
  await enterWorld(page);
  await page.waitForFunction(() => game.locked);
  await page.waitForTimeout(200);
  const before = await page.evaluate(() => ({ ...game.player.pos }));
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1100);
  await page.keyboard.up("KeyW");
  const after = await page.evaluate(() => ({ ...game.player.pos }));
  assert.ok(before.z - after.z > 3, "keyboard walking");
  await page.keyboard.press("Space");
  await page.waitForTimeout(350);
  const y = await page.evaluate(() => game.player.pos.y);
  console.log("Jump", JSON.stringify({ before, after, y }));
  assert.ok(y > before.y + 0.5, "jump physics");
  await page.waitForTimeout(700);
  await page.keyboard.press("KeyE");
  await page.waitForSelector(".inv-panel");
  await page.screenshot({ path: "tests/results/inventory.png" });
  assert.equal(
    await page.evaluate(
      () => game.player.inventory.slots.filter(Boolean).length,
    ),
    0,
    "survival starts empty",
  );
  await page.keyboard.press("KeyE");
  await page.waitForFunction(() => game.locked);
  // Use supported commands to create a repeatable Survival crafting scenario.
  await page.keyboard.press("Slash");
  await page.locator(".chat-input").fill("/give @s oak_log 3");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => game.locked);
  await page.keyboard.press("KeyE");
  await page.locator('[data-area="inventory"][data-index="0"]').click();
  await page.locator('[data-area="craft"][data-index="0"]').click();
  await page.locator('[data-area="output"]').click();
  await page.locator('[data-area="inventory"][data-index="1"]').click();
  assert.equal(
    await page.evaluate(() => game.player.inventory.slots[1].count),
    4,
    "log craft gives four planks",
  );
  await page.screenshot({ path: "tests/results/crafting.png" });
  await page.keyboard.press("KeyE");
  await page.waitForFunction(() => game.locked);
  await page.keyboard.press("Digit2");
  // Look down with physical mouse movement and place a block on the floor.
  await page.keyboard.press("Slash");
  await page.locator(".chat-input").fill("/tp @s ~ ~ ~ 180 45");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => game.locked);
  await page.waitForTimeout(200);
  const target = await page.evaluate(() => game.target);
  console.log(
    "Target",
    target,
    "Player",
    await page.evaluate(() => ({
      pos: game.player.pos,
      held: game.player.inventory.held,
      selected: game.player.inventory.selected,
      locked: game.locked,
      state: game.ui.state,
    })),
  );
  assert.ok(target, "aim ray reaches floor");
  if (target) {
    const key = [
      target.x + target.normal.x,
      target.y + target.normal.y,
      target.z + target.normal.z,
    ];
    await page.mouse.down({ button: "right" });
    await page.waitForTimeout(60);
    await page.mouse.up({ button: "right" });
    await page.waitForTimeout(250);
    assert.equal(
      await page.evaluate(([x, y, z]) => game.world.get(x, y, z), key),
      7,
      "right click places held planks",
    );
    await page.mouse.down({ button: "left" });
    await page.waitForTimeout(1200);
    console.log(
      "Mining trace",
      await page.evaluate(() => ({
        progress: game.mineProgress,
        key: game.mineKey,
        target: game.target,
        left: game.mouseLeft,
        locked: game.locked,
        state: game.ui.state,
        pos: game.player.pos,
        stats: game.player.stats,
        held: game.player.inventory.held,
      })),
    );
    await page.waitForFunction(
      ([x, y, z]) => game.world.get(x, y, z) === 0,
      key,
      { timeout: 10000 },
    );
    await page.mouse.up({ button: "left" });
    assert.equal(
      await page.evaluate(([x, y, z]) => game.world.get(x, y, z), key),
      0,
      "hold left click mines planks",
    );
  }
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Save and Quit to Title" }).click();
  await page.getByRole("button", { name: "Singleplayer", exact: true }).click();
  await page.getByRole("button", { name: "Play Selected World" }).click();
  await enterWorld(page);
  await page.waitForFunction(() => game.locked);
  assert.ok(
    await page.evaluate(() =>
      game.player.inventory.slots.some((s) => s?.id === 7),
    ),
    "saved inventory restored",
  );
  await page.screenshot({ path: "tests/results/gameplay.png" });
  console.log(
    JSON.stringify(
      {
        errors,
        failed,
        walkDistance: before.z - after.z,
        jumpY: y,
        state: await page.evaluate(() => ({
          state: game.ui.state,
          pos: game.player.pos,
          inventory: game.player.inventory.slots.filter(Boolean),
          chunks: game.renderer.chunks.size,
          fps: game.fps,
        })),
      },
      null,
      2,
    ),
  );
  await browser.close();
  if (errors.length || failed.length) process.exitCode = 1;
})().catch(async (e) => {
  console.error(e);
  if (qaPage)
    console.log(
      "Failure state",
      await qaPage
        .evaluate(() => ({
          state: window.game?.ui.state,
          locked: window.game?.locked,
          target: window.game?.target,
          mine: window.game?.mineProgress,
          left: window.game?.mouseLeft,
          screen: document.querySelector("#screens").innerText,
          fatal: document.querySelector("#fatal").textContent,
        }))
        .catch(() => ({})),
    );
  if (qaBrowser) await qaBrowser.close();
  process.exitCode = 1;
});
