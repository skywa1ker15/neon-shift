import { save } from './save';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  check: (ctx: AchContext) => boolean;
}

/** Context of the event that triggered the check (e.g. a level completion). */
export interface AchContext {
  level?: number;
  deathsThisRun?: number;
  shardsThisRun?: number;
  time?: number;
  stars?: number;
}

const L = () => save.data.levels;
const S = () => save.data.stats;

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_steps', name: 'First Steps', desc: 'Complete Training Grounds.', icon: '◇', check: () => L()[0].completed },
  { id: 'halfway', name: 'Halfway There', desc: 'Complete Vertical Rush.', icon: '◈', check: () => L()[4].completed },
  { id: 'gravity', name: 'Gravity Defier', desc: 'Complete Gravity Shift.', icon: '⇅', check: () => L()[7].completed },
  { id: 'protocol', name: 'Protocol Complete', desc: 'Complete Final Protocol.', icon: '★', check: () => L()[9].completed },
  { id: 'shard_set', name: 'Full Set', desc: 'Collect all 3 shards in one level.', icon: '◆', check: () => L().some((l) => l.shards.every(Boolean)) },
  { id: 'hoarder', name: 'Data Hoarder', desc: 'Collect all 30 shards.', icon: '⬢', check: () => save.totalShards >= 30 },
  { id: 'three_star', name: 'Star Runner', desc: 'Earn 3 stars on any level.', icon: '✦', check: () => L().some((l) => l.stars === 3) },
  { id: 'perfectionist', name: 'Perfectionist', desc: 'Earn all 30 stars.', icon: '✶', check: () => save.totalStars >= 30 },
  { id: 'deathless', name: 'Untouchable', desc: 'Complete a level without dying.', icon: '◎', check: (c) => c.level !== undefined && c.deathsThisRun === 0 },
  { id: 'flawless_finale', name: 'Flawless Protocol', desc: 'Complete Final Protocol without dying.', icon: '⦿', check: (c) => c.level === 9 && c.deathsThisRun === 0 },
  { id: 'speed_demon', name: 'Speed Demon', desc: 'Reach a speed of 20 m/s.', icon: '»', check: () => S().maxSpeed >= 20 },
  { id: 'slider', name: 'Smooth Operator', desc: 'Slide 100 times.', icon: '⟿', check: () => S().slides >= 100 },
  { id: 'air', name: 'Frequent Flyer', desc: 'Perform 250 double jumps.', icon: '⤒', check: () => S().doubleJumps >= 250 },
  { id: 'persistent', name: 'Persistent', desc: 'Die 100 times. Keep going.', icon: '☠', check: () => S().deaths >= 100 },
  { id: 'marathon', name: 'Marathon', desc: 'Play for 30 minutes in total.', icon: '⧗', check: () => S().playTime >= 1800 },
  { id: 'distance', name: 'Long Distance', desc: 'Travel 10 kilometres.', icon: '∞', check: () => S().distance >= 10000 },
  { id: 'all_levels', name: 'Grid Master', desc: 'Complete every level.', icon: '▣', check: () => save.completedCount >= 10 },
  { id: 'speedrun', name: 'Lightning Run', desc: 'Finish Speed Circuit in under 30 seconds.', icon: 'ϟ', check: (c) => c.level === 5 && (c.time ?? 999) < 30 },
];

/** Check all achievements, unlock new ones, return the newly unlocked defs. */
export function checkAchievements(ctx: AchContext = {}): AchievementDef[] {
  const got: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS) {
    if (save.data.achievements[a.id]) continue;
    if (a.check(ctx)) {
      save.data.achievements[a.id] = Date.now();
      got.push(a);
    }
  }
  if (got.length) save.saveNow();
  return got;
}
