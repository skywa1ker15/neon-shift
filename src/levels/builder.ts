import type {
  Blink,
  Ent,
  LevelDef,
  Motion,
  SolidEnt,
  SolidStyle,
  Theme,
  Vec3,
} from './types';

export interface PlatOpts {
  /** gap (edge to edge) before this platform along -Z */
  gap?: number;
  /** change in top height relative to cursor */
  dy?: number;
  /** lateral offset of the platform centre relative to cursor x */
  dx?: number;
  len?: number;
  w?: number;
  h?: number;
  style?: SolidStyle;
  color?: number;
  motion?: Motion;
  blink?: Blink;
  collapse?: boolean;
  /** if true do not register as a route platform */
  offRoute?: boolean;
  /** walkable surface is the underside (cursor y = bottom) */
  flip?: boolean;
}

/**
 * Level builder. Uses a cursor that walks along -Z so that consecutive
 * platforms can be described by the gap between them, which keeps jumps
 * exact and easy to validate.
 */
export class Builder {
  ents: Ent[] = [];
  private nextId = 1;
  private routeIdx = 0;
  /** cursor: x centre, top y, z of the far edge of the last platform */
  x = 0;
  y = 0;
  z = 0;
  shardCount = 0;

  private id() {
    return this.nextId++;
  }

  /** Box by top-centre position. */
  box(x: number, top: number, z: number, w: number, d: number, h = 1, extra: Partial<SolidEnt> = {}): SolidEnt {
    const e: SolidEnt = {
      kind: 'solid',
      id: this.id(),
      center: [x, top - h / 2, z],
      size: [w, h, d],
      style: 'platform',
      ...extra,
    };
    this.ents.push(e);
    return e;
  }

  /** Place a route platform after the cursor. */
  plat(o: PlatOpts = {}): SolidEnt {
    const len = o.len ?? 6;
    const w = o.w ?? 4;
    const h = o.h ?? 1;
    const gap = o.gap ?? 0;
    const top = this.y + (o.dy ?? 0);
    const x = this.x + (o.dx ?? 0);
    const zNear = this.z - gap;
    const zc = zNear - len / 2;
    const e = this.box(x, o.flip ? top + h : top, zc, w, len, h, {
      style: o.style ?? 'platform',
      flip: o.flip,
      color: o.color,
      motion: o.motion,
      blink: o.blink,
      collapse: o.collapse,
      route: o.offRoute ? undefined : this.routeIdx++,
    });
    this.x = x;
    this.y = top;
    this.z = zNear - len;
    return e;
  }

  /** Route platform at an absolute position (top-centre). */
  platAt(x: number, top: number, z: number, w: number, d: number, extra: Partial<SolidEnt> & { offRoute?: boolean } = {}): SolidEnt {
    const { offRoute, ...rest } = extra;
    const e = this.box(x, top, z, w, d, rest.size ? rest.size[1] : 1, {
      ...rest,
      route: offRoute ? undefined : this.routeIdx++,
    });
    this.x = x;
    this.y = top;
    this.z = z - d / 2;
    return e;
  }

  /** Move the cursor without placing anything. */
  move(dz: number, dy = 0, dx = 0) {
    this.z -= dz;
    this.y += dy;
    this.x += dx;
    return this;
  }

  set(x: number, y: number, z: number) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  laser(center: Vec3, size: Vec3, extra: { motion?: Motion; blink?: Blink; color?: number } = {}) {
    this.ents.push({ kind: 'laser', id: this.id(), center, size, ...extra });
  }

  /** Horizontal laser beam across X at height y above cursor-relative position. */
  beamX(z: number, yAbove: number, width: number, extra: { motion?: Motion; blink?: Blink; x?: number } = {}) {
    this.laser([extra.x ?? this.x, this.y + yAbove, z], [width, 0.12, 0.12], extra);
  }

  /** Vertical laser beam (pillar of light). */
  beamY(x: number, z: number, height: number, extra: { motion?: Motion; blink?: Blink; base?: number } = {}) {
    const base = extra.base ?? this.y;
    this.laser([x, base + height / 2, z], [0.14, height, 0.14], extra);
  }

