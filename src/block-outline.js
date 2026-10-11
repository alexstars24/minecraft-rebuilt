import * as THREE from "three";

// Build the exposed boundary of a union of axis-aligned block boxes. Keeping
// block-space UVs makes damage pixels line up across slabs and stair faces.
export function blockBoundary(boxes, offset = 0.001) {
  const axes = [0, 1, 2].map((a) =>
    [...new Set(boxes.flatMap((b) => [b[a], b[a + 3]]))].sort((a, b) => a - b),
  );
  const occupied = (x, y, z) => {
    const indices = [x, y, z];
    if (indices.some((i, a) => i < 0 || i >= axes[a].length - 1)) return false;
    const center = indices.map((i, a) => (axes[a][i] + axes[a][i + 1]) / 2);
    return boxes.some((b) => center.every((v, a) => v > b[a] && v < b[a + 3]));
  };
  const corners = [
    [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  ];
  const directions = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const positions = [],
    uvs = [],
    indices = [],
    edges = new Map();
  for (let x = 0; x < axes[0].length - 1; x++)
    for (let y = 0; y < axes[1].length - 1; y++)
      for (let z = 0; z < axes[2].length - 1; z++) {
        if (!occupied(x, y, z)) continue;
        const cell = [x, y, z];
        for (let f = 0; f < 6; f++) {
          const d = directions[f];
          if (occupied(x + d[0], y + d[1], z + d[2])) continue;
          const vertices = corners[f].map((v) =>
            v.map((c, a) => axes[a][cell[a] + c]),
          );
          const start = positions.length / 3;
          for (const [xx, yy, zz] of vertices) {
            positions.push(
              xx + d[0] * offset,
              yy + d[1] * offset,
              zz + d[2] * offset,
            );
            uvs.push(
              f === 0 ? 1 - zz : f === 1 ? zz : f === 5 ? 1 - xx : xx,
              f === 2 ? 1 - zz : f === 3 ? zz : yy,
            );
          }
          indices.push(
            start,
            start + 1,
            start + 2,
            start,
            start + 2,
            start + 3,
          );
          for (let i = 0; i < 4; i++) {
            const a = vertices[i],
              b = vertices[(i + 1) % 4];
            const names = [a.join(","), b.join(",")].sort(),
              key = names.join(";");
            if (!edges.has(key)) edges.set(key, { a, b, normals: new Set() });
            edges.get(key).normals.add(f);
          }
        }
      }
  const surface = new THREE.BufferGeometry();
  surface.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  surface.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  surface.setIndex(indices);
  surface.computeBoundingBox();
  surface.computeBoundingSphere();
  const outline = new THREE.BufferGeometry();
  outline.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [...edges.values()]
        .filter((e) => e.normals.size > 1)
        .flatMap(({ a, b, normals }) => {
          const out = [0, 1, 2].map(
            (axis) =>
              [...normals].reduce((n, f) => n + directions[f][axis], 0) *
              offset,
          );
          return [
            ...a.map((v, axis) => v + out[axis]),
            ...b.map((v, axis) => v + out[axis]),
          ];
        }),
      3,
    ),
  );
  outline.computeBoundingSphere();
  return { surface, outline };
}
