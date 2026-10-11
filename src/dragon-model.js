import * as THREE from "three";
import { skinBox } from "./render.js";

// Independently built articulated mesh, using the supplied original skin.
// Measurements and UV regions were chosen by inspecting the image and visuals.
export function dragonModel(renderer) {
  const root = new THREE.Group(),
    skin = renderer.texture("textures/entity/enderdragon/dragon.png"),
    eyes = renderer.texture("textures/entity/enderdragon/dragon_eyes.png"),
    neck = [],
    tail = [],
    wings = [],
    limbs = [],
    materials = [];
  const box = (parent, dims, uv, pixels, pos, eye = false) => {
    const m = skinBox(...dims, eye ? eyes : skin, ...uv, pixels, 256, 256);
    m.geometry.rotateY(Math.PI);
    // Dragon surfaces remain readable in the End's very low ambient light.
    m.material.color.setScalar(1);
    m.material.emissive.setScalar(eye ? 1 : 0.16);
    m.material.emissiveMap = eye ? eyes : skin;
    if (eye) {
      m.material.emissiveMap = eyes;
      m.material.transparent = true;
    }
    m.position.set(...pos);
    parent.add(m);
    materials.push(m.material);
    return m;
  };
  box(root, [3, 3, 8], [0, 0], [24, 24, 64], [0, 0, 0]);
  for (let i = 0; i < 5; i++) {
    const joint = new THREE.Group();
    root.add(joint);
    box(joint, [1.25, 1.25, 1.25], [192, 104], [10, 10, 10], [0, 0, 0]);
    box(joint, [0.25, 0.65, 0.35], [0, 0], [2, 6, 3], [0, 0.85, 0]);
    neck.push(joint);
  }
  const head = new THREE.Group();
  root.add(head);
  box(head, [2, 2, 2], [112, 30], [16, 16, 16], [0, 0, 0]);
  box(head, [2, 2, 2], [112, 30], [16, 16, 16], [0, 0, 0], true);
  box(head, [1.5, 0.625, 2], [176, 44], [12, 5, 16], [0, -0.3, -1.7]);
  const jaw = new THREE.Group();
  head.add(jaw);
  jaw.position.set(0, -0.75, -0.7);
  box(jaw, [1.5, 0.5, 2], [176, 65], [12, 4, 16], [0, 0, -1]);
  for (const side of [-1, 1])
    box(head, [0.25, 1, 0.25], [0, 0], [2, 8, 2], [side * 0.7, 1.5, 0.5]);
  for (let i = 0; i < 12; i++) {
    const joint = new THREE.Group();
    root.add(joint);
    const size = 1.25 - i * 0.06;
    box(joint, [size, size, 1.5], [192, 104], [10, 10, 10], [0, 0, 0]);
    box(joint, [0.2, 0.5, 0.3], [0, 0], [2, 5, 3], [0, size / 2 + 0.25, 0]);
    tail.push(joint);
  }
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 1.5, 0.5, -2.5);
    root.add(shoulder);
    const elbow = new THREE.Group();
    elbow.position.x = side * 4;
    shoulder.add(elbow);
    box(shoulder, [4, 0.35, 0.35], [112, 88], [32, 3, 3], [side * 2, 0, 0]);
    box(elbow, [8, 0.2, 0.2], [112, 136], [64, 2, 2], [side * 4, 0, 0]);
    // Thin double-sided membranes. Original wing pattern, independently posed.
    const membrane = (parent, points, rect) => {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(points.flat(), 3),
      );
      const [u0, v0, u1, v1] = rect;
      geom.setAttribute(
        "uv",
        new THREE.Float32BufferAttribute(
          [
            u0 / 256,
            1 - v0 / 256,
            u1 / 256,
            1 - v0 / 256,
            u1 / 256,
            1 - v1 / 256,
            u0 / 256,
            1 - v1 / 256,
          ],
          2,
        ),
      );
      geom.setIndex([0, 1, 2, 0, 2, 3]);
      geom.computeVertexNormals();
      const mat = new THREE.MeshLambertMaterial({
        map: skin,
        side: THREE.DoubleSide,
        alphaTest: 0.1,
        emissive: 0x202020,
      });
      materials.push(mat);
      const mesh = new THREE.Mesh(geom, mat);
      parent.add(mesh);
    };
    membrane(
      shoulder,
      [
        [0, 0, 0],
        [side * 4, 0, 0],
        [side * 4, 0, 6],
        [0, 0, 4],
      ],
      [0, 104, 56, 149],
    );
    membrane(
      elbow,
      [
        [0, 0, 0],
        [side * 8, 0, 0],
        [side * 6, 0, 9],
        [0, 0, 6],
      ],
      [0, 150, 56, 200],
    );
    wings.push({ side, shoulder, elbow });
    for (const front of [true, false]) {
      const limb = new THREE.Group();
      limb.position.set(side * 1.2, -1, front ? -2 : 2.8);
      root.add(limb);
      box(limb, [0.7, 2, 0.7], [0, 0], [6, 16, 6], [0, -0.8, 0]);
      box(limb, [0.8, 0.6, 1.5], [0, 0], [6, 5, 12], [0, -1.8, -0.4]);
      limbs.push(limb);
    }
  }
  return { group: root, head, jaw, neck, tail, wings, limbs, materials };
}

