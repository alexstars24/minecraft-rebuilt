# Minecraft Rebuilt

An independently implemented voxel game using the Minecraft textures supplied in this project. This is an active reconstruction effort, not a finished 1:1 Minecraft replacement. The current priority is responsive play and a normally completable Survival game; complex background behavior may be simplified.

## Run

```sh
npm install
npm start
```

Open **http://localhost:4173**. Click **Singleplayer** and create or select a world. Loading enters gameplay directly, with no second entry screen. Mouse capture is requested from the initiating click; Escape releases it and opens the pause menu. Worlds and settings are stored locally in your browser. Use the same browser profile and URL to continue a saved world.

## Controls

WASD move; mouse look; Space jump (double tap in Creative to fly); Shift sneak/fly down; Ctrl or double-tap W sprint; left mouse mine/attack; right mouse use/place (hold/release to shoot a bow); middle mouse pick block; E inventory; Q drop; F swap offhand; 1–9/wheel select hotbar; F3 debug; F5 perspective; T chat; / command; Escape pause. Shift-click moves stacks or crafts directly into inventory; number keys swap a hovered inventory slot with the hotbar. Left-drag divides carried items equally, right-drag distributes one per slot, double-click collects a stack, and Shift-double-click transfers matching stacks between sections. Creative catalog clicks select one item, repeated clicks adjust its count, Shift selects the maximum and middle-click clones a stack. Creative C+1–9 saves a hotbar and X+1–9 restores it while the inventory is closed; saved hotbars are shared across worlds in the same browser profile.

These are the default controls. **Options → Controls → Key Binds** supports keyboard and mouse rebinding, conflict indicators and individual/all-key reset. Controls also includes functional Auto-Jump, off by default. Mouse Settings controls sensitivity and axis inversion; Sneak and Sprint can use Hold or Toggle. Read-only crafting/furnace outputs accept number-key/offhand transfers into empty destinations and Q/Ctrl+Q drops without duplicating results or consuming blocked recipes.

## Current systems

- Original title/logo/buttons/font/HUD/inventory assets; Creative categories, row scrolling, equipment inventory and saved hotbars; options and world creation; Survival, Hardcore, Creative; local saves.
- Deterministic streamed terrain, seven climate biomes, rivers, trees, caves, ores, villages, and Superflat. Independently generated underground strongholds have connected corridors/stairs, libraries, cells, storage, silverfish spawners and End portal rooms.
- Slope-aware water/lava spread, supported source conversion, fluid mixing/plant loot, source-only buckets, continuous corner surfaces/flow UVs and currents. Flowing animation retains original 32px frames; lava is opaque. Water surface height controls immersion, fog and breath; dropped items float and save their motion.
- World creation edits six functional world-update rules with validation, Done/Cancel/Reset and command/save consistency.
- Fixed 20 Hz physics with walking, sprinting, jumping, sneaking, swimming, Creative flight, falling, collision, half-height stepping, and block shape targeting.
- Mining hardness/tool tiers, placing, block drops, inventory transfers, crafting grids/recipes, chest storage, furnace smelting, equipment and armor.
- Health, hunger, saturation, fall/drowning/lava damage, food, death and respawn.
- Animated pigs, cows, sheep, chickens, zombies and creepers; wandering/chasing, melee damage, drops and explosions.
- Exposed-face meshes, 16-block vertical render sections, ambient occlusion, propagated sky/torch light, day/night, stars, clouds, rain, particles, original sounds/music.
- Slabs, stairs, doors, trapdoors, fences, glass panes, beds, and shaped chest geometry.
- Stable world camera, smooth crouch transitions, distance-based hand movement, single-pass third-person camera, animated original textures, mipmapped terrain, and extruded sprite items.
- Bow draw stages, charge-dependent speed/damage, arrow flight and impacts, ammo/durability, embedded-arrow pickup, and saved projectiles; burning furnace texture/light and fuel residue.
- Farmland hydration, crop stages/growth, bone meal, harvest/seed drops, sugar cane, farm recipes and baking; animal food lures, breeding, baby growth and egg laying.
- Shape-aware damage outlines, preserved leaf canopy faces, original mining sound variants, safe empty-hand mining, inventory recapture/focus recovery, and corrected animal texture coordinates.
- Original cloud-pattern geometry, varied rotating stars, blue day/dark night sky, moon phases, eight-chunk default view and extended fog.
- Original positional mob sounds, distance-driven footsteps and streamed classic menu/Survival/Creative music; separate audio category settings.
- Biome grass/foliage colormaps, persistent placed leaves, natural decay/species loot, log axes, five sapling species and corrected entity geometry, attached hip/head parts and diagonal walking strides.
- Equipment/crafting/cursor death drops, Hardcore spectating restrictions, complete inventory autosaves, final save flushing and recovery after failed writes.
- Snow supports eight saved depths, cropped side artwork, shape-aware targeting/collision, stacking and depth-based shovel drops. Unsupported layers disappear immediately, including repaired legacy edits; full snow blocks retain their floating behavior. Thin snow preserves grass; thicker cover changes it to dirt on a random tick. Completed block-light maps permit light-based melting; skylight does not melt snow.
- Capture requests retain their own asynchronous results, wait for inventory release and reject late grants to menus. Recovery has ten engine regressions, but native Chrome rotation on this implementation still needs verification while the Mac is unlocked.
- Weather uses roof-aware world columns and original rain/snow textures, biome/height precipitation, gradual sky changes, saved weather cycles and snow regeneration. Weather volume/subtitles are functional; commands support duration units and weather/accumulation rules. Lightning and complete weather interactions remain unfinished.
- Cross-chunk sky/block light uses neighboring geometry and water depth, independent of mesh build order. Sliced lighting jobs reject stale edits before publishing.
- Functional brightness, framerate limit, smooth lighting, particle levels, GUI scale, clouds, shadows, audio categories and directional sound subtitles. Settings persist across reloads and migrate older profiles.

- Sand/gravel use saved continuous falling motion, original textures, shape-aware landing and persistent scheduled updates. Torch/partial-block landing preserves items and support; blocks covering heads cause suffocation and players can escape an existing overlap.
- Auto-jump uses the normal jump impulse and actual collision shapes. Crouched stepping handles low ceilings; diagonal edge protection checks both movement axes together. Jump exhaustion and breath survive saves.
- Beds use cancellable simulation sleep, a lying pose, fading screen, chat and Leave Bed/Escape. Safe saved respawn handles obstruction and missing beds. Sleep integrates with thunderstorms and weather/daylight cycling; `/gamerule doDaylightCycle` is functional.

See [docs/STATUS.md](docs/STATUS.md) for known gaps and unverified areas. Rendering uses Three.js; all game systems in `src/` are independently authored. Original media are the supplied textures and sound/music assets from Mojang's official resource CDN.

## Develop

```sh
npm test            # engine tests
npm run assets      # regenerate atlases/icons from textures/
python3 scripts/package-game.py   # portable build in release/
```
