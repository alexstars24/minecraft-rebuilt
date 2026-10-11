import * as THREE from "three";
import { blocks } from "./blocks.js";
import { boxesFor } from "./shapes.js";
import { chunkKey, index, MIN_Y, MAX_Y } from "./world.js";

export function attachEntityLighting(group, sunlight = { value: 1 }) {
  const levels = {
    entitySky: { value: 1 },
    entityBlock: { value: 0 },
    entityFlash: { value: 0 },
    entityDay: sunlight,
    entityAmbient: { value: 0.025 },
  };
  const seen = new Set();
  group.traverse((part) => {
    if (!part.material) return;
    for (const material of [part.material].flat()) {
      if (seen.has(material)) continue;
      seen.add(material);
      if (material.userData.fullBright) continue;
      const compile = material.onBeforeCompile.bind(material);
      const key = material.customProgramCacheKey();
      const lambert = material.isMeshLambertMaterial;
      material.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        Object.assign(shader.uniforms, levels);
        shader.fragmentShader =
          "uniform float entitySky,entityBlock,entityDay,entityFlash,entityAmbient;\n" +
          shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <color_fragment>",
          "#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.0),entityFlash);",
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `outgoingLight *= max(vec3(entityAmbient),max(vec3(pow(entitySky,1.4)*entityDay),vec3(pow(entityBlock,1.4))*vec3(1.0,0.82,0.62)))${lambert ? "/max(0.15,entityDay)" : ""};\n#include <opaque_fragment>`,
        );
      };
      material.customProgramCacheKey = () => key + "|entity-light-v1";
      material.needsUpdate = true;
    }
  });
  return levels;
}

export function updateEntityLighting(levels, world, pos, height = 1) {
  if (levels.entityAmbient)
    levels.entityAmbient.value = world.type?.ambient ?? 0.025;
  const x = Math.floor(pos.x),
    y = Math.floor(pos.y + height * 0.85),
    z = Math.floor(pos.z);
  const chunk = world.chunks.get(
    chunkKey(Math.floor(x / 16), Math.floor(z / 16)),
  );
  if (y > (world.maxY ?? MAX_Y)) {
    levels.entitySky.value = world.hasSky === false ? 0 : 1;
    levels.entityBlock.value = 0;
    return;
  }
  if (y < (world.minY ?? MIN_Y)) {
    levels.entitySky.value = 0;
    levels.entityBlock.value = 0;
    return;
  }
  const at = index(((x % 16) + 16) % 16, y, ((z % 16) + 16) % 16);
  levels.entitySky.value = (chunk?.sky?.[at] ?? world.lightAt(x, y, z)) / 15;
  levels.entityBlock.value = (chunk?.light?.[at] ?? 0) / 15;
}

// Project the supplied radial art onto the actual occupied top surfaces.
// Geometry follows the block grid; the texture center follows the entity each frame.
export function shadowSurfaces(world, pos, radius, drop = 3) {
  const positions = [],
    indices = [];
  for (let z = Math.floor(pos.z - radius); z <= Math.floor(pos.z + radius); z++)
    for (
      let x = Math.floor(pos.x - radius);
      x <= Math.floor(pos.x + radius);
      x++
    )
      for (
        let y = Math.floor(pos.y);
        y >= Math.max(MIN_Y, Math.floor(pos.y - drop));
        y--
      ) {
        const id = world.get(x, y, z, false);
        if (!blocks[id]?.solid) continue;
        const boxes = boxesFor(world, x, y, z, id, true).filter(
          (b) => y + b[4] <= pos.y + 0.05,
        );
        if (!boxes.length) continue;
        for (const b of boxes) {
          const top = y + b[4] + 0.002,
            n = positions.length / 3;
          positions.push(
            x + b[0],
            top,
            z + b[5],
            x + b[3],
            top,
            z + b[5],
            x + b[3],
            top,
            z + b[2],
            x + b[0],
            top,
            z + b[2],
          );
          indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
        }
        break;
      }
  return { positions, indices };
}

