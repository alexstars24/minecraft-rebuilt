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
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  const checks = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto("http://127.0.0.1:4173");
    await page.waitForFunction(() => window.game?.renderer?.chunks.size > 10);
    await page
      .getByRole("button", { name: "Singleplayer", exact: true })
      .click();
    await page.getByLabel("World Name").fill("Input regression");
    await page
      .getByRole("button", { name: "Allow Commands: OFF", exact: true })
      .click();
    await page.getByRole("button", { name: "World", exact: true }).click();
    await page.getByRole("button", { name: "World Type: Default" }).click();
    await page
      .getByRole("button", { name: "Create New World", exact: true })
      .click();
    await enterWorld(page);
    await page.waitForFunction(() => game.locked);
    const captureAndLook = async (label) => {
      try {
        await page.waitForFunction(
          () =>
            game.locked &&
            document.pointerLockElement === document.querySelector("#game") &&
            game.ui.state === "playing",
          null,
          { timeout: 4000 },
        );
      } catch (e) {
        console.log(
          "CAPTURE FAILURE",
          label,
          await page.evaluate(() => ({
            state: game.ui.state,
            lock: game.locked,
            pending: game.capturePending,
            retries: game.captureRetries,
            lastError: game.lastCaptureError,
            intentional: game.intentionalUnlock,
            gesture: navigator.userActivation.isActive,
          })),
        );
        throw e;
      }
      const before = await page.evaluate(() => game.player.yaw);
      const camera = await page.evaluate(() => game.renderer.camera.rotation.y);
      await page.mouse.move(800, 350);
      await page.waitForTimeout(50);
      if ((await page.evaluate(() => game.player.yaw)) === before) {
        await page.mouse.move(300, 440);
        await page.waitForTimeout(50);
      }
      assert.notEqual(
        await page.evaluate(() => game.player.yaw),
        before,
        label + ": mouse look",
      );
      await page.waitForFunction(
        (y) => game.renderer.camera.rotation.y !== y,
        camera,
        { timeout: 1000 },
      );
      checks.push(label);
    };
    for (let n = 0; n < (process.env.INPUT_QUICK ? 0 : 12); n++) {
      await page.keyboard.press("KeyE");
      await page.waitForFunction(
        () => game.ui.state === "inventory" && !game.locked,
      );
      await page.mouse.move(350 + n * 10, 350);
      await page.waitForTimeout(n % 3 === 0 ? 5500 : 500);
      await page.keyboard.press(n % 2 === 0 ? "KeyE" : "Escape");
      await captureAndLook("inventory cycle " + n);
      console.log("inventory cycle", n, "passed");
      await page.waitForTimeout(600);
    }
    for (let n = 0; n < 12; n++) {
      await page.keyboard.press("KeyE");
      // Deliberately close without waiting for asynchronous browser unlock.
      await page.keyboard.press(n % 2 ? "Escape" : "KeyE");
      await captureAndLook("rapid inventory cycle " + n);
      await page.waitForTimeout(100);
    }
    await page.waitForTimeout(650);
    await page.keyboard.press("Slash");
    await page.locator(".chat-input").fill("/gamemode creative");
    await page.keyboard.press("Enter");
    await captureAndLook("command exit");
    for (let n = 0; n < 4; n++) {
      await page.waitForTimeout(600);
      await page.keyboard.press("KeyE");
      await page.getByLabel("Search Items").fill(n % 2 ? "diamond" : "leaves");
      await page.keyboard.press("Escape");
      await captureAndLook("focused Creative search " + n);
    }
    await page.waitForTimeout(650);
    await page.keyboard.press("KeyT");
    await page.locator(".chat-input").fill("unfinished chat");
    await page.keyboard.press("Escape");
    await captureAndLook("chat Escape");
    for (let n = 0; n < 3; n++) {
      await page.waitForTimeout(650);
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Options...", exact: true })
        .click();
      await page.getByRole("button", { name: "Done", exact: true }).click();
      await page
        .getByRole("button", { name: "Back to Game", exact: true })
        .click();
      await captureAndLook("pause/options resume " + n);
    }
    await page.screenshot({ path: "tests/results/input-fixed.png" });
    console.log(JSON.stringify({ errors, checks }));
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(e);
    await page.screenshot({ path: "tests/results/input-failure.png" });
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
