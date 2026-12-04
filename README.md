# NEON SHIFT

A first-person neon parkour game that runs in the browser. It is built with Three.js, TypeScript and Vite. There is no backend: progress is saved in LocalStorage, and all music and sound effects are generated live with the Web Audio API.

## Features
- **10 handcrafted levels:** Training Grounds, Neon Run, The Gap, Laser Grid, Vertical Rush, Speed Circuit, The Collapse, Gravity Shift, Cyber Maze, Final Protocol
- **Movement:** momentum-based, with sprint, jump, double jump, slide/crouch, coyote time, jump buffering, mid-air ledge catch (brush a ledge up to ~1 m and you're pulled onto it), jump and boost pads, and gravity flips
- **Hazards:** lasers, sweepers, moving and blinking platforms, collapsing floors, a kill plane
- **Progression:**
  - checkpoints and 3 collectible shards per level
  - star ratings and personal-best times
  - level unlocks and 18 achievements
  - unlockable trails and colours
  - stats: deaths, playtime, completion %
- **Visuals:** neon shader surfaces, bloom, fog, particles, dynamic lights, synthwave sky and city, sweeping searchlights, giant holo rings, and first-person neon gauntlet arms with a procedural pose machine (run cycle, sprint, jump, fall, slide, land, mantle), springy camera (jump/land/pad kicks, strafe lean, figure-eight head bob), platforms that rise out of the void at level start and press down when you land, animated jump pads, shard and finish beacons, gantry arches, support trusses, drifting debris, and a post grade (vignette, speed-driven chromatic aberration and streaks, scanlines, grain, death flash)
- **Audio:** a procedural synthwave soundtrack themed per level, plus synthesized SFX: footsteps, speed wind, laser hum near hazards, collapse cracks, blink-platform warnings, shard shimmer and a respawn cue. Volume controls included
- **Quality presets** (Low / Medium / High / Ultra), FOV, sensitivity and invert-Y settings

## Controls
| Action | Key |
| --- | --- |
| Move | W A S D |
| Look | Mouse |
| Jump / double jump | Space (press again in the air) |
| Sprint | Shift |
| Slide / crouch | Ctrl or C |
| Restart from checkpoint | R |
| Pause | Esc |

Tip: fullscreen (Settings or F11) stops the browser from catching Ctrl shortcuts.

## Development
```bash
npm install
npm run dev        # dev server
npm run build      # typecheck + production build to dist/
npm run preview    # serve dist/
npm run validate   # checks every level jump, jump-pad launch and the ledge catch against the real player physics
```

The end-to-end test needs a running preview server on port 4173:
```bash
npx vite preview --port 4173 --strictPort &
node scripts/e2e.cjs                       # or: node scripts/e2e.cjs https://<deployment>/
```

## Deployment
The game is deployed with Cloudflare Pages, using build command `npm run build` and output directory `dist`.

## Project layout
```
src/core     input, audio, save data, achievements
src/game     player physics, world simulation, game state machine
src/levels   level builder and the 10 level definitions
src/render   materials, environment, level meshes, particles and trails
src/ui       menus, HUD and screens
scripts      level validator, jump-envelope measurement, E2E test
```
