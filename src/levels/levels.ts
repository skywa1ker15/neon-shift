import { Builder } from './builder';
import type { LevelDef, Theme } from './types';

// Design reference (measured with the real controller, flat ground, edge to edge):
//   walk jump 4.6m · sprint jump 7.3m · walk+double 7.7m · sprint+double 12.0m
//   slide+double 13.7m · +1m up: sprint 5.9m · +2m up: walk+double 6.2m
// Route gaps keep a comfortable margin under these limits.

const T = {
  training: {
    skyTop: 0x01030b, skyHorizon: 0x0d2f55, fog: 0x07162b, fogDensity: 0.0105,
    primary: 0x22e6ff, secondary: 0x3a7bff, hazard: 0xff3355, city: 0x2a6cff, grid: 0x1a8cff,
    music: { bpm: 96, root: 45, scale: 'minor', progression: [0, 5, 3, 6], energy: 0.45 },
  },
  run: {
    skyTop: 0x05010c, skyHorizon: 0x40104a, fog: 0x170622, fogDensity: 0.0095,
    primary: 0xff2bd6, secondary: 0x22e6ff, hazard: 0xff5a1f, city: 0xff2bd6, grid: 0xc11cff,
    music: { bpm: 118, root: 50, scale: 'dorian', progression: [0, 3, 4, 3], energy: 0.7 },
  },
  gap: {
    skyTop: 0x080208, skyHorizon: 0x4a1c08, fog: 0x1e0c08, fogDensity: 0.0085,
    primary: 0xff8a1f, secondary: 0x9b5cff, hazard: 0xff2a4a, city: 0xff6a1f, grid: 0xff5a10,
    music: { bpm: 108, root: 41, scale: 'phrygian', progression: [0, 1, 0, 6], energy: 0.6 },
  },
  laser: {
    skyTop: 0x040106, skyHorizon: 0x330815, fog: 0x14050b, fogDensity: 0.011,
    primary: 0x18ffc8, secondary: 0x2b8cff, hazard: 0xff1f3d, city: 0xff2a50, grid: 0x10d8a8,
    music: { bpm: 124, root: 43, scale: 'harmonic', progression: [0, 5, 4, 4], energy: 0.8 },
  },
  vertical: {
    skyTop: 0x010806, skyHorizon: 0x0b3a26, fog: 0x06160f, fogDensity: 0.0075,
    primary: 0x9dff2b, secondary: 0x22e6ff, hazard: 0xff3355, city: 0x2bffa0, grid: 0x5cff6a,
    music: { bpm: 112, root: 47, scale: 'minor', progression: [0, 6, 5, 4], energy: 0.65 },
  },
  speed: {
    skyTop: 0x080400, skyHorizon: 0x4a2800, fog: 0x1c1004, fogDensity: 0.007,
    primary: 0xffb020, secondary: 0xff2bd6, hazard: 0xff2a2a, city: 0xffa030, grid: 0xff8a00,
    music: { bpm: 132, root: 48, scale: 'dorian', progression: [0, 0, 3, 4], energy: 0.95 },
  },
  collapse: {
    skyTop: 0x050110, skyHorizon: 0x2e0d4f, fog: 0x12061f, fogDensity: 0.0095,
    primary: 0xb36bff, secondary: 0xff8a1f, hazard: 0xff3b6b, city: 0x9b5cff, grid: 0x8a3cff,
    music: { bpm: 104, root: 44, scale: 'phrygian', progression: [0, 1, 5, 4], energy: 0.6 },
  },
  gravity: {
    skyTop: 0x02020f, skyHorizon: 0x1a1a5a, fog: 0x0a0a26, fogDensity: 0.008,
    primary: 0x6f7bff, secondary: 0xff5ec4, hazard: 0xff3355, city: 0x7a5cff, grid: 0x5a6cff,
    music: { bpm: 100, root: 46, scale: 'dorian', progression: [0, 4, 5, 3], energy: 0.55 },
  },
  maze: {
    skyTop: 0x000502, skyHorizon: 0x033a1e, fog: 0x02140a, fogDensity: 0.012,
    primary: 0x2bff88, secondary: 0x22e6ff, hazard: 0xff2a4a, city: 0x1cff7a, grid: 0x10c860,
    music: { bpm: 116, root: 42, scale: 'minor', progression: [0, 3, 6, 5], energy: 0.7 },
  },
  final: {
    skyTop: 0x080002, skyHorizon: 0x4a0610, fog: 0x1a0306, fogDensity: 0.0085,
    primary: 0xff3b3b, secondary: 0x22e6ff, hazard: 0xffd23f, city: 0xff2040, grid: 0xff1830,
    music: { bpm: 138, root: 45, scale: 'harmonic', progression: [0, 5, 6, 4], energy: 1 },
  },
} satisfies Record<string, Theme>;

