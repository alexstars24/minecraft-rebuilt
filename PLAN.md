# Minecraft Rebuilt development plan

The game is implemented independently. Minecraft media consist of supplied textures and audiovisual assets fetched from Mojang's official resource CDN. References concern appearance and behavior; recreation code is excluded.

## Architecture
- Buildless browser ES modules and a local Node HTTP server.
- Three.js for general-purpose WebGL rendering; custom voxel terrain, meshing, physics, gameplay, menus, persistence, and entity logic.
- Deterministic world generation, 16×16 chunks, exposed-face meshes with texture atlases and ambient occlusion.
- Fixed 20 Hz simulation; separate interpolated rendering.
- IndexedDB world saves and local settings.

## Development stages
Current priority: fix reported and newly reproduced bugs, then repeat gameplay audits before expanding features. A regression pass does not establish full Minecraft parity.
1. Title screen, settings, world creation, saved-world selection, chunk terrain, correct player movement, block interaction, HUD, survival/creative inventory, recipe crafting, saves.
2. Entity animation/AI, combat, food, health, hunger, equipment, furnace/chest loop, dynamic fluids, weather, lighting and audio.
3. Broader blocks/items/recipes/biomes/structures, dimensions, progression, redstone and additional mechanics.
4. Repeated actual gameplay comparisons and performance/visual fixes.

## Fidelity constraints
- Preserve original textures and nearest-neighbor pixels, native GUI scale/layout, font atlas and supplied logo.
- Java-style controls: WASD, mouse, Space, Shift, Ctrl, E, Q, 1–9, mouse wheel, F, F3, F5, Escape.
- Survival starts with an empty inventory. Creative supports flight and item catalog.
- Independently authored procedural generation is deterministic but is not Mojang's seed-compatible terrain generator.
- Do not claim full parity until the outstanding feature audit passes.

## Reference log
- https://www.minecraft.net/en-us/article/minecraft-controls
- https://minecraft.wiki/w/Tutorial:Menu_screen/Java_Edition (visual/UI overview only)
- https://threejs.org/docs/ (renderer API)
- https://www.minecraft.net/pl-pl/article/taking-inventory--bow (bow behavior only)
- https://minecraft.wiki/rest.php/v1/page/Arrow/html (projectile mechanics reference only)
- https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock (browser mouse capture behavior)
- https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API (capture/unlock events and gesture requirements)

- https://www.minecraft.net/es-es/article/block-week-leaves (leaf appearance and species drops; the article's older decay distance is superseded by the Java block-state references)
- https://minecraft.wiki/w/Oak-log-top (log axis behavior)
- https://ja.minecraft.wiki/w/ブロック状態 (Java leaf distance and persistence behavior)
- https://minecraft.wiki/w/Taiga (supported-biome climate/color reference)
- https://zh.minecraft.wiki/w/平原 (Plains climate/color reference)
- Supplied `textures/colormap/grass.png` and `foliage.png` (original palette pixels)

- https://www.minecraft.net/en-us/article/minecraft-snapshot-21w37a (official cloud-height change to Y=192)
- https://minecraft.wiki/w/Cloud (observed cloud appearance and movement; no implementation source)
- Mojang 1.21.5 asset inventory and resource CDN (original sound/music media only; recorded paths/hashes in `assets/sound-sources.json`)
