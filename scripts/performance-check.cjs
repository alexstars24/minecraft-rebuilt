require("./browser-policy.cjs")();
const enterWorld = require("./enter-world.cjs");
const {
  chromium,
} = require("/Users/alexchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const fs = require("node:fs");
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
    await page.waitForFunction(
      () => {
        const radius = game.settings.renderDistance;
        let expected = 0;
        for (let z = -radius; z <= radius; z++)
          for (let x = -radius; x <= radius; x++)
            if (x * x + z * z <= (radius + 0.6) ** 2) expected++;
        return game.renderer.chunks.size >= expected;
      },
      null,
      { timeout: 120000 },
    );
    const settling = await page
      .waitForFunction(
        () =>
          [...game.world.dirty].filter((k) => game.renderer.chunks.has(k))
            .length <= 4,
        null,
        { timeout: 30000 },
      )
      .then(
        () => true,
        () => false,
      );
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      const atlas = game.renderer.animatedAtlas,
        update = atlas.update.bind(atlas);
      game.atlasCPU = [];
      atlas.update = (t) => {
        const start = performance.now();
        update(t);
        game.atlasCPU.push(performance.now() - start);
      };
      const set = game.world.set.bind(game.world);
      game.editCounts = {};
      game.world.set = (x, y, z, id, ...rest) => {
        const previous = game.world.get(x, y, z, false);
        if (previous !== id) {
          const key = previous + "->" + id;
          game.editCounts[key] = (game.editCounts[key] || 0) + 1;
        }
        return set(x, y, z, id, ...rest);
      };
    });
    const sample = (duration = 3000) =>
      page.evaluate(
        (duration) =>
          new Promise((resolve) => {
            const dt = [],
              cpu = [],
              start = performance.now();
            let last = start;
            function frame(t) {
              dt.push(t - last);
              last = t;
              if (t - start < duration) requestAnimationFrame(frame);
              else {
                dt.shift();
                dt.sort((a, b) => a - b);
                resolve({
                  fps: 1000 / (dt.reduce((a, b) => a + b, 0) / dt.length),
                  p95: dt[Math.floor(dt.length * 0.95)],
                  chunks: game.renderer.chunks.size,
                  position: { ...game.player.pos },
                  visibleChunks: [...game.renderer.chunks.values()].filter(
                    (c) => c.group.visible,
                  ).length,
                  dirty: game.world.dirty.size,
                  visibleDirty: [...game.world.dirty].filter((k) =>
                    game.renderer.chunks.has(k),
                  ).length,
                  pending: game.world.fluidQueue.length,
                  editCounts: { ...game.editCounts },
                  states: game.world.states.size,
                  animatedItems: game.renderer.animatedItemMeshes.size,
                  shaderAnimations: !!game.renderer.animatedAtlas.uniforms,
                  textureVersion: game.renderer.atlas.version,
                  animationCPU:
                    game.atlasCPU.reduce((a, b) => a + b, 0) /
                    game.atlasCPU.length,
                });
              }
            }
            requestAnimationFrame(frame);
          }),
        duration,
      );
    const normal = await sample();
    const flightStart = await page.evaluate(() => {
      game.player.pos.y = 170;
      game.player.prev = { ...game.player.pos };
      game.player.flying = true;
      game.player.yaw = 0;
      game.player.pitch = -0.65;
      return { ...game.player.pos };
    });
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ControlLeft");
    const flight = await sample(6000);
    await page.keyboard.up("ControlLeft");
    await page.keyboard.up("KeyW");
    flight.distance = Math.hypot(
      flight.position.x - flightStart.x,
      flight.position.z - flightStart.z,
    );
    await page.evaluate(() => {
      game.world.randomTick = () => {};
    });
    await page.waitForFunction(
      () =>
        [...game.world.dirty].filter((k) => game.renderer.chunks.has(k))
          .length === 0,
      null,
      { timeout: 120000 },
    );
    const noTicks = await sample();
    await page.evaluate(() => {
      game.renderer.animatedAtlas.update = () => {};
      game.renderer.animatedItemAtlas.update = () => {};
    });
    const noAnimations = await sample();
    await page.evaluate(() => {
      for (const chunk of game.renderer.chunks.values())
        for (const m of chunk.group.children) {
          const t = m.geometry.attributes.biomeTint;
          t.array.fill(1);
          t.needsUpdate = true;
        }
    });
    const noTint = await sample();
    const report = {
      finished: new Date().toISOString(),
      viewport: { width: 1440, height: 900 },
      settling,
      normal,
      flight,
      noTicks,
      noAnimations,
      noTint,
      errors,
    };
    fs.writeFileSync(
      "tests/results/performance-audit-results.json",
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(JSON.stringify(report));
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
