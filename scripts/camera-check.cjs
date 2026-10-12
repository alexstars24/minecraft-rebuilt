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
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto("http://127.0.0.1:4173");
    await page.waitForFunction(() => window.game?.renderer?.chunks.size >= 10);
    await page
      .getByRole("button", { name: "Singleplayer", exact: true })
      .click();
    await page.getByLabel("World Name").fill("Camera regression");
    await page
      .getByRole("button", { name: "Allow Commands: OFF", exact: true })
      .click();
    await page.getByRole("button", { name: "World", exact: true }).click();
    await page
      .getByRole("button", { name: "World Type: Default", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Create New World", exact: true })
      .click();
    await enterWorld(page);
    await page.waitForFunction(() => game.locked && game.player.onGround);
    await page.waitForTimeout(200);

    const record = () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const samples = [],
              start = performance.now();
            function sample() {
              const { camera } = game.renderer;
              samples.push({
                roll: camera.rotation.z,
                pitch: camera.rotation.x,
                eyeY: camera.position.y,
                fov: camera.fov,
                bob: game.renderer.bobAmount,
                feetY: game.player.pos.y,
                frameTime: performance.now(),
              });
              if (performance.now() - start < 1600)
                requestAnimationFrame(sample);
              else resolve(samples);
            }
            requestAnimationFrame(sample);
          }),
      );
    await page.keyboard.down("KeyW");
    const walk = await record();
    await page.keyboard.down("ControlLeft");
    const sprint = await record();
    await page.keyboard.up("ControlLeft");
    await page.keyboard.up("KeyW");
    await page.waitForTimeout(350);
    const idle = await record();
    for (const [name, samples] of Object.entries({ walk, sprint, idle })) {
      assert.ok(
        samples.every((s) => s.roll === 0),
        `${name}: horizon must remain level`,
      );
      assert.ok(
        samples.every((s) => Math.abs(s.pitch) < 1e-10),
        `${name}: walking cannot alter aim`,
      );
      const range =
        Math.max(...samples.map((s) => s.eyeY)) -
        Math.min(...samples.map((s) => s.eyeY));
      assert.ok(range < 0.001, `${name}: flat-ground eye oscillation ${range}`);
    }
    assert.ok(
      walk.some((s) => s.bob > 0.02),
      "hand still animates while walking",
    );
    assert.ok(idle.at(-1).bob < 0.00001, "hand smoothly settles at rest");
    assert.ok(sprint.at(-1).fov > 80, "sprint field of view");

    // A single slash key opens commands with exactly one slash.
    await page.keyboard.press("Slash");
    assert.equal(await page.locator(".chat-input").inputValue(), "/");
    await page.locator(".chat-input").fill("/tp @s ~ 12 ~");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => game.locked);
    await page.keyboard.press("KeyE");
    await page.waitForTimeout(950);
    assert.ok(
      await page.evaluate(() => game.player.pos.y < 5),
      "gravity continues in inventory",
    );
    await page.keyboard.press("KeyE");
    await page.waitForFunction(() => game.locked);
    await page.waitForTimeout(250);
    await page.keyboard.press("KeyW");
    await page.waitForTimeout(100);
    await page.keyboard.down("KeyW");
    await page.waitForFunction(() => game.player.sprinting);
    await page.keyboard.up("KeyW");
    await page.screenshot({ path: "tests/results/camera-fixed.png" });
    const command = async (text) => {
      await page.keyboard.press("Slash");
      await page.locator(".chat-input").fill(text);
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => game.locked);
      await page.waitForTimeout(400);
    };
    await command("/give @s oak_log 20");
    await page.keyboard.press("KeyE");
    await page.locator('[data-area="inventory"][data-index="0"]').click();
    await page.locator('[data-area="craft"][data-index="0"]').click();
    await page.locator('[data-area="output"]').click({ modifiers: ["Shift"] });
    assert.deepEqual(
      await page.evaluate(() =>
        game.player.inventory.slots.slice(0, 2).map((s) => s.count),
      ),
      [64, 16],
    );
    assert.equal(await page.evaluate(() => game.player.inventory.cursor), null);
    await page.locator('[data-area="inventory"][data-index="0"]').hover();
    await page.keyboard.press("Digit3");
    assert.equal(
      await page.evaluate(() => game.player.inventory.slots[2].count),
      64,
    );
    await page.keyboard.press("KeyE");
    await page.waitForFunction(() => game.locked);
    await command("/give @s oak_slab 6");
    await page.keyboard.press("Digit1");
    await command("/tp @s 0.5 4 0.5 180 45");
    await page.waitForFunction(() => game.target?.id === 1);
    const location = await page.evaluate(() => ({
      x: game.target.x,
      y: game.target.y + 1,
      z: game.target.z,
    }));
    await page.mouse.down({ button: "right" });
    await page.mouse.up({ button: "right" });
    await page.waitForFunction(() => game.target?.id === 73);
    await command("/tp @s 0.5 4 0.5 180 29");
    await page.waitForFunction(
      () => game.target?.id === 73 && game.target.normal.y === 1,
    );
    await page.waitForTimeout(250);
    await page.mouse.down({ button: "right" });
    await page.mouse.up({ button: "right" });
    assert.equal(
      await page.evaluate(
        ({ x, y, z }) => game.world.states.get(`${x},${y},${z}`).half,
        location,
      ),
      "double",
    );
    await command("/gamemode creative");
    await command("/setblock 0 4 -3 stone");
    await command("/tp @s 0.5 4 0.5 180 0");
    // Aim at the stone at eye height for a middle-click block pick.
    await command("/setblock 0 5 -3 stone");
    await page.waitForFunction(() => game.target?.id === 3);
    await page.mouse.down({ button: "middle" });
    await page.mouse.up({ button: "middle" });
    assert.equal(await page.evaluate(() => game.player.inventory.held.id), 3);
    await command("/give @s iron_pickaxe");
    const selected = await page.evaluate(() =>
      game.player.inventory.slots.findIndex((s) => s?.id === "iron_pickaxe"),
    );
    await page.keyboard.press("Digit" + (selected + 1));
    await page.waitForFunction(
      () => game.renderer.held?.geometry.attributes.position.count > 4,
    );
    const thickness = await page.evaluate(() => {
      const g = game.renderer.held.geometry;
      g.computeBoundingBox();
      return g.boundingBox.max.z - g.boundingBox.min.z;
    });
    assert.ok(thickness > 0, "held sprite has real thickness");
    const pixels = () =>
      page.evaluate(() => {
        const r = game.renderer,
          [u, , , v] = r.coords.water_still;
        return Array.from(
          r.atlas.image
            .getContext("2d")
            .getImageData(
              Math.round(u * 512),
              Math.round((1 - v) * 512),
              16,
              16,
            ).data,
        );
      });
    const firstFrame = await pixels();
    await page.waitForTimeout(210);
    assert.notDeepEqual(
      await pixels(),
      firstFrame,
      "water texture changes frames",
    );
    assert.equal(
      await page.evaluate(() => game.renderer.atlas.mipmaps.length),
      5,
    );
    await page.screenshot({ path: "tests/results/fidelity-polish.png" });
    await command("/setblock 0 4 -3 air");
    await command("/setblock 0 5 -3 air");
    await command("/give @s bow");
    await command("/give @s arrow 5");
    await command("/time set midnight");
    await page.evaluate(() => {
      game.entities.clear();
      game.entities.populate = () => {};
    });
    await command("/summon zombie 0.5 4 -7.5");
    await command("/gamemode survival");
    await command("/tp @s 0.5 4 0.5 180 0");
    await page.evaluate(() => {
      const m = game.entities.mobs.find((m) => m.type === "zombie");
      m.pos.set(0.5, 4, -7.5);
      m.prev.copy(m.pos);
      m.group.position.copy(m.pos);
      m.yaw = 0;
      m.prevYaw = 0;
      m.velY = 0;
    });
    const bowSlot = await page.evaluate(() =>
      game.player.inventory.slots.findIndex((s) => s?.id === "bow"),
    );
    await page.keyboard.press("Digit" + (bowSlot + 1));
    await page.mouse.down({ button: "right" });
    await page.waitForFunction(() => game.player.bowDrawTicks >= 20);
    await page.screenshot({ path: "tests/results/bow-draw.png" });
    await page.mouse.up({ button: "right" });
    await page.waitForFunction(() =>
      game.entities.mobs.some((m) => m.type === "zombie" && m.health < 20),
    );
    assert.equal(
      await page.evaluate(
        () => game.player.inventory.slots.find((s) => s?.id === "arrow").count,
      ),
      4,
    );
    assert.equal(
      await page.evaluate(() => game.player.inventory.held.durability),
      383,
    );
    await page.screenshot({ path: "tests/results/bow-hit.png" });
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify(
        {
          errors,
          samples: {
            walk: walk.length,
            sprint: sprint.length,
            idle: idle.length,
          },
          maximumRoll: Math.max(
            ...walk.concat(sprint, idle).map((s) => Math.abs(s.roll)),
          ),
          flatGroundEyeRange:
            Math.max(...walk.map((s) => s.eyeY)) -
            Math.min(...walk.map((s) => s.eyeY)),
          fps: await page.evaluate(() => game.fps),
        },
        null,
        2,
      ),
    );
  } catch (error) {
    console.log(
      "Failure state",
      await page.evaluate(() => ({
        state: game.ui.state,
        held: game.player.inventory.held,
        target: game.target,
        pos: game.player.pos,
        yaw: game.player.yaw,
        pitch: game.player.pitch,
        locked: game.locked,
        capturePending: game.capturePending,
        intentionalUnlock: game.intentionalUnlock,
        recapture: game.recaptureAfterUnlock,
        captureError: game.lastCaptureError,
        pointerLock: document.pointerLockElement?.id,
      })),
    );
    await page.screenshot({ path: "tests/results/interaction-failure.png" });
    throw error;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
