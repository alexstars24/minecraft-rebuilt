import * as THREE from "three";

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export function skyState(time, raining = false, thunder = 0) {
  const phase = (((time % 24000) + 24000) % 24000) / 24000;
  // The daylight arc lasts slightly longer than the night arc.
  const angle = phase * TAU + Math.cos(phase * TAU) * 0.18;
  const height = Math.sin(angle);
  const daylight = clamp(height * 2.2 + 0.35);
  const rain = clamp(Number(raining));
  return {
    angle,
    daylight,
    rain,
    thunder: clamp(thunder),
    stars: (1 - daylight) ** 2 * 0.65 * (1 - rain),
    sunset: clamp(1 - Math.abs(height) / 0.32) * (1 - rain * 0.25),
  };
}

export function starGeometry(seed = 10842, count = 1500) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const positions = [],
    indices = [],
    direction = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1,
      a = random() * TAU,
      r = Math.sqrt(1 - y * y);
    direction.set(Math.cos(a) * r, y, Math.sin(a) * r);
    const center = direction.clone().multiplyScalar(400);
    const right = new THREE.Vector3()
      .crossVectors(direction, new THREE.Vector3(0, 1, 0))
      .normalize();
    const up = new THREE.Vector3().crossVectors(right, direction).normalize();
    const spin = random() * TAU,
      size = 0.55 + random() * 0.55;
    const x = right
      .clone()
      .multiplyScalar(Math.cos(spin))
      .addScaledVector(up, Math.sin(spin))
      .multiplyScalar(size);
    const z = up
      .clone()
      .multiplyScalar(Math.cos(spin))
      .addScaledVector(right, -Math.sin(spin))
      .multiplyScalar(size);
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      positions.push(
        ...center
          .clone()
          .addScaledVector(x, sx)
          .addScaledVector(z, sz)
          .toArray(),
      );
    const n = i * 4;
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  return g;
}

