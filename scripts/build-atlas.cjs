// Builds assets/atlas.png, assets/item-atlas.png, assets/atlas.json and
// assets/animations.json from assets/definitions.json in headless Chrome,
// so adding block textures needs no Python imaging library. Mirrors the
// atlas section of scripts/assets.py. Requires `npm start` running.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const root = path.join(__dirname, "..");
(async () => {
  const browser = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
  });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4173/index.html");
  const names = JSON.parse(
    fs.readFileSync(path.join(root, "assets/definitions.json")),
  ).names;
  const result = await page.evaluate(async (names) => {
    const image = (src) =>
      new Promise((done) => {
        const im = new Image();
        im.onload = () => done(im);
        im.onerror = () => done(null);
        im.src = src + "?v=" + Date.now();
      });
    const tile = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 16;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.imageSmoothingEnabled = false;
      return [c, x];
    };
    const multiply = (x, [r, g, b]) => {
      const d = x.getImageData(0, 0, 16, 16);
      for (let i = 0; i < d.data.length; i += 4) {
        d.data[i] = Math.floor((d.data[i] * r) / 255);
        d.data[i + 1] = Math.floor((d.data[i + 1] * g) / 255);
        d.data[i + 2] = Math.floor((d.data[i + 2] * b) / 255);
      }
      x.putImageData(d, 0, 0);
    };
    const grass = [124, 189, 107];
    const leafTints = {
      oak_leaves: [72, 181, 24],
      acacia_leaves: [72, 181, 24],
      birch_leaves: [128, 167, 85],
      spruce_leaves: [97, 153, 97],
    };
    async function load(name, tinted) {
      const [c, x] = tile();
      if (name.startsWith("bed_")) {
        const im = await image("/textures/entity/bed/white.png");
        const [sx, sy, w, h] =
          name === "bed_head_top"
            ? [6, 6, 16, 16]
            : name === "bed_foot_top"
              ? [6, 28, 16, 16]
              : [0, 6, 6, 16];
        x.drawImage(im, sx, sy, w, h, 0, 0, 16, 16);
        return c;
      }
      if (name === "torch_side" || name === "torch_top") {
        const im = await image("/textures/block/torch.png");
        if (name === "torch_side") x.drawImage(im, 7, 6, 2, 10, 0, 0, 16, 16);
        else x.drawImage(im, 7, 6, 2, 2, 0, 0, 16, 16);
        return c;
      }
      if (name.startsWith("chest_")) {
        const skin = await image("/textures/entity/chest/normal.png");
        // The lid is modelled upside down: its visible top is the (28,0)
        // face, and the fronts with the latch shadow are the x=42 column.
        if (name === "chest_top")
          x.drawImage(skin, 28, 0, 14, 14, 0, 0, 16, 16);
        else {
          const x0 = name === "chest_front" ? 42 : 14;
          x.drawImage(skin, x0, 14, 14, 5, 0, 0, 16, 6);
          x.drawImage(skin, x0, 33, 14, 10, 0, 6, 16, 10);
          if (name === "chest_front") x.drawImage(skin, 1, 1, 2, 4, 7, 5, 2, 4);
        }
        return c;
      }
      if (name === "grass_block_side" && tinted) {
        const base = await image("/textures/block/grass_block_side.png"),
          over = await image("/textures/block/grass_block_side_overlay.png"),
          [oc, ox] = tile();
        x.drawImage(base, 0, 0);
        ox.drawImage(over, 0, 0);
        multiply(ox, grass);
        x.drawImage(oc, 0, 0);
        return c;
      }
      const src = await image(`/textures/block/${name}.png`);
      if (!src) {
        console.warn("MISSING", name);
        x.fillStyle = "#f0f";
        x.fillRect(0, 0, 16, 16);
        return c;
      }
      if (src.width === 16) x.drawImage(src, 0, 0);
      else {
        // Nearest-neighbor like Pillow: sample each target pixel's center.
        const full = document.createElement("canvas");
        full.width = src.width;
        full.height = src.width;
        const f = full.getContext("2d", { willReadFrequently: true });
        f.drawImage(src, 0, 0);
        const from = f.getImageData(0, 0, src.width, src.width).data,
          to = x.createImageData(16, 16),
          scale = src.width / 16;
        for (let y = 0; y < 16; y++)
          for (let xx = 0; xx < 16; xx++) {
            const sx = Math.floor((xx + 0.5) * scale),
              sy = Math.floor((y + 0.5) * scale),
              si = (sy * src.width + sx) * 4,
              di = (y * 16 + xx) * 4;
            for (let k = 0; k < 4; k++) to.data[di + k] = from[si + k];
          }
        x.putImageData(to, 0, 0);
      }
      let tint = null;
      if (tinted && (name === "grass_block_top" || name === "short_grass"))
        tint = grass;
      if (tinted && leafTints[name]) tint = leafTints[name];
      if (name === "water_still" || name === "water_flow")
        tint = [63, 118, 228];
      if (tint) multiply(x, tint);
      return c;
    }
    const out = { coords: {}, animations: [] };
    for (const [file, tinted] of [
      ["atlas.png", false],
      ["item-atlas.png", true],
    ]) {
      const atlas = document.createElement("canvas");
      // 32-pixel cells: 256 tiles fit in 512 px, beyond that grow to 1024.
      const size = names.length <= 256 ? 512 : 1024,
        columns = size / 32;
      atlas.width = atlas.height = size;
      const a = atlas.getContext("2d");
      a.imageSmoothingEnabled = false;
      const P = 8;
      for (const [i, name] of names.entries()) {
        const px = (i % columns) * 32 + P,
          py = Math.floor(i / columns) * 32 + P,
          t = await load(name, tinted);
        a.drawImage(t, px, py);
        // Repeat edge pixels into the padding for nearest-neighbor mipmaps.
        a.drawImage(t, 0, 0, 1, 16, px - P, py, P, 16);
        a.drawImage(t, 15, 0, 1, 16, px + 16, py, P, 16);
        a.drawImage(t, 0, 0, 16, 1, px, py - P, 16, P);
        a.drawImage(t, 0, 15, 16, 1, px, py + 16, 16, P);
        for (const [sx, sy, dx, dy] of [
          [0, 0, px - P, py - P],
          [15, 0, px + 16, py - P],
          [0, 15, px - P, py + 16],
          [15, 15, px + 16, py + 16],
        ])
          a.drawImage(t, sx, sy, 1, 1, dx, dy, P, P);
        out.coords[name] = [
          px / size,
          1 - (py + 16) / size,
          (px + 16) / size,
          1 - py / size,
        ];
      }
      out[file] = atlas.toDataURL("image/png");
    }
    for (const name of names) {
      const meta = await fetch(`/textures/block/${name}.png.mcmeta`);
      if (!meta.ok) continue;
      const info = await meta.json().catch(() => null);
      if (info?.animation)
        out.animations.push({
          name,
          animation: info.animation,
          ...(name.startsWith("water_") ? { tint: [63, 118, 228] } : {}),
        });
    }
    return out;
  }, names);
  for (const file of ["atlas.png", "item-atlas.png"])
    fs.writeFileSync(
      path.join(root, "assets", file),
      Buffer.from(result[file].split(",")[1], "base64"),
    );
  fs.writeFileSync(
    path.join(root, "assets/atlas.json"),
    JSON.stringify(result.coords),
  );
  fs.writeFileSync(
    path.join(root, "assets/animations.json"),
    JSON.stringify(result.animations),
  );
  console.log(`Built atlas with ${names.length} tiles`);
  await browser.close();
})();