// ---------------------------------------------------------------- 1
function trainingGrounds(): LevelDef {
  const b = new Builder();
  b.plat({ len: 14, w: 10, style: 'start' });
  b.sign([-4, 2.6, -8], 'W A S D', 'MOVE  ·  MOUSE TO LOOK', 0.25);
  b.plat({ gap: 2, len: 8, w: 5 });
  b.sign([4.2, 2.2, -16], 'SPACE', 'JUMP ACROSS GAPS', -0.3);
  b.plat({ gap: 3, len: 8, w: 5 });
  b.plat({ gap: 2.5, dy: 1, len: 8, w: 5 });
  // optional side ledge with a shard
  b.box(7.5, 1.6, b.z + 4, 3, 3, 1, { style: 'platform' });
  b.shard(7.5, 2.7, b.z + 4);
  b.sign([-4.5, 3.6, b.z + 3], 'SPACE  ×2', 'DOUBLE JUMP IN MID-AIR', 0.3);
  b.plat({ gap: 3, dy: 2.4, len: 12, w: 6 });
  b.checkpointHere(6);
  b.sign([4.5, b.y + 2.6, b.z + 1], 'SHIFT', 'HOLD TO SPRINT', -0.3);
  b.plat({ gap: 2, len: 16, w: 6 });
  b.plat({ gap: 5.5, len: 8, w: 6 });
  b.sign([-4.2, b.y + 2.4, b.z + 1], 'CTRL  /  C', 'SLIDE UNDER LOW CEILINGS', 0.3);
  b.plat({ gap: 2.5, len: 10, w: 4 });
  b.tunnel(12, 3.4);
  b.shard(b.x, b.y + 0.55, b.z + 6);
  b.plat({ len: 6, w: 4 });
  b.sign([4.4, b.y + 2.4, b.z + 1], 'TIMING', 'RIDE THE MOVING PLATFORM', -0.3);
  b.plat({ gap: 3, len: 5, w: 5, motion: { offset: [0, 0, -8], period: 7 } });
  b.plat({ gap: 11, len: 10, w: 6 });
  b.checkpointHere(5);
  b.plat({ gap: 3, len: 8, w: 5 });
  b.shard(b.x, b.y + 3.4, b.z + 4);
  b.sign([-4.4, b.y + 2.8, b.z + 2], 'DATA SHARDS', 'COLLECT ALL 3 IN EACH LEVEL', 0.3);
  // graduation course
  b.plat({ gap: 3, len: 8, w: 5 });
  b.checkpointHere(4);
  b.sign([4.4, b.y + 2.6, b.z + 1], 'JUMP PAD', 'STEP ON IT TO LAUNCH', -0.3);
  b.jumpPad(b.x, b.y, b.z + 2.5, 17);
  b.plat({ gap: 2.5, dy: 4, len: 8, w: 5 });
  b.plat({ gap: 3.5, dx: 3, len: 4, w: 4 });
  b.plat({ gap: 3.5, dx: -6, len: 4, w: 4 });
  b.plat({ gap: 3.5, dx: 3, len: 4, w: 4 });
  b.plat({ gap: 2, dy: -1, len: 10, w: 6 });
  b.checkpointHere(5);
  b.plat({ gap: 6, len: 6, w: 5 });
  b.plat({ gap: 2, dy: 1, len: 4, w: 4 });
  b.plat({ gap: 2, dy: 1, len: 4, w: 4 });
  b.plat({ gap: 3, dy: -2, len: 5, w: 5, motion: { offset: [5, 0, 0], period: 5, mode: 'sine' } });
  b.plat({ gap: 3, dy: -1, len: 14, w: 10 });
  b.finish(b.x, b.y, b.z + 6, 6);
  return b.build({
    index: 0,
    name: 'Training Grounds',
    tagline: 'Learn to move.',
    description: 'A calibration course. Learn to run, jump, double jump, sprint and slide.',
    theme: T.training,
    stars: [50, 80],
  });
}

// ---------------------------------------------------------------- 2
function neonRun(): LevelDef {
  const b = new Builder();
  b.plat({ len: 14, w: 8, style: 'start' });
  b.sign([-4, 2.6, -9], 'NEON RUN', 'KEEP SPRINTING', 0.25, T.run.primary);
  b.plat({ gap: 4.5, dy: -0.5, len: 6, w: 4 });
  b.plat({ gap: 5, dy: -0.5, len: 6, w: 4 });
  b.plat({ gap: 5.5, dy: -0.5, len: 8, w: 4 });
  b.plat({ gap: 3, len: 16, w: 5 });
  b.boostPad(b.x, b.y, b.z + 4, 19);
  b.sign([4, b.y + 2.4, b.z + 9], 'BOOST PAD', 'HITS YOU TO 19 M/S', -0.3, T.run.secondary);
  b.plat({ gap: 9.5, len: 8, w: 6 });
  b.checkpointHere(4);
  b.plat({ gap: 4, dx: 3, len: 5, w: 3 });
  b.plat({ gap: 4, dx: -6, len: 5, w: 3 });
  b.plat({ gap: 4, dx: 6, len: 5, w: 3 });
  b.plat({ gap: 4, dx: -3, len: 8, w: 5 });
  b.tunnel(16, 3.2, 1.15, { gap: 3 });
  b.shard(b.x, b.y + 0.55, b.z + 8);
  b.plat({ len: 5, w: 4 });
  b.plat({ gap: 6, dy: -1.5, len: 5, w: 4 });
  // side shard
  b.box(b.x + 8, b.y + 0.5, b.z + 2.5, 3, 3);
  b.shard(b.x + 8, b.y + 1.6, b.z + 2.5);
  b.plat({ gap: 6, dy: -1.5, len: 5, w: 4 });
  b.plat({ gap: 6, dy: -1.5, len: 10, w: 6 });
  b.checkpointHere(5);
  b.plat({ gap: 4, len: 5, w: 4, motion: { offset: [7, 0, 0], period: 5 } });
  b.plat({ gap: 4, len: 5, w: 4, motion: { offset: [-7, 0, 0], period: 5, phase: 0.5 } });
  b.plat({ gap: 4, len: 6, w: 4 });
  b.plat({ gap: 4, dy: 1, len: 6, w: 4 });
  b.shard(b.x, b.y + 2.8, b.z - 2.5);
  b.plat({ gap: 5, len: 6, w: 4 });
  // skyline sprint
  b.plat({ gap: 4, len: 8, w: 5 });
  b.checkpointHere(4);
  b.boostPad(b.x, b.y, b.z + 3, 19);
  b.plat({ gap: 9, dy: -1, len: 6, w: 4 });
  b.plat({ gap: 4, dx: 4, len: 5, w: 3 });
  b.plat({ gap: 4, dx: -8, len: 5, w: 3 });
  b.plat({ gap: 4, dx: 4, len: 8, w: 4 });
  b.tunnel(14, 3.2, 1.15, { gap: 2 });
  b.plat({ len: 5, w: 4 });
  b.plat({ gap: 4, len: 5, w: 4, motion: { offset: [0, 2.5, 0], period: 4, mode: 'sine' } });
  b.plat({ gap: 5, dy: 1, len: 6, w: 4 });
  b.plat({ gap: 5, dy: -1, len: 14, w: 10 });
  b.finish(b.x, b.y, b.z + 6, 6);
  return b.build({
    index: 1,
    name: 'Neon Run',
    tagline: 'Never stop moving.',
    description: 'Sprint across a magenta skyline. Long jumps, boost pads and a slide tunnel.',
    theme: T.run,
    stars: [58, 88],
  });
}

