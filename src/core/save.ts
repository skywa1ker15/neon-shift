// Persistent progress, statistics and settings in localStorage.
import { COLORS, TRAILS, type Requirement } from '../config';

const KEY = 'neon-shift-save-v1';
export const LEVEL_COUNT = 10;

export interface LevelProgress {
  completed: boolean;
  best: number | null;
  stars: number;
  shards: boolean[];
  deaths: number;
  attempts: number;
  completions: number;
  timePlayed: number;
  deathless: boolean;
}

export interface Settings {
  master: number;
  music: number;
  sfx: number;
  sensitivity: number;
  invertY: boolean;
  fov: number;
  quality: 'low' | 'medium' | 'high';
  showFps: boolean;
  headBob: boolean;
  showArms: boolean;
  screenShake: boolean;
}

export interface Stats {
  deaths: number;
  jumps: number;
  doubleJumps: number;
  slides: number;
  distance: number;
  playTime: number;
  completions: number;
  checkpoints: number;
  shardsCollected: number;
  maxSpeed: number;
  padsUsed: number;
  gravityFlips: number;
  sessions: number;
}

export interface SaveData {
  version: 1;
  levels: LevelProgress[];
  stats: Stats;
  achievements: Record<string, number>;
  settings: Settings;
  cosmetics: { color: string; trail: string };
  lastLevel: number;
}

const defaultLevel = (): LevelProgress => ({
  completed: false,
  best: null,
  stars: 0,
  shards: [false, false, false],
  deaths: 0,
  attempts: 0,
  completions: 0,
  timePlayed: 0,
  deathless: false,
});

export const defaultSettings = (): Settings => ({
  master: 0.8,
  music: 0.6,
  sfx: 0.8,
  sensitivity: 1,
  invertY: false,
  fov: 90,
  quality: 'high',
  showFps: false,
  headBob: true,
  showArms: true,
  screenShake: true,
});

const defaults = (): SaveData => ({
  version: 1,
  levels: Array.from({ length: LEVEL_COUNT }, defaultLevel),
  stats: {
    deaths: 0,
    jumps: 0,
    doubleJumps: 0,
    slides: 0,
    distance: 0,
    playTime: 0,
    completions: 0,
    checkpoints: 0,
    shardsCollected: 0,
    maxSpeed: 0,
    padsUsed: 0,
    gravityFlips: 0,
    sessions: 0,
  },
  achievements: {},
  settings: defaultSettings(),
  cosmetics: { color: 'cyan', trail: 'pulse' },
  lastLevel: 0,
});

function num(v: unknown, d: number, min = -Infinity, max = Infinity) {
  return typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
}

