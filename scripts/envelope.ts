// Jump reachability measured with the real Player controller on a synthetic world.
import { PHYS } from '../src/config';
import { Player, emptyInput } from '../src/game/player';
import { World } from '../src/game/world';
import type { Ent, LevelDef } from '../src/levels/types';

export interface JumpOpts {
  mode?: 'walk' | 'sprint' | 'double' | 'sprintdouble' | 'slidedouble';
  startSpeed?: number;
  runup?: number;
  gScale?: number;
}

export function canMake(gap: number, dy: number, o: JumpOpts = {}): boolean {
  const mode = o.mode ?? 'sprintdouble';
  const runup = o.runup ?? 38;
  const ents: Ent[] = [
    { kind: 'solid', id: 1, center: [0, -0.5, -20], size: [4, 1, 40], style: 'platform' },
    { kind: 'solid', id: 2, center: [0, dy - 0.5, -40 - gap - 10], size: [4, 1, 20], style: 'platform' },
  ];
  if (o.gScale) ents.push({ kind: 'gravity', id: 3, center: [0, 0, -40], size: [50, 200, 200], mode: 'low' });
  const def: LevelDef = { index: 0, name: '', tagline: '', description: '', theme: {} as never, spawn: [0, 0, 0], spawnYaw: 0, killY: -50, killYTop: 100, stars: [0, 0], ents };
  const w = new World(def);
  const p = new Player();
  p.spawn(0, 0, -40 + runup, 0);
  if (o.startSpeed) p.vz = -o.startSpeed;
  p.grounded = true;
  const sprint = mode !== 'walk' && mode !== 'double';
  const dbl = mode.includes('double');
  const dt = PHYS.STEP;
  let jumped = false, dj = false, t = 0;
  for (let i = 0; i < 3000; i++) {
    const inp = emptyInput();
    inp.mz = 1; inp.sprint = sprint; inp.jumpHeld = true;
    if (mode === 'slidedouble' && !jumped && p.z < -32 && !p.sliding && p.speed > 7) { inp.slidePressed = true; }
    if (mode === 'slidedouble' && !jumped) inp.slideHeld = true;
    if (!jumped && p.z < -40 + 0.05 + PHYS.HALF_W && p.grounded) { inp.jumpPressed = true; jumped = true; t = 0; }
    if (jumped) t += dt;
    if (jumped && dbl && !dj && p.vy <= 0 && !p.grounded) { inp.jumpPressed = true; dj = true; }
    w.update(dt); p.step(dt, inp, w);
    if (jumped && p.grounded && t > 0.05) return Math.abs(p.y - dy) < 0.01 && p.z < -40 - gap;
    if (p.y < dy - 3 && p.vy < 0) return false;
  }
  return false;
}

export function maxGap(dy: number, o: JumpOpts = {}): number {
  let lo = 0, hi = 40;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (canMake(mid, dy, o)) lo = mid; else hi = mid;
  }
  return lo;
}

if (process.argv[1]?.includes('envelope')) {
  for (const dy of [-6, -3, -1, 0, 1, 1.5, 2, 2.5]) {
    const r = (['walk', 'sprint', 'double', 'sprintdouble', 'slidedouble'] as const).map((m) => `${m}=${maxGap(dy, { mode: m }).toFixed(2)}`);
    console.log(`dy=${dy}: ${r.join('  ')}`);
  }
  console.log('boost20 runup4 single', maxGap(0, { mode: 'sprint', startSpeed: 20, runup: 4 }).toFixed(2));
  console.log('low gravity walk', maxGap(0, { mode: 'walk', gScale: 1 }).toFixed(2), 'sprintdouble', maxGap(0, { gScale: 1 }).toFixed(2));
}