// ---------------------------------------------------------------- 3
function theGap(): LevelDef {
  const b = new Builder();
  b.plat({ len: 14, w: 8, style: 'start' });
  b.sign([-4, 2.6, -9], 'THE GAP', 'DOUBLE JUMP AT THE PEAK', 0.25, T.gap.primary);
  b.plat({ gap: 7.5, len: 6, w: 5 });
  b.plat({ gap: 8, dy: 1, len: 5, w: 4 });
  // side shard reached with a long double jump
  b.box(b.x + 11, b.y + 0.5, b.z + 2.5, 3, 3);
  b.shard(b.x + 11, b.y + 1.7, b.z + 2.5);
  b.plat({ gap: 9, len: 5, w: 4 });
  b.plat({ gap: 10, dy: -2, len: 8, w: 6 });
  b.checkpointHere(4);
  const mp = b.plat({ gap: 4, len: 5, w: 5, motion: { offset: [0, 0, -10], period: 8 } });
  b.shard(mp.center[0], b.y + 3.3, mp.center[2] - 5);
  b.plat({ gap: 14, len: 6, w: 5 });
  b.plat({ gap: 7, dy: 1.5, len: 4, w: 4 });
  b.plat({ gap: 7, dy: 1.5, len: 4, w: 4 });
  b.plat({ gap: 7.5, dy: -1, len: 4, w: 4 });
  b.plat({ gap: 6, len: 8, w: 6 });
  b.checkpointHere(4);
  b.plat({ gap: 6, len: 4, w: 4, motion: { offset: [10, 0, 0], period: 6 } });
  b.plat({ gap: 6, dx: 10, len: 6, w: 4 });
  // low shard platform under the path, jump pad back up
  b.box(b.x, b.y - 6, b.z - 6, 5, 5);
  b.shard(b.x, b.y - 4.8, b.z - 7);
  b.jumpPad(b.x, b.y - 6, b.z - 5, 19);
  // the long fall line
  b.plat({ gap: 5, dx: -10, len: 6, w: 5 });
  b.checkpointHere(3);
  b.plat({ gap: 8.5, dy: 1, len: 4, w: 4 });
  b.plat({ gap: 9, len: 4, w: 4, blink: { on: 2.6, off: 1.2 } });
  b.plat({ gap: 7, dy: -2, len: 4, w: 4, motion: { offset: [6, 0, 0], period: 5, mode: 'sine' } });
  b.plat({ gap: 10, dy: -1, len: 6, w: 5 });
  b.plat({ gap: 4, len: 16, w: 5 });
  b.boostPad(b.x, b.y, b.z + 4, 20);
  b.plat({ gap: 11.5, dy: -1, len: 14, w: 10 });
  b.finish(b.x, b.y, b.z + 6, 6);
  return b.build({
    index: 2,
    name: 'The Gap',
    tagline: 'Mind the void.',
    description: 'Huge chasms that demand perfectly timed double jumps.',
    theme: T.gap,
    stars: [55, 85],
  });
}

// ---------------------------------------------------------------- 4
function laserGrid(): LevelDef {
  const b = new Builder();
  b.plat({ len: 12, w: 8, style: 'start' });
  b.sign([-4, 2.6, -8], 'LASER GRID', 'RED LIGHT = DEATH', 0.25, T.laser.hazard);
  const c1 = b.plat({ len: 44, w: 7 });
  const top = b.y;
  const zc = c1.center[2];
  b.box(-4, top + 4, zc, 1, 44, 4, { style: 'glass' });
  b.box(4, top + 4, zc, 1, 44, 4, { style: 'glass' });
  const z0 = -12;
  b.beamX(z0 - 6, 0.45, 7);
  b.beamX(z0 - 12, 1.3, 7);
  b.sign([0, top + 2.6, z0 - 10], 'SLIDE', 'UNDER HIGH BEAMS', 0, T.laser.primary, 0.7);
  b.beamY(0, z0 - 18, 4, { motion: { offset: [3, 0, 0], period: 2.4, mode: 'sine' } });
  for (let i = 0; i < 6; i++)
    b.beamX(z0 - 25, 0.3 + i * 0.6, 7, { blink: { on: 1.6, off: 1.6 } });
  b.beamY(-1.8, z0 - 32, 4, { motion: { offset: [3.6, 0, 0], period: 2, mode: 'sine' } });
  b.beamY(1.8, z0 - 34, 4, { motion: { offset: [-3.6, 0, 0], period: 2, mode: 'sine' } });
  b.laser([0, top + 0.4, z0 - 40], [7, 0.12, 0.12], { motion: { offset: [0, 1.6, 0], period: 2.4 } });
  b.checkpoint(0, top, z0 - 42.5);
  // sweeper arena
  const arena = b.plat({ gap: 3, len: 14, w: 14 });
  b.box(arena.center[0], b.y + 2.4, arena.center[2], 1.2, 1.2, 2.4, { style: 'pillar' });
  b.sweeper([arena.center[0], b.y + 0.55, arena.center[2]], 7.4, 1.7, 2);
  b.shard(arena.center[0] + 5.5, b.y + 1.2, arena.center[2] + 5.5);
  b.plat({ gap: 4, len: 6, w: 4 });
  const ga = b.z;
  b.plat({ gap: 5, len: 5, w: 4 });
  b.laser([b.x, b.y + 1.2, ga - 2.5], [4, 0.12, 0.12], { motion: { offset: [0, 2.2, 0], period: 2.2 } });
  const gb = b.z;
  b.plat({ gap: 5, len: 5, w: 4 });
  b.laser([b.x, b.y + 1.2, gb - 2.5], [4, 0.12, 0.12], { motion: { offset: [0, 2.2, 0], period: 2.2, phase: 0.5 } });
  b.box(b.x - 7, b.y + 1.5, b.z + 2.5, 3, 3);
  b.shard(b.x - 7, b.y + 2.6, b.z + 2.5);
  b.plat({ gap: 3, len: 8, w: 5 });
  b.checkpointHere(4);
  const c2 = b.plat({ gap: 0, len: 36, w: 6 });
  const t2 = b.y;
  b.box(-3.5, t2 + 4, c2.center[2], 1, 36, 4, { style: 'glass' });
  b.box(3.5, t2 + 4, c2.center[2], 1, 36, 4, { style: 'glass' });
  const z2 = c2.center[2] + 18;
  b.sweeper([0, t2 + 1.3, z2 - 7], 2.9, 2.2, 2);
  b.box(0, t2 + 1.2, z2 - 7, 0.5, 0.5, 1.2, { style: 'pillar' });
  for (let i = 0; i < 5; i++) b.beamX(z2 - 15, 0.3 + i * 0.7, 6, { blink: { on: 1.4, off: 1.5 } });
  for (let i = 0; i < 5; i++) b.beamX(z2 - 21, 0.3 + i * 0.7, 6, { blink: { on: 1.4, off: 1.5, phase: 0.5 } });
  b.shard(0, t2 + 0.5, z2 - 25);
  b.beamX(z2 - 25, 1.25, 6);
  b.beamY(0, z2 - 30, 4, { base: t2, motion: { offset: [2.4, 0, 0], period: 1.6, mode: 'sine' } });
  // laser hop gauntlet
  b.plat({ gap: 0, len: 8, w: 6 });
  b.checkpointHere(4);
  for (let i = 0; i < 4; i++) {
    const px = b.x;
    const nz = b.z;
    b.plat({ gap: 4.5, dx: i % 2 ? 2.5 : -2.5, len: 5, w: 4 });
    b.laser([(px + b.x) / 2, b.y + 1.2, nz - 2.25], [6.5, 0.12, 0.12], { motion: { offset: [0, 2.2, 0], period: 2.2, phase: i * 0.25 } });
  }
  const arena2 = b.plat({ gap: 3, dx: -b.x, len: 12, w: 12 });
  b.box(arena2.center[0], b.y + 2.4, arena2.center[2], 1.2, 1.2, 2.4, { style: 'pillar' });
  b.sweeper([arena2.center[0], b.y + 0.55, arena2.center[2]], 6.4, 1.5, 2);
  b.plat({ gap: 3, len: 12, w: 10 });
  b.finish(b.x, b.y, b.z + 6, 6);
  return b.build({
    index: 3,
    name: 'Laser Grid',
    tagline: 'Read the pattern.',
    description: 'Sweeping beams, blinking gates and rotating laser arms.',
    theme: T.laser,
    stars: [62, 95],
  });
}

