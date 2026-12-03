// Pure data description of a level. No Three.js objects here so that levels
// can be validated headlessly (see scripts/validate-levels.ts).

export type Vec3 = [number, number, number];

export interface Motion {
  /** Peak displacement from the base position. */
  offset: Vec3;
  /** Seconds for a full cycle. */
  period: number;
  /** Phase in cycles (0..1). */
  phase?: number;
  /** 'pingpong' eases base -> base+offset -> base. 'door' holds closed/open. 'loop' moves linearly then snaps back. */
  mode?: 'pingpong' | 'door' | 'sine';
  /** For door mode: fraction of the cycle spent fully open (default 0.4). */
  open?: number;
}

export interface Blink {
  on: number;
  off: number;
  phase?: number;
}

export type SolidStyle = 'platform' | 'wall' | 'pillar' | 'deco' | 'glass' | 'door' | 'start' | 'ceiling';

export interface SolidEnt {
  kind: 'solid';
  id: number;
  center: Vec3;
  size: Vec3;
  style: SolidStyle;
  color?: number;
  motion?: Motion;
  blink?: Blink;
  collapse?: boolean;
  /** Ordered index on the main route, used by validation and the menu flyover. */
  route?: number;
  /** Visual only – no collision. */
  ghost?: boolean;
  /** Walkable surface is the underside (inverted gravity sections). */
  flip?: boolean;
}

export interface LaserEnt {
  kind: 'laser';
  id: number;
  center: Vec3;
  size: Vec3;
  motion?: Motion;
  blink?: Blink;
  color?: number;
}

export interface SweeperEnt {
  kind: 'sweeper';
  id: number;
  center: Vec3;
  radius: number;
  arms: number;
  /** radians per second */
  speed: number;
  thickness: number;
  color?: number;
}

export interface PadEnt {
  kind: 'pad';
  id: number;
  center: Vec3; // top surface centre
  size: [number, number]; // w, d
  type: 'jump' | 'boost';
  power: number;
  /** boost direction yaw (radians, 0 = -Z) */
  yaw?: number;
}

export interface GravityEnt {
  kind: 'gravity';
  id: number;
  center: Vec3;
  size: Vec3;
  mode: 'up' | 'down' | 'low';
}

export interface CheckpointEnt {
  kind: 'checkpoint';
  id: number;
  pos: Vec3; // feet position
  yaw: number;
  gravity: 1 | -1;
}

export interface ShardEnt {
  kind: 'shard';
  id: number;
  pos: Vec3;
  index: number;
}

export interface FinishEnt {
  kind: 'finish';
  id: number;
  pos: Vec3; // feet position (floor centre)
  width: number;
  gravity: 1 | -1;
}

export interface SignEnt {
  kind: 'sign';
  id: number;
  pos: Vec3;
  yaw: number;
  text: string;
  sub?: string;
  color?: number;
  scale?: number;
}

export type Ent =
  | SolidEnt
  | LaserEnt
  | SweeperEnt
  | PadEnt
  | GravityEnt
  | CheckpointEnt
  | ShardEnt
  | FinishEnt
  | SignEnt;

export interface Theme {
  skyTop: number;
  skyHorizon: number;
  fog: number;
  fogDensity: number;
  primary: number; // platform edge glow
  secondary: number; // accents
  hazard: number;
  city: number;
  grid: number;
  music: MusicTheme;
}

export interface MusicTheme {
  bpm: number;
  root: number; // midi note
  scale: 'minor' | 'dorian' | 'phrygian' | 'harmonic';
  progression: number[]; // scale degrees
  energy: number; // 0..1
}

export interface LevelDef {
  index: number;
  name: string;
  tagline: string;
  description: string;
  theme: Theme;
  spawn: Vec3;
  spawnYaw: number;
  killY: number;
  killYTop: number;
  /** [3-star, 2-star] time thresholds in seconds. */
  stars: [number, number];
  ents: Ent[];
}