/** Merge untrusted stored JSON onto defaults, validating every field. */
function sanitize(raw: unknown): SaveData {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<SaveData>;
  if (Array.isArray(r.levels)) {
    for (let i = 0; i < LEVEL_COUNT; i++) {
      const L = r.levels[i] as Partial<LevelProgress> | undefined;
      if (!L || typeof L !== 'object') continue;
      const t = d.levels[i];
      t.completed = !!L.completed;
      t.best = typeof L.best === 'number' && L.best > 0 && isFinite(L.best) ? L.best : null;
      t.stars = num(L.stars, 0, 0, 3) | 0;
      t.shards = [0, 1, 2].map((k) => !!(Array.isArray(L.shards) && L.shards[k]));
      t.deaths = num(L.deaths, 0, 0) | 0;
      t.attempts = num(L.attempts, 0, 0) | 0;
      t.completions = num(L.completions, 0, 0) | 0;
      t.timePlayed = num(L.timePlayed, 0, 0);
      t.deathless = !!L.deathless;
    }
  }
  if (r.stats && typeof r.stats === 'object') {
    for (const k of Object.keys(d.stats) as (keyof Stats)[]) d.stats[k] = num((r.stats as Stats)[k], 0, 0);
  }
  if (r.achievements && typeof r.achievements === 'object') {
    for (const [k, v] of Object.entries(r.achievements)) if (typeof v === 'number') d.achievements[k] = v;
  }
  if (r.settings && typeof r.settings === 'object') {
    const s = r.settings as Partial<Settings>;
    const t = d.settings;
    t.master = num(s.master, t.master, 0, 1);
    t.music = num(s.music, t.music, 0, 1);
    t.sfx = num(s.sfx, t.sfx, 0, 1);
    t.sensitivity = num(s.sensitivity, t.sensitivity, 0.1, 4);
    t.fov = num(s.fov, t.fov, 70, 110);
    t.invertY = !!s.invertY;
    t.showFps = !!s.showFps;
    t.headBob = s.headBob !== false;
    t.showArms = s.showArms !== false;
    t.screenShake = s.screenShake !== false;
    if (s.quality === 'low' || s.quality === 'medium' || s.quality === 'high') t.quality = s.quality;
  }
  if (r.cosmetics && typeof r.cosmetics === 'object') {
    if (COLORS.some((c) => c.id === r.cosmetics!.color)) d.cosmetics.color = r.cosmetics.color;
    if (TRAILS.some((c) => c.id === r.cosmetics!.trail)) d.cosmetics.trail = r.cosmetics.trail;
  }
  d.lastLevel = num(r.lastLevel, 0, 0, LEVEL_COUNT - 1) | 0;
  return d;
}

class SaveStore {
  data: SaveData;
  private dirty = false;
  private storageOk = true;

  constructor() {
    this.data = this.load();
    window.addEventListener('beforeunload', () => this.flush());
    window.setInterval(() => this.flush(), 5000);
  }

  private load(): SaveData {
    try {
      const s = localStorage.getItem(KEY);
      return sanitize(s ? JSON.parse(s) : null);
    } catch {
      this.storageOk = false;
      return defaults();
    }
  }

  get persistent() {
    return this.storageOk;
  }

  markDirty() {
    this.dirty = true;
  }

  flush() {
    if (!this.dirty) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
      this.dirty = false;
    } catch {
      this.storageOk = false;
    }
  }

  saveNow() {
    this.dirty = true;
    this.flush();
  }

  reset() {
    const settings = this.data.settings;
    this.data = defaults();
    this.data.settings = settings;
    this.saveNow();
  }

  isUnlocked(level: number) {
    return level === 0 || this.data.levels[level - 1]?.completed;
  }

  get totalStars() {
    return this.data.levels.reduce((a, l) => a + l.stars, 0);
  }

  get totalShards() {
    return this.data.levels.reduce((a, l) => a + l.shards.filter(Boolean).length, 0);
  }

  get completedCount() {
    return this.data.levels.filter((l) => l.completed).length;
  }

  /** Weighted completion: 50% levels, 30% stars, 20% shards. */
  get completion() {
    const lv = this.completedCount / LEVEL_COUNT;
    const st = this.totalStars / (LEVEL_COUNT * 3);
    const sh = this.totalShards / (LEVEL_COUNT * 3);
    return Math.round((lv * 0.5 + st * 0.3 + sh * 0.2) * 100);
  }

  meets(req: Requirement): boolean {
    switch (req.type) {
      case 'none':
        return true;
      case 'level':
        return !!this.data.levels[req.level - 1]?.completed;
      case 'stars':
        return this.totalStars >= req.count;
      case 'shards':
        return this.totalShards >= req.count;
      case 'achievements':
        return Object.keys(this.data.achievements).length >= req.count;
    }
  }
}

export function reqText(req: Requirement): string {
  switch (req.type) {
    case 'none':
      return 'Unlocked';
    case 'level':
      return `Complete level ${req.level}`;
    case 'stars':
      return `Earn ${req.count} stars`;
    case 'shards':
      return `Collect ${req.count} shards`;
    case 'achievements':
      return `Unlock ${req.count} achievements`;
  }
}

export const save = new SaveStore();