// ---------------------------------------------------------------- 5
function verticalRush(): LevelDef {
  const b = new Builder();
  const TX = 0;
  const TZ = -24;
  b.platAt(0, 0, -5, 10, 10, { style: 'start' });
  b.sign([-4, 2.6, -8], 'VERTICAL RUSH', 'CLIMB THE SPIRE', 0.25, T.vertical.primary);
  const R = 9.2;
  let ang = Math.PI / 2; // start at the south side (toward the player)
  let y = 0;
  // first ring: steady climb
  for (let i = 0; i < 7; i++) {
    ang += 0.85;
    y += 1.8;
    b.platAt(TX + Math.cos(ang) * R, y, TZ + Math.sin(ang) * R, 4, 4);
  }
  // shard ledge sticking out
  b.box(TX + Math.cos(ang + 0.4) * (R + 6), y + 1, TZ + Math.sin(ang + 0.4) * (R + 6), 3, 3);
  b.shard(TX + Math.cos(ang + 0.4) * (R + 6), y + 2.1, TZ + Math.sin(ang + 0.4) * (R + 6));
  // jump pad launch
  ang += 0.85;
  y += 1.8;
  const padP = b.platAt(TX + Math.cos(ang) * R, y, TZ + Math.sin(ang) * R, 5, 5);
  b.jumpPad(padP.center[0], y, padP.center[2], 17.5);
  ang += 0.7;
  y += 5.5;
  b.platAt(TX + Math.cos(ang) * R, y, TZ + Math.sin(ang) * R, 5, 5);
  b.checkpoint(b.x, y, b.z + 2.5);
  // elevator
  ang += 0.75;
  const ex = TX + Math.cos(ang) * (R + 1);
  const ez = TZ + Math.sin(ang) * (R + 1);
  b.platAt(ex, y, ez, 4, 4, { motion: { offset: [0, 12, 0], period: 9 } });
  y += 12;
  ang += 0.8;
  b.platAt(TX + Math.cos(ang) * R, y + 0.5, TZ + Math.sin(ang) * R, 5, 5);
  y += 0.5;
  b.shard(ex, y + 2.3, ez);
  // blinking ring
  for (let i = 0; i < 6; i++) {
    ang += 0.85;
    y += 1.8;
    b.platAt(TX + Math.cos(ang) * R, y, TZ + Math.sin(ang) * R, 4, 4, { blink: { on: 2.4, off: 1.3, phase: -i * 0.27 } });
  }
  ang += 0.85;
  y += 1;
  b.platAt(TX + Math.cos(ang) * R, y, TZ + Math.sin(ang) * R, 5, 5);
  b.checkpoint(b.x, y, b.z + 2.5);
  // pad chain: a pad on each platform launches to the next
  for (let i = 0; i < 3; i++) {
    b.jumpPad(TX + Math.cos(ang) * R, y, TZ + Math.sin(ang) * R, 17);
    ang += 0.7;
    y += 4.4;
    b.platAt(TX + Math.cos(ang) * R, y, TZ + Math.sin(ang) * R, 5, 5);
  }
  b.box(TX + Math.cos(ang - 0.6) * (R + 2.5), y + 2.2, TZ + Math.sin(ang - 0.6) * (R + 2.5), 2.5, 2.5);
  b.shard(TX + Math.cos(ang - 0.6) * (R + 2.5), y + 3.3, TZ + Math.sin(ang - 0.6) * (R + 2.5));
  // bobbing ring
  for (let i = 0; i < 6; i++) {
    ang += 0.85;
    y += 1.5;
    b.platAt(TX + Math.cos(ang) * R, y, TZ + Math.sin(ang) * R, 4, 4, {
      motion: { offset: [0, 1, 0], period: 3.2, mode: 'sine', phase: i * 0.2 },
    });
  }
  ang += 0.85;
  y += 1;
  b.platAt(TX + Math.cos(ang) * R, y, TZ + Math.sin(ang) * R, 5, 5);
  b.checkpoint(b.x, y, b.z + 2.5);
  // final hop onto the spire roof (top at 50)
  ang += 0.8;
  y += 2;
  b.platAt(TX + Math.cos(ang) * (R - 1.5), y, TZ + Math.sin(ang) * (R - 1.5), 3, 3);
  // the central spire (solid) – its roof is the finish
  const roof = y + 1;
  b.platAt(TX, roof, TZ, 8, 8, { style: 'wall', size: [8, roof + 30, 8] });
  b.finish(TX, roof, TZ, 6);
  return b.build({
    index: 4,
    name: 'Vertical Rush',
    tagline: 'Up is the only way.',
    description: 'Spiral up a neon spire using jump pads, elevators and phasing steps.',
    theme: T.vertical,
    spawn: [0, 0, -3],
    killY: -16,
    stars: [70, 105],
  });
}

