# Exploration and distant animals — 2026-10-11

The earlier implementation hid distant passive mobs but retained their full models and continued sampling light during rendering. If their terrain had been evicted, the light query synchronously regenerated it. Distant animals also consumed a global population limit, and a chunk skipped while the limit was full was permanently marked populated. This could leave further exploration empty and repeatedly reload old terrain.

Passive mobs beyond 128 blocks now release their model, materials and shadow into compact records indexed by chunk. Near 112 blocks they reactivate from those records, with a distance margin to avoid repeated loading at the boundary. Health, age, love/breeding state, egg timers, motion and other existing save fields persist. Sleeping records remain in the existing `mobs` save array, so previous saves remain readable. Hostile distance despawning remains separate.

The local animal limit counts nearby living passive animals. Capacity prevents a population attempt without marking that candidate chunk completed, so it can retry later. Spectator exploration does not create new animals. Distant hidden models skip pose/light/shadow work before sampling terrain.

## Evidence

- Three new behavioral regressions failed on the old implementation (`tests/results/exploration-before.txt`). They cover evicted terrain staying unloaded, distant farms surviving a serialization boundary while new areas populate, and retrying previously crowded chunks.
- Focused entity suite passes 20/20 (`tests/results/exploration-focused-final.txt`).
- Complete suite passes 307/307 (`tests/results/exploration-full-regression-final.txt`). The first full pass was 306/307: an existing farming test asserted that the old model stayed in the active array. Its assertion now verifies that the model is released while the animal remains saved, matching the intended persistent farm behavior. The failure evidence is retained in `tests/results/exploration-full-regression.txt`.
- First visible in-app circuit passes 16 assertions across three long-distance returns and restoration boundaries (`tests/results/exploration-native-first.json`). These use production world/dimension/player/entity controllers in an unsaved test world; no human worlds or settings are modified. This verifies serialized save data restoration, not a browser reload or a complete manual Survival run.

Captured input is still blocked by the locked Mac. Further audit should include distant dropped items/primed TNT, a normal new-world Survival resource-to-ending run, and actual mouse capture after inventory close. Multiplayer and broad original Minecraft parity remain incomplete.


## Final sharing pass

The same unloaded-region behavior now covers dropped loot and primed TNT. They release models, preserve motion, pickup delay, item durability/despawn age and TNT fuse in existing save arrays, and resume near the player without duplication. Nearby behavior remains covered by the existing physics/combat tests. The new regression reproduced four unexpectedly regenerated remote chunks before the fix (`tests/results/unloaded-loot-before.txt`); the focused entity/farming pass is 33/33 and the complete final suite is 308/308 (`tests/results/unloaded-loot-focused.txt`, `tests/results/share-ready-full-regression.txt`).

The second animal fixture pass also completes three returns with 16 assertions and no failures (`tests/results/exploration-native-repeat.json`). Captured camera testing was stopped at the user's request, and the last post-animal-change performance measurement was interrupted; earlier measured FPS results are historical, not a newly completed benchmark of this final build.

A portable static package was prepared in `release/Minecraft-Rebuilt.zip`, including original textures/media, two required Three.js modules, the library license, a local Python 3 launcher and play/sharing instructions. The launcher listens only on loopback. All packaged hashes/ZIP integrity are checked and the final source and original resources match (`tests/results/share-package-verification.json`). Portable UI checks use a separate 4174 origin, preserve human localhost:4173 worlds, and cover menu, normal world creation, save/quit and browser reload. Full unassisted Survival completion is still unverified. Multiplayer remains unavailable. Development is being handed off at the user's explicit request to finish and share.
