require("./browser-policy.cjs")();
const enterWorld = require("./enter-world.cjs");
const {
  chromium,
} = require("/Users/alexchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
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
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("response", (r) => {
    if (r.status() === 404) errors.push("404 " + r.url());
  });
  try {
    await page.goto("http://127.0.0.1:4173");
    await page.waitForFunction(() => game?.renderer?.chunks.size >= 75);
    await page.screenshot({ path: "tests/results/title.png" });
    await page
      .getByRole("button", { name: "Singleplayer", exact: true })
      .click();
    await page.getByLabel("World Name").fill("Visual QA");
    await page.getByRole("button", { name: "Game Mode: Survival" }).click();
    await page.getByRole("button", { name: "Game Mode: Hardcore" }).click();
    await page.getByRole("button", { name: "World", exact: true }).click();
    await page.getByLabel("Seed for the world generator").fill("meadow");
    await page
      .getByRole("button", { name: "Create New World", exact: true })
      .click();
    await enterWorld(page);
    await page.waitForFunction(() => game.locked);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: "tests/results/terrain.png" });
    await page.keyboard.press("KeyE");
    await page.screenshot({ path: "tests/results/creative.png" });
    await page.getByLabel("Search Items").fill("diamond");
    await page.locator('[data-area="catalog"]').first().click();
    await page.keyboard.press("KeyE");
    await page.waitForFunction(() => game.locked);
    await page.keyboard.press("Space");
    await page.waitForTimeout(70);
    await page.keyboard.down("Space");
    await page.waitForTimeout(600);
    await page.keyboard.up("Space");
    console.log(
      "Flight",
      await page.evaluate(() => ({
        flying: game.player.flying,
        pos: game.player.pos,
      })),
    );
    await page.keyboard.press("F5");
    await page.waitForTimeout(100);
    await page.screenshot({ path: "tests/results/third-person.png" });
    await page.keyboard.press("F5");
    await page.keyboard.press("F5");
    await page.keyboard.press("Slash");
    await page.locator(".chat-input").fill("/time set night");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => game.locked);
    await page.screenshot({ path: "tests/results/night.png" });
    await page.keyboard.press("Slash");
    await page.locator(".chat-input").fill("/weather rain");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    await page.screenshot({ path: "tests/results/rain.png" });
    console.log(
      JSON.stringify(
        {
          errors,
          state: await page.evaluate(() => ({
            fps: game.fps,
            pos: game.player.pos,
            mobs: game.entities.mobs.length,
            chunks: game.renderer.chunks.size,
            triangles: game.renderer.renderer.info.render.triangles,
          })),
        },
        null,
        2,
      ),
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
