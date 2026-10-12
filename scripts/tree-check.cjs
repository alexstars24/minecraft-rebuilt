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
  const errors = [],
    failed = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => failed.push(r.url()));
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(r.url());
  });
  try {
    await page.goto("http://127.0.0.1:4173");
    await page.waitForFunction(() => window.game?.renderer?.chunks.size > 10);
    await page
      .getByRole("button", { name: "Singleplayer", exact: true })
      .click();
    await page.getByLabel("World Name").fill("Tree regression");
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
    const command = async (s) => {
      await page.waitForTimeout(450);
      await page.keyboard.press("Slash");
      await page.locator(".chat-input").fill(s);
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => game.locked);
    };
    await command("/gamerule randomTickSpeed 0");
    // Controlled fixture setup, followed by real mouse mining. Two adjoining
    // leaf blocks isolate the internal canopy faces independently of terrain.
    await page.evaluate(() => {
      game.entities.clear();
      game.entities.populate = () => {};
      game.world.set(0, 5, -3, 5);
      game.world.set(0, 6, -3, 6);
      game.world.set(1, 6, -3, 6);
      game.world.time = 6000;
      game.settings.music = 0;
    });
    await command("/tp @s 0.5 4 0.5 180 0");
    await page.waitForFunction(() => game.target?.id === 5);
    await page.waitForFunction(
      () =>
        game.audio.buffers.has("hit.wood.4") &&
        game.audio.buffers.has("dig.wood.4"),
    );
    const decoded = await page.evaluate(async () => {
      const manifest = await fetch("assets/sounds.json").then((r) => r.json());
      return Object.keys(manifest).filter((name) => !name.startsWith("music."))
        .length;
    });
    await page.waitForFunction((n) => game.audio.buffers.size === n, decoded);
    const leafFaces = await page.evaluate(() => {
      const chunk = game.renderer.chunks.get("0,-1");
      let positive = 0,
        negative = 0;
      for (const mesh of chunk.group.children) {
        const p = mesh.geometry.attributes.position,
          n = mesh.geometry.attributes.normal;
        for (let i = 0; i < p.count; i += 4) {
          // Shared plane world x=1, y=6..7, z=-3..-2 (chunk-local z=13..14).
          if (
            p.getX(i) === 1 &&
            (p.getY(i) + p.getY(i + 1) + p.getY(i + 2) + p.getY(i + 3)) / 4 ===
              6.5 &&
            p.getZ(i) >= 13 &&
            p.getZ(i) <= 14
          ) {
            if (n.getX(i) === 1) positive += 4;
            if (n.getX(i) === -1) negative += 4;
          }
        }
      }
      return { positive, negative };
    });
    assert.equal(leafFaces.positive, 4, "front leaf keeps inner face");
    assert.equal(leafFaces.negative, 4, "back leaf keeps inner face");
    await page.evaluate(() => {
      game.audio.recentSounds = [];
    });
    await page.screenshot({ path: "tests/results/log-intact.png" });
    await page.mouse.down({ button: "left" });
    await page.waitForTimeout(1700);
    const progress = await page.evaluate(() => game.mineProgress);
    assert.ok(
      progress > 0.45 && progress < 0.8,
      "hand mining oak log takes three seconds",
    );
    await page.screenshot({ path: "tests/results/log-cracks.png" });
    await page.waitForFunction(() => game.world.get(0, 5, -3) === 0);
    await page.mouse.up({ button: "left" });
    const sounds = await page.evaluate(() =>
      game.audio.recentSounds.filter(
        (s) => s.name === "hit.wood" || s.name === "dig.wood",
      ),
    );
    const hits = sounds.filter((s) => s.name === "hit.wood");
    assert.ok(
      hits.length >= 12 && hits.length <= 16,
      "one wood hit every four simulation ticks",
    );
    assert.ok(hits.every((s) => s.volume === 0.25 && s.pitch === 0.5));
    for (let i = 1; i < hits.length; i++)
      assert.ok(
        hits[i].time - hits[i - 1].time > 0.14,
        "hit sounds do not repeat every render frame",
      );
    assert.ok(
      sounds.some(
        (s) => s.name === "dig.wood" && s.volume === 1 && s.pitch === 0.8,
      ),
    );
    assert.ok(
      await page.evaluate(() => game.entities.drops.some((d) => d.id === 5)),
      "log produces a log drop",
    );
    await command("/tp @s 2.5 4 0.5 205 -18");
    await page.screenshot({ path: "tests/results/leaves-fixed.png" });
    await command("/setblock 0 4 -2 oak_slab");
    await command("/tp @s 0.5 4 0.5 180 31");
    await page.waitForFunction(() => game.target?.id === 73);
    const slab = await page.evaluate(() => {
      game.renderer.cracks.geometry.computeBoundingBox();
      return game.renderer.cracks.geometry.boundingBox.max.y;
    });
    assert.ok(slab < 0.502, "slab cracks fit the half-height surface");
    await page.mouse.down({ button: "left" });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: "tests/results/slab-cracks.png" });
    await page.mouse.up({ button: "left" });
    await command("/setblock 0 5 -3 glass");
    await command("/tp @s 0.5 4 0.5 180 0");
    await page.waitForFunction(() => game.target?.id === 16);
    await page.evaluate(() => {
      game.audio.recentSounds = [];
    });
    await page.mouse.down({ button: "left" });
    await page.waitForFunction(() => game.world.get(0, 5, -3) === 0);
    await page.mouse.up({ button: "left" });
    const glass = await page.evaluate(() =>
      game.audio.recentSounds.map((s) => s.name),
    );
    assert.ok(
      glass.includes("hit.glass") && glass.includes("dig.glass"),
      "glass interactions are audible",
    );
    await command("/tp @s 0.5 4 0.5 180 -20");
    await page.waitForFunction(() => game.target?.id === 6);
    await page.mouse.down({ button: "left" });
    await page.waitForFunction(() => game.world.get(0, 6, -3) === 0);
    await page.mouse.up({ button: "left" });
    const frames = await page.evaluate(() => game.lastFrame);
    await page.waitForTimeout(200);
    assert.notEqual(
      await page.evaluate(() => game.lastFrame),
      frames,
      "rendering continues after empty-hand leaf mining",
    );
    await page.waitForTimeout(500);
    await page.keyboard.press("KeyE");
    await page.waitForFunction(
      () => game.ui.state === "inventory" && !game.locked,
    );
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      () => game.locked && game.ui.state === "playing",
    );
    const camera = await page.evaluate(() => game.renderer.camera.rotation.y);
    await page.mouse.move(800, 300);
    await page.mouse.move(500, 400);
    await page.waitForFunction(
      (y) => game.renderer.camera.rotation.y !== y,
      camera,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, []);
    console.log(
      JSON.stringify({
        leafFaces,
        progress,
        hitCount: hits.length,
        hitIntervals: hits
          .slice(1)
          .map((s, i) => +(s.time - hits[i].time).toFixed(3)),
        variants: [...new Set(hits.map((s) => s.key))],
        slab,
        decoded,
        glass,
        errors,
        failed,
      }),
    );
  } catch (e) {
    console.error(e);
    console.log({ errors, failed });
    console.log(
      await page
        .evaluate(() => ({
          state: game?.ui.state,
          locked: game?.locked,
          target: game?.target,
          progress: game?.mineProgress,
        }))
        .catch(() => ({})),
    );
    await page.screenshot({ path: "tests/results/tree-failure.png" });
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
