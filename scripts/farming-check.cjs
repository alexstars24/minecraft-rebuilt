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
    }),
    errors = [],
    failed = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(r.url());
  });
  page.setDefaultTimeout(15000);
  try {
    await page.goto("http://127.0.0.1:4173");
    await page.waitForFunction(() => window.game?.renderer?.chunks.size >= 10);
    await page
      .getByRole("button", { name: "Singleplayer", exact: true })
      .click();
    await page.getByLabel("World Name").fill("Farming and breeding regression");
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
    const command = async (text) => {
      console.log(text);
      await page.keyboard.press("Slash");
      await page.locator(".chat-input").fill(text);
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => game.locked);
      await page.waitForTimeout(400);
    };
    const use = async () => {
      await page.mouse.down({ button: "right" });
      await page.mouse.up({ button: "right" });
      await page.waitForTimeout(280);
    };
    for (const [id, count] of [
      ["wooden_hoe", 1],
      ["wheat_seeds", 6],
      ["bone_meal", 64],
      ["potato", 4],
      ["carrot", 4],
      ["beetroot_seeds", 4],
      ["wheat", 6],
      ["furnace", 1],
      ["coal", 1],
    ])
      await command(`/give @s ${id} ${count}`);
    await command("/gamerule randomTickSpeed 0");
    await command("/tp @s 0.5 4 0.5 180 45");
    await page.keyboard.press("Digit1");
    const soil = await page.evaluate(() => ({
      x: game.target.x,
      y: game.target.y,
      z: game.target.z,
    }));
    await use();
    assert.equal(
      await page.evaluate((p) => game.world.get(p.x, p.y, p.z), soil),
      49,
    );
    assert.equal(
      await page.evaluate(() => game.player.inventory.held.durability),
      58,
    );
    await page.keyboard.press("Digit2");
    await use();
    const crop = { x: soil.x, y: soil.y + 1, z: soil.z };
    assert.equal(
      await page.evaluate((p) => game.world.get(p.x, p.y, p.z), crop),
      50,
    );
    assert.equal(
      await page.evaluate(
        (p) => game.world.states.get(`${p.x},${p.y},${p.z}`).age,
        crop,
      ),
      0,
    );
    assert.equal(
      await page.evaluate(() => game.player.inventory.held.count),
      5,
    );
    await page.screenshot({ path: "tests/results/crop-seedling.png" });
    await page.keyboard.press("Digit3");
    await page.waitForFunction(
      (p) =>
        game.target?.x === p.x &&
        game.target?.y === p.y &&
        game.target?.z === p.z,
      crop,
    );
    await use();
    assert.ok(
      await page.evaluate(
        (p) => game.world.states.get(`${p.x},${p.y},${p.z}`).age >= 2,
        crop,
      ),
    );
    for (let i = 0; i < 4; i++) await use();
    assert.equal(
      await page.evaluate(
        (p) => game.world.states.get(`${p.x},${p.y},${p.z}`).age,
        crop,
      ),
      7,
    );
    await command(`/setblock ${soil.x + 1} ${soil.y} ${soil.z} water`);
    // Exercise actual random-tick hydration; growth is independently checked at normal speed in engine tests.
    await command("/gamerule randomTickSpeed 32");
    await page.waitForFunction(
      (p) => game.world.states.get(`${p.x},${p.y},${p.z}`)?.moisture === 7,
      soil,
      { timeout: 60000 },
    );
    await command("/gamerule randomTickSpeed 0");
    await page.screenshot({ path: "tests/results/crop-mature.png" });
    await page.mouse.down({ button: "left" });
    await page.waitForFunction(
      (p) => game.world.get(p.x, p.y, p.z) === 0,
      crop,
    );
    await page.mouse.up({ button: "left" });
    assert.ok(
      await page.evaluate(() =>
        game.entities.drops.some((d) => d.id === "wheat"),
      ),
      "mature wheat harvest",
    );
    await command(`/tp @s ${crop.x + 0.5} 3.9376 ${crop.z + 0.5} 180 0`);
    await page.waitForFunction(
      () =>
        game.player.inventory.slots
          .filter((s) => s?.id === "wheat")
          .reduce((n, s) => n + s.count, 0) >= 7,
    );
    const results = [];
    for (const [index, id] of [
      [4, 83],
      [5, 82],
      [6, 84],
    ]) {
      const x = index * 3,
        z = 0;
      await command(`/tp @s ${x + 0.5} 4 ${z + 0.5} 180 45`);
      await page.keyboard.press("Digit1");
      await use();
      const field = await page.evaluate(() => ({
        x: game.target.x,
        y: game.target.y + 1,
        z: game.target.z,
      }));
      await page.keyboard.press(`Digit${index}`);
      await use();
      assert.equal(
        await page.evaluate((p) => game.world.get(p.x, p.y, p.z), field),
        id,
      );
      await page.keyboard.press("Digit3");
      for (let n = 0; n < 8; n++) await use();
      const age = await page.evaluate(
        (p) => game.world.states.get(`${p.x},${p.y},${p.z}`).age,
        field,
      );
      assert.equal(age, id === 84 ? 3 : 7);
      results.push({ ...field, id, age });
    }
    await command("/summon cow 24.5 4 20.5");
    await command("/summon cow 26.5 4 20.5");
    const cows = await page.evaluate(() =>
      game.entities.mobs
        .filter((m) => m.type === "cow")
        .slice(-2)
        .map((m) => m.group.uuid),
    );
    await page.keyboard.press("Digit7");
    for (const uuid of cows) {
      const pos = await page.evaluate(
        (id) => game.entities.mobs.find((m) => m.group.uuid === id).pos,
        uuid,
      );
      await command(`/tp @s ${pos.x} ${pos.y} ${pos.z + 3} 180 16`);
      await page.waitForFunction(
        (id) => game.mobTarget?.group.uuid === id,
        uuid,
      );
      await use();
      assert.ok(
        await page.evaluate(
          (id) => game.entities.mobs.find((m) => m.group.uuid === id).love > 0,
          uuid,
        ),
      );
    }
    await page.waitForFunction(
      () => game.entities.mobs.some((m) => m.type === "cow" && m.age < 0),
      null,
      { timeout: 15000 },
    );
    await page.screenshot({ path: "tests/results/cow-family.png" });
    const baby = await page.evaluate(() => {
      const m = game.entities.mobs.find((m) => m.type === "cow" && m.age < 0);
      return {
        age: m.age,
        scale: m.group.scale.x,
        uuid: m.group.uuid,
        pos: m.pos,
      };
    });
    assert.equal(baby.scale, 0.5);
    let aimed = false;
    for (const a of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const babyPos = await page.evaluate(
        (id) => game.entities.mobs.find((m) => m.group.uuid === id).pos,
        baby.uuid,
      );
      await command(
        `/tp @s ${babyPos.x + Math.sin(a) * 2.8} ${babyPos.y} ${babyPos.z + Math.cos(a) * 2.8} ${180 - (a * 180) / Math.PI} 21`,
      );
      try {
        await page.waitForFunction(
          (id) => game.mobTarget?.group.uuid === id,
          baby.uuid,
          { timeout: 2000 },
        );
        aimed = true;
        break;
      } catch {}
    }
    assert.ok(aimed, "aim at the baby without a parent blocking the ray");
    const before = await page.evaluate(
      (id) => game.entities.mobs.find((m) => m.group.uuid === id).age,
      baby.uuid,
    );
    await use();
    const after = await page.evaluate(
      (id) => game.entities.mobs.find((m) => m.group.uuid === id).age,
      baby.uuid,
    );
    assert.ok(after > before + 2000, "baby feeding speeds growth");
    await page.keyboard.press("Escape");
    const saved = await page.evaluate(() => ({
      crop: game.world.states.get("12,4,-2"),
      babies: game.entities.mobs.filter((m) => m.age < 0).length,
    }));
    await page.getByRole("button", { name: "Save and Quit to Title" }).click();
    await page
      .getByRole("button", { name: "Singleplayer", exact: true })
      .click();
    await page.getByRole("button", { name: "Play Selected World" }).click();
    await enterWorld(page);
    await page.waitForFunction(() => game.locked);
    assert.equal(
      await page.evaluate(
        () => game.entities.mobs.filter((m) => m.age < 0).length,
      ),
      saved.babies,
    );
    assert.deepEqual(
      await page.evaluate(() => game.world.states.get("12,4,-2")),
      saved.crop,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, []);
    console.log(
      JSON.stringify(
        {
          errors,
          failed,
          crops: results,
          babyGrowth: { before, after },
          fps: await page.evaluate(() => game.fps),
          mobs: await page.evaluate(() => game.entities.mobs.length),
        },
        null,
        2,
      ),
    );
  } catch (error) {
    console.error(error);
    console.log(
      await page
        .evaluate(() => ({
          state: game.ui.state,
          held: game.player.inventory.held,
          target: game.target,
          mob: game.mobTarget?.type,
          pos: game.player.pos,
          errors: document.querySelector("#fatal").textContent,
        }))
        .catch(() => ({})),
    );
    await page.screenshot({ path: "tests/results/farming-failure.png" });
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
