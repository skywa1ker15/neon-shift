// Simulation state of a level's dynamic entities. Pure logic (no rendering)
// so it can run headless for validation.
import type {
  CheckpointEnt,
  FinishEnt,
  GravityEnt,
  LaserEnt,
  LevelDef,
  Motion,
  PadEnt,
  ShardEnt,
  SolidEnt,
  SweeperEnt,
} from '../levels/types';

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export function overlaps(a: AABB, b: AABB, eps = 0): boolean {
  return (
    a.minX < b.maxX - eps &&
    a.maxX > b.minX + eps &&
    a.minY < b.maxY - eps &&
    a.maxY > b.minY + eps &&
    a.minZ < b.maxZ - eps &&
    a.maxZ > b.minZ + eps
  );
}

const smooth = (x: number) => x * x * (3 - 2 * x);

export function motionFactor(m: Motion, t: number): number {
  const cyc = t / m.period + (m.phase ?? 0);
  const f = cyc - Math.floor(cyc);
  switch (m.mode ?? 'pingpong') {
    case 'sine':
      return Math.sin(f * Math.PI * 2);
    case 'door': {
      const open = m.open ?? 0.4;
      const ramp = 0.08;
      const closed = 1 - open - 2 * ramp;
      if (f < closed) return 0;
      if (f < closed + ramp) return smooth((f - closed) / ramp);
      if (f < closed + ramp + open) return 1;
      return 1 - smooth((f - closed - ramp - open) / ramp);
    }
    default:
      return 0.5 - 0.5 * Math.cos(f * Math.PI * 2);
  }
}

export type CollapseState = 'idle' | 'shake' | 'fall' | 'gone';

export class SolidState implements AABB {
  minX = 0;
  minY = 0;
  minZ = 0;
  maxX = 0;
  maxY = 0;
  maxZ = 0;
  cx: number;
  cy: number;
  cz: number;
  dx = 0;
  dy = 0;
  dz = 0;
  hx: number;
  hy: number;
  hz: number;
  active = true;
  /** visual opacity 0..1 */
  alpha = 1;
  /** visual warning flicker 0..1 */
  warn = 0;
  shakeX = 0;
  shakeZ = 0;
  collapse: CollapseState = 'idle';
  collapseT = 0;
  fallOffset = 0;
  dynamic: boolean;
  touched = false;

  constructor(public ent: SolidEnt) {
    this.cx = ent.center[0];
    this.cy = ent.center[1];
    this.cz = ent.center[2];
    this.hx = ent.size[0] / 2;
    this.hy = ent.size[1] / 2;
    this.hz = ent.size[2] / 2;
    this.dynamic = !!(ent.motion || ent.blink || ent.collapse);
    this.syncBox();
  }

  syncBox() {
    this.minX = this.cx - this.hx;
    this.maxX = this.cx + this.hx;
    this.minY = this.cy - this.hy;
    this.maxY = this.cy + this.hy;
    this.minZ = this.cz - this.hz;
    this.maxZ = this.cz + this.hz;
  }
}

export class LaserState implements AABB {
  minX = 0;
  minY = 0;
  minZ = 0;
  maxX = 0;
  maxY = 0;
  maxZ = 0;
  cx: number;
  cy: number;
  cz: number;
  active = true;
  warn = 0;
  constructor(public ent: LaserEnt) {
    this.cx = ent.center[0];
    this.cy = ent.center[1];
    this.cz = ent.center[2];
  }
}

export class SweeperState {
  angle = 0;
  constructor(public ent: SweeperEnt) {}
}

export class World {
  time = 0;
  solids: SolidState[] = [];
  lasers: LaserState[] = [];
  sweepers: SweeperState[] = [];
  pads: PadEnt[] = [];
  zones: GravityEnt[] = [];
  checkpoints: CheckpointEnt[] = [];
  shards: ShardEnt[] = [];
  finish: FinishEnt | null = null;
  /** Solid the player currently stands on, used to trigger collapses. */
  standing: SolidState | null = null;
  /** One-shot sound cues produced by the simulation (drained by the game). */
  sounds: { name: string; x: number; y: number; z: number }[] = [];

  constructor(public def: LevelDef) {
    for (const e of def.ents) {
      switch (e.kind) {
        case 'solid':
          if (!e.ghost) this.solids.push(new SolidState(e));
          break;
        case 'laser':
          this.lasers.push(new LaserState(e));
          break;
        case 'sweeper':
          this.sweepers.push(new SweeperState(e));
          break;
        case 'pad':
          this.pads.push(e);
          break;
        case 'gravity':
          this.zones.push(e);
          break;
        case 'checkpoint':
          this.checkpoints.push(e);
          break;
        case 'shard':
          this.shards.push(e);
          break;
        case 'finish':
          this.finish = e;
          break;
      }
    }
    this.update(0);
  }

