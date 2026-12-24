import type {
  GameId,
  GameMeta,
  LeaderboardEntry,
  MemoryCard,
  MemorySymbolId,
  NinjaQuestion,
  ReflexRank,
} from '../types';

export const GAMES: GameMeta[] = [
  {
    id: 'bubble',
    title: 'Bubble Pop Challenge',
    shortTitle: 'Bubble Pop',
    tagline: 'Pop neon bubbles before they vanish. Hunt golden orbs for bonus bursts.',
    ruleSummary: '30-second countdown · Combo streak multiplier · Golden orbs +50 pts',
    accentHex: '#22D3EE',
    secondaryHex: '#3B82F6',
    controlHint: 'Click / Tap Bubbles · P Pause · R Restart · M Mute',
  },
  {
    id: 'memory',
    title: 'Memory Master',
    shortTitle: 'Memory Master',
    tagline: 'Flip luminous cards two at a time and match every hidden symbol pair.',
    ruleSummary: '3D card flips · Track moves & time · Escalating grid levels',
    accentHex: '#E879F9',
    secondaryHex: '#8B5CF6',
    controlHint: 'Click / Tap Cards · P Pause · R Restart · M Mute',
  },
  {
    id: 'reflex',
    title: 'Speed Reflex',
    shortTitle: 'Speed Reflex',
    tagline: 'Hold steady on red, then strike the instant the arena flashes green.',
    ruleSummary: '5-round sprint · Millisecond precision · False-start detection',
    accentHex: '#34D399',
    secondaryHex: '#06B6D4',
    controlHint: 'Click / Tap or Space on Green · P Pause · R Restart · M Mute',
  },
  {
    id: 'ninja',
    title: 'Number Ninja',
    shortTitle: 'Number Ninja',
    tagline: 'Slice through rapid-fire math equations before the 10-second fuse runs out.',
    ruleSummary: '10s per question · Streaks multiply points · Harder every level',
    accentHex: '#FB923C',
    secondaryHex: '#FACC15',
    controlHint: 'Keys 1–4 or Click Answer · P Pause · R Restart · M Mute',
  },
];

export const MEMORY_SYMBOLS: Array<{ id: MemorySymbolId; color: string }> = [
  { id: 'bolt', color: '#FACC15' },
  { id: 'diamond', color: '#22D3EE' },
  { id: 'planet', color: '#A78BFA' },
  { id: 'heart', color: '#FB7185' },
  { id: 'crown', color: '#FBBF24' },
  { id: 'rocket', color: '#38BDF8' },
  { id: 'star', color: '#FDE047' },
  { id: 'flame', color: '#FB923C' },
  { id: 'prism', color: '#E879F9' },
  { id: 'moon', color: '#818CF8' },
  { id: 'target', color: '#34D399' },
  { id: 'wave', color: '#2DD4BF' },
];

export function getGameMeta(id: GameId): GameMeta {
  return GAMES.find((g) => g.id === id) ?? GAMES[0];
}

// --- XP & Level Progression ---
export function getXpForLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return 180 + (safeLevel - 1) * 120;
}

export function computePlayerLevel(totalXp: number): {
  level: number;
  currentXp: number;
  neededXp: number;
  progressPct: number;
} {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (remaining >= getXpForLevel(level)) {
    remaining -= getXpForLevel(level);
    level += 1;
  }
  const needed = getXpForLevel(level);
  return {
    level,
    currentXp: remaining,
    neededXp: needed,
    progressPct: Math.min(100, Math.round((remaining / needed) * 100)),
  };
}

export function sanitizeNickname(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 18);
  return cleaned.length > 0 ? cleaned : 'Player';
}

// --- Leaderboard Pure Operations ---
export function addLeaderboardEntry(
  entries: LeaderboardEntry[],
  newEntry: LeaderboardEntry,
  maxPerGame = 12
): LeaderboardEntry[] {
  const merged = [...entries, newEntry];
  const byGame: Record<GameId, LeaderboardEntry[]> = {
    bubble: [],
    memory: [],
    reflex: [],
    ninja: [],
  };

  for (const entry of merged) {
    if (byGame[entry.gameId]) {
      byGame[entry.gameId].push(entry);
    }
  }

  const trimmed: LeaderboardEntry[] = [];
  (Object.keys(byGame) as GameId[]).forEach((gameId) => {
    const sorted = byGame[gameId]
      .sort((a, b) => b.score - a.score || b.createdAt - a.createdAt)
      .slice(0, maxPerGame);
    trimmed.push(...sorted);
  });

  return trimmed.sort((a, b) => b.score - a.score || b.createdAt - a.createdAt);
}

// --- Bubble Pop Pure Rules ---
export interface BubbleScoreInput {
  isGolden: boolean;
  combo: number;
  radiusRatio: number; // 0.5 (small/fast) -> 1.0 (large)
}

