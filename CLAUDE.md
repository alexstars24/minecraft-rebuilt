# Project instructions

This folder belongs to Claude (granted by Alex, 2026-10-12): reorganize, rename or delete anything in it as needed. Keep everything outside this folder untouched.

## Rules

- Independently implement the game. Research original Minecraft appearance and mechanics only; never search for, copy or adapt recreation code or Minecraft implementation source.
- Target 1:1 Java Minecraft behavior and look; leave out only overly complex systems. When fixing a reported problem, restore the original behavior rather than inventing a different rule (e.g. "too many desert spawns" means fix the biome bias, not forbid desert spawns).
- Prioritize playability bugs before small fidelity details. Preserve supplied textures (`textures/`) and original media (`assets/`).
- Report verified coverage accurately. A stopped or partial audit is not a completed audit.
- After fixing a bug, add an engine regression test when the logic allows it, and repeat the targeted check. Cover save/reload, chunk boundaries and varied interaction order where relevant.

## Layout

- `index.html`, `src/` — the game (buildless ES modules, Three.js via import map).
- `assets/` — generated atlases, sounds, font, icons. After adding or changing block textures in `src/blocks.js`, run `npm run atlas` (dev server running): definitions → atlas built in headless Chrome → 3D icons. `npm run assets` (Pillow, not installed) is only needed for biome colors and the font.
- `textures/` — supplied original textures. Do not modify.
- `tests/*.test.mjs` — engine tests (`npm test`). `tests/fixtures/` — HTML fixtures and test inputs.
- `scripts/` — dev server (`serve.mjs`), asset pipeline, packaging (`package-game.py` → `release/`), scripted browser checks (`*-check.cjs`, write screenshots/results to `tests/results/`, which is gitignored).
- `docs/ROADMAP.md` — prioritized plan toward 1:1 Java. `docs/STATUS.md` — implemented systems, known gaps and unverified areas. Keep it current and short; git history holds older audit logs.

## Verification

- Engine: `npm test` (must stay green).
- Browser: `npm start` → http://localhost:4173. The game freezes simulation until pointer lock succeeds, so captured mouse movement/camera checks need a real Chrome window; menus, inventory and rendering can be checked anywhere.