  reset() {
    this.sounds.length = 0;
    for (const s of this.solids) {
      s.collapse = 'idle';
      s.collapseT = 0;
      s.fallOffset = 0;
      s.touched = false;
    }
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    for (const s of this.solids) {
      if (!s.dynamic) {
        s.dx = s.dy = s.dz = 0;
        continue;
      }
      const e = s.ent;
      const px = s.cx;
      const py = s.cy;
      const pz = s.cz;
      let x = e.center[0];
      let y = e.center[1];
      let z = e.center[2];
      if (e.motion) {
        const f = motionFactor(e.motion, t);
        x += e.motion.offset[0] * f;
        y += e.motion.offset[1] * f;
        z += e.motion.offset[2] * f;
      }
      s.active = true;
      s.alpha = 1;
      s.warn = 0;
      if (e.blink) {
        const cyc = e.blink.on + e.blink.off;
        const local = (((t + (e.blink.phase ?? 0) * cyc) % cyc) + cyc) % cyc;
        if (local < e.blink.on) {
          const remain = e.blink.on - local;
          s.warn = remain < 0.7 ? 1 - remain / 0.7 : 0;
          s.alpha = remain < 0.7 ? (Math.sin(t * 40) > 0 ? 1 : 0.35) : 1;
          if (local < 0.25) s.alpha = local / 0.25;
        } else {
          s.active = false;
          s.alpha = 0.06;
        }
      }
      if (e.collapse) {
        s.shakeX = s.shakeZ = 0;
        if (s.collapse === 'idle' && this.standing === s) {
          s.collapse = 'shake';
          s.collapseT = 0;
          this.sounds.push({ name: 'crack', x: s.cx, y: s.maxY, z: s.cz });
          s.touched = true;
        }
        if (s.collapse !== 'idle') s.collapseT += dt;
        if (s.collapse === 'shake') {
          s.warn = Math.min(1, s.collapseT / 0.55);
          s.shakeX = Math.sin(t * 60) * 0.06 * s.warn;
          s.shakeZ = Math.cos(t * 53) * 0.06 * s.warn;
          if (s.collapseT > 0.55) {
            s.collapse = 'fall';
            s.collapseT = 0;
            this.sounds.push({ name: 'crumble', x: s.cx, y: s.maxY, z: s.cz });
          }
        } else if (s.collapse === 'fall') {
          s.fallOffset = 0.5 * 26 * s.collapseT * s.collapseT;
          s.alpha = Math.max(0, 1 - s.collapseT / 1.2);
          if (s.collapseT > 0.18) s.active = false;
          if (s.collapseT > 1.4) {
            s.collapse = 'gone';
            s.collapseT = 0;
          }
        } else if (s.collapse === 'gone') {
          s.active = false;
          s.alpha = 0;
          if (s.collapseT > 2.2) {
            s.collapse = 'idle';
            s.fallOffset = 0;
            s.collapseT = 0;
          }
        }
        y -= s.fallOffset;
        x += s.shakeX;
        z += s.shakeZ;
      }
      s.cx = x;
      s.cy = y;
      s.cz = z;
      s.syncBox();
      // carry delta (ignores visual shake)
      s.dx = x - px;
      s.dy = y - py;
      s.dz = z - pz;
      if (e.collapse) {
        s.dx = 0;
        s.dz = 0;
      }
    }

    for (const l of this.lasers) {
      const e = l.ent;
      let x = e.center[0];
      let y = e.center[1];
      let z = e.center[2];
      if (e.motion) {
        const f = motionFactor(e.motion, t);
        x += e.motion.offset[0] * f;
        y += e.motion.offset[1] * f;
        z += e.motion.offset[2] * f;
      }
      l.active = true;
      l.warn = 0;
      if (e.blink) {
        const cyc = e.blink.on + e.blink.off;
        const local = (((t + (e.blink.phase ?? 0) * cyc) % cyc) + cyc) % cyc;
        if (local >= e.blink.on) {
          l.active = false;
          const toOn = cyc - local;
          l.warn = toOn < 0.6 ? 1 - toOn / 0.6 : 0;
        }
      }
      l.cx = x;
      l.cy = y;
      l.cz = z;
      l.minX = x - e.size[0] / 2;
      l.maxX = x + e.size[0] / 2;
      l.minY = y - e.size[1] / 2;
      l.maxY = y + e.size[1] / 2;
      l.minZ = z - e.size[2] / 2;
      l.maxZ = z + e.size[2] / 2;
    }

    for (const s of this.sweepers) s.angle = s.ent.speed * t;
  }

  /** Does the given AABB touch a hazard? */
  hitsHazard(b: AABB): boolean {
    for (const l of this.lasers) if (l.active && overlaps(b, l, 0)) return true;
    const px = (b.minX + b.maxX) / 2;
    const pz = (b.minZ + b.maxZ) / 2;
    const r = (b.maxX - b.minX) / 2;
    for (const s of this.sweepers) {
      const e = s.ent;
      const y = e.center[1];
      if (y < b.minY - e.thickness || y > b.maxY + e.thickness) continue;
      for (let i = 0; i < e.arms; i++) {
        const a = s.angle + (i * Math.PI * 2) / e.arms;
        const ex = e.center[0] + Math.cos(a) * e.radius;
        const ez = e.center[2] + Math.sin(a) * e.radius;
        // distance point-segment in xz
        const vx = ex - e.center[0];
        const vz = ez - e.center[2];
        const wx = px - e.center[0];
        const wz = pz - e.center[2];
        let u = (wx * vx + wz * vz) / (vx * vx + vz * vz);
        u = Math.max(0, Math.min(1, u));
        const dx = px - (e.center[0] + vx * u);
        const dz = pz - (e.center[2] + vz * u);
        if (dx * dx + dz * dz < (r + e.thickness) * (r + e.thickness)) return true;
      }
    }
    return false;
  }
}
