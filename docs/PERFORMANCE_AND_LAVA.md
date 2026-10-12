# Performance and lava audit — 2026-10-11

The user authorized simplifying complex logic in favor of smooth play and normal Survival completion. Common controls and visible interaction results remain the behavioral priority. This pass fixes performance and lava; it does not establish a completed manual resource-to-ending run.

## Changes

- Generation previously blocked one execution slice for up to 34.6 ms in the Overworld and 67.4 ms in the Nether in a local engine probe. Terrain now yields during column and feature work. The follow-up probe measured maximum generation slices of 1.74 ms and 1.49 ms respectively; these are engine measurements, not frame-rate guarantees. World generation results remain identical between synchronous and cooperative paths for the tested seeds and dimensions.
- Meshing/light work uses a 4 ms streaming budget during play. Mesh replacement stays atomic; interrupted mesh geometry is disposed. Valid lighting is cached, with invalidation for changed or replaced neighbors. Far unfinished terrain jobs are released and can regenerate on demand.
- Hidden tabs stop drawing. Paused menus render at 30 FPS. Stable HUD hearts and hotbar retain their DOM instead of rebuilding five times per second.
- The former 1.5× resolution default migrates once to 1×; view distance and subsequent explicit resolution choices persist. This reduces pixel work while retaining the eight-chunk default.
- Lava no longer shares water's upward/sideways drag. Contact applies damage on the crossing tick, fire continues after escape, jumping at a one-block shoreline permits exit, and water extinguishes immediately. Lava dissipates accumulated fall distance. Creative/Spectator cannot burn.
- Submerged lava hides sky/weather and uses dense orange fog. First-person burning uses the supplied original animated fire texture. F3 displays the actual day count rather than the time-of-day tick value.

Reference for contact damage and ignition: [Minecraft's official lava article](https://www.minecraft.net/en-us/article/block-week-lava). All implementation is independent.

## Verification

- Final complete engine/media suite: **304/304 passed**, `tests/results/lava-performance-final-all-tests.txt`. Earlier failure files are preserved. A generator re-entry error during legacy snow recovery was found during the refactor, corrected, and passed the final suite.
- In-app production-renderer fixture: **27 assertions, no failures**, `tests/results/lava-native-final.json`. Nine scripted lava falls span negative and positive chunk boundaries. A second final-build circuit passes 25 assertions, including nine further falls and repeated fog/fire views (`tests/results/lava-native-final-repeat.json`). Burning restore, immediate extinguishing, submerged fog and original fire presentation pass. The scene is unsaved and does not modify human browser saves or settings.
- Two six-second rendered movement measurements, eight configured chunks, 1× resolution:

| Scene | Movement | Average FPS | 95th-percentile frame | Worst frame | Peak meshed chunks |
|---|---:|---:|---:|---:|---:|
| Overworld | 118.1 blocks | 59.7 | 18.6 ms | 35.2 ms | 71 |
| Nether | 66.7 blocks | 60.0 | 18.7 ms | 18.7 ms | 65 |

These are controlled movement fixtures with scripted input, before every distant chunk had finished meshing. They are not a complete native gameplay or sustained fully loaded eight-chunk benchmark. Evidence is in `tests/results/lava-native-landscape-benchmark.json` and `tests/results/lava-native-nether-benchmark.json`.

- Native Chrome, one existing-window game tab: an earlier E/open/E/close cycle restored capture and subsequent dragging changed South to East. The capture controller is unchanged. The Mac locked before repeated current-build checks; those remain unverified. `tests/results/mouse-capture-native-scoped.json` records that scope. No unrelated tabs were navigated.
- Saved dragon victory now displays the original poem/credits and returns home. The first scripted circuit had an incorrect test assumption: after reload it teleported to an ungenerated exit chunk. Loading that chunk corrected the fixture. Return/save/reload and three further completed-End exits pass. Evidence: `tests/results/end-fight-native-exit-retest.json`, `tests/results/end-fight-native-home-reload.json`, `tests/results/end-fight-native-repeat-exits.json`. This is not a manual Survival completion.

The test runner now limits concurrent workers to two so ongoing regression runs do not occupy every CPU core during play. Its focused generation/lava run passes 10/10.

## Fully loaded follow-up

The visible fixture now waits for streaming to report zero pending jobs before measuring 20 seconds of movement, includes ordinary world ticks, population attempts, entity ticks and projectile ticks, and records loading progress. Each view started with all 233 meshes of the eight-chunk circle loaded at 1× resolution.

| Scene | Loading time | Movement | Mobs at finish | Average FPS | Frame p95 | Worst frame | Peak meshes |
|---|---:|---:|---:|---:|---:|---:|---:|
| Overworld | 27.7 s | 423.0 blocks | 24 | 60.0 | 17.4 ms | 18.8 ms | 250 |
| Nether | 56.0 s | 66.7 blocks | 0 | 60.0 | 17.5 ms | 18.8 ms | 281 |

Evidence: `tests/results/loaded-landscape-mobs-report.json`, `tests/results/loaded-nether-mobs-report.json`. The Nether flight met terrain, so its entire 20 seconds should not be described as uninterrupted travel. The Overworld traversed roughly 26 chunk lengths. The first fully loaded Overworld pass without population attempts also reached 60 FPS (`tests/results/loaded-landscape-first-report.json`). These are controlled fixture measurements through production rendering and physics, not captured manual Survival play. No game implementation changed in this follow-up; the existing 304-test result remains the code baseline. The fixture module passes syntax validation. A further circuit repeats nine lava falls, burning restore, immediate water extinguishing and the original fire view; the combined visible report has 27 assertions with zero failures (`tests/results/loaded-performance-final-report.json`). Across the performance/lava passes, 27 scripted falls have now been observed. Captured native input is still pending.

## Next checks

Resume captured input after the Mac is unlocked; repeat inventory close with E and Escape, actual camera movement, pause/resume and reload. Then verify a normal new-world resource-to-Nether-to-End-to-ending run and remaining major blockers before stopping development and delivering sharing/play instructions. Multiplayer is not implemented.
