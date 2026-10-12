// Regenerates 3D block icons in assets/icons/ using scripts/icon-renderer.html.
// Requires `npm start` running. Flat sprites (plants, doors, panes) are kept.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    args: ["--enable-webgl", "--use-gl=angle", "--use-angle=metal"],
  });
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:4173/scripts/icon-renderer.html");
  await page.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const icons = await page.evaluate(async () => {
    const out = [];
    for (const b of window.iconBlocks)
      out.push([b.id, await window.renderIcon(b)]);
    return out;
  });
  const dir = path.join(__dirname, "..", "assets", "icons");
  let written = 0;
  for (const [id, url] of icons) {
    if (!url) continue;
    fs.writeFileSync(
      path.join(dir, id + ".png"),
      Buffer.from(url.split(",")[1], "base64"),
    );
    written++;
  }
  console.log(`Rendered ${written} block icons`, errors.length ? errors : "");
  await browser.close();
  if (errors.length) process.exit(1);
})();
