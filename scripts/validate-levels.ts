// Headless level validator: checks every route jump against the real controller's
// physics envelope, entity sanity (spawn/checkpoints on ground, 3 shards, finish),
// and maze connectivity.
import { PHYS } from '../src/config';
import { motionFactor } from '../src/game/world';
import { getLevels, MAZE } from '../src/levels/levels';
import type { PadEnt, SolidEnt, LevelDef } from '../src/levels/types';
import { maxGap } from './envelope';

const cache = new Map<string, number>();
function envelope(dy: number, key: string, o: Parameters<typeof maxGap>[1]) {
  const k = `${key}:${dy.toFixed(1)}`;
  if (!cache.has(k)) cache.set(k, maxGap(Math.round(dy * 10) / 10, o));
  return cache.get(k)!;
}

function boxAt(e: SolidEnt, t: number) {
  let [x, y, z] = e.center;
  if (e.motion) {
    const f = motionFactor(e.motion, t);
    x += e.motion.offset[0] * f; y += e.motion.offset[1] * f; z += e.motion.offset[2] * f;
  }
  return { x, y, z, hx: e.size[0] / 2, hy: e.size[1] / 2, hz: e.size[2] / 2 };
}
const surf = (e: SolidEnt, b: ReturnType<typeof boxAt>) => (e.flip ? b.y - b.hy : b.y + b.hy);

let problems = 0;
const warn = (m: string) => { problems++; console.log('  ✗ ' + m); };

function onSolid(L: LevelDef, x: number, y: number, z: number, g: 1 | -1) {
  return L.ents.some((e) => {
    if (e.kind !== 'solid' || e.ghost) return false;
    const b = boxAt(e, 0);
    const s = g === 1 ? b.y + b.hy : b.y - b.hy;
    return Math.abs(s - y) < 0.05 && Math.abs(x - b.x) <= b.hx && Math.abs(z - b.z) <= b.hz;
  });
}

for (const L of getLevels()) {
  console.log(`\n[${L.index + 1}] ${L.name}`);
  const route = L.ents.filter((e): e is SolidEnt => e.kind === 'solid' && e.route !== undefined).sort((a, b) => a.route! - b.route!);
  const pads = L.ents.filter((e): e is PadEnt => e.kind === 'pad');
  const zones = L.ents.filter((e) => e.kind === 'gravity');
  let worst = 0;
  for (let i = 0; i + 1 < route.length; i++) {
    const A = route[i], B = route[i + 1];
    if (!!A.flip !== !!B.flip) continue; // gravity flip transition
    const aBox0 = boxAt(A, 0);
    const onA = pads.filter((p) => Math.abs(p.center[0] - aBox0.x) <= aBox0.hx && Math.abs(p.center[2] - aBox0.z) <= aBox0.hz && Math.abs(p.center[1] - surf(A, aBox0)) < 0.1);
    const boost = onA.filter((p) => p.type === 'boost').sort((p, q) => p.center[2] - q.center[2])[0];
    const jump = onA.find((p) => p.type === 'jump');
    const low = zones.some((zn) => zn.kind === 'gravity' && zn.mode === 'low' && Math.abs(aBox0.z - zn.center[2]) < zn.size[2] / 2 + 12);
    const limitFor = (dy: number): [number, string] => {
      let allowed = low ? envelope(dy, 'low', { gScale: PHYS.LOW_GRAVITY }) : envelope(dy, 'sd', {});
      let how = low ? 'low-g sprint+double' : 'sprint+double';
      if (boost) {
        const run = Math.max(1, Math.abs(boost.center[2] - (aBox0.z - aBox0.hz)));
        const b = envelope(dy, `boost${boost.power}r${run.toFixed(0)}`, { startSpeed: boost.power, runup: run });
        if (b > allowed) { allowed = b; how = `boost ${boost.power}`; }
      }
      if (jump) {
        const apex = (jump.power ** 2) / (2 * PHYS.GRAVITY) + PHYS.DOUBLE_JUMP ** 2 / (2 * PHYS.GRAVITY);
        if (dy > 1 && dy < apex - 0.4) { allowed = Math.max(allowed, 6); how = `jumppad apex ${apex.toFixed(1)}`; }
      }
      return [allowed, how];
    };
    let ratio = Infinity, minGap = 0, dyAt = 0, allowed = 0, how = '';
    const T = A.motion || B.motion ? 24 : 0.01;
    for (let t = 0; t < T; t += 0.1) {
      const a = boxAt(A, t), b = boxAt(B, t);
      const gx = Math.max(0, Math.abs(a.x - b.x) - a.hx - b.hx);
      const gz = Math.max(0, Math.abs(a.z - b.z) - a.hz - b.hz);
      const gap = Math.hypot(gx, gz);
      const dy = (surf(B, b) - surf(A, a)) * (A.flip ? -1 : 1);
      const [lim, h] = limitFor(dy);
      const r = gap / Math.max(0.01, lim);
      if (r < ratio) { ratio = r; minGap = gap; dyAt = dy; allowed = lim; how = h; }
    }
    worst = Math.max(worst, ratio);
    const tag = `#${A.route}->#${B.route} gap ${minGap.toFixed(2)} dy ${dyAt.toFixed(2)} limit ${allowed.toFixed(2)} (${how}) ${(ratio * 100).toFixed(0)}%`;
    if (ratio > 0.85) warn(tag); else if (process.env.VERBOSE) console.log('  ✓ ' + tag);
  }
  console.log(`  route jumps: ${route.length - 1}, hardest at ${(worst * 100).toFixed(0)}% of physical limit`);
  const shards = L.ents.filter((e) => e.kind === 'shard').length;
  if (shards !== 3) warn(`shards = ${shards}`);
  if (!L.ents.some((e) => e.kind === 'finish')) warn('no finish');
  if (!onSolid(L, L.spawn[0], L.spawn[1], L.spawn[2], 1)) warn('spawn not on ground');
  for (const e of L.ents) {
    if (e.kind === 'checkpoint' && !onSolid(L, e.pos[0], e.pos[1], e.pos[2], e.gravity)) warn(`checkpoint ${e.id} not on ground`);
    if (e.kind === 'finish' && !onSolid(L, e.pos[0], e.pos[1], e.pos[2], e.gravity)) warn(`finish not on ground`);
  }
}

// maze connectivity
{
  const rows = MAZE.length, cols = MAZE[0].length;
  const find = (ch: string) => { for (let r = 0; r < rows; r++) { const c = MAZE[r].indexOf(ch); if (c >= 0) return [r, c]; } return [-1, -1]; };
  const [sr, sc] = find('P');
  const seen = new Set<string>([`${sr},${sc}`]);
  const q = [[sr, sc]];
  while (q.length) {
    const [r, c] = q.shift()!;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols || MAZE[nr][nc] === '#' || seen.has(`${nr},${nc}`)) continue;
      seen.add(`${nr},${nc}`); q.push([nr, nc]);
    }
  }
  console.log('\n[maze] reachable cells', seen.size);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = MAZE[r][c];
    if ('FSC'.includes(ch) && !seen.has(`${r},${c}`)) warn(`maze ${ch} at ${r},${c} unreachable`);
  }
}

console.log(problems ? `\n${problems} problem(s)` : '\nAll levels valid.');
process.exit(problems ? 1 : 0);