export class EntityShadow {
  constructor(renderer) {
    this.renderer = renderer;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        shadowMap: { value: renderer.texture("textures/misc/shadow.png") },
        shadowCenter: { value: new THREE.Vector3() },
        shadowRadius: { value: 0.5 },
        shadowOpacity: { value: 0.6 },
      },
      vertexShader: `varying vec3 shadowPosition;
        #include <fog_pars_vertex>
        void main(){shadowPosition=(modelMatrix*vec4(position,1.0)).xyz;vec4 mvPosition=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D shadowMap;uniform vec3 shadowCenter;uniform float shadowRadius,shadowOpacity;varying vec3 shadowPosition;
        #include <fog_pars_fragment>
        void main(){vec2 uv=(shadowPosition.xz-shadowCenter.xz)/(2.0*shadowRadius)+0.5;if(any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0)))) discard;
          float alpha=texture2D(shadowMap,uv).a*shadowOpacity*clamp(1.0-(shadowCenter.y-shadowPosition.y)/3.0,0.0,1.0);if(alpha<0.003)discard;gl_FragColor=vec4(0.0,0.0,0.0,alpha);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      fog: true,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    renderer.scene.add(this.mesh);
  }
  update(world, pos, radius, visible = true) {
    this.mesh.visible =
      visible && this.renderer.settings?.entityShadows !== false;
    if (!this.mesh.visible) return;
    this.material.uniforms.shadowCenter.value.set(pos.x, pos.y, pos.z);
    this.material.uniforms.shadowRadius.value = radius;
    const bounds = [
      Math.floor(pos.x - radius),
      Math.floor(pos.z - radius),
      Math.floor(pos.x + radius),
      Math.floor(pos.z + radius),
    ];
    const versions = [];
    for (
      let z = Math.floor(bounds[1] / 16);
      z <= Math.floor(bounds[3] / 16);
      z++
    )
      for (
        let x = Math.floor(bounds[0] / 16);
        x <= Math.floor(bounds[2] / 16);
        x++
      )
        versions.push(world.chunks.get(chunkKey(x, z))?.version ?? -1);
    const key = [...bounds, Math.floor(pos.y * 16), radius, ...versions].join(
      ",",
    );
    if (world === this.world && key === this.key) return;
    this.world = world;
    this.key = key;
    const { positions, indices } = shadowSurfaces(world, pos, radius);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setIndex(indices);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

export const wrapAngle = (angle) =>
  Math.atan2(Math.sin(angle), Math.cos(angle));
export function advanceMobPose(e, distance, target, playerEye) {
  e.prevPose = { ...e.pose, legs: [...e.pose.legs] };
  e.walkPhase += Math.min(distance, 0.5) * 8;
  const desired = Math.min(0.7, distance * 8);
  e.walkAmplitude += (desired - e.walkAmplitude) * 0.4;
  if (e.walkAmplitude < 0.002) e.walkAmplitude = 0;
  e.pose.legs = e.legs.map(
    (leg, k) =>
      Math.sin(
        e.walkPhase +
          (e.legs.length === 4
            ? k === 0 || k === 3
              ? 0
              : Math.PI
            : (k % 2) * Math.PI),
      ) * e.walkAmplitude,
  );
  const yaw = target
    ? Math.max(
        -0.85,
        Math.min(
          0.85,
          wrapAngle(
            Math.atan2(-(target.x - e.pos.x), -(target.z - e.pos.z)) - e.yaw,
          ),
        ),
      )
    : 0;
  const horizontal = target
    ? Math.hypot(target.x - e.pos.x, target.z - e.pos.z)
    : 1;
  const pitch = target
    ? Math.max(
        -0.6,
        Math.min(
          0.6,
          Math.atan2(
            target.y +
              (playerEye || 0) -
              e.pos.y -
              e.head.position.y * (e.age < 0 ? 0.5 : 1),
            horizontal,
          ),
        ),
      )
    : 0;
  e.pose.headYaw += wrapAngle(yaw - e.pose.headYaw) * 0.3;
  e.pose.headPitch += (pitch - e.pose.headPitch) * 0.3;
}
export function renderMobPose(e, alpha) {
  const lerp = (a, b) => a + (b - a) * alpha;
  e.legs.forEach(
    (leg, k) => (leg.rotation.x = lerp(e.prevPose.legs[k], e.pose.legs[k])),
  );
  e.head.rotation.y =
    e.prevPose.headYaw + wrapAngle(e.pose.headYaw - e.prevPose.headYaw) * alpha;
  e.head.rotation.x = lerp(e.prevPose.headPitch, e.pose.headPitch);
  if (e.type === "blaze") {
    const time = (e.orbit || 0) + alpha;
    for (const { mesh, ring, n } of e.rods) {
      const angle =
        time * (ring === 1 ? -0.03 : 0.05) + (n * Math.PI) / 2 + ring;
      const radius = [0.5625, 0.4375, 0.3125][ring];
      mesh.position.set(
        Math.cos(angle) * radius,
        1.2 - ring * 0.35 + Math.cos((time + n * 2) / 10) * 0.1,
        Math.sin(angle) * radius,
      );
    }
    if (e.lighting) e.lighting.entityBlock.value = 1;
  }
  if (e.type === "enderman") e.head.position.y = e.anger ? 3.02 : 2.875;
  const age = lerp(e.prevDeathTime, e.deathTime);
  e.group.rotation.z = e.dead
    ? (Math.min(1, Math.sqrt(age / 20)) * Math.PI) / 2
    : 0;
  const base = e.age < 0 ? 0.5 : 1,
    fuse = lerp(e.prevFuse, e.fuse) / 30;
  if (e.type === "creeper" && !e.dead) {
    const pulse = 1 + Math.sin(fuse * 45) * 0.02;
    e.group.scale.set(
      base * (1 + fuse * fuse * 0.25) * pulse,
      base * (1 - fuse * 0.1) * pulse,
      base * (1 + fuse * fuse * 0.25) * pulse,
    );
    if (e.lighting)
      e.lighting.entityFlash.value =
        e.fuse > 0 && Math.floor(e.fuse / 3) % 2 === 1 ? 0.75 : 0;
  } else {
    e.group.scale.setScalar(base);
    if (e.lighting) e.lighting.entityFlash.value = 0;
  }
}
