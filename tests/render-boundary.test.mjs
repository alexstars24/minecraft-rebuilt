import { test } from "node:test";
import assert from "node:assert/strict";
import { blockBoundary } from "../src/block-outline.js";
import { VoxelRenderer } from "../src/render.js";
import * as THREE from "three";
import fs from "node:fs";
import { World } from "../src/world.js";
import { B } from "../src/blocks.js";

const coords = JSON.parse(
  fs.readFileSync(new URL("../assets/atlas.json", import.meta.url)),
);
function meshFixture() {
  const world = new World({ type: "Superflat", randomTickSpeed: 0 });
  for (let z = -1; z <= 1; z++)
    for (let x = -1; x <= 1; x++) world.generate(x, z);
  return {
    world,
    atlas: {},
    coords,
    chunks: new Map(),
    group: new THREE.Group(),
    materials: [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()],
    biomeColors: { tint: () => [1, 1, 1] },
    animatedAtlas: { tileIds: new Map() },
    buildSteps: VoxelRenderer.prototype.buildSteps,
  };
}
test("rendered snow retains all eight heights and does not hide taller faces beside thinner snow", () => {
  const renderer = meshFixture(),
    world = renderer.world;
  for (let x = 0; x < 8; x++) {
    world.set(x, 4, 4, B.SNOW);
    world.setState(x, 4, 4, { layers: x + 1 });
  }
  VoxelRenderer.prototype.build.call(renderer, world.generate(0, 0));
  const positions = [];
  renderer.chunks.get("0,0").group.traverse((node) => {
    if (!node.geometry) return;
    const p = node.geometry.attributes.position;
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) > 4 && p.getZ(i) >= 4 && p.getZ(i) <= 5)
        positions.push([
          p.getX(i),
          p.getY(i),
          p.getZ(i),
          node.geometry.attributes.normal.getX(i),
        ]);
  });
  for (let x = 0; x < 8; x++)
    assert.ok(
      positions.some(
        ([px, y]) => px >= x && px <= x + 1 && y === 4 + (x + 1) / 8,
      ),
    );
  assert.ok(
    positions.some(([x, y, , normalX]) => x === 7 && y === 5 && normalX === -1),
    "the exposed side of eight layers remains visible",
  );
});
test("incremental chunk meshes publish atomically and discard intervening block or state changes", () => {
  for (const edit of ["block", "state", "neighbor"]) {
    const renderer = meshFixture(),
      world = renderer.world;
    world.set(1, 4, 1, B.OAK_SLAB);
    const chunk = world.generate(0, 0),
      task = renderer.buildSteps(chunk);
    assert.equal(task.next().done, false);
    assert.equal(task.next().done, false);
    assert.equal(
      renderer.chunks.size,
      0,
      "unfinished terrain is not displayed",
    );
    if (edit === "block") world.set(1, 4, 1, B.STONE);
    else if (edit === "state") world.setState(1, 4, 1, { half: "double" });
    else world.set(-1, 4, 1, B.STONE);
    let result;
    do {
      result = task.next();
    } while (!result.done);
    assert.equal(result.value, false);
    assert.equal(
      renderer.chunks.size,
      0,
      "a stale build does not replace the view",
    );
    assert.ok(world.dirty.has("0,0"));
    VoxelRenderer.prototype.build.call(renderer, chunk);
    assert.ok(renderer.chunks.has("0,0"), "the updated terrain can be rebuilt");
    assert.ok(!world.dirty.has("0,0"));
    const retained = renderer.chunks.get("0,0");
    world.set(2, 4, 2, B.STONE);
    const replacement = renderer.buildSteps(chunk);
    replacement.next();
    replacement.next();
    assert.equal(
      renderer.chunks.get("0,0"),
      retained,
      "the existing terrain remains visible while its replacement is built",
    );
    assert.equal(retained.group.parent, renderer.group);
    for (const step of replacement) {
    }
    assert.notEqual(renderer.chunks.get("0,0"), retained);
    assert.equal(retained.group.parent, null);
  }
});
test("streaming preserves a partially built chunk until completion without displaying partial geometry", () => {
  const renderer = meshFixture();
  const stream = () =>
    VoxelRenderer.prototype.stream.call(renderer, { x: 0, z: 0 }, 0, 0);
  assert.equal(stream(), 1);
  const job = renderer.meshJob;
  assert.ok(job);
  assert.equal(renderer.chunks.size, 0);
  let passes = 1;
  while (renderer.chunks.size === 0 && passes++ < 500) {
    stream();
    if (!renderer.chunks.size) assert.equal(renderer.meshJob, job);
  }
  assert.ok(renderer.chunks.has("0,0"));
  assert.equal(renderer.meshJob, null);
  assert.ok(passes > 3, "the chunk work spans multiple frames");
});