export function calculateBubblePoints({
  isGolden,
  combo,
  radiusRatio,
}: BubbleScoreInput): number {
  const base = isGolden ? 50 : 12;
  const sizeBonus = radiusRatio < 0.72 ? 6 : 0;
  const multiplier = Math.min(5, 1 + Math.floor(Math.max(0, combo) / 3) * 0.5);
  return Math.round((base + sizeBonus) * multiplier);
}

export function getBubbleDifficulty(elapsedSeconds: number): {
  level: number;
  spawnInterval: number;
  lifetimeScale: number;
  goldenChance: number;
  maxActive: number;
} {
  const t = Math.max(0, elapsedSeconds);
  const level = Math.min(4, 1 + Math.floor(t / 8));
  const spawnInterval = Math.max(0.36, 0.78 - t * 0.013);
  const lifetimeScale = Math.max(0.58, 1 - t * 0.012);
  const goldenChance = Math.min(0.22, 0.12 + t * 0.0025);
  const maxActive = Math.min(12, 6 + level);
  return { level, spawnInterval, lifetimeScale, goldenChance, maxActive };
}

// --- Memory Master Pure Rules ---
export function getMemoryLevelConfig(level: number): {
  pairs: number;
  cols: number;
  rows: number;
  bonusTimeSec: number;
} {
  const safe = Math.max(1, Math.floor(level));
  if (safe === 1) return { pairs: 6, cols: 4, rows: 3, bonusTimeSec: 45 };
  if (safe === 2) return { pairs: 8, cols: 4, rows: 4, bonusTimeSec: 65 };
  if (safe === 3) return { pairs: 10, cols: 5, rows: 4, bonusTimeSec: 85 };
  return { pairs: 12, cols: 6, rows: 4, bonusTimeSec: 110 };
}

export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createMemoryDeck(
  level: number,
  rng: () => number = Math.random
): MemoryCard[] {
  const { pairs } = getMemoryLevelConfig(level);
  const chosen = MEMORY_SYMBOLS.slice(0, pairs);
  const doubled: MemoryCard[] = [];

  chosen.forEach((sym, pairIndex) => {
    doubled.push({
      id: `p${pairIndex}-a`,
      pairId: pairIndex,
      symbol: sym.id,
      color: sym.color,
      flipped: false,
      matched: false,
    });
    doubled.push({
      id: `p${pairIndex}-b`,
      pairId: pairIndex,
      symbol: sym.id,
      color: sym.color,
      flipped: false,
      matched: false,
    });
  });

  return shuffleArray(doubled, rng);
}

export function calculateMemoryMatchScore(streak: number, level: number): number {
  const base = 100 + (Math.max(1, level) - 1) * 25;
  const streakBonus = Math.min(150, Math.max(0, streak - 1) * 35);
  return base + streakBonus;
}

export function calculateMemoryClearBonus(
  pairs: number,
  moves: number,
  elapsedSeconds: number,
  level: number
): number {
  const optimalMoves = pairs;
  const extraMoves = Math.max(0, moves - optimalMoves);
  const efficiencyBonus = Math.max(0, 300 - extraMoves * 18);
  const config = getMemoryLevelConfig(level);
  const speedBonus = Math.max(0, Math.round((config.bonusTimeSec - elapsedSeconds) * 5));
  return efficiencyBonus + speedBonus;
}

// --- Speed Reflex Pure Rules ---
export function getReflexRank(ms: number): {
  rank: ReflexRank;
  color: string;
  description: string;
} {
  if (ms < 185) {
    return {
      rank: 'Cyber Flash',
      color: '#22D3EE',
      description: 'Elite esports-tier reaction speed.',
    };
  }
  if (ms < 235) {
    return {
      rank: 'Lightning',
      color: '#34D399',
      description: 'Blazing fast nerve response.',
    };
  }
  if (ms < 290) {
    return {
      rank: 'Razor Sharp',
      color: '#FACC15',
      description: 'Solid arcade reflexes.',
    };
  }
  if (ms < 360) {
    return {
      rank: 'Quick Draw',
      color: '#FB923C',
      description: 'Good timing—push faster next round.',
    };
  }
  return {
    rank: 'Warming Up',
    color: '#FB7185',
    description: 'Focus on the green flash and strike early.',
  };
}

export function calculateReflexScore(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  // Rewards sub-200ms heavily, floors gracefully at 40 pts for slow taps
  return Math.max(40, Math.round(620 - ms));
}

export function computeAverageMs(samples: number[]): number {
  if (samples.length === 0) return 0;
  const sum = samples.reduce((acc, n) => acc + n, 0);
  return Math.round(sum / samples.length);
}