// One original cloud pixel describes a 12 x 12 x 4 prism. Keep only exposed
// faces so joined cloud cells form one continuous shape.
export function cloudGeometry(
  alpha,
  width,
  height,
  centerX,
  centerZ,
  radius = 38,
) {
  const occupied = (x, z) =>
    alpha[
      (((z % height) + height) % height) * width +
        (((x % width) + width) % width)
    ] > 127;
  const p = [],
    c = [],
    indices = [];
  const quad = (vs, shade) => {
    const n = p.length / 3;
    for (const v of vs) {
      p.push(...v);
      c.push(shade, shade, shade);
    }
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  for (let z = -radius; z < radius; z++)
    for (let x = -radius; x < radius; x++) {
      const wx = centerX + x,
        wz = centerZ + z;
      if (!occupied(wx, wz)) continue;
      const x0 = x * 12,
        x1 = x0 + 12,
        z0 = z * 12,
        z1 = z0 + 12;
      quad(
        [
          [x0, 4, z1],
          [x1, 4, z1],
          [x1, 4, z0],
          [x0, 4, z0],
        ],
        1,
      );
      quad(
        [
          [x0, 0, z0],
          [x1, 0, z0],
          [x1, 0, z1],
          [x0, 0, z1],
        ],
        0.7,
      );
      if (!occupied(wx + 1, wz))
        quad(
          [
            [x1, 0, z1],
            [x1, 0, z0],
            [x1, 4, z0],
            [x1, 4, z1],
          ],
          0.9,
        );
      if (!occupied(wx - 1, wz))
        quad(
          [
            [x0, 0, z0],
            [x0, 0, z1],
            [x0, 4, z1],
            [x0, 4, z0],
          ],
          0.9,
        );
      if (!occupied(wx, wz + 1))
        quad(
          [
            [x0, 0, z1],
            [x1, 0, z1],
            [x1, 4, z1],
            [x0, 4, z1],
          ],
          0.8,
        );
      if (!occupied(wx, wz - 1))
        quad(
          [
            [x1, 0, z0],
            [x0, 0, z0],
            [x0, 4, z0],
            [x1, 4, z0],
          ],
          0.8,
        );
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(indices);
  g.computeBoundingSphere();
  return g;
}

export class SkyEnvironment {
  constructor(texture) {
    this.sky = new THREE.Group();
    const endTexture = texture("textures/environment/end_sky.png");
    endTexture.wrapS = endTexture.wrapT = THREE.RepeatWrapping;
    this.endSky = new THREE.Mesh(
      new THREE.BoxGeometry(1000, 1000, 1000),
      new THREE.MeshBasicMaterial({
        map: endTexture,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        color: 0x282828,
      }),
    );
    this.endSky.visible = false;
    const endUV = this.endSky.geometry.attributes.uv;
    for (let i = 0; i < endUV.count; i++)
      endUV.setXY(i, endUV.getX(i) * 16, endUV.getY(i) * 16);
    this.endSky.renderOrder = -20;
    this.sky.add(this.endSky);
    this.age = 0;
    this.uniforms = {
      zenith: { value: new THREE.Color("#78a7ff") },
      horizon: { value: new THREE.Color("#b8d4ff") },
      sunset: { value: 0 },
      sunDirection: { value: new THREE.Vector3(1, 0, 0) },
    };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(800, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `varying vec3 skyDirection;void main(){skyDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform vec3 zenith,horizon,sunDirection;uniform float sunset;varying vec3 skyDirection;
        void main(){vec3 d=normalize(skyDirection);float elevation=pow(clamp(d.y*2.2,0.,1.),.35);
          vec3 color=mix(horizon,zenith,elevation);
          float glow=exp(-abs(d.y-.04)*13.)*pow(max(0.,dot(normalize(d.xz),normalize(sunDirection.xz))),8.)*sunset;
          color=mix(color,vec3(1.,.24,.055),glow*.65);gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.dome.renderOrder = -20;
    this.sky.add(this.dome);
    const celestial = (path, size) =>
      new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({
          map: texture(path),
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      );
    this.sun = celestial("textures/environment/celestial/sun.png", 120);
    this.phases = [
      "full_moon",
      "waning_gibbous",
      "third_quarter",
      "waning_crescent",
      "new_moon",
      "waxing_crescent",
      "first_quarter",
      "waxing_gibbous",
    ].map((name) => texture(`textures/environment/celestial/moon/${name}.png`));
    this.moon = celestial(
      "textures/environment/celestial/moon/full_moon.png",
      80,
    );
    this.stars = new THREE.Mesh(
      starGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
      }),
    );
    this.stars.renderOrder = -18;
    this.sun.renderOrder = this.moon.renderOrder = -17;
    this.sky.add(this.stars, this.sun, this.moon);
    this.cloudMaterial = new THREE.ShaderMaterial({
      uniforms: { cloudColor: { value: new THREE.Color(1, 1, 1) } },
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `varying vec3 cloudWorld,shade;void main(){shade=color;cloudWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(cloudWorld,1.);}`,
      fragmentShader:
        `uniform vec3 cloudColor;varying vec3 cloudWorld,shade;void main(){float fade=1.-smoothstep(340.,420.,distance(cloudWorld.xz,cameraPosition.xz));gl_FragColor=vec4(cloudColor*shade,.8*fade);#include <colorspace_fragment>}`.replace(
          ";#include",
          ";\n#include",
        ),
    });
    this.clouds = new THREE.Mesh(
      new THREE.BufferGeometry(),
      this.cloudMaterial,
    );
    this.clouds.visible = false;
    // Two passes, like the original fancy clouds: the depth pass keeps only
    // the nearest cloud surface, so overlapping faces don't stack alpha.
    this.cloudDepth = new THREE.Mesh(
      this.clouds.geometry,
      this.cloudMaterial.clone(),
    );
    this.cloudDepth.material.colorWrite = false;
    this.cloudDepth.material.depthWrite = true;
    this.cloudDepth.renderOrder = 1;
    this.clouds.renderOrder = 2;
    this.clouds.add(this.cloudDepth);
    this.dayColor = new THREE.Color("#78a7ff");
    this.nightColor = new THREE.Color("#05070d");
    this.dayFog = new THREE.Color("#b8d4ff");
    this.nightFog = new THREE.Color("#080a12");
    this.nightCloud = new THREE.Color("#45516d");
    this.dayCloud = new THREE.Color(1, 1, 1);
    this.cloudKey = "";
  }
  async init() {
    const image = new Image();
    image.src = "textures/environment/clouds.png";
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const rgba = ctx.getImageData(0, 0, image.width, image.height).data;
    this.cloudWidth = image.width;
    this.cloudHeight = image.height;
    this.cloudAlpha = Uint8Array.from(
      { length: image.width * image.height },
      (_, i) => rgba[i * 4 + 3],
    );
  }
  update(world, player, dt, settings, water = false) {
    this.age += dt;
    if (world?.hasSky === false) {
      this.sky.position.set(
        player.pos.x,
        player.pos.y + player.eye,
        player.pos.z,
      );
      this.dome.visible =
        this.sun.visible =
        this.moon.visible =
        this.stars.visible =
        this.clouds.visible =
          false;
      this.sky.visible = !water;
      this.endSky.visible = world.dimension === "end";
      const colors = {
        "Nether Wastes": 0x330808,
        "Soul Sand Valley": 0x1b4b4b,
        "Crimson Forest": 0x330303,
        "Warped Forest": 0x041f21,
        "Basalt Deltas": 0x685f70,
      };
      const color = new THREE.Color(
        world.dimension === "end"
          ? 0x181318
          : colors[world.biome(player.pos.x, player.pos.z)] || 0x330808,
      );
      if (this.lastDimension !== world.dimension)
        this.uniforms.horizon.value.copy(color);
      else this.uniforms.horizon.value.lerp(color, 1 - Math.exp(-dt / 1.5));
      this.uniforms.zenith.value.copy(this.uniforms.horizon.value);
      this.lastDimension = world.dimension;
      return { daylight: 1, rain: 0, thunder: 0, stars: 0, sunset: 0 };
    }
    this.lastDimension = "overworld";
    this.endSky.visible = false;
    this.dome.visible =
      this.sun.visible =
      this.moon.visible =
      this.stars.visible =
        true;
    const rain =
      world?.weatherState?.rainStrength ??
      Number(["rain", "thunder"].includes(world?.weather));
    const thunder =
      world?.weatherState?.thunderStrength ??
      Number(world?.weather === "thunder");
    const state = skyState(world?.time ?? 1000, rain, thunder);
    this.sky.position.set(
      player.pos.x,
      player.pos.y + player.eye,
      player.pos.z,
    );
    this.uniforms.zenith.value
      .copy(this.nightColor)
      .lerp(this.dayColor, state.daylight);
    this.uniforms.horizon.value
      .copy(this.nightFog)
      .lerp(this.dayFog, state.daylight);
    this.uniforms.zenith.value.multiplyScalar(1 - rain * 0.45 - thunder * 0.15);
    this.uniforms.horizon.value.multiplyScalar(
      1 - rain * 0.35 - thunder * 0.15,
    );
    this.uniforms.sunset.value = state.sunset;
    const direction = this.uniforms.sunDirection.value.set(
      Math.cos(state.angle),
      Math.sin(state.angle),
      0,
    );
    this.sun.position.copy(direction).multiplyScalar(400);
    this.moon.position.copy(this.sun.position).negate();
    const forward = new THREE.Vector3(0, 0, 1);
    this.sun.quaternion.setFromUnitVectors(forward, direction.clone().negate());
    this.moon.quaternion.setFromUnitVectors(forward, direction);
    this.sun.material.opacity = this.moon.material.opacity = 1 - rain;
    this.moon.material.map = this.phases[Math.floor((world?.day || 0) % 8)];
    this.stars.rotation.z = state.angle;
    this.stars.material.opacity = state.stars;
    this.sky.visible = !water;
    this.clouds.visible =
      !!settings.clouds && settings.renderDistance > 3 && !water;
    const drift = this.age * 0.6,
      cx = Math.floor((player.pos.x + drift) / 96) * 8 + 4,
      cz = Math.floor(player.pos.z / 96) * 8 + 4;
    const key = `${cx},${cz}`;
    if (this.cloudAlpha && key !== this.cloudKey) {
      this.clouds.geometry.dispose();
      this.clouds.geometry = cloudGeometry(
        this.cloudAlpha,
        this.cloudWidth,
        this.cloudHeight,
        cx,
        cz,
      );
      this.cloudDepth.geometry = this.clouds.geometry;
      this.cloudKey = key;
    }
    this.clouds.position.set(cx * 12 - drift, 192, cz * 12);
    this.cloudMaterial.uniforms.cloudColor.value
      .copy(this.nightCloud)
      .lerp(this.dayCloud, state.daylight);
    this.cloudMaterial.uniforms.cloudColor.value.multiplyScalar(
      1 - rain * 0.4 - thunder * 0.2,
    );
    return state;
  }
}
