export type GameId = 'bubble' | 'memory' | 'reflex' | 'ninja';

export type AppView = 'welcome' | 'dashboard' | 'playing';

export type GamePhase = 'playing' | 'paused' | 'level_clear' | 'gameover';

export interface GameMeta {
  id: GameId;
  title: string;
  shortTitle: string;
  tagline: string;
  ruleSummary: string;
  accentHex: string;
  secondaryHex: string;
  controlHint: string;
}

export interface LeaderboardEntry {
  id: string;
  gameId: GameId;
  nickname: string;
  score: number;
  level: number;
  metricLabel: string;
  createdAt: number;
}

export interface PlayerProgress {
  nickname: string;
  totalXp: number;
  gamesPlayed: number;
  muted: boolean;
  highestLevel: Record<GameId, number>;
  bestScores: Record<GameId, number>;
}

export interface EndStat {
  label: string;
  value: string;
}

export interface GameResultPayload {
  gameId: GameId;
  score: number;
  level: number;
  metricLabel: string;
  stats: EndStat[];
  victory?: boolean;
  xpEarned: number;
}

export type MemorySymbolId =
  | 'bolt'
  | 'diamond'
  | 'planet'
  | 'heart'
  | 'crown'
  | 'rocket'
  | 'star'
  | 'flame'
  | 'prism'
  | 'moon'
  | 'target'
  | 'wave';

export interface MemoryCard {
  id: string;
  pairId: number;
  symbol: MemorySymbolId;
  color: string;
  flipped: boolean;
  matched: boolean;
}

export type ReflexRank =
  | 'Cyber Flash'
  | 'Lightning'
  | 'Razor Sharp'
  | 'Quick Draw'
  | 'Warming Up';

export interface NinjaQuestion {
  expression: string;
  answer: number;
  choices: number[];
  tierLabel: string;
}
