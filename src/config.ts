// Global tuning constants shared by the game and the level validator.

export const PHYS = {
  STEP: 1 / 120,
  GRAVITY: 30,
  TERMINAL: 42,
  JUMP: 10,
  DOUBLE_JUMP: 9,
  WALK: 7.5,
  SPRINT: 11.5,
  CROUCH: 4,
  GROUND_ACCEL: 75,
  GROUND_DECEL: 55,
  OVERSPEED_DECAY: 9,
  AIR_ACCEL: 32,
  SLIDE_BOOST: 4.5,
  SLIDE_MAX: 16,
  SLIDE_FRICTION: 5.5,
  SLIDE_MIN_START: 6,
  SLIDE_END: 4.5,
  COYOTE: 0.12,
  JUMP_BUFFER: 0.13,
  HALF_W: 0.35,
  HEIGHT: 1.8,
  CROUCH_HEIGHT: 0.95,
  EYE_OFFSET: 0.16,
  STEP_UP: 0.36,
  /** Max ledge height the player is pulled onto when brushing a ledge in mid-air. */
  LEDGE_CATCH: 0.95,
  LOW_GRAVITY: 0.42,
};

export interface ColorDef {
  id: string;
  name: string;
  hex: number;
  css: string;
  req: Requirement;
}

export interface TrailDef {
  id: string;
  name: string;
  desc: string;
  req: Requirement;
}

export type Requirement =
  | { type: 'none' }
  | { type: 'level'; level: number }
  | { type: 'stars'; count: number }
  | { type: 'shards'; count: number }
  | { type: 'achievements'; count: number };

export const COLORS: ColorDef[] = [
  { id: 'cyan', name: 'Cyan Pulse', hex: 0x22e6ff, css: '#22e6ff', req: { type: 'none' } },
  { id: 'magenta', name: 'Hyper Magenta', hex: 0xff2bd6, css: '#ff2bd6', req: { type: 'level', level: 2 } },
  { id: 'orange', name: 'Solar Orange', hex: 0xff8a1f, css: '#ff8a1f', req: { type: 'level', level: 4 } },
  { id: 'lime', name: 'Toxic Lime', hex: 0x9dff2b, css: '#9dff2b', req: { type: 'shards', count: 10 } },
  { id: 'violet', name: 'Deep Violet', hex: 0x9b5cff, css: '#9b5cff', req: { type: 'level', level: 7 } },
  { id: 'gold', name: 'Gold Circuit', hex: 0xffd23f, css: '#ffd23f', req: { type: 'stars', count: 20 } },
  { id: 'white', name: 'Ice White', hex: 0xeaf6ff, css: '#eaf6ff', req: { type: 'level', level: 10 } },
  { id: 'spectrum', name: 'Spectrum', hex: 0xffffff, css: 'linear-gradient(90deg,#22e6ff,#ff2bd6,#ff8a1f,#9dff2b)', req: { type: 'stars', count: 30 } },
];

export const TRAILS: TrailDef[] = [
  { id: 'none', name: 'No Trail', desc: 'Clean and silent.', req: { type: 'none' } },
  { id: 'pulse', name: 'Pulse', desc: 'Soft glowing motes.', req: { type: 'none' } },
  { id: 'comet', name: 'Comet', desc: 'Long-lived blazing streak.', req: { type: 'level', level: 3 } },
  { id: 'helix', name: 'Helix', desc: 'Twin spiralling strands.', req: { type: 'level', level: 6 } },
  { id: 'glitch', name: 'Glitch', desc: 'Corrupted jittering pixels.', req: { type: 'level', level: 9 } },
  { id: 'prism', name: 'Prism', desc: 'Rainbow refraction.', req: { type: 'shards', count: 30 } },
];
