import type { GameId, LeaderboardEntry, PlayerProgress } from '../types';
import { addLeaderboardEntry, sanitizeNickname } from './rules';

const PROGRESS_KEY = 'brain_rush_progress_v1';
const LEADERBOARD_KEY = 'brain_rush_leaderboard_v1';

export const DEFAULT_PROGRESS: PlayerProgress = {
  nickname: '',
  totalXp: 0,
  gamesPlayed: 0,
  muted: false,
  highestLevel: {
    bubble: 1,
    memory: 1,
    reflex: 1,
    ninja: 1,
  },
  bestScores: {
    bubble: 0,
    memory: 0,
    reflex: 0,
    ninja: 0,
  },
};

function safeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadProgress(): PlayerProgress {
  const storage = safeStorage();
  if (!storage) return { ...DEFAULT_PROGRESS };

  try {
    const raw = storage.getItem(PROGRESS_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    return {
      nickname: typeof parsed.nickname === 'string' ? parsed.nickname : '',
      totalXp: typeof parsed.totalXp === 'number' && Number.isFinite(parsed.totalXp) ? parsed.totalXp : 0,
      gamesPlayed:
        typeof parsed.gamesPlayed === 'number' && Number.isFinite(parsed.gamesPlayed)
          ? parsed.gamesPlayed
          : 0,
      muted: Boolean(parsed.muted),
      highestLevel: {
        bubble: Math.max(1, parsed.highestLevel?.bubble ?? 1),
        memory: Math.max(1, parsed.highestLevel?.memory ?? 1),
        reflex: Math.max(1, parsed.highestLevel?.reflex ?? 1),
        ninja: Math.max(1, parsed.highestLevel?.ninja ?? 1),
      },
      bestScores: {
        bubble: Math.max(0, parsed.bestScores?.bubble ?? 0),
        memory: Math.max(0, parsed.bestScores?.memory ?? 0),
        reflex: Math.max(0, parsed.bestScores?.reflex ?? 0),
        ninja: Math.max(0, parsed.bestScores?.ninja ?? 0),
      },
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(progress: PlayerProgress): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLeaderboard(): LeaderboardEntry[] {
  const storage = safeStorage();
  if (!storage) return [];

  try {
    const raw = storage.getItem(LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is LeaderboardEntry =>
        entry &&
        typeof entry.id === 'string' &&
        typeof entry.gameId === 'string' &&
        typeof entry.nickname === 'string' &&
        typeof entry.score === 'number'
    );
  } catch {
    return [];
  }
}

export function saveLeaderboard(entries: LeaderboardEntry[]): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(LEADERBOARD_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function recordRunScore(
  currentLeaderboard: LeaderboardEntry[],
  payload: {
    gameId: GameId;
    nickname: string;
    score: number;
    level: number;
    metricLabel: string;
  }
): LeaderboardEntry[] {
  const entry: LeaderboardEntry = {
    id: `${payload.gameId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    gameId: payload.gameId,
    nickname: sanitizeNickname(payload.nickname),
    score: Math.max(0, Math.round(payload.score)),
    level: Math.max(1, Math.round(payload.level)),
    metricLabel: payload.metricLabel,
    createdAt: Date.now(),
  };
  const next = addLeaderboardEntry(currentLeaderboard, entry, 12);
  saveLeaderboard(next);
  return next;
}

export function clearLeaderboard(): LeaderboardEntry[] {
  const storage = safeStorage();
  if (storage) {
    try {
      storage.removeItem(LEADERBOARD_KEY);
    } catch {
      // Ignore
    }
  }
  return [];
}
