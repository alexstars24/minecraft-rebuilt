# Roadmap to 1:1 Java Minecraft

Goal: play like Java Edition (1.21 behavior and look), leaving out only overly complex systems. Ordered by what a player notices first. Items marked **(Pillow)** need new block textures packed into the atlas.

## 1. Playability and verification (ongoing)

- Captured-mouse testing in real Chrome: camera, movement, inventory close/recapture, pause/resume, save/reload.
- A full Survival run on a new world: wood → stone → iron → diamonds → Nether → blazes/pearls → stronghold → dragon → credits.
- Investigate the flaky enderman-teleport test.
- Fog/render distance: terrain disappears too early when flying high.
- In-game load-time measurement after the chunk speedups.

## 2. Missing everyday blocks (Pillow)

- Wood sets for every wood type: stairs, slabs, fences, fence gates, doors, trapdoors, signs, buttons, pressure plates (currently mostly oak only). Add dark oak, jungle, mangrove, bamboo woods and trees.
- Ladders, signs with editable text, item frames, scaffolding.
- All 16 colors: wool, beds, carpet, stained glass/panes, terracotta, concrete, concrete powder (falls, hardens in water).
- Stone family: granite/diorite/andesite (+ polished, generated in stone), smooth stone, stone slabs/stairs/walls for each, sandstone variants, mossy cobblestone, cobblestone walls.
- Light sources: lantern, soul torch/lantern, campfire, jack o'lantern, redstone lamp.
- Utility blocks: anvil (repair/rename), smoker, blast furnace, barrel, ender chest, composter, cauldron, grindstone, stonecutter, loom, lectern.
- Natural: flowers (all overworld types), ferns, large grass, vines, lily pads, kelp/seagrass, mushroom blocks, ice/packed ice, mossy/cobbled deepslate, dripstone basics, amethyst.
- Ores already exist; add deepslate ore variants and raw ore blocks.

## 3. Survival systems

- Status effects (regeneration, absorption, speed, poison, fire resistance…) with HUD icons, then golden apples, potions and milk use them.
- Fishing rod and fish (cod, salmon, pufferfish, tropical fish; treasure/junk loot).
- Boats and minecarts with rails (powered rails via redstone basics).
- Enchanting table + bookshelves, anvils, XP spending; core enchantments (Efficiency, Unbreaking, Fortune, Silk Touch, Sharpness, Protection, Power, Infinity, Feather Falling, Mending).
- Brewing stand with core potions (healing, strength, speed, fire resistance, night vision, invisibility), splash potions.
- Shields (block, disable by axe), crossbows, tridents-lite, chainmail armor, armor visible on players/mobs.
- Hunger detail: saturation drain parity, cake, cookies, cocoa, sweet berries, honey.
- Sprint-jump, swimming (sprint-swim), crawling pose, elytra (End city loot, after End cities).

## 4. Mobs (Java behavior and drops)

- Overworld hostiles: skeleton (bow), spider (climb, night only hostile), cave spider, witch, slime (swamp/slime chunks), drowned, husk, stray, phantom, enderman already exists.
- Passives: horse/donkey (taming, saddle), wolf (taming, sit), cat/ocelot, rabbit, fox, bee (hives, honey), turtle, squid/glow squid, dolphin, axolotl, goat, llama, parrot, bat.
- Villagers: professions from workstations, trading UI (emeralds), beds/breeding, iron golems, zombie villagers; wandering trader.
- Nether: ghast, piglin (bartering with gold), zombified piglin, hoglin, magma cube, wither skeleton (skulls), strider.
- Raids/pillagers only if simple enough; Wither and warden are optional (complex).

## 5. World generation

- More biomes: swamp, jungle, dark forest, mountains/peaks (higher terrain), beaches/stony shores, oceans (deep/frozen/warm with coral), mushroom fields, badlands, meadow, cherry grove, flower forest, ice spikes, river variants.
- Larger biome scale and Java-like terrain shapes (taller mountains, deeper oceans, cliffs).
- Caves: large cheese/spaghetti caves, aquifers, lava pools, dripstone/lush caves (simplified).
- Structures: desert/jungle temples, igloos, shipwrecks, ocean ruins, ruined portals, mineshafts (with rails and chest minecarts), dungeons (spawner + chests), pillager outposts, woodland mansion (optional), bastions, End cities with ships (elytra).
- Village detail: villagers and job sites, more building types (blacksmith, library, church), dirt paths (Pillow), bells.

## 6. Redstone (basic, no exotic contraptions)

- Redstone dust (power levels 0–15), torches, levers, buttons, pressure plates, repeaters, comparators (simple), lamps, doors/trapdoors opened by power, pistons/sticky pistons, observers, hoppers, droppers/dispensers, TNT ignition, note blocks.

## 7. Interface parity

- Advancements screen with real Java advancements; statistics screen.
- Recipe unlocking (recipes appear as you collect ingredients), recipe book tabs.
- Full commands: /give with counts/NBT-lite, /effect, /enchant, /fill, /clone, /locate, /difficulty, /xp, /spawnpoint, /time query.
- Chat, death messages, subtitles; F3 parity (light levels, chunk info).
- Settings: FOV, FOV effects, chunk fade, mipmaps, sounds per category, key binds already exist.
- Multiplayer: out of scope unless requested (complex).

## 8. Audio and visuals

- Footstep/dig/place sounds for all materials, ambient cave sounds, biome music sets, underwater ambience.
- Smooth lighting/AO parity, block breaking particles per block, entity hurt flash, held item animations (eat/drink, bow, shield), sunrise/sunset fog colors.
- Animated textures for all blocks that have them (fire, lava, water, portal, seagrass, kelp, sea lantern…).

## Explicitly skipped (overly complex)

Multiplayer/Realms, full Mojang seed parity, the warden/deep dark, raids with all mob types, complex redstone timing quirks, data packs/commands with full NBT.
