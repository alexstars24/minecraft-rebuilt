const enterWorld = require("./enter-world.cjs");
const {
  chromium,
} = require("playwright-core");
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
  const playing = () =>
    page.waitForFunction(() => game.locked && game.ui.state === "playing");
  const pause = async () => {
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Back to Game", exact: true })
      .waitFor();
  };
  const resume = async () => {
    await page
      .getByRole("button", { name: "Back to Game", exact: true })
      .click();
    await playing();
  };
  try {
    await page.goto("http://127.0.0.1:4173");
    await page.waitForFunction(() => window.game?.renderer?.chunks.size > 10);
    await page
      .getByRole("button", { name: "Singleplayer", exact: true })
      .click();
    await page.getByLabel("World Name").fill("Entity bug audit");
    await page.getByRole("button", { name: "World", exact: true }).click();
    await page.getByRole("button", { name: "World Type: Default" }).click();
    await page.getByRole("button", { name: "Game", exact: true }).click();
    await page.getByRole("button", { name: "Allow Commands: OFF" }).click();
    await page
      .getByRole("button", { name: "Create New World", exact: true })
      .click();
    await enterWorld(page);
    await playing();
    await pause();
    await page.evaluate(() => {
      game.entities.clear();
      game.entities.populate = () => {};
      game.world.time = 18000;
      game.world.meta.randomTickSpeed = 0;
      // Natural spawns could put another animal in front of the test cow.
      game.world.meta.doMobSpawning = false;
      game.player.pos = { x: 8.5, y: 4, z: 12.5 };
      game.player.prev = { ...game.player.pos };
      game.player.yaw = 0;
      game.player.pitch = -0.25;
      const e = game.entities.mob("cow", { x: 8.5, y: 4, z: 8.5 });
      e.yaw = e.prevYaw = 0;
      e.wander = 50;
    });
    await resume();
    await page.waitForTimeout(120);
    assert.equal(
      await page.evaluate(() => game.mobTarget),
      null,
      "Survival cannot target a cow four blocks away",
    );
    await pause();
    await page.evaluate(() => {
      game.player.pos.z = 11;
      game.player.prev = { ...game.player.pos };
    });
    await resume();
    await page.waitForFunction(() => game.mobTarget?.type === "cow");
    await page.mouse.down(); await page.mouse.up(); // no move: moving turns the camera
    await page.waitForTimeout(150);
    assert.ok(
      await page.evaluate(() => game.entities.mobs[0].health < 10),
      "actual click attacks within Survival reach",
    );
    await pause();
    await page.evaluate(() => {
      game.entities.clear();
      game.player.pos = { x: 8.5, y: 4, z: 10.5 };
      game.player.prev = { ...game.player.pos };
      game.player.yaw = 0;
      game.player.pitch = -0.25;
      game.player.attackCooldown = 1;
      for (let x = 6; x <= 11; x++)
        for (let y = 4; y <= 7; y++) game.world.set(x, y, 7, 3);
      const e = game.entities.mob("cow", { x: 8.5, y: 4, z: 8.5 });
      e.yaw = e.prevYaw = 0;
      e.wander = 50;
      e.onGround = true;
    });
    await resume();
    await page.waitForFunction(() => game.mobTarget?.type === "cow");
    await page.mouse.down(); await page.mouse.up(); // no move: moving turns the camera
    await page.waitForTimeout(600);
    report.knockback = await page.evaluate(() => ({
      z: game.entities.mobs[0].pos.z,
      inside: game.entities.collides(
        game.entities.mobs[0],
        game.entities.mobs[0].pos,
      ),
    }));
    assert.ok(report.knockback.z >= 8.449);
    assert.equal(report.knockback.inside, false);
    await pause();
    await page.evaluate(() => {
      game.entities.clear();
      game.player.inventory.slots[0] = {
        id: "iron_sword",
        count: 1,
        durability: 250,
      };
      game.player.inventory.selected = 0;
      game.player.attackCooldown = 1;
      const e = game.entities.mob("cow", { x: 8.5, y: 4, z: 8.5 });
      e.health = 1;
      e.yaw = e.prevYaw = 0;
      e.wander = 50;
      e.onGround = true;
    });
    await resume();
    await page.waitForFunction(() => game.mobTarget?.type === "cow");
    await page.mouse.down(); await page.mouse.up(); // no move: moving turns the camera
    await page.waitForFunction(() => game.entities.mobs[0]?.dead);
    await pause();
    report.death = await page.evaluate(() => ({
      age: game.entities.mobs[0].deathTime,
      roll: game.entities.mobs[0].group.rotation.z,
      drops: game.entities.drops.length,
      xp: game.player.xp,
    }));
    assert.ok(report.death.age < 20);
    assert.ok(report.death.drops > 0);
    await page.screenshot({ path: "tests/results/entity-death.png" });
    await page.getByRole("button", { name: "Save and Quit to Title" }).click();
    await page
      .getByRole("button", { name: "Singleplayer", exact: true })
      .click();
    await page.getByRole("button", { name: "Play Selected World" }).click();
    await enterWorld(page);
    await playing();
    await page.waitForTimeout(1200);
    assert.equal(
      await page.evaluate(
        () => game.entities.mobs.filter((e) => e.type === "cow").length,
      ),
      0,
    );
    assert.equal(
      await page.evaluate(() => game.player.xp),
      report.death.xp,
      "reloading a death does not duplicate XP",
    );
    await page.evaluate(() => {
      game.entities.clear();
      game.entities.populate = () => {};
      const inv = game.player.inventory;
      inv.slots.fill(null);
      inv.slots[0] = { id: "stick", count: 6 };
      inv.slots[1] = { id: 2, count: 8 };
      inv.slots[2] = { id: "wooden_pickaxe", count: 1, durability: 24 };
      inv.slots[3] = { id: "wooden_pickaxe", count: 1, durability: 57 };
      inv.slots[5] = { id: 3, count: 2 };
    });
    await page.keyboard.press("KeyE");
    await page.locator(".inv-panel").waitFor();
    const slot = (i) =>
      page.locator(`[data-area="inventory"][data-index="${i}"]`);
    await slot(1).click({ button: "middle" });
    assert.equal(await page.evaluate(() => game.player.inventory.cursor), null);
    await slot(2).click();
    await slot(3).click();
    assert.equal(
      await page.evaluate(() => game.player.inventory.cursor.durability),
      57,
    );
    assert.equal(
      await page.evaluate(() => game.player.inventory.slots[3].durability),
      24,
    );
    await slot(4).click();
    await slot(5).click();
    await slot(1).click({ button: "right" });
    assert.equal(await page.evaluate(() => game.player.inventory.cursor.id), 2);
    await slot(6).click();
    await slot(0).click({ button: "right" });
    assert.equal(
      await page.evaluate(() => game.player.inventory.cursor.count),
      3,
    );
    await page.mouse.click(10, 10, { button: "right" });
    assert.equal(
      await page.evaluate(() => game.player.inventory.cursor.count),
      2,
    );
    assert.equal(
      await page.evaluate(() =>
        game.entities.drops
          .filter((e) => e.id === "stick")
          .reduce((n, e) => n + e.count, 0),
      ),
      1,
    );
    await page.mouse.click(10, 10);
    assert.equal(await page.evaluate(() => game.player.inventory.cursor), null);
    assert.equal(
      await page.evaluate(() =>
        game.entities.drops
          .filter((e) => e.id === "stick")
          .reduce((n, e) => n + e.count, 0),
      ),
      3,
    );
    await page.keyboard.press("KeyE");
    await playing();
    report.inventoryGestures = true;
    await pause();
    report.lighting = await page.evaluate(() => {
      game.entities.clear();
      game.player.mode = "Creative";
      const e = game.entities.mob("cow", { x: 20.5, y: 4, z: 20.5 });
      e.yaw = e.prevYaw = 0;
      e.wander = 50;
      game.player.pos = { x: 20.5, y: 4, z: 24 };
      game.player.prev = { ...game.player.pos };
      game.player.yaw = 0;
      game.player.pitch = -0.1;
      for (let x = 17; x <= 24; x++)
        for (let z = 17; z <= 24; z++)
          for (let y = 4; y <= 8; y++)
            if (x === 17 || x === 24 || z === 17 || z === 24 || y === 8)
              game.world.set(x, y, z, 3);
      game.renderer.build(game.world.generate(1, 1));
      game.entities.render(1);
      const dark = {
        sky: e.lighting.entitySky.value,
        block: e.lighting.entityBlock.value,
      };
      game.world.set(20, 4, 21, 39);
      game.renderer.build(game.world.generate(1, 1));
      game.entities.render(1);
      return {
        dark,
        torch: {
          sky: e.lighting.entitySky.value,
          block: e.lighting.entityBlock.value,
        },
        shadowVertices: e.shadow.mesh.geometry.attributes.position.count,
      };
    });
    assert.equal(report.lighting.dark.sky, 0);
    assert.equal(report.lighting.dark.block, 0);
    assert.equal(report.lighting.torch.sky, 0);
    assert.ok(report.lighting.torch.block > 0.5);
    assert.ok(report.lighting.shadowVertices > 0);
    await page.evaluate(() => {
      document.getElementById("screens").style.visibility = "hidden";
      game.ui.chatLines = [];
      game.ui.refreshHUD();
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: "tests/results/entity-torch-shadow.png" });
    await page.evaluate(() => {
      document.getElementById("screens").style.visibility = "";
    });
    await page.getByRole("button", { name: "Options...", exact: true }).click();
    await page
      .getByRole("button", { name: "Video Settings...", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Entity Shadows: ON", exact: true })
      .click();
    assert.equal(await page.evaluate(() => game.settings.entityShadows), false);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await resume();
    await page.keyboard.press("KeyE");
    await page.locator(".inv-panel").waitFor();
    await page.keyboard.press("KeyE");
    await playing();
    const yaw = await page.evaluate(() => game.player.yaw);
    await page.mouse.move(700, 400);
    await page.mouse.move(745, 415);
    await page.waitForTimeout(120);
    assert.ok(
      Math.abs((await page.evaluate(() => game.player.yaw)) - yaw) > 0.01,
      "inventory exit restores real mouse look",
    );
    report.errors = errors;
    report.finished = new Date().toISOString();
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "tests/results/entity-audit-results.json",
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report, null, 2));
  } catch (e) {
    console.log(
      "Failure state",
      await page
        .evaluate(() => ({
          state: game.ui.state,
          locked: game.locked,
          player: {
            pos: game.player.pos,
            yaw: game.player.yaw,
            pitch: game.player.pitch,
          },
          mobs: game.entities.mobs.map((m) => ({
            type: m.type,
            pos: m.pos,
            health: m.health,
            dead: m.dead,
          })),
          target: game.mobTarget?.type,
          errors: [],
        }))
        .catch(() => null),
    );
    console.log("Runtime errors", errors);
    await page.screenshot({ path: "tests/results/entity-failure.png" }).catch(() => {});
    throw e;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
