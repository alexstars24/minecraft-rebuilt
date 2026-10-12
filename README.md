# Minecraft Rebuilt

An independently implemented voxel game using the Minecraft textures supplied in this project. This is an active reconstruction effort, not a finished 1:1 Minecraft replacement. The current priority is responsive play and a normally completable Survival game; complex background behavior may be simplified.

## Run

```sh
npm install
npm start
```

Open **http://localhost:4173**. Click **Singleplayer** and create or select a world. Loading enters gameplay directly, with no second entry screen. Mouse capture is requested from the initiating click; Escape releases it and opens the pause menu. Worlds and settings are stored locally in your browser. Use the same browser profile and URL to continue a saved world.

The installed Codex in-app browser rejected mouse capture in the isolated compatibility test. Menu, inventory and rendered environment checks work there. The simulation stays frozen until capture succeeds so a player cannot take damage while controls are unavailable. Use the in-app browser for these development checks and reuse one Chrome session when captured mouse movement is required. One native Chrome E/open/E/close circuit recaptured the mouse and actual dragging changed the facing direction. A repeated current-build audit remains open: the Mac locked before the follow-up could continue.

The rendering library is Three.js. All game systems in `src/` were independently authored. No Minecraft recreation code was searched for, copied, or adapted. Original media are supplied textures and sound/music assets downloaded from Mojang's official resource CDN; no Minecraft client or server code was downloaded. The original ending text was retrieved through bounded requests for just its media entries, with integrity checks and no implementation files.

The Nether now includes fortresses, blazes, endermen, resource drops and Eye crafting. Eyes can locate strongholds and activate twelve inward-facing End portal frames. Pearl throwing and saved End arrival work. The End now has an independently authored pillar/crystal arena, saved dragon phases and combat, boss bar, death rewards, an earned exit, and the original End poem/credits. Engine tests and scripted browser checks cover saved victory, the original ending, home reload and three repeated completed-End exits; a complete manual resource-to-ending Survival run is still unverified. Structure layouts, terrain and seed positions differ from Mojang's generator. See [DIMENSION_PROGRESSION.md](DIMENSION_PROGRESSION.md) for implemented behavior and remaining requirements.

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

Nether portals and dimension travel are now functional. Light a valid obsidian frame with flint and steel; Survival entry takes four seconds, and leaving the portal allows its cooldown to expire. Each visited dimension saves its own terrain, containers and simulation records while retaining one player inventory. The Nether includes five independently generated biomes, original materials, portal animation/audio, fog, lava seas and its bedrock roof. Water evaporates and beds explode there. Natural fortresses, blaze/enderman resources, strongholds, Eye guidance/crafting, pearl throwing and ordinary End portal entry are implemented. The saved dragon fight, earned exit portal, original ending and home return are implemented; a complete unassisted Survival run remains unverified. See [DIMENSION_PROGRESSION.md](DIMENSION_PROGRESSION.md).

See [PROGRESS.md](docs/PROGRESS.md) for the current fidelity audit and next work. Many Minecraft systems remain incomplete, including multiplayer, several advanced Survival systems, redstone, numerous entities/blocks/recipes, enchanting, potions and complete structure generation. World generation is independently authored and is not compatible with Mojang's seed layouts.

## Verify

```sh
npm test
```

Current UI verification uses native input in the Codex in-app browser with an isolated audit world. Captured mouse checks reuse Chrome, following the user's browser preference. Browser-free engine tests run through `npm test`. Retained automated external runners remain disabled by default; they are historical evidence rather than the current native-input workflow.

Historical scripts cover input, trees, gameplay, containers, camera, visuals, farming, Survival menus, vegetation, atmosphere and entities. Earlier results are documented in [BUG_AUDIT.md](BUG_AUDIT.md); the latest full automated Chrome audit was stopped at the user's request and is incomplete. The complete prior baseline is preserved in `tests/results/bug-audit-before-combat-fixes.json`. The current suite passes **308 engine/media tests**. Stronghold traversal, Eye/pearl motion, frame orientation, End transitions and repeated saving are covered by the 13 End-entry engine tests and retained scoped native reports. The final entry-native audit was interrupted. The 15 new End-fight tests cover combat, saved rewards and ending controllers; captured gameplay and a complete Survival run remain unverified. Dimension migration, portal travel, repeated save/respawn and environment evidence is in `tests/results/dimensions-results.json`. Latest fluid, bucket, rendering, world-rule and repeated save evidence is in `tests/results/fluids-results.json`; falling-block, collision and repeated save/landing evidence is in `tests/results/falling-blocks-results.json`; movement, bed, settings and command evidence is in `tests/results/movement-sleep-results.json`. Native weather/settings/audio evidence is in `tests/results/weather-results.json`; snow/capture evidence remains in `tests/results/snow-capture-results.json`; the previous environment/settings/output and partial Chrome reports remain preserved. Snow support was checked three times in the loaded game; the rendered pool fixture repeated support, chunk-order and save/reload checks six times. The latest snow fixture checked all eight depths and repeated placement, landing, reload and removal three times. Native right/middle held drags and consistently reliable captured gameplay still require verification. These checks do not establish full parity or a bug-free game.

Generated assets are already included. Regenerate block definitions with `node scripts/definitions.mjs` before regenerating the atlas/font/icons with `scripts/assets.py`, which requires Python, Pillow and fontTools. `scripts/fetch-sounds.py` fetches media from official Mojang hosts.


## Responsiveness and lava

Terrain generation and meshing yield across frames, valid light fields are reused, abandoned distant generation is released, hidden tabs stop drawing and idle HUD elements are retained. The former default 1.5× rendering resolution migrates once to 1× while preserving view distance and later deliberate resolution choices.

Lava now has stronger drag than water, immediate contact damage, continued burning after escape, a one-block shoreline jump, dense submerged fog and original animated first-person fire. Water extinguishes immediately. Saved fire state and chunk boundaries are covered. The current full regression suite passes **308/308**. Controlled browser measurements reached about 60 FPS at 1× resolution after all 233 chunks of the eight-chunk view loaded. Each scene ran for 20 seconds; the Overworld included 24 mobs, while the Nether scene had no mobs and movement eventually met terrain. These measurements do not establish a guarantee for every world or device. See [PERFORMANCE_AND_LAVA.md](PERFORMANCE_AND_LAVA.md).


Long-distance animal exploration now preserves distant farms as compact saved records while releasing their models, prevents invisible animals from regenerating unloaded terrain, and lets newly visited areas populate independently of distant farms. See [EXPLORATION_AUDIT.md](EXPLORATION_AUDIT.md) for the scoped verification.


## Sharing handoff — October 11

Final distant loot/TNT correction preserves unloaded-region item/fuse state without regenerating remote terrain. Final complete regression: 308/308. The portable game, local launcher and instructions are in `release/Minecraft-Rebuilt.zip` and `release/Minecraft Rebuilt/How to Play.md`. Packaging and portable UI evidence are under `tests/results/share-package-*`. The user requested ending development for sharing; no full 1:1 completion or complete unassisted Survival playthrough is claimed. Multiplayer is not available.
