import fs from "node:fs";
import { blocks, items } from "../src/blocks.js";
const path = new URL("../assets/definitions.json", import.meta.url);
const previous = JSON.parse(fs.readFileSync(path));
const names = new Set(previous.names);
for (const name of [
  "nether_wart_stage0",
  "nether_wart_stage1",
  "nether_wart_stage2",
  "end_portal_frame_eye",
])
  names.add(name);
for (const block of blocks) {
  if (!block?.texture) continue;
  for (const texture of typeof block.texture === "string"
    ? [block.texture]
    : Object.values(block.texture))
    names.add(texture);
}
fs.writeFileSync(path, JSON.stringify({ blocks, items, names: [...names] }));
console.log(
  `Registered ${blocks.filter(Boolean).length} blocks and ${names.size} texture tiles.`,
);
