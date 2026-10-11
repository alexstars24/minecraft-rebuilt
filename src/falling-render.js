import {
  attachEntityLighting,
  updateEntityLighting,
  EntityShadow,
} from "./entity-visuals.js";

export class FallingBlockRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    this.views = new Map();
  }
  dispose(view) {
    view.mesh.removeFromParent();
    view.mesh.geometry.dispose();
    view.mesh.material.dispose();
    view.shadow.dispose();
  }
  clear() {
    for (const view of this.views.values()) this.dispose(view);
    this.views.clear();
  }
  update(world, alpha = 1) {
    const live = new Set();
    for (const e of world.falling.entries) {
      live.add(e.id);
      let view = this.views.get(e.id);
      if (!view) {
        const mesh = this.renderer.blockItemMesh(e.block, 1);
        view = {
          mesh,
          light: attachEntityLighting(mesh, this.renderer.sunlight),
          shadow: new EntityShadow(this.renderer),
        };
        this.renderer.scene.add(mesh);
        this.views.set(e.id, view);
      }
      const pos = {};
      for (const axis of ["x", "y", "z"])
        pos[axis] = e.prev[axis] + (e.pos[axis] - e.prev[axis]) * alpha;
      view.mesh.position.set(pos.x, pos.y + 0.49, pos.z);
      updateEntityLighting(view.light, world, pos, 0.98);
      view.shadow.update(world, pos, 0.5);
    }
    for (const [id, view] of this.views)
      if (!live.has(id)) {
        this.dispose(view);
        this.views.delete(id);
      }
  }
}