test("new distant terrain is loaded before recurring distant foliage edits, then those edits are rebuilt", () => {
  const chunks = new Map(),
    built = [],
    dirty = new Set(["3,0"]);
  for (let z = -8; z <= 8; z++)
    for (let x = -8; x <= 8; x++)
      if (x * x + z * z <= 8.6 ** 2 && !(x === 7 && z === 0))
        chunks.set(`${x},${z}`, {
          group: { visible: true, children: [], removeFromParent() {} },
        });
  const renderer = {
    chunks,
    world: {
      dirty,
      chunks: new Map(),
      generate: (x, z) => ({ key: `${x},${z}` }),
    },
    build(ch) {
      built.push(ch.key);
      chunks.set(ch.key, {
        group: { visible: true, children: [], removeFromParent() {} },
      });
      dirty.delete(ch.key);
    },
  };
  VoxelRenderer.prototype.stream.call(renderer, { x: 0, z: 0 }, 8, 0);
  assert.equal(built[0], "7,0");
  VoxelRenderer.prototype.stream.call(renderer, { x: 0, z: 0 }, 8, 0);
  assert.equal(built[1], "3,0");
});

test("damage and selection follow the half slab instead of enclosing an empty half cube", () => {
  const { surface, outline } = blockBoundary([[0, 0, 0, 1, 0.5, 1]]);
  assert.ok(surface.boundingBox.max.y < 0.502);
  assert.equal(outline.attributes.position.count, 24);
  // Side texture covers only the occupied half of block-space UVs.
  const uv = surface.attributes.uv;
  assert.equal(uv.getY(2), 0.5);
  surface.dispose();
  outline.dispose();
});
test("stair boundary has no internal box faces or seam across a coplanar front", () => {
  const { surface, outline } = blockBoundary(
    [
      [0, 0, 0, 1, 0.5, 1],
      [0, 0.5, 0, 1, 1, 0.5],
    ],
    0,
  );
  const positions = surface.attributes.position;
  for (let i = 0; i < positions.count; i += 4) {
    const ys = [0, 1, 2, 3].map((j) => positions.getY(i + j));
    const zs = [0, 1, 2, 3].map((j) => positions.getZ(i + j));
    assert.ok(
      !(ys.every((y) => y === 0.5) && zs.every((z) => z <= 0.5)),
      "no internal horizontal face under upper stair",
    );
  }
  const edges = outline.attributes.position;
  for (let i = 0; i < edges.count; i += 2) {
    assert.ok(
      !(
        edges.getY(i) === 0.5 &&
        edges.getY(i + 1) === 0.5 &&
        edges.getZ(i) === 0 &&
        edges.getZ(i + 1) === 0
      ),
      "no false front seam",
    );
  }
  surface.dispose();
  outline.dispose();
});