// ---------------------------------------------------------------- 6
function speedCircuit(): LevelDef {
  const b = new Builder();
  b.plat({ len: 12, w: 8, style: 'start' });
  b.sign([-4, 2.6, -8], 'SPEED CIRCUIT', 'MOMENTUM IS EVERYTHING', 0.25, T.speed.primary);
  b.plat({ len: 30, w: 6 });
  b.boostPad(b.x, b.y, b.z + 20, 20);
  b.boostPad(b.x, b.y, b.z + 5, 21);
  b.plat({ gap: 11, len: 12, w: 6 });
  b.boostPad(b.x, b.y, b.z + 4, 20);
  b.plat({ gap: 11, dy: -1, len: 8, w: 6 });
  b.checkpointHere(4);
  // timed doors corridor
  const cor = b.plat({ gap: 2, len: 34, w: 6 });
  const top = b.y;
  b.box(-3.5, top + 6, cor.center[2], 1, 34, 6, { style: 'glass' });
  b.box(3.5, top + 6, cor.center[2], 1, 34, 6, { style: 'glass' });
  const cz = cor.center[2] + 17;
  for (let i = 0; i < 3; i++) {
    const dz = cz - 8 - i * 9;
    b.box(0, top + 4.6, dz, 6, 0.7, 4.6, {
      style: 'door',
      motion: { offset: [0, 4.4, 0], period: 3.6, mode: 'door', open: 0.42, phase: -i * 0.22 },
    });
    b.box(0, top + 6, dz, 6, 0.7, 1.4, { style: 'wall' });
  }
  b.shard(0, top + 0.8, cz - 31);
  b.plat({ gap: 0, len: 8, w: 8 });
  b.checkpointHere(4);
  // moving walls arena
  const mw = b.plat({ gap: 3, len: 34, w: 10 });
  const mt = b.y;
  for (let i = 0; i < 4; i++) {
    b.box(0, mt + 3, mw.center[2] + 12 - i * 8, 3.2, 1.6, 3, {
      style: 'wall',
      motion: { offset: [4.2, 0, 0], period: 2.6 + i * 0.3, mode: 'sine', phase: i * 0.25 },
    });
  }
  b.boostPad(b.x, b.y, b.z + 3, 20);
  b.tunnel(22, 3.4, 1.15, { gap: 0 });
  b.shard(b.x, b.y + 0.55, b.z + 11);
  b.plat({ len: 4, w: 4 });
  b.plat({ gap: 9, dy: -2, len: 6, w: 5 });
  b.plat({ gap: 9, dy: -2, len: 6, w: 5 });
  b.box(b.x + 9, b.y + 4, b.z + 3, 3, 3);
  b.shard(b.x + 9, b.y + 5.1, b.z + 3);
  b.jumpPad(b.x + 2, b.y, b.z + 3, 15, [1.6, 1.6]);
  b.plat({ gap: 9, dy: -2, len: 18, w: 6 });
  b.checkpointHere(14);
  b.boostPad(b.x, b.y, b.z + 4, 22);
  b.plat({ gap: 12, len: 6, w: 6 });
  // crusher run
  const mw2 = b.plat({ gap: 6, dy: -1, len: 28, w: 10 });
  b.checkpoint(mw2.center[0], b.y, mw2.center[2] + 12);
  for (let i = 0; i < 3; i++) {
    b.box(mw2.center[0], b.y + 3, mw2.center[2] + 6 - i * 8, 3.2, 1.6, 3, {
      style: 'wall',
      motion: { offset: [4.2, 0, 0], period: 2.2 + i * 0.3, mode: 'sine', phase: 0.15 + i * 0.3 },
    });
  }
  b.boostPad(b.x, b.y, b.z + 3, 21);
  b.plat({ gap: 11, dy: -1, len: 14, w: 6 });
  b.plat({ gap: 7, len: 5, w: 4, motion: { offset: [5, 0, 0], period: 3.5, mode: 'sine' } });
  b.plat({ gap: 7, dy: 1, len: 5, w: 4 });
  b.plat({ gap: 6, dy: -1, len: 14, w: 10 });
  b.finish(b.x, b.y, b.z + 6, 6);
  return b.build({
    index: 5,
    name: 'Speed Circuit',
    tagline: 'Faster. Always faster.',
    description: 'Boost pads, timed doors, sliding walls and huge momentum jumps.',
    theme: T.speed,
    stars: [55, 85],
  });
}

