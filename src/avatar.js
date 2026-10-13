import * as THREE from "three";
import { skinBox } from "./render.js";
// Sign of the forward tilt that lays the model along its facing.
const SWIM_TILT = 1;
export class Avatar {
  constructor(texture) {
    this.group = new THREE.Group();
    const part = (w, h, d, u, v, pixels, x, y, z) => {
      const mesh = skinBox(w, h, d, texture, u, v, pixels, 64, 64);
      mesh.position.set(x, y, z);
      this.group.add(mesh);
      return mesh;
    };
    this.body = part(0.5, 0.75, 0.25, 16, 16, [8, 12, 4], 0, 1.125, 0);
    this.headPivot = new THREE.Group();
    this.headPivot.position.y = 1.5;
    this.group.add(this.headPivot);
    this.head = skinBox(0.5, 0.5, 0.5, texture, 0, 0, [8, 8, 8], 64, 64);
    this.head.position.y = 0.25;
    this.headPivot.add(this.head);
    const hat = skinBox(0.525, 0.525, 0.525, texture, 32, 0, [8, 8, 8], 64, 64);
    hat.position.y = 0.25;
    this.headPivot.add(hat);
    this.limbs = [];
    for (const [x, y, u, v, w, h, d] of [
      [-0.375, 1.5, 40, 16, 0.25, 0.75, 0.25],
      [0.375, 1.5, 32, 48, 0.25, 0.75, 0.25],
      [-0.125, 0.75, 0, 16, 0.25, 0.75, 0.25],
      [0.125, 0.75, 16, 48, 0.25, 0.75, 0.25],
    ]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      const mesh = skinBox(w, h, d, texture, u, v, [4, 12, 4], 64, 64);
      mesh.position.y = -h / 2;
      pivot.add(mesh);
      this.group.add(pivot);
      this.limbs.push(pivot);
    }
  }
  // Worn armor drawn over the body like Java's armor layers: helmet, chest
  // (body and arms) and boots use the humanoid texture, leggings their own.
  setArmor(armor, texture) {
    const key = (armor || []).map((s) => s?.id || "").join(",");
    if (key === this.armorKey) return;
    this.armorKey = key;
    for (const m of this.armorMeshes || []) {
      m.removeFromParent();
      m.geometry.dispose();
      m.material.dispose();
    }
    this.armorMeshes = [];
    const material = (id) => {
      const name = String(id).split("_")[0];
      return (
        { golden: "gold" }[name] ||
        (["leather", "iron", "diamond", "netherite", "chainmail"].includes(name)
          ? name
          : null)
      );
    };
    const layer = (
      parent,
      w,
      h,
      d,
      u,
      v,
      px,
      inflate,
      path,
      y = 0,
      leather,
    ) => {
      const m = skinBox(
        w + (2 * inflate) / 16,
        h + (2 * inflate) / 16,
        d + (2 * inflate) / 16,
        texture(path),
        u,
        v,
        px,
        64,
        32,
      );
      // Undyed leather is Java's default brown.
      if (leather) m.material.color.set(0xa06540);
      m.position.y = y;
      parent.add(m);
      this.armorMeshes.push(m);
    };
    const [helmet, chest, legs, boots] = armor || [];
    const humanoid = (s) =>
      `textures/entity/equipment/humanoid/${material(s.id)}.png`;
    if (helmet && material(helmet.id))
      layer(
        this.headPivot,
        0.5,
        0.5,
        0.5,
        0,
        0,
        [8, 8, 8],
        1,
        humanoid(helmet),
        0.25,
        material(helmet.id) === "leather",
      );
    if (chest && material(chest.id)) {
      const leather = material(chest.id) === "leather";
      layer(
        this.group,
        0.5,
        0.75,
        0.25,
        16,
        16,
        [8, 12, 4],
        1,
        humanoid(chest),
        1.125,
        leather,
      );
      for (const arm of this.limbs.slice(0, 2))
        layer(
          arm,
          0.25,
          0.75,
          0.25,
          40,
          16,
          [4, 12, 4],
          1,
          humanoid(chest),
          -0.375,
          leather,
        );
    }
    if (legs && material(legs.id)) {
      const path = `textures/entity/equipment/humanoid_leggings/${material(legs.id)}.png`,
        leather = material(legs.id) === "leather";
      layer(
        this.group,
        0.5,
        0.75,
        0.25,
        16,
        16,
        [8, 12, 4],
        0.5,
        path,
        1.125,
        leather,
      );
      for (const leg of this.limbs.slice(2))
        layer(
          leg,
          0.25,
          0.75,
          0.25,
          0,
          16,
          [4, 12, 4],
          0.5,
          path,
          -0.375,
          leather,
        );
    }
    if (boots && material(boots.id))
      for (const leg of this.limbs.slice(2))
        layer(
          leg,
          0.25,
          0.75,
          0.25,
          0,
          16,
          [4, 12, 4],
          1,
          humanoid(boots),
          -0.375,
          material(boots.id) === "leather",
        );
  }
  update(player, time) {
    const spectator = player.mode === "Spectator";
    this.body.visible = !spectator;
    for (const limb of this.limbs) limb.visible = !spectator;
    const pos = player.renderPos || player.pos;
    this.group.position.set(pos.x, pos.y, pos.z);
    if (player.sleeping) {
      const bed = player.sleeping;
      this.group.position.set(
        bed.head.x + 0.5 - bed.dx * 1.5,
        bed.head.y + 0.65,
        bed.head.z + 0.5 - bed.dz * 1.5,
      );
      this.group.rotation.set(
        Math.PI / 2,
        (bed.facing * Math.PI) / 2 + Math.PI,
        0,
        "YXZ",
      );
      this.headPivot.rotation.x = 0;
      this.body.rotation.x = 0;
      for (const limb of this.limbs) limb.rotation.x = 0;
      return;
    }
    if (player.lowPose && !player.sneaking) {
      // Swimming/crawling: the body lies along the view, arms stroke.
      this.group.position.y = pos.y + 0.3;
      this.group.rotation.set(
        SWIM_TILT * (Math.PI / 2 - player.pitch),
        player.yaw + Math.PI,
        0,
        "YXZ",
      );
      const stroke = player.stats.distance * Math.PI * 0.4;
      this.headPivot.rotation.x = -SWIM_TILT * 0.9;
      this.body.rotation.x = 0;
      this.limbs[0].rotation.x = this.limbs[1].rotation.x =
        Math.PI + Math.sin(stroke) * 0.6;
      this.limbs[2].rotation.x = Math.sin(stroke * 2) * 0.3;
      this.limbs[3].rotation.x = -Math.sin(stroke * 2) * 0.3;
      return;
    }
    this.group.rotation.set(0, player.yaw + Math.PI, 0, "YXZ");
    this.headPivot.rotation.x = -player.pitch;
    const speed = Math.min(1, Math.hypot(player.vel.x, player.vel.z) * 5),
      phase = player.stats.distance * Math.PI * 0.6;
    this.limbs.forEach(
      (limb, i) =>
        (limb.rotation.x =
          Math.sin(phase + (i === 0 || i === 3 ? 0 : Math.PI)) * speed * 0.8),
    );
    this.body.rotation.x = player.sneaking ? 0.25 : 0;
  }
}