test("sloped fluid meshes share identical edge heights, omit internal walls and use rotated original flow UVs", () => {
  const r = meshFixture(),
    w = r.world;
  r.animatedAtlas.tileIds = new Map([
    ["water_still", 0],
    ["water_flow", 1],
  ]);
  for (let x = 14; x <= 18; x++)
    for (let z = 3; z <= 5; z++) w.set(x, 10, z, B.WATER, true, x - 14);
  for (const cx of [0, 1])
    VoxelRenderer.prototype.build.call(r, w.generate(cx, 0));
  const edges = [[], []];
  let slopes = 0,
    rotated = 0,
    internalWalls = 0;
  for (const cx of [0, 1])
    r.chunks.get(`${cx},0`).group.traverse((n) => {
      if (!n.geometry || n.material !== r.materials[1]) return;
      const a = n.geometry.attributes;
      for (let i = 0; i < a.position.count; i++) {
        const x = a.position.getX(i) + cx * 16,
          y = a.position.getY(i),
          z = a.position.getZ(i),
          ny = a.normal.getY(i);
        if (ny === 1 && x === 16 && z >= 4 && z <= 5) edges[cx].push([y, z]);
        if (ny === 1 && x >= 15 && x <= 17 && y < 10.8) slopes++;
        if (
          ny === 1 &&
          a.animationTile.getX(i) === 1 &&
          a.animationUV.getX(i) > 0.1 &&
          a.animationUV.getX(i) < 0.9
        )
          rotated++;
        if (x === 16 && z >= 4 && z <= 5 && Math.abs(a.normal.getX(i)) === 1)
          internalWalls++;
      }
    });
  assert.deepEqual(
    [...new Set(edges[0].map(JSON.stringify))].sort(),
    [...new Set(edges[1].map(JSON.stringify))].sort(),
  );
  assert.ok(slopes);
  assert.ok(rotated);
  assert.equal(internalWalls, 0);
});
test("suspended fluid has a visible underside and source pools keep still texture UVs", () => {
  const r = meshFixture(),
    w = r.world;
  r.animatedAtlas.tileIds = new Map([
    ["water_still", 0],
    ["water_flow", 1],
  ]);
  w.set(4, 10, 4, B.WATER);
  VoxelRenderer.prototype.build.call(r, w.generate(0, 0));
  let bottom = 0,
    still = 0;
  r.chunks.get("0,0").group.traverse((n) => {
    if (!n.geometry || n.material !== r.materials[1]) return;
    const a = n.geometry.attributes;
    for (let i = 0; i < a.position.count; i++) {
      if (a.normal.getY(i) === -1 && a.position.getY(i) === 10) bottom++;
      if (a.normal.getY(i) === 1 && a.animationTile.getX(i) === 0) still++;
    }
  });
  assert.equal(bottom, 4);
  assert.equal(still, 4);
});

test("lava uses opaque depth-writing geometry while water retains translucent geometry", () => {
  const r = meshFixture(),
    w = r.world;
  r.animatedAtlas.tileIds = new Map([
    ["water_still", 0],
    ["water_flow", 1],
    ["lava_still", 2],
    ["lava_flow", 3],
  ]);
  w.set(3, 10, 3, B.WATER);
  w.set(9, 10, 3, B.LAVA);
  VoxelRenderer.prototype.build.call(r, w.generate(0, 0));
  const counts = {
    waterOpaque: 0,
    waterTransparent: 0,
    lavaOpaque: 0,
    lavaTransparent: 0,
  };
  r.chunks.get("0,0").group.traverse((n) => {
    if (!n.geometry) return;
    const a = n.geometry.attributes;
    for (let i = 0; i < a.animationTile.count; i++) {
      const id = a.animationTile.getX(i);
      if (id < 0) continue;
      const material = n.material === r.materials[0] ? "Opaque" : "Transparent";
      counts[(id < 2 ? "water" : "lava") + material]++;
    }
  });
  assert.ok(counts.waterTransparent > 0);
  assert.equal(counts.waterOpaque, 0);
  assert.ok(counts.lavaOpaque > 0);
  assert.equal(counts.lavaTransparent, 0);
});
