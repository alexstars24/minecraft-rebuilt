import * as THREE from "three";
import { precipitationColumns } from "./weather.js";

function batch(texture, snow) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  const geometry = new THREE.BufferGeometry();
  const capacity = 441;
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(
      THREE.DynamicDrawUsage,
    ),
  );
  geometry.setAttribute(
    "uv",
    new THREE.BufferAttribute(new Float32Array(capacity * 8), 2).setUsage(
      THREE.DynamicDrawUsage,
    ),
  );
  geometry.setAttribute(
    "weatherAlpha",
    new THREE.BufferAttribute(new Float32Array(capacity * 4), 1).setUsage(
      THREE.DynamicDrawUsage,
    ),
  );
  const indices = new Uint16Array(capacity * 6);
  for (let i = 0; i < capacity; i++)
    indices.set(
      [i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3],
      i * 6,
    );
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        map: { value: texture },
        age: { value: 0 },
        strength: { value: 0 },
        light: { value: 1 },
      },
    ]),
    vertexShader: `
      attribute float weatherAlpha;
      varying vec2 weatherUV; varying float alpha;
      #include <fog_pars_vertex>
      void main() {
        weatherUV = uv; alpha = weatherAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform float age, strength, light;
      varying vec2 weatherUV; varying float alpha;
      #include <fog_pars_fragment>
      void main() {
        vec2 coord = weatherUV;
        coord.y += age * ${snow ? "0.25" : "4.0"};
        ${snow ? "coord.x += sin(age * 0.4 + weatherUV.x * 2.0) * 0.2;" : ""}
        vec4 color = texture2D(map, coord);
        gl_FragColor = vec4(color.rgb * light, color.a * alpha * strength * ${snow ? "0.85" : "0.55"});
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.userData.kind = snow ? "snow" : "rain";
  return mesh;
}

export class WeatherRenderer {
  constructor(texture) {
    this.group = new THREE.Group();
    this.rain = batch(texture("textures/environment/rain.png"), false);
    this.snow = batch(texture("textures/environment/snow.png"), true);
    this.group.add(this.rain, this.snow);
    this.age = 0;
    this.counts = { rain: 0, snow: 0 };
  }
  update(world, position, dt, daylight, underwater = false) {
    this.age += dt;
    this.counts = { rain: 0, snow: 0 };
    const columns = underwater ? [] : precipitationColumns(world, position);
    for (const column of columns) {
      const { x, z, bottom, top, kind, opacity } = column;
      const mesh = this[kind],
        n = this.counts[kind]++;
      const dx = x + 0.5 - position.x,
        dz = z + 0.5 - position.z;
      const length = Math.hypot(dx, dz) || 1;
      const rx = (dz / length) * 0.5,
        rz = (-dx / length) * 0.5;
      const p = mesh.geometry.attributes.position.array;
      p.set(
        [
          x + 0.5 - rx,
          bottom,
          z + 0.5 - rz,
          x + 0.5 + rx,
          bottom,
          z + 0.5 + rz,
          x + 0.5 + rx,
          top,
          z + 0.5 + rz,
          x + 0.5 - rx,
          top,
          z + 0.5 - rz,
        ],
        n * 12,
      );
      const seed =
        ((Math.imul(x, 73428767) ^ Math.imul(z, 912931)) >>> 0) / 4294967296;
      mesh.geometry.attributes.uv.array.set(
        [
          seed,
          bottom / 4 + seed,
          seed + 1,
          bottom / 4 + seed,
          seed + 1,
          top / 4 + seed,
          seed,
          top / 4 + seed,
        ],
        n * 8,
      );
      mesh.geometry.attributes.weatherAlpha.array.fill(
        opacity,
        n * 4,
        n * 4 + 4,
      );
    }
    for (const mesh of [this.rain, this.snow]) {
      const count = this.counts[mesh.userData.kind];
      mesh.visible = count > 0;
      mesh.geometry.setDrawRange(0, count * 6);
      for (const attribute of Object.values(mesh.geometry.attributes))
        attribute.needsUpdate = true;
      mesh.material.uniforms.age.value = this.age;
      mesh.material.uniforms.strength.value =
        world?.weatherState?.rainStrength ?? Number(world?.weather !== "clear");
      mesh.material.uniforms.light.value = Math.max(0.3, daylight);
    }
  }
}