// --- Number Ninja Pure Rules ---
function randInt(min: number, max: number, rng: () => number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export function buildNinjaChoices(
  answer: number,
  rng: () => number = Math.random
): number[] {
  const spread = Math.max(4, Math.min(18, Math.round(Math.abs(answer) * 0.25) + 4));
  const set = new Set<number>([answer]);
  let attempts = 0;

  while (set.size < 4 && attempts < 60) {
    attempts += 1;
    const offsetChoices = [-10, -5, -3, -2, -1, 1, 2, 3, 5, 10];
    const delta =
      attempts % 2 === 0
        ? offsetChoices[Math.floor(rng() * offsetChoices.length)]
        : randInt(-spread, spread, rng);
    const candidate = answer + (delta === 0 ? 1 : delta);
    if (candidate !== answer && (answer < 0 || candidate >= 0)) {
      set.add(candidate);
    }
  }

  let fallback = 1;
  while (set.size < 4) {
    if (!set.has(answer + fallback)) set.add(answer + fallback);
    fallback += 1;
  }

  return shuffleArray(Array.from(set), rng);
}

export function generateNinjaQuestion(
  level: number,
  rng: () => number = Math.random
): NinjaQuestion {
  const lv = Math.max(1, Math.floor(level));
  let expression = '';
  let answer = 0;
  let tierLabel = 'Warmup';

  if (lv === 1) {
    tierLabel = 'Apprentice';
    const opRoll = rng();
    if (opRoll < 0.55) {
      const a = randInt(2, 18, rng);
      const b = randInt(2, 15, rng);
      expression = `${a} + ${b}`;
      answer = a + b;
    } else {
      const a = randInt(8, 25, rng);
      const b = randInt(2, Math.min(15, a - 1), rng);
      expression = `${a} − ${b}`;
      answer = a - b;
    }
  } else if (lv === 2) {
    tierLabel = 'Adept';
    const opRoll = rng();
    if (opRoll < 0.4) {
      const a = randInt(3, 12, rng);
      const b = randInt(2, 9, rng);
      expression = `${a} × ${b}`;
      answer = a * b;
    } else if (opRoll < 0.7) {
      const a = randInt(12, 48, rng);
      const b = randInt(7, 32, rng);
      expression = `${a} + ${b}`;
      answer = a + b;
    } else {
      const a = randInt(22, 60, rng);
      const b = randInt(8, Math.min(35, a - 2), rng);
      expression = `${a} − ${b}`;
      answer = a - b;
    }
  } else if (lv === 3) {
    tierLabel = 'Ronin';
    const opRoll = rng();
    if (opRoll < 0.35) {
      const divisor = randInt(2, 12, rng);
      const quotient = randInt(2, 12, rng);
      expression = `${divisor * quotient} ÷ ${divisor}`;
      answer = quotient;
    } else if (opRoll < 0.7) {
      const a = randInt(6, 15, rng);
      const b = randInt(4, 12, rng);
      expression = `${a} × ${b}`;
      answer = a * b;
    } else {
      const a = randInt(4, 12, rng);
      const b = randInt(2, 8, rng);
      const c = randInt(3, 15, rng);
      expression = `(${a} + ${b}) × ${Math.min(5, Math.max(2, c % 5 + 2))}`;
      const mult = Math.min(5, Math.max(2, (c % 5) + 2));
      answer = (a + b) * mult;
    }
  } else {
    tierLabel = lv >= 5 ? 'Grandmaster' : 'Master';
    const opRoll = rng();
    if (opRoll < 0.3) {
      const base = randInt(4, 15, rng);
      const add = randInt(3, 25, rng);
      expression = `${base}² + ${add}`;
      answer = base * base + add;
    } else if (opRoll < 0.6) {
      const a = randInt(4, 13, rng);
      const b = randInt(3, 11, rng);
      const c = randInt(5, 22, rng);
      expression = `${a} × ${b} − ${c}`;
      answer = a * b - c;
    } else {
      const divisor = randInt(3, 15, rng);
      const quotient = randInt(4, 16, rng);
      const bonus = randInt(2, 18, rng);
      expression = `${divisor * quotient} ÷ ${divisor} + ${bonus}`;
      answer = quotient + bonus;
    }
  }

  return {
    expression,
    answer,
    choices: buildNinjaChoices(answer, rng),
    tierLabel,
  };
}

export function calculateNinjaAnswerScore(
  level: number,
  streak: number,
  timeLeftSec: number
): number {
  const base = 60 + Math.max(0, level - 1) * 20;
  const speedBonus = Math.round(Math.max(0, Math.min(10, timeLeftSec)) * 6);
  const streakMultiplier = Math.min(3, 1 + Math.floor(Math.max(0, streak) / 3) * 0.5);
  return Math.round((base + speedBonus) * streakMultiplier);
}