// ---------------------------------------------------------------- 7
function theCollapse(): LevelDef {
  const b = new Builder();
  b.plat({ len: 12, w: 8, style: 'start' });
  b.sign([-4, 2.6, -8], 'THE COLLAPSE', 'DON’T STAND STILL', 0.25, T.collapse.secondary);
  for (let i = 0; i < 6; i++) b.plat({ gap: 3, len: 4, w: 4, dx: i % 2 ? 1.5 : -1.5, collapse: true });
  b.plat({ gap: 3, len: 8, w: 6 });
  b.checkpointHere(4);
  for (let i = 0; i < 5; i++) b.plat({ gap: 3.5, len: 4, w: 4, blink: { on: 2.2, off: 1.4, phase: -i * 0.25 } });
  b.box(b.x - 8, b.y + 2, b.z + 2, 3, 3, 1, { collapse: true });
  b.shard(b.x - 8, b.y + 3.1, b.z + 2);
  b.plat({ gap: 3.5, len: 8, w: 6 });
  b.checkpointHere(4);
  for (let i = 0; i < 5; i++) b.plat({ gap: 3, dy: 1, len: 4, w: 4, collapse: true });
  b.shard(b.x, b.y + 3.2, b.z + 2);
  b.plat({ gap: 3, len: 6, w: 5 });
  // crumbling bridge
  for (let i = 0; i < 8; i++) b.plat({ gap: 0.6, len: 3, w: 2, collapse: true });
  b.plat({ gap: 2, len: 8, w: 6 });
  b.checkpointHere(4);
  // mixed finale: blinking + collapsing + mover
  b.plat({ gap: 3.5, len: 4, w: 4, blink: { on: 2, off: 1.2 } });
  b.plat({ gap: 3.5, len: 4, w: 4, collapse: true });
  b.plat({ gap: 4, len: 5, w: 4, motion: { offset: [0, 0, -7], period: 5 } });
  b.plat({ gap: 10, len: 4, w: 4, collapse: true });
  b.shard(b.x + 4, b.y + 1.5, b.z + 2);
  b.plat({ gap: 3, dy: 1, len: 4, w: 4, collapse: true });
  // the descent
  b.plat({ gap: 3, dy: -1, len: 8, w: 6 });
  b.checkpointHere(4);
  for (let i = 0; i < 6; i++) b.plat({ gap: 3, dy: -0.6, dx: i % 2 ? 3 : -3, len: 4, w: 4, collapse: true });
  b.plat({ gap: 3, len: 6, w: 5 });
  for (let i = 0; i < 4; i++) b.plat({ gap: 3.5, dx: i % 2 ? 2 : -2, len: 4, w: 4, blink: { on: 2, off: 1.3, phase: -i * 0.27 } });
  b.plat({ gap: 3, dy: -2, len: 14, w: 10 });
  b.finish(b.x, b.y, b.z + 6, 6);
  return b.build({
    index: 6,
    name: 'The Collapse',
    tagline: 'Everything falls.',
    description: 'Platforms crumble beneath you and phase in and out of existence.',
    theme: T.collapse,
    stars: [52, 80],
  });
}

// ---------------------------------------------------------------- 8
function gravityShift(): LevelDef {
  const b = new Builder();
  const CEIL = 12;
  b.plat({ len: 14, w: 8, style: 'start' });
  b.sign([-4, 2.6, -8], 'GRAVITY SHIFT', 'PURPLE FIELDS FLIP GRAVITY', 0.25, T.gravity.secondary);
  b.plat({ gap: 3, len: 10, w: 6 });
  // flip up into the ceiling track
  b.gravity([b.x, CEIL / 2, b.z - 1.5], [6, CEIL, 3], 'up');
  b.set(b.x, CEIL, b.z);
  b.plat({ gap: 0, len: 24, w: 8, flip: true });
  b.plat({ gap: 4, len: 6, w: 5, flip: true });
  b.plat({ gap: 5, dy: -1, len: 6, w: 5, flip: true }); // dy -1 on ceiling = "up" a step for the player
  b.shard(b.x, b.y - 3.2, b.z + 3);
  b.plat({ gap: 5, dy: 1, len: 10, w: 6, flip: true });
  b.checkpoint(b.x, b.y, b.z + 5, 0, -1);
  b.plat({ gap: 4, len: 6, w: 4, flip: true, motion: { offset: [6, 0, 0], period: 4.5 } });
  b.plat({ gap: 4, len: 8, w: 5, flip: true });
  // drop back to the floor
  b.gravity([b.x, CEIL / 2, b.z - 1.5], [6, CEIL, 3], 'down');
  b.set(b.x, 0, b.z);
  b.plat({ gap: 0, len: 22, w: 8 });
  b.checkpointHere(4);
  // low-gravity floaty section
  const lgStart = b.z;
  b.plat({ gap: 13, dy: 1, len: 5, w: 5 });
  b.plat({ gap: 14, dy: 2, len: 5, w: 5 });
  b.shard(b.x, b.y + 7, b.z + 2.5);
  b.plat({ gap: 14, dy: -1, len: 5, w: 5 });
  b.plat({ gap: 12, dy: 1, len: 10, w: 6 });
  const lgEnd = b.z + 10;
  b.gravity([0, 4, (lgStart + lgEnd) / 2], [24, 26, lgStart - lgEnd], 'low');
  b.checkpointHere(5);
  // flip again, laser ceiling run
  b.plat({ gap: 2, len: 8, w: 6 });
  const base = b.y;
  b.gravity([b.x, base + CEIL / 2, b.z - 1.5], [6, CEIL, 3], 'up');
  b.set(b.x, base + CEIL, b.z);
  b.plat({ gap: 0, len: 30, w: 8, flip: true });
  const cz = b.z + 30;
  b.laser([0, base + CEIL - 0.45, cz - 18], [8, 0.12, 0.12]);
  b.laser([0, base + CEIL - 1.3, cz - 24], [8, 0.12, 0.12], { blink: { on: 1.5, off: 1.5 } });
  b.plat({ gap: 5, len: 5, w: 5, flip: true, collapse: true });
  b.plat({ gap: 5, len: 8, w: 6, flip: true });
  b.box(b.x + 7, b.y + 1, b.z + 4, 3, 3, 1, { flip: true });
  b.shard(b.x + 7, b.y - 1.1, b.z + 4);
  b.gravity([b.x, base + CEIL / 2, b.z - 1.5], [6, CEIL, 3], 'down');
  b.set(b.x, base, b.z);
  b.plat({ gap: 0, len: 8, w: 8 });
  b.checkpointHere(4);
  // second low-gravity drift
  const lg2 = b.z;
  b.plat({ gap: 12, dy: 2, len: 5, w: 5, motion: { offset: [6, 0, 0], period: 6, mode: 'sine' } });
  b.plat({ gap: 13, dy: 1, len: 5, w: 5 });
  b.plat({ gap: 12, dy: -2, len: 5, w: 5, blink: { on: 3, off: 1.2 } });
  b.plat({ gap: 10, len: 6, w: 6 });
  const lg2End = b.z + 6;
  b.gravity([0, base + 4, (lg2 + lg2End) / 2], [26, 26, lg2 - lg2End], 'low');
  b.plat({ gap: 2, len: 14, w: 10 });
  b.finish(b.x, b.y, b.z + 6, 6);
  return b.build({
    index: 7,
    name: 'Gravity Shift',
    tagline: 'Which way is down?',
    description: 'Flip gravity to run on ceilings and float through low-gravity fields.',
    theme: T.gravity,
    killY: -14,
    killYTop: 40,
    stars: [58, 90],
  });
}

