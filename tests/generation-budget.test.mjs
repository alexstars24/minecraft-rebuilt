import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { B } from "../src/blocks.js";
import { lightingSteps, computeLighting } from "../src/lighting.js";

test("generation yields without publishing partial terrain, preserving all dimensions and seeds", () => {
  for (const dimension of ["overworld", "nether", "end"])
    for (const seed of ["latency-audit", "second-audit"]) {
      const synchronous = new World({ seed, dimension }),
        cooperative = new World({ seed, dimension });
      const task = cooperative.generateSteps(-1, 0);
      for (let n = 0; n < 8; n++) {
        assert.equal(task.next().done, false);
        assert.equal(cooperative.chunks.has("-1,0"), false);
      }
      let result;
      do {
        result = task.next();
      } while (!result.done);
      assert.deepEqual(result.value.data, synchronous.generate(-1, 0).data);
      assert.deepEqual(cooperative.states, synchronous.states);
      assert.deepEqual(cooperative.containers, synchronous.containers);
      assert.equal(cooperative.generationJobs.size, 0);
    }
});

test("collision or editing can finish a pending chunk safely and interrupted work resumes", () => {
  for (const dimension of ["overworld", "nether", "end"]) {
    const w = new World({ seed: "budget-edit", dimension });
    const task = w.generateSteps(1, 0);
    task.next();
    task.next();
    w.set(17, 60, 1, B.DIAMOND_BLOCK);
    let step;
    do {
      step = task.next();
    } while (!step.done);
    assert.equal(w.get(17, 60, 1), B.DIAMOND_BLOCK);
    assert.equal(step.value, w.generate(1, 0));
    const interrupted = w.generateSteps(2, 0);
    interrupted.next();
    interrupted.return();
    assert.equal(w.chunks.has("2,0"), false);
    assert.ok(w.generate(2, 0));
    assert.equal(w.generationJobs.size, 0);
  }
});

test("lighting reuses valid results and rebuilds after adjacent emission edits", () => {
  const w = new World({ type: "Superflat" }),
    c = w.generate(0, 0);
  computeLighting(c, w);
  const first = c.sky;
  assert.equal(lightingSteps(c, w).next().done, true);
  assert.equal(c.sky, first);
  w.set(-1, 4, 1, B.TORCH);
  assert.equal(lightingSteps(c, w).next().done, false);
  computeLighting(c, w);
  assert.notEqual(c.sky, first);
  assert.ok(w.blockLightAt(0, 4, 1) > 0);
});

test("streaming abandons distant unfinished generation and a later request rebuilds it", async () => {
  const { VoxelRenderer } = await import("../src/render.js");
  const w = new World({ seed: "abandoned-job", dimension: "nether" });
  const distant = w.generateSteps(30, 30);
  distant.next();
  const renderer = { world: w, chunks: new Map(), build() {} };
  VoxelRenderer.prototype.stream.call(renderer, { x: 0, z: 0 }, 0, 0);
  assert.equal(w.generationJobs.has("30,30"), false);
  let result;
  do {
    result = distant.next();
  } while (!result.done);
  assert.ok(result.value);
  assert.equal(w.generationJobs.has("30,30"), false);
  assert.deepEqual(result.value.data, new World(w.meta).generate(30, 30).data);
});

test("lighting cache rejects an evicted neighbor even when its replacement has the same version", () => {
  const w = new World({ type: "Superflat" }),
    c = w.generate(0, 0);
  w.set(-1, 4, 1, B.TORCH);
  computeLighting(c, w);
  assert.ok(w.blockLightAt(0, 4, 1) > 0);
  const previous = w.generate(-1, 0);
  w.chunks.delete("-1,0");
  w.set(-1, 4, 1, B.AIR);
  assert.equal(w.generate(-1, 0).version, previous.version);
  assert.equal(lightingSteps(c, w).next().done, false);
  computeLighting(c, w);
  assert.equal(w.blockLightAt(0, 4, 1), 0);
});
