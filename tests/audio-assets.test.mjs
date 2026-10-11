import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { blocks } from "../src/blocks.js";
test("every registered block sound has original hit, break and step media, including glass", () => {
  const sounds = JSON.parse(
    fs.readFileSync(new URL("../assets/sounds.json", import.meta.url)),
  );
  for (const type of new Set(blocks.filter(Boolean).map((b) => b.sound))) {
    for (const event of ["hit", "dig", "step"]) {
      const keys = Object.keys(sounds).filter((k) =>
        k.startsWith(event + "." + type + "."),
      );
      assert.ok(
        keys.length >= 3,
        event + "." + type + " must have original variants",
      );
      for (const key of keys) {
        const bytes = fs.readFileSync(
          new URL("../" + sounds[key], import.meta.url),
        );
        assert.equal(
          bytes.subarray(0, 4).toString(),
          "OggS",
          key + " is a valid Ogg media file",
        );
      }
    }
  }
});
