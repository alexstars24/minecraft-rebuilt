require("./browser-policy.cjs")();
const enterWorld = require("./enter-world.cjs");
const {
  chromium,
} = require("/Users/alexchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-webgl", "--use-gl=angle", "--use-angle=metal"],
  });
  const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    }),
    errors = [],
    report = { started: new Date().toISOString() };
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  const command = async (text) => {
    await page.keyboard.press("Slash");
    await page.locator(".chat-input").fill(text);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => game.locked);
  };
  const shot = async (name) => {
    await page.evaluate(() => {
      game.ui.chatLines = [];
      game.ui.refreshHUD();
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: "tests/results/" + name + ".png" });
  };
  try {
    await page.goto("http://127.0.0.1:4173");
    await page.waitForFunction(() => game?.renderer?.chunks.size >= 75);
    await page
      .getByRole("button", { name: "Singleplayer", exact: true })
      .click();
    await page.getByLabel("World Name").fill("Atmosphere audit");
    await page.getByRole("button", { name: "Game Mode: Survival" }).click();
    await page.getByRole("button", { name: "Game Mode: Hardcore" }).click();
    await page.getByRole("button", { name: "World", exact: true }).click();
    await page.getByLabel("Seed for the world generator").fill("meadow");
    await page
      .getByRole("button", { name: "Create New World", exact: true })
      .click();
    await enterWorld(page);
    await page.waitForFunction(() => game.locked);
    await page.evaluate(() => {
      game.entities.clear();
      game.entities.populate = () => {};
      game.world.meta.randomTickSpeed = 0;
      game.player.inventory.slots.fill(null);
      game.settings.music = 1;
    });
    await page.waitForFunction(() => game.renderer.chunks.size >= 233, null, {
      timeout: 120000,
    });
    report.view = await page.evaluate(() => ({
      distance: game.settings.renderDistance,
      chunks: game.renderer.chunks.size,
      fogNear: game.renderer.scene.fog.near,
      fogFar: game.renderer.scene.fog.far,
    }));
    assert.equal(report.view.distance, 8);
    assert.equal(report.view.fogFar, 128);
    assert.equal(report.view.fogNear, 96);
    await command("/time set 6000");
    await command("/tp @s 3 170 20 150 -16");
    await page.evaluate(() => {
      game.player.flying = true;
    });
    await shot("sky-day");
    const cloudCells = () =>
      page.evaluate(() => {
        const e = game.renderer.environment,
          p = e.clouds.geometry.attributes.position,
          cells = [];
        for (let i = 0; i < p.count; i += 4)
          if ([0, 1, 2, 3].every((n) => p.getY(i + n) === 4))
            cells.push(
              Math.round((p.getX(i) + e.clouds.position.x + e.age * 0.6) / 12) +
                "," +
                Math.round((p.getZ(i) + e.clouds.position.z) / 12),
            );
        return cells;
      });
    const before = await cloudCells();
    await command("/tp @s 100 170 20 150 -16");
    await page.waitForTimeout(150);
    const after = await cloudCells(),
      set = new Set(before);
    report.cloudOverlap = after.filter((c) => set.has(c)).length;
    assert.ok(report.cloudOverlap > 100);
    await command("/time set 12000");
    await shot("sky-sunset");
    await command("/time set 18000");
    await shot("sky-midnight");
    report.night = await page.evaluate(() => ({
      starOpacity: game.renderer.stars.material.opacity,
      vertices: game.renderer.stars.geometry.attributes.position.count,
      zenith: game.renderer.environment.uniforms.zenith.value.getHexString(),
      moon: game.renderer.moon.material.map.image.src,
    }));
    assert.ok(report.night.starOpacity > 0.6);
    assert.equal(report.night.vertices, 6000);
    assert.equal(report.night.zenith, "05070d");
    await command("/weather rain");
    await shot("sky-rain");
    assert.ok(
      await page.evaluate(
        () =>
          game.renderer.stars.material.opacity < 0.1 &&
          game.renderer.sun.material.opacity === 0,
      ),
    );
    await command("/weather clear");
    await page.evaluate(() => {
      game.world.day = 4;
    });
    await page.waitForTimeout(100);
    assert.ok(
      await page.evaluate(() =>
        game.renderer.moon.material.map.image.src.endsWith("/new_moon.png"),
      ),
    );
    await command("/time set 0");
    await page.waitForTimeout(100);
    assert.ok(
      await page.evaluate(
        () => game.renderer.environment.uniforms.sunDirection.value.x > 0.95,
      ),
    );
    await page.waitForFunction(
      () =>
        game.audio.musicSource?.name.startsWith("music.creative.") &&
        game.audio.musicSource.element.currentTime > 0.1,
      null,
      { timeout: 30000 },
    );
    report.creativeMusic = await page.evaluate(() => ({
      name: game.audio.musicSource.name,
      time: game.audio.musicSource.element.currentTime,
      ready: game.audio.musicSource.element.readyState,
    }));
    await page.evaluate(async () => {
      const { B } = await import("/src/blocks.js");
      for (let x = 0; x <= 6; x++)
        for (let z = 14; z <= 22; z++) game.world.set(x, 97, z, B.STONE);
    });
    await command("/tp @s 3 98 20 180 14");
    await command("/gamemode survival");
    await page.waitForFunction(
      () =>
        game.audio.musicSource?.name.startsWith("music.game.") &&
        game.audio.musicSource.element.currentTime > 0.1,
      null,
      { timeout: 30000 },
    );
    report.survivalMusic = await page.evaluate(() => ({
      name: game.audio.musicSource.name,
      time: game.audio.musicSource.element.currentTime,
      ready: game.audio.musicSource.element.readyState,
    }));
    await command("/tp @s 3 98 20 180 14");
    await page.evaluate(async () => {
      game.player.flying = true;
      const { B } = await import("/src/blocks.js");
      for (let x = 2; x <= 4; x++)
        for (let z = 16; z <= 18; z++) game.world.set(x, 97, z, B.STONE);
      const cow = game.entities.mob("cow", { x: 3, y: 98, z: 17 });
      cow.wander = 40;
    });
    await page.waitForFunction(() => game.mobTarget?.type === "cow");
    await page.mouse.down();
    await page.waitForTimeout(100);
    await page.mouse.up();
    await page.waitForFunction(() =>
      game.audio.recentSounds.some((s) => s.name === "mob.cow.hurt"),
    );
    report.cowSound = await page.evaluate(() =>
      game.audio.recentSounds.findLast((s) => s.name === "mob.cow.hurt"),
    );
    assert.ok(report.cowSound.key.startsWith("mob.cow.hurt."));
    assert.ok(report.cowSound.position);
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("KeyE");
      await page.keyboard.press(i % 2 ? "Escape" : "KeyE");
      await page.waitForFunction(() => game.locked);
    }
    report.transitions = 4;
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Save and Quit to Title", exact: true })
      .click();
    await page.waitForFunction(() => game.ui.state === "title");
    await page.waitForFunction(
      () =>
        game.audio.musicSource?.name.startsWith("music.menu.") &&
        game.audio.musicSource.element.currentTime > 0.1,
      null,
      { timeout: 30000 },
    );
    report.menuMusic = await page.evaluate(() => ({
      name: game.audio.musicSource.name,
      time: game.audio.musicSource.element.currentTime,
      ready: game.audio.musicSource.element.readyState,
    }));
    report.audioFailures = await page.evaluate(() => game.audio.failures);
    assert.deepEqual(report.audioFailures, []);
    assert.deepEqual(errors, []);
    report.errors = errors;
    report.finished = new Date().toISOString();
    fs.writeFileSync(
      "tests/results/atmosphere-audit-results.json",
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report));
  } catch (e) {
    await page.screenshot({ path: "tests/results/atmosphere-failure.png" });
    console.error("Browser errors", errors);
    throw e;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
