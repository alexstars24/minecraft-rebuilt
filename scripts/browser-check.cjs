require("./browser-policy.cjs")();
const {
  chromium,
} = require("/Users/alexchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async () => {
  const browser = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: [
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("http://127.0.0.1:4173");
  await page.waitForFunction(() => window.game?.renderer?.chunks.size >= 20, {
    timeout: 60000,
  });
  await page.screenshot({ path: "tests/results/title.png" });
  console.log(
    JSON.stringify(
      {
        errors,
        state: await page.evaluate(() => ({
          state: game.ui.state,
          chunks: game.renderer.chunks.size,
          fps: game.fps,
          pos: game.player.pos,
        })),
      },
      null,
      2,
    ),
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