export function poseDragon(model, ticks, perched, turning, hurt = false) {
  const phase = ticks * (perched ? 0.15 : 0.34),
    wave = Math.sin(phase);
  for (const { side, shoulder, elbow } of model.wings) {
    shoulder.rotation.z =
      side * (perched ? 0.6 + wave * 0.04 : 0.25 + wave * 0.65);
    shoulder.rotation.y = -side * (perched ? 0.6 : 0.1);
    elbow.rotation.y =
      -side * (perched ? 1.3 : 0.2 + Math.sin(phase + 0.8) * 0.15);
  }
  model.neck.forEach((part, i) => {
    part.position.set(
      Math.sin(i * 0.5 + phase * 0.4) * 0.15 + turning * (i + 1) * 0.5,
      -0.15 - i * 0.13,
      -4 - i * 0.75,
    );
    part.rotation.y = turning * (i + 1) * 0.08;
  });
  model.head.position.set(turning * 2.5, -1, -8);
  model.head.rotation.y = turning * 0.4;
  model.jaw.rotation.x = perched ? 0.12 + Math.max(0, wave) * 0.25 : 0.08;
  model.tail.forEach((part, i) => {
    part.position.set(
      Math.sin(phase * 0.5 - i * 0.4) * (0.2 + i * 0.08) - turning * i * 0.6,
      -i * 0.02,
      4.5 + i * 1.3,
    );
    part.rotation.y = Math.sin(phase * 0.5 - i * 0.4) * 0.1 - turning * 0.15;
  });
  model.limbs.forEach(
    (part) => (part.rotation.x = perched ? -0.1 : 0.8 + wave * 0.08),
  );
  model.materials.forEach((mat) => mat.color.set(hurt ? 0xff8888 : 0xffffff));
}

export function crystalModel(renderer, base = true) {
  const group = new THREE.Group(),
    cubes = [],
    tex = renderer.texture("textures/entity/end_crystal/end_crystal.png");
  const cube = (size, u) => {
    const m = skinBox(size, size, size, tex, u, 0, [8, 8, 8], 64, 32);
    m.material.dispose();
    m.material = new THREE.MeshBasicMaterial({
      map: tex,
      alphaTest: 0.05,
      side: THREE.DoubleSide,
    });
    group.add(m);
    cubes.push(m);
    return m;
  };
  cube(1.05, 0);
  cube(0.78, 0);
  cube(0.55, 32);
  if (base) {
    const bed = skinBox(1.5, 0.25, 1.5, tex, 0, 16, [12, 4, 12], 64, 32);
    bed.position.y = 0.125;
    group.add(bed);
  }
  return { group, cubes };
}