// ---------------------------------------------------------------- 9
export const MAZE = [
  '#############',
  '#F#...L.#...#',
  '#.#.#.#.#.#S#',
  '#.L.#.#...#.#',
  '#.###D###B###',
  '#S..D.C_....#',
  '###.#.#####.#',
  '#...#.L.H.#.#',
  '#.###M###.#.#',
  '#M#...#S..#.#',
  '#.###.#####.#',
  '#.....H.....#',
  '#.#.###.#.#.#',
  '#.#...L.#.#.#',
  '#.###.#.#.#.#',
  '#...D.#...M.#',
  '###.#####.#.#',
  '#.....B.....#',
  '######P######',
];

function cyberMaze(): LevelDef {
  const b = new Builder();
  const CELL = 5;
  const WALL = 5.5;
  const rows = MAZE.length;
  const cols = MAZE[0].length;
  const cx = (c: number) => (c - (cols - 1) / 2) * CELL;
  const cz = (r: number) => -(rows - 1 - r) * CELL - 12;
  const open = (r: number, c: number) => r >= 0 && r < rows && c >= 0 && c < cols && MAZE[r][c] !== '#';
  // start pad
  b.platAt(0, 0, -5, 10, 10, { style: 'start' });
  b.sign([-4, 2.6, -7], 'CYBER MAZE', 'FIND THE EXIT', 0.25, T.maze.primary);
  // floor rows (skip pits)
  for (let r = 0; r < rows; r++) {
    let start = -1;
    for (let c = 0; c <= cols; c++) {
      const solidFloor = c < cols && MAZE[r][c] !== '_';
      if (solidFloor && start < 0) start = c;
      if (!solidFloor && start >= 0) {
        const x0 = cx(start) - CELL / 2;
        const x1 = cx(c - 1) + CELL / 2;
        b.box((x0 + x1) / 2, 0, cz(r), x1 - x0, CELL, 1, { style: 'platform' });
        start = -1;
      }
    }
  }
  // pit cells get thin lips so the hole is 3.4m
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (MAZE[r][c] !== '_') continue;
      b.box(cx(c) - 2.1, 0, cz(r), 0.8, CELL, 1);
      b.box(cx(c) + 2.1, 0, cz(r), 0.8, CELL, 1);
    }
  // walls (merged horizontally)
  for (let r = 0; r < rows; r++) {
    let start = -1;
    for (let c = 0; c <= cols; c++) {
      const w = c < cols && MAZE[r][c] === '#';
      if (w && start < 0) start = c;
      if (!w && start >= 0) {
        const x0 = cx(start) - CELL / 2;
        const x1 = cx(c - 1) + CELL / 2;
        b.box((x0 + x1) / 2, WALL, cz(r), x1 - x0, CELL, WALL, { style: 'wall' });
        start = -1;
      }
    }
  }
  let shardN = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const ch = MAZE[r][c];
      const x = cx(c);
      const z = cz(r);
      const vertical = open(r - 1, c) || open(r + 1, c); // corridor runs along z
      const across: [number, number, number] = vertical ? [CELL, 0.12, 0.12] : [0.12, 0.12, CELL];
      switch (ch) {
        case 'P':
          break;
        case 'F':
          b.finish(x, 0, z, 4.5);
          break;
        case 'S':
          b.shard(x, 1.2, z);
          shardN++;
          break;
        case 'C':
          b.checkpoint(x, 0, z, 0);
          break;
        case 'L':
          b.laser([x, 0.45, z], across);
          break;
        case 'H':
          b.laser([x, 1.3, z], across);
          break;
        case 'B':
          for (let i = 0; i < 7; i++) b.laser([x, 0.3 + i * 0.7, z], across, { blink: { on: 1.5, off: 1.5 } });
          break;
        case 'M': {
          const off: [number, number, number] = vertical ? [3.6, 0, 0] : [0, 0, 3.6];
          const beam: [number, number, number] = [x - off[0] / 2, WALL / 2, z - off[2] / 2];
          b.laser(beam, [0.14, WALL, 0.14], { motion: { offset: off, period: 2.2 } });
          break;
        }
        case 'D': {
          const size: [number, number, number] = vertical ? [CELL, WALL, 0.7] : [0.7, WALL, CELL];
          b.box(x, WALL, z, size[0], size[2], WALL, {
            style: 'door',
            motion: { offset: [0, WALL - 0.2, 0], period: 4, mode: 'door', open: 0.45 },
          });
          break;
        }
      }
    }
  void shardN;
  return b.build({
    index: 8,
    name: 'Cyber Maze',
    tagline: 'Every path is a choice.',
    description: 'A neon labyrinth of doors, lasers and dead ends. Shards hide off the main path.',
    theme: T.maze,
    stars: [70, 110],
  });
}

