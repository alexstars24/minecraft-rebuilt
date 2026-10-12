# Status

Condensed from the October 10–11 audit logs (see git history before 2026-10-12 for full evidence). Update this file as work lands.

## Architecture

- Buildless browser ES modules served by `scripts/serve.mjs`; Three.js for WebGL only. Terrain, meshing, lighting, physics, entities, UI and saves are independently authored.
- 16×16 chunks, Y −64..319, deterministic generation (not Mojang seed-compatible), exposed-face meshes with atlas, AO and 16-block render sections.
- Fixed 20 Hz simulation with interpolated rendering. Chunk generation, lighting and meshing run as cooperative generators under a ~4 ms per-frame budget.
- Worlds saved in IndexedDB; settings in localStorage.

## Implemented (first pass or better)

Title/options/world creation; Survival, Hardcore, Creative; inventory, crafting, chests, furnaces, armor, offhand; mining tiers, health/hunger, death/respawn; fluids and buckets; weather and snow; beds/sleep; farming and breeding; passive and hostile mobs; bows and arrows; TNT; falling blocks; Nether (portals, five biomes, fortresses, blazes, endermen); strongholds, Eyes of Ender, End portal; End dragon fight, exit portal, poem/credits and return home.

## Known gaps

- Only a subset of blocks/items/recipes/entities. Missing: villagers, redstone, enchanting, potions, shields, crossbows, tipped arrows, multiplayer.
- Stairs have no inner/outer corners; no fence gates, chest merging, door hinges, waterlogging. Visible armor rendering missing.
- Explosion cover/resistance needs refinement. Mob fluid behavior, exact fluid calibration missing.
- Villages are small approximations; tree and structure generation are approximations.
- Settings, advancements, statistics and commands are subsets. Audio event coverage incomplete.

## Unverified

- Captured mouse gameplay on the current build (camera, movement, inventory close/recapture, pause/resume, reload). Earlier checks were scripted fixtures or menu-only.
- A complete unassisted Survival run from a new world to the ending.
- In-game load time after the 2026-10-12 generation/lighting speedup (Node CPU: Overworld 6.7→5.2 s, Nether 10.8→4.8 s, End 2.4→1.4 s for the 233-chunk view).
