require("./browser-policy.cjs")();
const enterWorld = require("./enter-world.cjs");
const {
  chromium,
} = require("/Users/alexchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-webgl", "--use-gl=angle", "--use-angle=metal"],
  });
  const report = { started: new Date().toISOString(), passes: [] };
  try {
    for (let pass = 1; pass <= 2; pass++) {
      const context = await browser.newContext({
          viewport: { width: 1280, height: 800 },
        }),
        page = await context.newPage(),
        errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error")
          errors.push(m.text() + " " + m.location().url);
      });
      page.on("response", (r) => {
        if (r.status() >= 400) errors.push(r.status() + " " + r.url());
      });
      await page.goto("http://127.0.0.1:4173");
      await page.waitForFunction(() => window.game?.renderer?.chunks.size > 10);
      await page
        .getByRole("button", { name: "Singleplayer", exact: true })
        .click();
      await page.getByLabel("World Name").fill("Vegetation audit " + pass);
      await page
        .getByRole("button", { name: "Game Mode: Survival", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Game Mode: Hardcore", exact: true })
        .click();
      await page.getByRole("button", { name: "World", exact: true }).click();
      await page
        .getByRole("button", { name: "World Type: Default", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Create New World", exact: true })
        .click();
      await enterWorld(page);
      await page.waitForFunction(() => game.locked);
      const command = async (s) => {
        await page.waitForTimeout(350);
        await page.keyboard.press("Slash");
        await page.locator(".chat-input").fill(s);
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => game.locked);
      };
      await command("/gamerule randomTickSpeed 0");
      await page.evaluate(() => {
        game.entities.clear();
        game.entities.populate = () => {};
        game.world.time = 6000;
        game.settings.music = 0;
        game.player.inventory.slots[0] = { id: 5, count: 64 };
        game.player.inventory.selected = 0;
        game.ui.refreshHUD();
      });
      const aim = async (p, b) => {
        const dx = b[0] + 0.5 - p[0],
          dy = b[1] + 0.5 - (p[1] + 1.62),
          dz = b[2] + 0.5 - p[2];
        const yaw = 180 - (Math.atan2(-dx, -dz) * 180) / Math.PI,
          pitch = (-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
        await command(`/tp @s ${p.join(" ")} ${yaw} ${pitch}`);
        try {
          await page.waitForFunction(
            ([x, y, z]) =>
              game.target?.x === x &&
              game.target?.y === y &&
              game.target?.z === z,
            b,
          );
        } catch (e) {
          console.error(
            JSON.stringify(
              await page.evaluate(() => ({
                target: game.target,
                player: game.player.pos,
                yaw: game.player.yaw,
                pitch: game.player.pitch,
                mode: game.player.mode,
                state: game.ui.state,
              })),
            ),
            "expected",
            b,
          );
          await page.screenshot({ path: "tests/results/vegetation-failure.png" });
          throw e;
        }
      };
      const placed = [];
      for (const [axis, p, b, out] of [
        ["z", [0.5, 4, 0.5], [0, 5, -3], [0, 5, -2]],
        ["x", [3.5, 4, -2.5], [0, 5, -3], [1, 5, -3]],
        ["y", [0.5, 4, 0.5], [0, 3, -2], [0, 4, -2]],
      ]) {
        await page.evaluate((b) => game.world.set(...b, 3), b);
        await aim(p, b);
        await page.mouse.down({ button: "right" });
        await page.mouse.up({ button: "right" });
        await page.waitForFunction((p) => game.world.get(...p) === 5, out);
        const state = await page.evaluate(
          (p) => game.world.states.get(p.join(",")),
          out,
        );
        assert.equal(state.axis, axis);
        placed.push({ axis, position: out });
      }
      // Persistent leaves are placed using the actual block-use action.
      await page.evaluate(() => {
        game.player.inventory.slots[0] = { id: 18, count: 64 };
        game.world.set(5, 5, -3, 3);
      });
      await aim([5.5, 4, 0.5], [5, 5, -3]);
      await page.mouse.down({ button: "right" });
      await page.mouse.up({ button: "right" });
      await page.waitForFunction(() => game.world.get(5, 5, -2) === 18);
      assert.equal(
        await page.evaluate(() => game.world.states.get("5,5,-2").persistent),
        true,
      );
      const leaf = await page.evaluate(async () => {
        const { randomTickBlock } = await import("/src/agriculture.js");
        game.world.set(8, 5, -3, 20);
        game.world.set(8, 6, -3, 21);
        game.world.tick();
        const supported = game.world.states.get("8,6,-3").distance;
        game.world.set(8, 5, -3, 0);
        game.world.tick();
        const orphan = game.world.states.get("8,6,-3").distance;
        const start = game.entities.drops.length;
        randomTickBlock(game.world, 8, 6, -3, 21, () => 0);
        const drops = game.entities.drops
          .slice(start)
          .map((d) => ({ id: d.id, count: d.count }));
        for (let n = 0; n < 20; n++)
          randomTickBlock(game.world, 5, 5, -2, 18, () => 0);
        const persistent = game.world.get(5, 5, -2);
        // Keep rendering in the same process after leaf removal and particle use.
        game.renderer.debris({ x: 5, y: 5, z: -2, id: 18 }, 20);
        return {
          supported,
          orphan,
          removed: game.world.get(8, 6, -3),
          drops,
          persistent,
        };
      });
      assert.equal(leaf.supported, 1);
      assert.equal(leaf.orphan, 7);
      assert.equal(leaf.removed, 0);
      assert.equal(leaf.persistent, 18);
      assert.deepEqual(leaf.drops, [
        { id: 88, count: 1 },
        { id: "stick", count: 1 },
      ]);
      // All species grow through actual inventory items and right-click bone meal.
      const grown = [];
      await page.evaluate(() => {
        game.player.inventory.slots[0] = { id: "bone_meal", count: 64 };
      });
      for (const [sapling, log, x] of [
        [51, 5, 14],
        [87, 17, 22],
        [88, 20, 30],
        [89, 52, 38],
        [90, 64, 46],
      ]) {
        await page.evaluate(
          ([id, x]) => game.world.set(x, 4, 0, id),
          [sapling, x],
        );
        await aim([x + 0.5, 4, 3.5], [x, 4, 0]);
        for (let n = 0; n < 30; n++) {
          if (
            await page.evaluate(
              ([x, log]) => game.world.get(x, 4, 0) === log,
              [x, log],
            )
          )
            break;
          await page.mouse.down({ button: "right" });
          await page.mouse.up({ button: "right" });
          await page.waitForTimeout(260);
        }
        assert.equal(
          await page.evaluate((x) => game.world.get(x, 4, 0), x),
          log,
          "bone meal keeps sapling species",
        );
        grown.push(sapling);
      }
      // Compare sampled colormap values and per-face mesh tint, including soil.
      const colors = await page.evaluate(() => {
        const r = game.renderer,
          w = game.world;
        const plains = r.biomeColors.tint("oak_leaves", 0, 0),
          grass = r.biomeColors.tint("grass_block_top", 0, 0);
        const soil = r.biomeColors.tint("grass_block_side", 0, 0),
          birch = r.biomeColors.tint("birch_leaves", 0, 0);
        w.biome = (x) => (x < 0 ? "Forest" : "Desert");
        r.biomeColors.bind(w);
        const edge = r.biomeColors.tint("oak_leaves", 0, 0),
          forest = r.biomeColors.tint("oak_leaves", -5, 0),
          desert = r.biomeColors.tint("oak_leaves", 5, 0);
        w.set(0, 7, 0, 6);
        r.build(w.generate(0, 0));
        const tint = [];
        for (const m of r.chunks.get("0,0").group.children) {
          const p = m.geometry.attributes.position,
            t = m.geometry.attributes.biomeTint;
          for (let i = 0; i < p.count; i++)
            if (
              p.getY(i) >= 7 &&
              p.getY(i) <= 8 &&
              p.getX(i) >= 0 &&
              p.getX(i) <= 1 &&
              p.getZ(i) >= 0 &&
              p.getZ(i) <= 1
            )
              tint.push([t.getX(i), t.getY(i), t.getZ(i)]);
        }
        w.biome = () => "Plains";
        r.biomeColors.bind(w);
        for (const key of w.chunks.keys()) w.dirty.add(key);
        return { plains, grass, soil, birch, edge, forest, desert, mesh: tint };
      });
      const rgb = (c) => c.map((n) => Math.round(n * 255));
      assert.deepEqual(rgb(colors.plains), [119, 171, 47]);
      assert.deepEqual(rgb(colors.grass), [145, 189, 89]);
      assert.deepEqual(colors.soil, [1, 1, 1]);
      assert.deepEqual(rgb(colors.birch), [128, 167, 85]);
      assert.ok(
        colors.edge[0] > colors.forest[0] && colors.edge[0] < colors.desert[0],
      );
      assert.ok(
        colors.mesh.some((t) =>
          t.every((v, i) => Math.abs(v - colors.edge[i]) < 0.001),
        ),
        "mesh contains the biome tint",
      );
      await command("/tp @s 30 12 18 180 18");
      await page.evaluate(() => {
        game.player.flying = true;
        game.player.inventory.slots[0] = null;
        game.ui.chatLines = [];
        game.ui.refreshHUD();
      });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `tests/results/tree-species-${pass}.png` });
      await page.evaluate(() => {
        game.entities.clear();
        for (const [type, x] of [
          ["cow", 15],
          ["pig", 17],
          ["sheep", 19],
          ["chicken", 21],
          ["zombie", 23],
          ["creeper", 25],
        ]) {
          const m = game.entities.mob(type, { x, y: 4, z: 12 });
          m.yaw = 0;
          m.prevYaw = 0;
          m.group.rotation.y = 0;
          m.wander = 100;
        }
        game.ui.pause();
      });
      await page.evaluate(() => {
        game.player.pos = { x: 20, y: 4, z: 6 };
        game.player.prev = { ...game.player.pos };
        game.player.yaw = Math.PI;
        game.player.pitch = -0.1;
        document.getElementById("screens").style.visibility = "hidden";
        document.getElementById("hud").style.visibility = "hidden";
      });
      await page.waitForTimeout(200);
      await page.screenshot({ path: `tests/results/entity-faces-${pass}.png` });
      await page.evaluate(() => {
        for (const mob of game.entities.mobs) {
          mob.pose.headYaw = mob.prevPose.headYaw = 0.45;
          mob.legs.forEach((leg, k) => {
            const diagonal =
              mob.legs.length === 4 ? k === 0 || k === 3 : k === 0;
            mob.pose.legs[k] = mob.prevPose.legs[k] = diagonal ? 0.5 : -0.5;
          });
        }
      });
      await page.waitForTimeout(100);
      await page.screenshot({ path: `tests/results/entity-stride-${pass}.png` });
      await page.evaluate(() => {
        document.getElementById("screens").style.visibility = "";
        document.getElementById("hud").style.visibility = "";
        game.resume();
      });
      await page.waitForFunction(() => game.locked);
      for (let n = 0; n < 6; n++) {
        await page.keyboard.press("KeyE");
        await page.waitForTimeout(30);
        await page.keyboard.press(n % 2 ? "Escape" : "KeyE");
        await page.waitForFunction(() => game.locked);
        const before = await page.evaluate(
          () => game.renderer.camera.rotation.y,
        );
        await page.mouse.move(300 + n * 45, 370);
        await page.waitForTimeout(70);
        assert.notEqual(
          await page.evaluate(() => game.renderer.camera.rotation.y),
          before,
        );
      }
      await page.evaluate(() => game.save(true));
      const saved = await page.evaluate(async () => {
        const { loadWorld } = await import("/src/storage.js");
        const s = await loadWorld(game.world.meta.id);
        return s.states;
      });
      assert.ok(saved.some(([k, s]) => k === "5,5,-2" && s.persistent));
      for (const p of placed)
        assert.ok(
          saved.some(
            ([k, s]) => k === p.position.join(",") && s.axis === p.axis,
          ),
        );
      assert.deepEqual(errors, []);
      report.passes.push({
        pass,
        placed,
        leaf,
        grown,
        colors: {
          ...colors,
          meshVertices: colors.mesh.length,
          mesh: undefined,
        },
        inventoryTransitions: 6,
        errors,
      });
      console.log("Vegetation pass", pass, "PASS");
      await context.close();
    }
    report.finished = new Date().toISOString();
    fs.writeFileSync(
      "tests/results/vegetation-audit-results.json",
      JSON.stringify(report, null, 2),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
