import * as THREE from "three";

// The original sprite defines the silhouette; only exposed pixel edges get thickness.
export function spriteGeometry(data, width, height, size = 0.55) {
  const positions = [],
    uvs = [],
    colors = [],
    indices = [],
    depth = size / 16;
  const quad = (vertices, uv, shade = 1) => {
    const start = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      positions.push(...vertices[i]);
      uvs.push(...uv[i]);
      colors.push(shade, shade, shade);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  const z = depth / 2,
    r = size / 2;
  quad(
    [
      [-r, -r, z],
      [r, -r, z],
      [r, r, z],
      [-r, r, z],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  );
  quad(
    [
      [r, -r, -z],
      [-r, -r, -z],
      [-r, r, -z],
      [r, r, -z],
    ],
    [
      [1, 0],
      [0, 0],
      [0, 1],
      [1, 1],
    ],
    0.85,
  );
  const opaque = (x, y) =>
    x >= 0 &&
    y >= 0 &&
    x < width &&
    y < height &&
    data[(y * width + x) * 4 + 3] >= 128;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (!opaque(x, y)) continue;
      const x0 = (x / width - 0.5) * size,
        x1 = ((x + 1) / width - 0.5) * size,
        y1 = (0.5 - y / height) * size,
        y0 = (0.5 - (y + 1) / height) * size,
        uv = Array.from({ length: 4 }, () => [
          (x + 0.5) / width,
          1 - (y + 0.5) / height,
        ]);
      if (!opaque(x - 1, y))
        quad(
          [
            [x0, y0, -z],
            [x0, y0, z],
            [x0, y1, z],
            [x0, y1, -z],
          ],
          uv,
          0.65,
        );
      if (!opaque(x + 1, y))
        quad(
          [
            [x1, y0, z],
            [x1, y0, -z],
            [x1, y1, -z],
            [x1, y1, z],
          ],
          uv,
          0.65,
        );
      if (!opaque(x, y - 1))
        quad(
          [
            [x0, y1, z],
            [x1, y1, z],
            [x1, y1, -z],
            [x0, y1, -z],
          ],
          uv,
          0.9,
        );
      if (!opaque(x, y + 1))
        quad(
          [
            [x0, y0, -z],
            [x1, y0, -z],
            [x1, y0, z],
            [x0, y0, z],
          ],
          uv,
          0.5,
        );
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}