  sweeper(center: Vec3, radius: number, speed: number, arms = 2, thickness = 0.12) {
    this.ents.push({ kind: 'sweeper', id: this.id(), center, radius, arms, speed, thickness });
  }

  jumpPad(x: number, top: number, z: number, power = 17, size: [number, number] = [2.2, 2.2]) {
    this.ents.push({ kind: 'pad', id: this.id(), center: [x, top, z], size, type: 'jump', power: power * 1.1 });
  }

  boostPad(x: number, top: number, z: number, power = 19, yaw = 0, size: [number, number] = [2.6, 2.6]) {
    this.ents.push({ kind: 'pad', id: this.id(), center: [x, top, z], size, type: 'boost', power, yaw });
  }

  gravity(center: Vec3, size: Vec3, mode: 'up' | 'down' | 'low') {
    this.ents.push({ kind: 'gravity', id: this.id(), center, size, mode });
  }

  checkpoint(x: number, y: number, z: number, yaw = 0, gravity: 1 | -1 = 1) {
    this.ents.push({ kind: 'checkpoint', id: this.id(), pos: [x, y, z], yaw, gravity });
  }

  /** Checkpoint at the middle of the last route platform. */
  checkpointHere(back = 2) {
    this.checkpoint(this.x, this.y, this.z + back);
  }

  shard(x: number, y: number, z: number) {
    this.ents.push({ kind: 'shard', id: this.id(), pos: [x, y, z], index: this.shardCount++ });
  }

  finish(x: number, y: number, z: number, width = 5, gravity: 1 | -1 = 1) {
    this.ents.push({ kind: 'finish', id: this.id(), pos: [x, y, z], width, gravity });
  }

  sign(pos: Vec3, text: string, sub?: string, yaw = 0, color?: number, scale = 1) {
    this.ents.push({ kind: 'sign', id: this.id(), pos, yaw, text, sub, color, scale });
  }

  /** Decorative non-colliding pillar reaching far down into the abyss. */
  pillar(x: number, top: number, z: number, w = 1.2, depth = 60, color?: number) {
    this.box(x, top, z, w, w, depth, { style: 'pillar', ghost: true, color });
  }

  /**
   * Slide tunnel: floor + side walls + low ceiling between z0 (near) and the
   * cursor end. Leaves 1.15m clearance so only sliding/crouching fits.
   */
  tunnel(len: number, w = 3.2, clearance = 1.15, o: { gap?: number } = {}) {
    const floor = this.plat({ gap: o.gap ?? 0, len, w });
    const zc = floor.center[2];
    const top = this.y;
    const roofThick = 1.4;
    this.box(this.x, top + clearance + roofThick, zc, w + 1.2, len, roofThick, { style: 'ceiling' });
    this.box(this.x - w / 2 - 0.3, top + clearance + 0.01, zc, 0.6, len, clearance + 0.01, { style: 'wall' });
    this.box(this.x + w / 2 + 0.3, top + clearance + 0.01, zc, 0.6, len, clearance + 0.01, { style: 'wall' });
    return floor;
  }

  build(meta: {
    index: number;
    name: string;
    tagline: string;
    description: string;
    theme: Theme;
    spawn?: Vec3;
    spawnYaw?: number;
    killY?: number;
    killYTop?: number;
    stars: [number, number];
  }): LevelDef {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const e of this.ents) {
      if (e.kind === 'solid' && !e.ghost) {
        minY = Math.min(minY, e.center[1] - e.size[1] / 2 + (e.motion ? Math.min(0, e.motion.offset[1]) : 0));
        maxY = Math.max(maxY, e.center[1] + e.size[1] / 2 + (e.motion ? Math.max(0, e.motion.offset[1]) : 0));
      }
    }
    return {
      index: meta.index,
      name: meta.name,
      tagline: meta.tagline,
      description: meta.description,
      theme: meta.theme,
      spawn: meta.spawn ?? [0, 0, -2],
      spawnYaw: meta.spawnYaw ?? 0,
      killY: meta.killY ?? minY - 14,
      killYTop: meta.killYTop ?? maxY + 40,
      stars: meta.stars,
      ents: this.ents,
    };
  }
}