// ---------------------------------------------------------------- 10
function finalProtocol(): LevelDef {
  const b = new Builder();
  b.plat({ len: 12, w: 8, style: 'start' });
  b.sign([-4, 2.6, -8], 'FINAL PROTOCOL', 'EVERYTHING YOU LEARNED', 0.25, T.final.primary);
  // I. sprint gaps with sweeping beams
  for (let i = 0; i < 4; i++) {
    const nz = b.z;
    b.plat({ gap: 5, dy: i % 2 ? 0.5 : -0.5, len: 5, w: 4 });
    b.laser([b.x, b.y + 1, nz - 2.5], [4, 0.12, 0.12], { motion: { offset: [0, 2, 0], period: 2, phase: i * 0.3 } });
  }
  b.plat({ gap: 4, len: 8, w: 6 });
  b.checkpointHere(4);
  // II. collapse + blink chain
  for (let i = 0; i < 4; i++) b.plat({ gap: 3, len: 4, w: 4, collapse: true, dx: i % 2 ? 2 : -2 });
  for (let i = 0; i < 3; i++) b.plat({ gap: 3.5, len: 4, w: 4, blink: { on: 2, off: 1.3, phase: -i * 0.29 } });
  b.shard(b.x, b.y + 3.3, b.z + 2);
  b.plat({ gap: 3, len: 10, w: 6 });
  b.checkpointHere(5);
  // III. gravity ceiling run
  const base = b.y;
  const CEIL = 12;
  b.gravity([b.x, base + CEIL / 2, b.z - 1.5], [6, CEIL, 3], 'up');
  b.set(b.x, base + CEIL, b.z);
  b.plat({ gap: 0, len: 20, w: 8, flip: true });
  b.laser([0, base + CEIL - 0.45, b.z + 6], [8, 0.12, 0.12]);
  b.plat({ gap: 6, len: 5, w: 5, flip: true });
  b.plat({ gap: 6, len: 5, w: 5, flip: true, motion: { offset: [5, 0, 0], period: 4 } });
  b.plat({ gap: 6, len: 8, w: 5, flip: true });
  b.shard(b.x, b.y - 1.2, b.z + 1);
  b.gravity([b.x, base + CEIL / 2, b.z - 1.5], [6, CEIL, 3], 'down');
  b.set(b.x, base, b.z);
  b.plat({ gap: 0, len: 12, w: 8 });
  b.checkpointHere(4);
  // IV. speed doors
  b.plat({ gap: 0, len: 10, w: 6 });
  b.boostPad(b.x, b.y, b.z + 3, 20);
  b.plat({ gap: 10, len: 30, w: 6 });
  const top = b.y;
  const cor = b.z + 15;
  b.box(-3.5, top + 6, cor, 1, 30, 6, { style: 'glass' });
  b.box(3.5, top + 6, cor, 1, 30, 6, { style: 'glass' });
  for (let i = 0; i < 2; i++) {
    const dz = cor + 6 - i * 10;
    b.box(0, top + 4.6, dz, 6, 0.7, 4.6, {
      style: 'door',
      motion: { offset: [0, 4.4, 0], period: 3.2, mode: 'door', open: 0.45, phase: -i * 0.25 },
    });
    b.box(0, top + 6, dz, 6, 0.7, 1.4, { style: 'wall' });
  }
  b.laser([0, top + 1.3, cor - 4], [6, 0.12, 0.12]);
  b.checkpointHere(7);
  // V. vertical pad climb
  for (let i = 0; i < 2; i++) {
    b.jumpPad(b.x, b.y, b.z + 2.5, 17);
    b.plat({ gap: 2.5, dy: 4.4, len: 5, w: 5 });
  }
  b.box(b.x + 6.5, b.y + 1.6, b.z + 2.5, 3, 3);
  b.shard(b.x + 6.5, b.y + 2.7, b.z + 2.5);
  b.checkpointHere(2.5);
  b.plat({ gap: 3, len: 14, w: 14 });
  b.box(b.x, b.y + 2.4, b.z + 7, 1.2, 1.2, 2.4, { style: 'pillar' });
  b.sweeper([b.x, b.y + 0.55, b.z + 7], 7.4, 2, 3);
  // VI. finale over the void
  b.plat({ gap: 4, len: 4, w: 4, motion: { offset: [6, 0, 0], period: 3.5, mode: 'sine' } });
  b.plat({ gap: 4.5, dy: 1, len: 4, w: 4, collapse: true });
  b.plat({ gap: 8, dy: 1, len: 4, w: 4, blink: { on: 2.2, off: 1.2 } });
  b.laser([b.x, b.y + 1.3, b.z - 4], [4, 0.12, 0.12], { blink: { on: 1, off: 1 } });
  // VII. last ascent
  b.plat({ gap: 9, dy: -2, len: 8, w: 6 });
  b.checkpointHere(4);
  b.jumpPad(b.x, b.y, b.z + 2.5, 17);
  b.plat({ gap: 2.5, dy: 4.4, len: 5, w: 5, collapse: true });
  b.plat({ gap: 5, dy: 0.5, len: 4, w: 4, blink: { on: 2, off: 1.2 } });
  b.plat({ gap: 5, len: 4, w: 4, motion: { offset: [0, 2.5, 0], period: 3.5, mode: 'sine' } });
  const lz = b.z;
  b.plat({ gap: 5, len: 10, w: 5 });
  b.laser([b.x, b.y + 1.2, lz - 2.5], [5, 0.12, 0.12], { motion: { offset: [0, 2.2, 0], period: 2 } });
  b.plat({ gap: 7, dy: -1, len: 16, w: 12 });
  b.finish(b.x, b.y, b.z + 6, 7);
  return b.build({
    index: 9,
    name: 'Final Protocol',
    tagline: 'Prove everything.',
    description: 'The ultimate test combining every mechanic in the system.',
    theme: T.final,
    killYTop: 60,
    stars: [95, 140],
  });
}

let cache: LevelDef[] | null = null;
export function getLevels(): LevelDef[] {
  if (!cache)
    cache = [
      trainingGrounds(),
      neonRun(),
      theGap(),
      laserGrid(),
      verticalRush(),
      speedCircuit(),
      theCollapse(),
      gravityShift(),
      cyberMaze(),
      finalProtocol(),
    ];
  return cache;
}
