import * as THREE from "three";
import "./fog.js";
import { blocks, B, faceTexture, items } from "./blocks.js";
import { SIZE, MIN_Y, MAX_Y, chunkKey, index } from "./world.js";
import { lightingSteps, sampleChunkLight } from "./lighting.js";
import { Avatar } from "./avatar.js";
import { fluidAtPoint, fluidCorners, fluidFlow } from "./fluid-surface.js";
import { boxesFor, stateAt, raycastWorld, rotatePoint } from "./shapes.js";
import { endPortalMaterial } from "./end-portal-render.js";
import { AnimatedAtlas } from "./texture-animation.js";
import { spriteGeometry } from "./item-model.js";
import { crops, cropTexture } from "./agriculture.js";
import { blockBoundary } from "./block-outline.js";
import { BiomeColors, logUV } from "./biome-colors.js";
import { SkyEnvironment } from "./sky.js";
import { snowLayers } from "./snow-state.js";
import { WeatherRenderer } from "./weather-render.js";
import { FallingBlockRenderer } from "./falling-render.js";
import { torchPoint } from "./torches.js";
const dirs = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const faces = [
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
const shades = [0.8, 0.8, 1, 0.5, 0.6, 0.6];
function geometry(a) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(a.p, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(a.n, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(a.u, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(a.c, 3));
  g.setAttribute("biomeTint", new THREE.Float32BufferAttribute(a.t, 3));
  g.setAttribute("animationTile", new THREE.Float32BufferAttribute(a.ai, 1));
  g.setAttribute("animationUV", new THREE.Float32BufferAttribute(a.au, 2));
  g.setAttribute("skyLight", new THREE.Float32BufferAttribute(a.s, 1));
  g.setAttribute("blockLight", new THREE.Float32BufferAttribute(a.b, 1));
  g.setIndex(a.i);
  g.computeBoundingSphere();
  return g;
}
// Rotates a face index (+x, -x, +y, -y, +z, -z) by a block's facing.
function turnFace(face, facing = 0) {
  for (let i = 0; i < facing; i++) face = [4, 5, 2, 3, 1, 0][face];
  return face;
}
export class VoxelRenderer {
  constructor(canvas, settings) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, settings.resolution || 1.5),
    );
    this.lastSmoothLighting = settings.smoothLighting;
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#80afff");
    this.scene.fog = new THREE.Fog("#b6d5ff", 70, 125);
    this.camera = new THREE.PerspectiveCamera(
      settings.fov || 70,
      innerWidth / innerHeight,
      0.04,
      1200,
    );
    this.camera.rotation.order = "YXZ";
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.fallingRenderer = new FallingBlockRenderer(this);
    this.materials = [];
    this.chunks = new Map();
    this.light = new THREE.HemisphereLight(0xffffff, 0xffffff, 2);
    this.scene.add(this.light);
    this.particles = [];
    this.texLoader = new THREE.TextureLoader();
    this.world = null;
    this.selection = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.003, 1.003, 1.003)),
      new THREE.LineBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.55,
      }),
    );
    this.selection.visible = false;
    this.scene.add(this.selection);
    this.cracks = new THREE.Mesh(
      new THREE.BoxGeometry(1.005, 1.005, 1.005),
      new THREE.ShaderMaterial({
        uniforms: { damageTexture: { value: null } },
        vertexShader: `varying vec2 damageUV;
          void main() { damageUV = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform sampler2D damageTexture; varying vec2 damageUV;
          void main() { vec4 damage = texture2D(damageTexture, damageUV);
            if (damage.a < 0.01) discard; gl_FragColor = damage; }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.SrcColorFactor,
        blendEquation: THREE.AddEquation,
      }),
    );
    this.cracks.visible = false;
    this.scene.add(this.cracks);
    this.handScene = new THREE.Scene();
    this.handCamera = new THREE.PerspectiveCamera(
      70,
      innerWidth / innerHeight,
      0.01,
      10,
    );
    this.handLight = new THREE.HemisphereLight(0xffffff, 0x888888, 2);
    this.handScene.add(this.handLight);
    this.hand = new THREE.Group();
    this.handScene.add(this.hand);
    this.hand.position.set(0.52, -0.48, -0.75);
    this.hand.rotation.set(-0.15, -0.4, 0.05);
    const skin = this.texture("textures/entity/player/wide/steve.png");
    const arm = skinBox(
      4 / 16,
      12 / 16,
      4 / 16,
      skin,
      40,
      16,
      [4, 12, 4],
      64,
      64,
    );
    arm.rotation.set(-0.35, 0, Math.PI - 0.25);
    arm.position.set(0.12, -0.16, 0);
    this.hand.add(arm);
    this.arm = arm;
    this.avatar = new Avatar(skin);
    this.avatar.group.visible = false;
    this.scene.add(this.avatar.group);
    this.avatarTexture = skin;
    this.held = null;
    this.heldId = null;
    this.swing = 0;
    this.cameraBob = 0;
    this.bobAmount = 0;
    this.lastViewPosition = null;
    this.environment = new SkyEnvironment((path) => this.texture(path));
    this.sky = this.environment.sky;
    this.sun = this.environment.sun;
    this.moon = this.environment.moon;
    this.stars = this.environment.stars;
    this.clouds = this.environment.clouds;
    this.cloudmat = this.environment.cloudMaterial;
    this.scene.add(this.sky, this.clouds);
    this.weatherRenderer = new WeatherRenderer((path) => this.texture(path));
    this.rain = this.weatherRenderer.rain;
    this.scene.add(this.weatherRenderer.group);
    window.addEventListener("resize", () => {
      this.renderer.setSize(innerWidth, innerHeight);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.handCamera.aspect = innerWidth / innerHeight;
      this.handCamera.updateProjectionMatrix();
    });
  }
  texture(path) {
    this.textureCache ??= new Map();
    if (this.textureCache.has(path)) return this.textureCache.get(path);
    const t = this.texLoader.load(path);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    this.textureCache.set(path, t);
    return t;
  }
  async init() {
    const [atlas, json, itemAtlas, palette] = await Promise.all([
      this.texLoader.loadAsync("assets/atlas.png"),
      fetch("assets/atlas.json").then((r) => r.json()),
      this.texLoader.loadAsync("assets/item-atlas.png"),
      fetch("assets/biome-colors.json").then((r) => r.json()),
    ]);
    atlas.magFilter = THREE.NearestFilter;
    atlas.minFilter = THREE.NearestMipmapLinearFilter;
    atlas.colorSpace = THREE.SRGBColorSpace;
    this.atlas = atlas;
    itemAtlas.magFilter = THREE.NearestFilter;
    itemAtlas.minFilter = THREE.NearestMipmapLinearFilter;
    itemAtlas.colorSpace = THREE.SRGBColorSpace;
    this.itemAtlas = itemAtlas;
    this.biomeColors = new BiomeColors(palette);
    this.coords = json;
    this.animatedAtlas = new AnimatedAtlas(atlas, json);
    this.animatedItemAtlas = new AnimatedAtlas(itemAtlas, json);
    await Promise.all([
      this.environment.init(),
      this.animatedAtlas.init(),
      this.animatedItemAtlas.init(),
    ]);
    this.animatedItemMeshes = new Set();
    const animatedTiles = new Set(
      this.animatedItemAtlas.entries.map((e) => e.name),
    );
    this.animatedItemIds = new Set(
      blocks
        .filter(
          (b) =>
            b?.texture &&
            (typeof b.texture === "string"
              ? [b.texture]
              : Object.values(b.texture)
            ).some((tile) => animatedTiles.has(tile)),
        )
        .map((b) => b.id),
    );
    this.animationTime = 0;
    this.opaque = new THREE.MeshBasicMaterial({
      map: atlas,
      vertexColors: true,
      alphaTest: 0.4,
    });
    this.transparent = new THREE.MeshBasicMaterial({
      map: atlas,
      vertexColors: true,
      transparent: true,
      // Water's own texture alpha sets its translucency, as in Java.
      opacity: 1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.materials = [this.opaque, this.transparent];
    this.portalMaterial = this.transparent.clone();
    this.portalMaterial.opacity = 0.8;
    this.materials.push(this.portalMaterial);
    this.sunlight = { value: 1 };
    this.ambient = { value: 0.025 };
    this.brightness = { value: this.settings.brightness ?? 0.5 };
    for (const material of this.materials) {
      material.onBeforeCompile = (shader) => {
        shader.uniforms.sunlight = this.sunlight;
        shader.uniforms.brightness = this.brightness;
        shader.uniforms.dimensionAmbient = this.ambient;
        shader.vertexShader =
          "attribute float skyLight;attribute float blockLight;attribute vec3 biomeTint;varying vec3 vBiomeTint;varying float vSkyLight;varying float vBlockLight;\n" +
          shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvSkyLight=skyLight;vBlockLight=blockLight;vBiomeTint=biomeTint;",
        );
        shader.fragmentShader =
          "uniform float sunlight,brightness,dimensionAmbient;varying vec3 vBiomeTint;varying float vSkyLight;varying float vBlockLight;\n" +
          shader.fragmentShader;
        // The original art and tint values multiply in encoded RGB space.
        // Apply that before the existing linear-space lighting and fog.
        const mapAndTint =
          "#include <map_fragment>\n#include <alphatest_fragment>\nif(any(lessThan(vBiomeTint, vec3(0.999)))) diffuseColor.rgb = sRGBTransferEOTF(vec4(sRGBTransferOETF(vec4(diffuseColor.rgb, 1.0)).rgb * vBiomeTint, 1.0)).rgb;";
        // Discard transparent leaf holes before the color-space work.
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          mapAndTint,
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <color_fragment>",
          "#include <color_fragment>\nvec3 illumination=max(vec3(dimensionAmbient), max(vec3(pow(vSkyLight, 1.4)*sunlight), vec3(pow(vBlockLight, 1.4))*vec3(1.0,0.82,0.62))); diffuseColor.rgb *= mix(illumination, 1.0-pow(1.0-illumination,vec3(4.0)), brightness);",
        );
        this.animatedAtlas.shader(shader);
      };
    }
    this.destroyTextures = Array.from({ length: 10 }, (_, i) =>
      this.texture(`textures/block/destroy_stage_${i}.png`),
    );
    this.endMaterial = endPortalMaterial((path) => this.texture(path));
    this.materials.push(this.endMaterial);
    // The supplied grayscale values encode a multiplicative damage overlay.
    for (const texture of this.destroyTextures)
      texture.colorSpace = THREE.NoColorSpace;
  }
  bind(world) {
    this.fallingRenderer.clear();
    this.meshJob?.iterator.return();
    this.meshJob = null;
    this.world = world;
    if (this.ambient) this.ambient.value = world.type.ambient;
    this.biomeColors.bind(world);
    this.lastViewPosition = null;
    this.bobAmount = 0;
    for (const c of this.chunks.values()) {
      c.group.removeFromParent();
      c.group.children.forEach((m) => m.geometry.dispose());
    }
    this.chunks.clear();
  }
  applySettings() {
    if (this.brightness)
      this.brightness.value = this.settings.brightness ?? 0.5;
    if (this.lastSmoothLighting !== this.settings.smoothLighting) {
      this.lastSmoothLighting = this.settings.smoothLighting;
      for (const key of this.chunks.keys()) this.world.dirty.add(key);
    }
  }
  build(ch) {
    for (const step of this.buildSteps(ch)) {
    }
  }
  *buildSteps(ch) {
    if (!this.atlas) return;
    const world = this.world;
    const neighbors = [];
    for (let z = -1; z <= 1; z++)
      for (let x = -1; x <= 1; x++) {
        const key = chunkKey(ch.cx + x, ch.cz + z);
        if (!world.chunks.has(key)) {
          if (world.generateSteps)
            yield* world.generateSteps(ch.cx + x, ch.cz + z);
          else world.generate(ch.cx + x, ch.cz + z);
          yield;
        }
        neighbors.push(world.chunks.get(key));
      }
    const versions = neighbors.map((c) => c.version);
    const current = () =>
      this.world === world &&
      neighbors.every(
        (c, i) =>
          world.chunks.get(chunkKey(c.cx, c.cz)) === c &&
          c.version === versions[i],
      );
    for (const step of lightingSteps(ch, world)) {
      if (!current()) return false;
      yield;
    }
    let highest = ch.data.length - 1;
    while (highest >= 0 && !ch.data[highest]) highest--;
    const highestY = MIN_Y + Math.floor(highest / 256);
    const sections = Array.from(
      { length: Math.ceil((MAX_Y - MIN_Y + 1) / 16) },
      () =>
        [0, 1, 2, 3].map(() => ({
          p: [],
          n: [],
          u: [],
          c: [],
          t: [],
          ai: [],
          au: [],
          i: [],
          s: [],
          b: [],
        })),
    );
    const wx = ch.cx * 16,
      wz = ch.cz * 16;
    const get = (x, y, z) => {
      if (y < MIN_Y) return 0;
      if (y > MAX_Y) return 0;
      if (x >= 0 && x < 16 && z >= 0 && z < 16) return ch.data[index(x, y, z)];
      return world.get(wx + x, y, wz + z);
    };
    const sampleLight = (x, y, z) => {
      return sampleChunkLight(ch, x - wx, y, z - wz);
    };
    const quad = (
      a,
      vs,
      normal,
      tile,
      light,
      ao = [1, 1, 1, 1],
      sky = 1,
      emission = 0,
      customUV = null,
      tint = null,
    ) => {
      const off = a.p.length / 3,
        [u0, v0, u1, v1] = this.coords[tile] || this.coords.stone,
        uv = [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ];
      tint ??= this.biomeColors.tint(
        tile,
        Math.floor(wx + vs.reduce((n, v) => n + v[0], 0) / 4 - normal[0] * 0.5),
        Math.floor(wz + vs.reduce((n, v) => n + v[2], 0) / 4 - normal[2] * 0.5),
      );
      for (let k = 0; k < 4; k++) {
        a.p.push(...vs[k]);
        a.n.push(...normal);
        a.u.push(...(customUV ? customUV[k] : uv[k]));
        const tileUV = customUV ? customUV[k] : uv[k];
        a.ai.push(this.animatedAtlas.tileIds.get(tile) ?? -1);
        a.au.push((tileUV[0] - u0) / (u1 - u0), (tileUV[1] - v0) / (v1 - v0));
        const c = light * ao[k];
        a.c.push(c, c, c);
        a.t.push(...tint);
        a.s.push(sky);
        a.b.push(emission);
      }
      a.i.push(off, off + 1, off + 2, off, off + 2, off + 3);
    };
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        for (let y = MIN_Y; y <= highestY; y++) {
          const id = get(x, y, z);
          if (!id) continue;
          const arrays = sections[Math.floor((y - MIN_Y) / 16)];
          const b = blocks[id];
          if (!b) continue;
          if (id === B.END_PORTAL) {
            quad(
              arrays[3],
              faces[2].map((v) => [x + v[0], y + 0.75, z + v[2]]),
              [0, 1, 0],
              "end_stone",
              1,
            );
            continue;
          }
          const light = 1,
            own = index(x, y, z),
            ownSky = ch.sky[own] / 15,
            ownLight = ch.light[own] / 15;
          if (b.shape || id === B.SNOW) {
            for (const [boxIndex, box] of boxesFor(
              world,
              wx + x,
              y,
              wz + z,
              id,
            ).entries()) {
              for (let f = 0; f < 6; f++) {
                const edge =
                    f === 0
                      ? box[3] === 1
                      : f === 1
                        ? box[0] === 0
                        : f === 2
                          ? box[4] === 1
                          : f === 3
                            ? box[1] === 0
                            : f === 4
                              ? box[5] === 1
                              : box[2] === 0,
                  d = dirs[f],
                  neighbor = get(x + d[0], y + d[1], z + d[2]);
                if (edge && blocks[neighbor]?.opaque) continue;
                if (b.shape === "portal" && edge && neighbor === id) continue;
                if (
                  id === B.SNOW &&
                  neighbor === B.SNOW &&
                  f !== 2 &&
                  snowLayers(
                    stateAt(world, wx + x + d[0], y + d[1], wz + z + d[2]),
                  ) >= snowLayers(stateAt(world, wx + x, y, wz + z))
                )
                  continue;
                const vs = faces[f].map((v) => [
                  x + box[0] + v[0] * (box[3] - box[0]),
                  y + box[1] + v[1] * (box[4] - box[1]),
                  z + box[2] + v[2] * (box[5] - box[2]),
                ]);
                const tile =
                    id === B.FARMLAND &&
                    f === 2 &&
                    stateAt(world, wx + x, y, wz + z).moisture > 0
                      ? "farmland_moist"
                      : id === B.END_PORTAL_FRAME && boxIndex > 0
                        ? "end_portal_frame_eye"
                        : faceTexture(
                            id,
                            b.texture?.front
                              ? turnFace(
                                  f,
                                  stateAt(world, wx + x, y, wz + z).facing,
                                )
                              : f,
                          ),
                  [u0, v0, u1, v1] = this.coords[tile] || this.coords.stone;
                const uv = vs.map((v) => {
                  const [xx, yy, zz] =
                    id === B.END_PORTAL_FRAME && (f === 2 || f === 3)
                      ? rotatePoint(
                          [v[0] - x, v[1] - y, v[2] - z],
                          (4 -
                            (stateAt(world, wx + x, y, wz + z).facing || 0)) %
                            4,
                        )
                      : [v[0] - x, v[1] - y, v[2] - z];
                  const u =
                      f === 0 ? 1 - zz : f === 1 ? zz : f === 5 ? 1 - xx : xx,
                    vv =
                      f === 2
                        ? 1 - zz
                        : f === 3
                          ? zz
                          : id === B.END_PORTAL_FRAME && boxIndex > 0
                            ? yy - 0.8125 + 0.25
                            : yy;
                  return [u0 + u * (u1 - u0), v0 + vv * (v1 - v0)];
                });
                const [faceSky, faceLight] = sampleLight(
                  wx + x + d[0],
                  y + d[1],
                  wz + z + d[2],
                );
                quad(
                  arrays[b.shape === "portal" ? 2 : 0],
                  vs,
                  d,
                  tile,
                  shades[f],
                  [1, 1, 1, 1],
                  Math.max(ownSky, faceSky),
                  Math.max(ownLight, faceLight),
                  ["chest", "door", "bed", "portal"].includes(b.shape)
                    ? null
                    : uv,
                );
              }
            }
            continue;
          }
          if (id === B.TORCH) {
            const torchState = stateAt(world, wx + x, y, wz + z);
            for (let f = 0; f < 6; f++) {
              const vs = faces[f].map((v) => {
                const p = torchPoint(
                  [0.4375 + v[0] * 0.125, v[1] * 0.625, 0.4375 + v[2] * 0.125],
                  torchState,
                );
                return [x + p[0], y + p[1], z + p[2]];
              });
              quad(
                arrays[0],
                vs,
                torchPoint(dirs[f], torchState, true),
                f === 2 ? "torch_top" : "torch_side",
                shades[f],
                [1, 1, 1, 1],
                ownSky,
                1,
              );
            }
            continue;
          }
          if (b.plant) {
            const tile = crops[id]
                ? cropTexture(world, wx + x, y, wz + z, id)
                : faceTexture(id, 0),
              h = 1,
              w = 1;
            const vs1 = [
                [x + 0.5 - w / 2, y, z + 0.5 - w / 2],
                [x + 0.5 + w / 2, y, z + 0.5 + w / 2],
                [x + 0.5 + w / 2, y + h, z + 0.5 + w / 2],
                [x + 0.5 - w / 2, y + h, z + 0.5 - w / 2],
              ],
              vs2 = [
                [x + 0.5 + w / 2, y, z + 0.5 - w / 2],
                [x + 0.5 - w / 2, y, z + 0.5 + w / 2],
                [x + 0.5 - w / 2, y + h, z + 0.5 + w / 2],
                [x + 0.5 + w / 2, y + h, z + 0.5 - w / 2],
              ];
            const planes = crops[id]
              ? [
                  ...[0.125, 0.875].map((a) => [
                    [x, y, z + a],
                    [x + 1, y, z + a],
                    [x + 1, y + 1, z + a],
                    [x, y + 1, z + a],
                  ]),
                  ...[0.125, 0.875].map((a) => [
                    [x + a, y, z + 1],
                    [x + a, y, z],
                    [x + a, y + 1, z],
                    [x + a, y + 1, z + 1],
                  ]),
                ]
              : [vs1, vs2];
            for (const vs of planes) {
              const [u0, v0, u1, v1] = this.coords[tile] || this.coords.stone;
              quad(
                arrays[0],
                vs,
                [0, 1, 0],
                tile,
                light,
                [1, 1, 1, 1],
                ownSky,
                ownLight,
              );
              quad(
                arrays[0],
                [...vs].reverse(),
                [0, 1, 0],
                tile,
                light,
                [1, 1, 1, 1],
                ownSky,
                ownLight,
                [
                  [u0, v1],
                  [u1, v1],
                  [u1, v0],
                  [u0, v0],
                ],
              );
            }
            continue;
          }
          if (b.fluid) {
            const heights = fluidCorners(world, wx + x, y, wz + z, id),
              flow = fluidFlow(world, wx + x, y, wz + z, id),
              moving = Math.hypot(flow.x, flow.z) > 1e-6,
              prefix = id === B.WATER ? "water" : "lava";
            for (let f = 0; f < 6; f++) {
              const d = dirs[f],
                neighbor = get(x + d[0], y + d[1], z + d[2]);
              if (
                neighbor === id ||
                (blocks[neighbor]?.opaque &&
                  (f !== 2 || heights.every((h) => h === 1)))
              )
                continue;
              const tile =
                  prefix +
                  ((f === 2 && !moving) || f === 3 ? "_still" : "_flow"),
                [u0, v0, u1, v1] = this.coords[tile],
                uv = [],
                vs = faces[f].map((v) => {
                  const h = heights[v[2] ? (v[0] ? 2 : 3) : v[0] ? 1 : 0];
                  let u, t;
                  if (f === 2 && moving) {
                    const length = Math.hypot(flow.x, flow.z),
                      fx = flow.x / length,
                      fz = flow.z / length;
                    u = 0.5 + (-fz * (v[0] - 0.5) + fx * (v[2] - 0.5)) * 0.5;
                    t = 0.5 - (fx * (v[0] - 0.5) + fz * (v[2] - 0.5)) * 0.5;
                  } else if (f === 2 || f === 3) {
                    u = v[0];
                    t = 1 - v[2];
                  } else {
                    u = (f < 2 ? v[2] : v[0]) * 0.5;
                    t = 0.5 + v[1] * h * 0.5;
                  }
                  uv.push([u0 + u * (u1 - u0), v0 + t * (v1 - v0)]);
                  return [x + v[0], y + v[1] * h, z + v[2]];
                }),
                [sky, neighborLight] = sampleChunkLight(
                  ch,
                  x + d[0],
                  y + d[1],
                  z + d[2],
                );
              quad(
                arrays[id === B.WATER ? 1 : 0],
                vs,
                d,
                tile,
                shades[f],
                [1, 1, 1, 1],
                Math.max(ownSky, sky),
                Math.max(ownLight, neighborLight),
                uv,
              );
            }
            continue;
          }
          for (let f = 0; f < 6; f++) {
            const d = dirs[f],
              neighbor = get(x + d[0], y + d[1], z + d[2]);
            if (
              blocks[neighbor]?.opaque ||
              (id === neighbor && ((b.cutout && !b.leaf) || b.layer))
            )
              continue;
            let vs = faces[f].map((v) => [
              x + v[0],
              y + v[1] * (b.layer || 1),
              z + v[2],
            ]);
            const ao = faces[f].map((v) => {
              if (
                this.settings?.smoothLighting === false ||
                b.layer ||
                b.emission
              )
                return 1;
              const axis = f < 2 ? 0 : f < 4 ? 1 : 2;
              const tang = [0, 1, 2].filter((q) => q !== axis),
                a = [x + d[0], y + d[1], z + d[2]],
                s1 = [...a],
                s2 = [...a],
                corner = [...a];
              s1[tang[0]] += v[tang[0]] === 0 ? -1 : 1;
              s2[tang[1]] += v[tang[1]] === 0 ? -1 : 1;
              corner[tang[0]] += v[tang[0]] === 0 ? -1 : 1;
              corner[tang[1]] += v[tang[1]] === 0 ? -1 : 1;
              const p = blocks[get(...s1)]?.opaque ? 1 : 0,
                q = blocks[get(...s2)]?.opaque ? 1 : 0,
                r = blocks[get(...corner)]?.opaque ? 1 : 0;
              return p && q ? 0.55 : 1 - 0.15 * (p + q + r);
            });
            const nx = x + d[0],
              ny = y + d[1],
              nz = z + d[2],
              [sky, neighborLight] = sampleChunkLight(ch, nx, ny, nz),
              emission = Math.max(ownLight, neighborLight);
            const state = stateAt(world, wx + x, y, wz + z),
              facingFace =
                b.log || b.pillar
                  ? f
                  : (() => {
                      let face = f;
                      for (let i = 0; i < (state.facing || 0); i++)
                        face = [4, 5, 2, 3, 1, 0][face];
                      return face;
                    })(),
              tile =
                id === B.GRASS &&
                f !== 2 &&
                f !== 3 &&
                [B.SNOW, B.SNOW_BLOCK].includes(get(x, y + 1, z))
                  ? "grass_block_snow"
                  : id === B.FURNACE &&
                      state.lit &&
                      f === [5, 1, 4, 0][state.facing || 0]
                    ? "furnace_front_on"
                    : faceTexture(id, facingFace, state.axis),
              textureUV =
                (b.log || b.pillar) && state.axis && state.axis !== "y"
                  ? faces[f].map((vertex) => {
                      const [u, v] = logUV(state.axis, f, vertex),
                        [u0, v0, u1, v1] = this.coords[tile];
                      return [u0 + u * (u1 - u0), v0 + v * (v1 - v0)];
                    })
                  : null;
            quad(
              // Stained glass blends like water instead of cutting out.
              arrays[b.translucent ? 1 : 0],
              vs,
              d,
              tile,
              shades[f],
              ao,
              sky,
              emission,
              textureUV,
              this.biomeColors.tint(tile, wx + x, wz + z),
            );
            if (
              id === B.GRASS &&
              f !== 2 &&
              f !== 3 &&
              tile !== "grass_block_snow"
            )
              quad(
                arrays[0],
                vs.map((v) => v.map((n, a) => n + d[a] * 0.0005)),
                d,
                "grass_block_side_overlay",
                shades[f],
                ao,
                sky,
                emission,
                null,
                this.biomeColors.tint(
                  "grass_block_side_overlay",
                  wx + x,
                  wz + z,
                ),
              );
          }
        }
      }
      if (!current()) return false;
      yield;
    }
    if (!current()) return false;
    const key = chunkKey(ch.cx, ch.cz),
      old = this.chunks.get(key);
    const group = new THREE.Group();
    group.position.set(wx, 0, wz);
    let published = false;
    try {
      for (const arrays of sections) {
        for (let i = 0; i < arrays.length; i++) {
          const a = arrays[i];
          if (a.p.length)
            group.add(new THREE.Mesh(geometry(a), this.materials[i]));
        }
        yield;
        if (!current()) {
          return false;
        }
      }
      if (old) {
        old.group.removeFromParent();
        old.group.children.forEach((m) => m.geometry.dispose());
      }
      this.group.add(group);
      this.chunks.set(key, { group, version: ch.version });
      published = true;
      world.dirty.delete(key);
      return true;
    } finally {
      if (!published) group.children.forEach((m) => m.geometry.dispose());
    }
  }
  stream(pos, radius = 5, budget = 12) {
    const cx = Math.floor(pos.x / 16),
      cz = Math.floor(pos.z / 16),
      start = performance.now(),
      jobs = [];
    for (let z = -radius; z <= radius; z++)
      for (let x = -radius; x <= radius; x++) {
        if (x * x + z * z > (radius + 0.6) ** 2) continue;
        const a = cx + x,
          b = cz + z,
          key = chunkKey(a, b);
        if (!this.chunks.has(key) || this.world.dirty.has(key))
          jobs.push({
            a,
            b,
            d: x * x + z * z,
            priority: x * x + z * z <= 4 ? 0 : this.chunks.has(key) ? 2 : 1,
          });
      }
    // Keep nearby edits responsive, then fill missing distant terrain before
    // cosmetic changes to already-visible distant chunks can starve it.
    jobs.sort((a, b) => a.priority - b.priority || a.d - b.d);
    const active =
      this.meshJob &&
      jobs.find((j) => j.a === this.meshJob.a && j.b === this.meshJob.b);
    if (active) this.meshJob.priority = active.priority;
    if (
      this.meshJob &&
      (!jobs.some((j) => j.a === this.meshJob.a && j.b === this.meshJob.b) ||
        (jobs[0]?.priority === 0 && this.meshJob.priority > 0))
    ) {
      this.meshJob.iterator.return();
      this.meshJob = null;
    }
    const pending = this.meshJob;
    if (pending) {
      const at = jobs.findIndex((j) => j.a === pending.a && j.b === pending.b);
      jobs.splice(at, 1);
    }
    while (this.meshJob || jobs.length) {
      if (!this.meshJob) {
        const j = jobs.shift();
        this.meshJob = {
          ...j,
          iterator: (function* (renderer, world) {
            const ch = world.generateSteps
              ? yield* world.generateSteps(j.a, j.b)
              : world.generate(j.a, j.b);
            if (renderer.world !== world) return;
            if (renderer.buildSteps) yield* renderer.buildSteps(ch);
            else renderer.build(ch);
          })(this, this.world),
        };
      }
      const step = this.meshJob.iterator.next();
      if (step.done) this.meshJob = null;
      if (performance.now() - start > budget) break;
    }
    for (const [key, c] of this.chunks) {
      const [x, z] = key.split(",").map(Number);
      c.group.visible =
        Math.abs(x - cx) <= radius && Math.abs(z - cz) <= radius;
      if (Math.abs(x - cx) > radius + 3 || Math.abs(z - cz) > radius + 3) {
        c.group.removeFromParent();
        c.group.children.forEach((m) => m.geometry.dispose());
        this.chunks.delete(key);
        this.world.chunks.delete(key);
      }
    }
    for (const [key, job] of this.world.generationJobs || []) {
      const [x, z] = key.split(",").map(Number);
      if (Math.abs(x - cx) > radius + 4 || Math.abs(z - cz) > radius + 4) {
        job.iterator.return();
        job.done = job.cancelled = true;
        this.world.generationJobs.delete(key);
      }
    }
    return jobs.length + (this.meshJob ? 1 : 0);
  }
  target(hit, progress = 0) {
    this.selection.visible = !!hit;
    this.cracks.visible = !!hit && progress > 0;
    if (hit) {
      const boxes = boxesFor(this.world, hit.x, hit.y, hit.z, hit.id),
        shape = JSON.stringify(boxes);
      if (shape !== this.targetShape) {
        const boundary = blockBoundary(boxes);
        this.selection.geometry.dispose();
        this.cracks.geometry.dispose();
        this.selection.geometry = boundary.outline;
        this.cracks.geometry = boundary.surface;
        this.targetShape = shape;
      }
      this.selection.position.set(hit.x, hit.y, hit.z);
      this.cracks.position.copy(this.selection.position);
      if (progress > 0)
        this.cracks.material.uniforms.damageTexture.value =
          this.destroyTextures[Math.min(9, Math.floor(progress * 10))];
    }
  }
  blockItemMesh(id, size = 0.25) {
    const p = [],
      u = [],
      c = [],
      animationTiles = [],
      animationUVs = [],
      indices = [],
      mockWorld = { states: new Map(), get: () => 0 };
    for (const box of boxesFor(mockWorld, 0, 0, 0, id)) {
      for (let f = 0; f < 6; f++) {
        const start = p.length / 3,
          tile = faceTexture(id, f),
          [u0, v0, u1, v1] =
            this.coords[faceTexture(id, f)] || this.coords.stone;
        for (let k = 0; k < 4; k++) {
          const v = faces[f][k];
          p.push(
            ...v.map(
              (a, axis) =>
                (box[axis] + a * (box[axis + 3] - box[axis]) - 0.5) * size,
            ),
          );
          u.push(k === 0 || k === 3 ? u0 : u1, k < 2 ? v0 : v1);
          c.push(shades[f], shades[f], shades[f]);
          animationTiles.push(this.animatedItemAtlas.tileIds.get(tile) ?? -1);
          animationUVs.push(k === 0 || k === 3 ? 0 : 1, k < 2 ? 0 : 1);
        }
        indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    g.setAttribute(
      "animationTile",
      new THREE.Float32BufferAttribute(animationTiles, 1),
    );
    g.setAttribute(
      "animationUV",
      new THREE.Float32BufferAttribute(animationUVs, 2),
    );
    g.setIndex(indices);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        map: this.itemAtlas,
        vertexColors: true,
        alphaTest: 0.3,
      }),
    );
    mesh.material.onBeforeCompile = (shader) =>
      this.animatedItemAtlas.shader(shader);
    if (this.animatedItemIds.has(id)) {
      this.animatedItemMeshes.add(mesh);
      g.addEventListener("dispose", () => this.animatedItemMeshes.delete(mesh));
    }
    return mesh;
  }
  animatedPlane(tile, width = 1, height = 1) {
    const g = new THREE.PlaneGeometry(width, height),
      uv = g.attributes.uv;
    const [u0, v0, u1, v1] = this.coords[tile];
    const local = [],
      tiles = [];
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i);
      local.push(u, v);
      tiles.push(this.animatedItemAtlas.tileIds.get(tile) ?? -1);
      uv.setXY(i, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
    }
    g.setAttribute("animationUV", new THREE.Float32BufferAttribute(local, 2));
    g.setAttribute("animationTile", new THREE.Float32BufferAttribute(tiles, 1));
    const material = new THREE.MeshBasicMaterial({
      map: this.itemAtlas,
      alphaTest: 0.1,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    material.userData.fullBright = true;
    material.onBeforeCompile = (shader) =>
      this.animatedItemAtlas.shader(shader);
    const mesh = new THREE.Mesh(g, material);
    this.animatedItemMeshes.add(mesh);
    g.addEventListener("dispose", () => this.animatedItemMeshes.delete(mesh));
    return mesh;
  }
  spriteItemMesh(path, size = 0.55) {
    const texture = this.texture(path),
      mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({
          map: texture,
          vertexColors: true,
          alphaTest: 0.3,
          side: THREE.DoubleSide,
        }),
      );
    // Include white vertex colors in the brief loading placeholder too.
    mesh.geometry.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(Array(12).fill(1), 3),
    );
    this.spriteGeometryCache ??= new Map();
    if (!this.spriteGeometryCache.has(path)) {
      const image = new Image();
      image.src = path;
      this.spriteGeometryCache.set(
        path,
        image.decode().then(() => {
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.width;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(image, 0, 0);
          return {
            data: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
            width: canvas.width,
            height: canvas.height,
          };
        }),
      );
    }
    this.spriteGeometryCache
      .get(path)
      .then(({ data, width, height }) => {
        if (mesh.userData.disposed) return;
        mesh.geometry.dispose();
        mesh.geometry = spriteGeometry(data, width, height, size);
      })
      .catch(console.error);
    return mesh;
  }
  setHeld(slot, drawTicks = 0) {
    const id = slot?.id ?? null;
    const pulling =
        id === "bow" && drawTicks > 0
          ? Math.min(2, drawTicks >= 18 ? 2 : drawTicks >= 13 ? 1 : 0)
          : -1,
      signature = `${id}:${pulling}`;
    if (signature === this.heldId) return;
    this.heldId = signature;
    if (this.held) {
      this.held.userData.disposed = true;
      this.held.removeFromParent();
      this.held.geometry.dispose();
      this.held.material.dispose();
      this.held = null;
    }
    this.arm.visible = !id;
    if (!id) return this.attachAvatarHeld();
    const it = blocks[id];
    if (it && !it.plant && !["door", "bed", "ladder"].includes(it.shape)) {
      this.held = this.blockItemMesh(id, 0.32);
      this.held.userData.block = true;
      this.held.rotation.set(0.15, 0.3, 0.1);
    } else {
      const key = typeof id === "number" ? blocks[id]?.key : id;
      const path =
        pulling >= 0
          ? `textures/item/bow_pulling_${pulling}.png`
          : it?.shape === "door"
            ? `textures/item/${it.key}.png`
            : it?.shape === "bed"
              ? "assets/icons/white_bed.png"
              : it
                ? it.key === "short_grass"
                  ? "assets/item-textures/short_grass.png"
                  : `textures/block/${faceTexture(id, 0)}.png`
                : key === "white_bed"
                  ? "assets/icons/white_bed.png"
                  : `textures/item/${key}.png`;
      this.held = this.spriteItemMesh(path);
      this.held.rotation.set(-0.2, 0.2, -0.65);
    }
    this.hand.add(this.held);
    this.attachAvatarHeld();
  }
  // Third person shows the held item in the right hand, as in Java.
  attachAvatarHeld() {
    this.avatarHeld?.removeFromParent();
    this.avatarHeld = null;
    if (!this.held || !this.avatar) return;
    // Third-person hand transforms modelled on Java's item displays (tools
    // tilt forward and up, blocks sit in the fist, flat items face forward),
    // matched by eye against Java's look in this engine's axes.
    const item = this.held.clone(),
      deg = Math.PI / 180,
      q = (x, y, z) =>
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(x * deg, y * deg, z * deg, "XYZ"),
        );
    const hand = new THREE.Object3D();
    hand.position.set(0, -0.625, -0.0625);
    hand.quaternion.copy(q(90, 180, 0));
    const id = this.heldId.split(":")[0],
      block = this.held.userData.block,
      key = blocks[id]?.key ?? id,
      handheld =
        !!items[key]?.tool ||
        ["stick", "bone", "blaze_rod", "bow"].includes(key),
      [rot, lift, push, scale] = block
        ? [[75, 45, 0], 2.5, 0, 0.375 / 0.32]
        : handheld
          ? [[0, -90, 55], 4, 0.5, 0.85 / 0.55]
          : [[90, 0, 0], 3, 1, 0.55 / 0.55];
    item.position.set(0, lift / 16, push / 16);
    item.quaternion.copy(q(...rot));
    item.scale.setScalar(scale);
    hand.add(item);
    this.avatar.limbs[0].add(hand);
    this.avatarHeld = hand;
  }
  swingHand() {
    this.swing = 1;
  }
  spriteParticles(path, pos, count = 7, color = 0xffffff) {
    if (this.settings.particles === "Minimal") return;
    if (this.settings.particles === "Decreased") count = Math.ceil(count / 2);
    const texture = this.texture(path);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.2, 0.2),
        new THREE.MeshBasicMaterial({
          map: texture,
          color,
          transparent: true,
          alphaTest: 0.1,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      m.position
        .copy(pos)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 0.8,
            (Math.random() - 0.5) * 0.5,
            (Math.random() - 0.5) * 0.8,
          ),
        );
      this.scene.add(m);
      this.particles.push({
        m,
        v: new THREE.Vector3(
          (Math.random() - 0.5) * 0.12,
          0.25 + Math.random() * 0.2,
          (Math.random() - 0.5) * 0.12,
        ),
        life: 0.8 + Math.random() * 0.2,
        gravity: 0,
      });
    }
  }
  debris(hit, count = 12) {
    if (this.settings.particles === "Minimal") return;
    if (this.settings.particles === "Decreased") count = Math.ceil(count / 2);
    const tile = faceTexture(hit.id, 0),
      uv = this.coords[tile] || this.coords.stone,
      tint = this.biomeColors.tint(tile, hit.x, hit.z);
    for (let i = 0; i < count; i++) {
      const g = new THREE.PlaneGeometry(0.07, 0.07),
        u = g.attributes.uv;
      for (let k = 0; k < 4; k++)
        u.setXY(
          k,
          uv[0] + u.getX(k) * (uv[2] - uv[0]) * 0.2,
          uv[1] + u.getY(k) * (uv[3] - uv[1]) * 0.2,
        );
      const animationTile = this.animatedAtlas.tileIds.get(tile);
      if (animationTile !== undefined) {
        g.setAttribute(
          "animationTile",
          new THREE.Float32BufferAttribute(Array(4).fill(animationTile), 1),
        );
        g.setAttribute(
          "animationUV",
          new THREE.Float32BufferAttribute(
            Array.from({ length: 4 }, (_, k) => [
              (u.getX(k) - uv[0]) / (uv[2] - uv[0]),
              (u.getY(k) - uv[1]) / (uv[3] - uv[1]),
            ]).flat(),
            2,
          ),
        );
      }
      const m = new THREE.Mesh(
        g,
        new THREE.MeshBasicMaterial({
          map: this.atlas,
          side: THREE.DoubleSide,
          transparent: true,
        }),
      );
      m.material.onBeforeCompile = (shader) => {
        shader.uniforms.particleTint = { value: new THREE.Vector3(...tint) };
        shader.fragmentShader =
          "uniform vec3 particleTint;\n" + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          "#include <map_fragment>\ndiffuseColor.rgb = sRGBTransferEOTF(vec4(sRGBTransferOETF(vec4(diffuseColor.rgb, 1.0)).rgb * particleTint, 1.0)).rgb;",
        );
        if (animationTile !== undefined) this.animatedAtlas.shader(shader);
      };
      m.position.set(
        hit.x + 0.5 + (Math.random() - 0.5) * 0.6,
        hit.y + 0.5 + (Math.random() - 0.5) * 0.6,
        hit.z + 0.5 + (Math.random() - 0.5) * 0.6,
      );
      this.scene.add(m);
      this.particles.push({
        m,
        v: new THREE.Vector3(
          (Math.random() - 0.5) * 2,
          Math.random() * 3,
          (Math.random() - 0.5) * 2,
        ),
        life: 0.6 + Math.random() * 0.4,
      });
    }
  }
  createPreviewRenderer() {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: false });
    r.setSize(92, 130);
    r.setPixelRatio(1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.previewScene = new THREE.Scene();
    this.previewScene.add(new THREE.HemisphereLight(0xffffff, 0x999999, 2));
    this.previewAvatar = new Avatar(this.avatarTexture);
    this.previewAvatar.group.rotation.y = 0.18;
    this.previewScene.add(this.previewAvatar.group);
    this.previewCamera = new THREE.OrthographicCamera(
      -0.7,
      0.7,
      1.05,
      -1.05,
      0.1,
      10,
    );
    this.previewCamera.position.set(0, 1, 5);
    this.previewCamera.lookAt(0, 1, 0);
    return r;
  }
  renderAvatarPreview(canvas, player) {
    const ctx = canvas.getContext("2d");
    this.previewRenderer.render(this.previewScene, this.previewCamera);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 46, 65);
    ctx.drawImage(this.previewRenderer.domElement, 0, 0, 46, 65);
  }
  update(player, dt, menu = false, perspective = 0, alpha = 1) {
    this.renderer.info.reset();
    this.animationTime += dt;
    if (this.endMaterial)
      this.endMaterial.uniforms.time.value = this.animationTime;
    this.animatedAtlas.update(this.animationTime);
    if (this.animatedItemMeshes.size)
      this.animatedItemAtlas.update(this.animationTime);
    this.avatar.setArmor(player.inventory?.armor, (path) => this.texture(path));
    this.avatar.update(player, performance.now());
    if (this.world) this.fallingRenderer.update(this.world, alpha);
    this.avatar.group.visible = perspective !== 0;
    const water =
      this.world &&
      fluidAtPoint(
        this.world,
        player.pos.x,
        player.pos.y + player.eye,
        player.pos.z,
      );
    const lava =
      this.world &&
      fluidAtPoint(
        this.world,
        player.pos.x,
        player.pos.y + player.eye,
        player.pos.z,
        B.LAVA,
      );
    const state = this.environment.update(
        this.world,
        player,
        dt,
        this.settings,
        water || lava,
      ),
      day = Math.max(0.05, state.daylight),
      sky = this.environment.uniforms.zenith.value.clone(),
      fog = this.environment.uniforms.horizon.value.clone();
    if (lava) {
      sky.setRGB(0.6, 0.1, 0);
      fog.copy(sky);
      this.scene.fog.near = 0;
      this.scene.fog.far = 2;
    } else if (water) {
      sky.set("#174279");
      fog.set("#174279");
      this.scene.fog.near = 0;
      this.scene.fog.far = 22;
    } else {
      // Java: fog ends at the render distance and starts a tenth earlier
      // (between 4 and 64 blocks).
      const end = this.settings.renderDistance * 16;
      this.scene.fog.near =
        this.world?.dimension === "nether"
          ? 0
          : end - Math.min(64, Math.max(4, end / 10));
      this.scene.fog.far = end;
    }
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(fog);
    this.sunlight.value = Math.max(
      0.05,
      day * (1 - state.rain * 0.2 - state.thunder * (2 / 15)),
    );
    this.weatherRenderer.update(
      this.world,
      { x: player.pos.x, y: player.pos.y + player.eye, z: player.pos.z },
      dt,
      day,
      water || lava,
    );
    this.light.intensity = 2 * Math.max(0.15, day);
    const cc = this.world?.chunks.get(
        chunkKey(Math.floor(player.pos.x / 16), Math.floor(player.pos.z / 16)),
      ),
      ii = index(
        ((Math.floor(player.pos.x) % 16) + 16) % 16,
        Math.floor(player.pos.y + player.eye),
        ((Math.floor(player.pos.z) % 16) + 16) % 16,
      );
    this.handLight.intensity =
      2 *
      Math.max(
        0.08,
        ((cc?.sky?.[ii] ?? 15) / 15) * day,
        (cc?.light?.[ii] ?? 0) / 15,
        this.world?.type.ambient || 0,
      );
    if (this.held?.material?.color)
      this.held.material.color.setScalar(
        Math.max(0.1, this.handLight.intensity / 2),
      );
    const rp = player.renderPos || player.pos;
    const travelled = this.lastViewPosition
      ? Math.hypot(
          rp.x - this.lastViewPosition.x,
          rp.z - this.lastViewPosition.z,
        )
      : 0;
    this.lastViewPosition = { x: rp.x, z: rp.z };
    // Use distance actually travelled: pushing against a wall cannot bob the view.
    // Reject teleports and keep the world camera independent of hand animation.
    if (player.onGround && !player.flying && travelled < 1)
      this.cameraBob += travelled * Math.PI * 0.6;
    const desiredBob =
      this.settings.bobbing && player.onGround && !player.flying && !menu
        ? Math.min(0.045, (travelled / Math.max(dt, 0.001)) * 0.01)
        : 0;
    this.bobAmount += (desiredBob - this.bobAmount) * (1 - Math.exp(-dt * 12));
    const bob = this.bobAmount;
    this.camera.position.set(
      rp.x,
      rp.y + (player.renderEye ?? player.eye),
      rp.z,
    );
    this.camera.rotation.set(player.pitch, player.yaw, 0);
    if (perspective) {
      const dir = new THREE.Vector3(
        0,
        0,
        perspective === 1 ? 4 : -4,
      ).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, "YXZ"));
      // Four near-plane corners prevent the camera clipping through an edge.
      let distance = 4;
      for (const dx of [-0.15, 0.15])
        for (const dy of [-0.15, 0.15]) {
          const origin = this.camera.position
            .clone()
            .add(new THREE.Vector3(dx, dy, 0).applyEuler(this.camera.rotation));
          // Java clips the camera against collision shapes, so grass,
          // flowers and torches don't pull it in.
          const hit = raycastWorld(
            this.world,
            origin,
            dir.clone().normalize(),
            4,
            false,
            true,
          );
          if (hit)
            distance = Math.min(distance, Math.max(0.1, hit.distance - 0.15));
        }
      this.camera.position.add(dir.setLength(distance));
      if (perspective === 2) {
        this.camera.rotation.y += Math.PI;
        this.camera.rotation.x = -this.camera.rotation.x;
      }
    }
    const charge = Math.min(1, player.bowDrawTicks / 20);
    const modifier =
      (player.sprinting ? 1.15 : 1) *
      (player.flying ? 1.1 : 1) *
      (1 - charge * charge * 0.15);
    const fov =
      (this.settings.fov || 70) *
      (1 + (modifier - 1) * (this.settings.fovEffects ?? 1));
    this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 7));
    this.camera.updateProjectionMatrix();
    this.hand.position.set(
      0.52 + Math.sin(this.cameraBob) * bob,
      -0.48 - Math.abs(Math.cos(this.cameraBob)) * bob,
      -0.75,
    );
    this.swing = Math.max(0, this.swing - dt * 3.4);
    const s = Math.sin(this.swing * Math.PI);
    this.hand.rotation.set(-0.15 - s * 0.65, -0.4 - s * 0.7, 0.05 - s * 0.3);
    this.hand.position.y -= s * 0.12;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.v.y -= dt * (p.gravity ?? 9);
      p.m.position.addScaledVector(p.v, dt);
      p.m.lookAt(this.camera.position);
      if (p.life <= 0) {
        p.m.removeFromParent();
        p.m.geometry.dispose();
        p.m.material.dispose();
        this.particles.splice(i, 1);
      }
    }
    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);
    if (!menu && !perspective && player.mode !== "Spectator") {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.handScene, this.handCamera);
    }
  }
}
export function skinBox(
  w,
  h,
  d,
  texture,
  u,
  v,
  pixels = [w * 16, h * 16, d * 16],
  tw = 64,
  th = 32,
) {
  const [pw, ph, pd] = pixels,
    g = new THREE.BoxGeometry(w, h, d),
    uv = g.attributes.uv;
  const rects = [
    [u + pd + pw, v + pd, pd, ph],
    [u, v + pd, pd, ph],
    [u + pd, v, pw, pd],
    [u + pd + pw, v, pw, pd],
    [u + pd, v + pd, pw, ph],
    [u + 2 * pd + pw, v + pd, pw, ph],
  ];
  for (let f = 0; f < 6; f++) {
    const [x, y, ww, hh] = rects[f];
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(
        i,
        (x + uv.getX(i) * ww) / tw,
        1 - (y + (1 - uv.getY(i)) * hh) / th,
      );
    }
  }
  return new THREE.Mesh(
    g,
    new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.3 }),
  );
}
