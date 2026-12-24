export type PlayerRole = 'WK' | 'BAT' | 'AR' | 'BOWL';

export interface ScoringRulesConfig {
  runPoint: number;
  fourBonus: number;
  sixBonus: number;
  wicketPoint: number;
  catchPoint: number;
  runOutPoint: number;
  stumpingPoint: number;
  maidenOverPoint: number;
  srThreshold: number;
  srHighBonus: number;
  econThreshold: number;
  econLowBonus: number;
  captainMultiplier: number;
  viceCaptainMultiplier: number;
  teamSize?: number;
  maxCredits?: number;
  maxPerTeam?: number;
  minWk?: number;
  maxWk?: number;
  minBat?: number;
  maxBat?: number;
  minAr?: number;
  maxAr?: number;
  minBowl?: number;
  maxBowl?: number;
}

export const DEFAULT_SCORING_RULES: ScoringRulesConfig = {
  runPoint: 1,
  fourBonus: 1,
  sixBonus: 2,
  wicketPoint: 25,
  catchPoint: 8,
  runOutPoint: 12,
  stumpingPoint: 12,
  maidenOverPoint: 12,
  srThreshold: 150,
  srHighBonus: 6,
  econThreshold: 6.5,
  econLowBonus: 6,
  captainMultiplier: 2,
  viceCaptainMultiplier: 1.5,
  teamSize: 11,
  maxCredits: 100,
  maxPerTeam: 7,
  minWk: 1,
  maxWk: 4,
  minBat: 3,
  maxBat: 6,
  minAr: 1,
  maxAr: 4,
  minBowl: 3,
  maxBowl: 6,
};

export interface RoleLimits {
  min: number;
  max: number;
  label: string;
}

export const ROLE_LIMITS: Record<PlayerRole, RoleLimits> = {
  WK: { min: 1, max: 4, label: 'Wicketkeepers' },
  BAT: { min: 3, max: 6, label: 'Batters' },
  AR: { min: 1, max: 4, label: 'All-Rounders' },
  BOWL: { min: 3, max: 6, label: 'Bowlers' },
};

export interface PlayerStatInput {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  wickets: number;
  oversBowled: number;
  maidens?: number;
  runsConceded: number;
  catches: number;
  runOuts: number;
  stumpings?: number;
}

export interface ScoreBreakdown {
  runs: number;
  fours: number;
  sixes: number;
  milestone: number;
  strikeRate: number;
  wickets: number;
  wicketHaul: number;
  maidens: number;
  economy: number;
  catches: number;
  runOuts: number;
  stumpings: number;
  total: number;
}

export interface SelectablePlayer {
  id: number;
  teamShort: string;
  role: PlayerRole | string | null;
  credit: number | null;
  fantasyPoints?: number;
}

export interface TeamValidationResult {
  valid: boolean;
  errors: string[];
  creditsUsed: number;
  creditsLeft: number;
  roleCounts: Record<PlayerRole, number>;
  teamCounts: Record<string, number>;
}

export function calculatePlayerPointsBreakdown(
  stats: PlayerStatInput,
  rules: ScoringRulesConfig = DEFAULT_SCORING_RULES
): ScoreBreakdown {
  const runs = stats.runs * rules.runPoint;
  const fours = stats.fours * rules.fourBonus;
  const sixes = stats.sixes * rules.sixBonus;
  const wickets = stats.wickets * rules.wicketPoint;
  const catches = stats.catches * rules.catchPoint;
  const runOuts = stats.runOuts * rules.runOutPoint;
  const stumpings = (stats.stumpings ?? 0) * (rules.stumpingPoint ?? 12);
  const maidens = (stats.maidens ?? 0) * (rules.maidenOverPoint ?? 12);

  let milestone = 0;
  if (stats.runs >= 100) milestone = 16;
  else if (stats.runs >= 50) milestone = 8;
  else if (stats.runs >= 30) milestone = 4;

  let wicketHaul = 0;
  if (stats.wickets >= 5) wicketHaul = 16;
  else if (stats.wickets >= 3) wicketHaul = 6;

  let strikeRate = 0;
  if (stats.balls >= 10) {
    const sr = (stats.runs / stats.balls) * 100;
    if (sr >= rules.srThreshold) strikeRate = rules.srHighBonus;
  }

  let economy = 0;
  if (stats.oversBowled >= 2) {
    const econ = stats.runsConceded / stats.oversBowled;
    if (econ <= rules.econThreshold) economy = rules.econLowBonus;
  }

  const total =
    Math.round(
      (runs +
        fours +
        sixes +
        milestone +
        strikeRate +
        wickets +
        wicketHaul +
        maidens +
        economy +
        catches +
        runOuts +
        stumpings) *
        10
    ) / 10;

  return {
    runs,
    fours,
    sixes,
    milestone,
    strikeRate,
    wickets,
    wicketHaul,
    maidens,
    economy,
    catches,
    runOuts,
    stumpings,
    total,
  };
}

export function calculatePlayerFantasyPoints(
  stats: PlayerStatInput,
  rules: ScoringRulesConfig = DEFAULT_SCORING_RULES
): number {
  return calculatePlayerPointsBreakdown(stats, rules).total;
}

export function calculateTeamTotalPoints(
  selectedPlayers: Array<{ id: number; fantasyPoints: number }>,
  captainId: number,
  viceCaptainId: number,
  rules: ScoringRulesConfig = DEFAULT_SCORING_RULES
): number {
  let sum = 0;
  for (const p of selectedPlayers) {
    if (p.id === captainId) {
      sum += p.fantasyPoints * rules.captainMultiplier;
    } else if (p.id === viceCaptainId) {
      sum += p.fantasyPoints * rules.viceCaptainMultiplier;
    } else {
      sum += p.fantasyPoints;
    }
  }
  return Math.round(sum * 10) / 10;
}

export function validateFantasyTeam(
  availablePlayers: SelectablePlayer[],
  selectedIds: number[],
  captainId: number | null,
  viceCaptainId: number | null,
  maxCredits = 100,
  maxPerTeam = 7,
  rules?: Partial<ScoringRulesConfig>
): TeamValidationResult {
  const playerMap = new Map(availablePlayers.map((p) => [p.id, p]));
  const uniqueIds = Array.from(new Set(selectedIds));
  const errors: string[] = [];
  const roleCounts: Record<PlayerRole, number> = { WK: 0, BAT: 0, AR: 0, BOWL: 0 };
  const teamCounts: Record<string, number> = {};
  let creditsUsed = 0;
  let missingCredits = false;
  let unknownRoleCount = 0;

  const teamSize = rules?.teamSize ?? 11;

  if (uniqueIds.length !== selectedIds.length) {
    errors.push('Duplicate players are not allowed.');
  }

  for (const id of uniqueIds) {
    const p = playerMap.get(id);
    if (!p) {
      errors.push('Selection includes a player outside this match squad.');
      continue;
    }
    if (p.credit === null || p.credit === undefined) {
      missingCredits = true;
    } else {
      creditsUsed += p.credit;
    }
    if (p.role === 'WK' || p.role === 'BAT' || p.role === 'AR' || p.role === 'BOWL') {
      roleCounts[p.role] += 1;
    } else {
      unknownRoleCount += 1;
    }
    teamCounts[p.teamShort] = (teamCounts[p.teamShort] ?? 0) + 1;
  }

  creditsUsed = Math.round(creditsUsed * 10) / 10;
  const creditsLeft = Math.round((maxCredits - creditsUsed) * 10) / 10;

  if (uniqueIds.length !== teamSize) {
    errors.push(`Select exactly ${teamSize} players (${uniqueIds.length}/${teamSize} chosen).`);
  }

  if (missingCredits) {
    errors.push('Some selected players do not have configured credits yet.');
  }

  if (creditsUsed > maxCredits) {
    errors.push(`Credit budget exceeded (${creditsUsed}/${maxCredits}).`);
  }

  for (const [teamShort, count] of Object.entries(teamCounts)) {
    if (count > maxPerTeam) {
      errors.push(`Max ${maxPerTeam} players allowed from ${teamShort} (${count} selected).`);
    }
  }

  // Only enforce strict role min/max if roles are actually supplied for squad
  if (unknownRoleCount === 0 && uniqueIds.length > 0) {
    const limits: Record<PlayerRole, { min: number; max: number; label: string }> = {
      WK: { min: rules?.minWk ?? 1, max: rules?.maxWk ?? 4, label: 'Wicketkeepers' },
      BAT: { min: rules?.minBat ?? 3, max: rules?.maxBat ?? 6, label: 'Batters' },
      AR: { min: rules?.minAr ?? 1, max: rules?.maxAr ?? 4, label: 'All-Rounders' },
      BOWL: { min: rules?.minBowl ?? 3, max: rules?.maxBowl ?? 6, label: 'Bowlers' },
    };
    (['WK', 'BAT', 'AR', 'BOWL'] as PlayerRole[]).forEach((role) => {
      const count = roleCounts[role];
      const lim = limits[role];
      if (count < lim.min) {
        errors.push(`Select at least ${lim.min} ${lim.label}.`);
      } else if (count > lim.max) {
        errors.push(`Select at most ${lim.max} ${lim.label}.`);
      }
    });
  }

  if (!captainId || !uniqueIds.includes(captainId)) {
    errors.push('Choose a Captain (2x points) from your squad.');
  }
  if (!viceCaptainId || !uniqueIds.includes(viceCaptainId)) {
    errors.push('Choose a Vice-Captain (1.5x points) from your squad.');
  }
  if (captainId && viceCaptainId && captainId === viceCaptainId) {
    errors.push('Captain and Vice-Captain must be different players.');
  }

  return {
    valid: errors.length === 0,
    errors,
    creditsUsed,
    creditsLeft,
    roleCounts,
    teamCounts,
  };
}

export interface RankableEntry {
  id: number;
  points: number;
  prevRank: number;
}

export interface RankedEntry<T extends RankableEntry> {
  item: T;
  rank: number;
  prevRank: number;
  rankDelta: number;
}

export function computeRankings<T extends RankableEntry>(entries: T[]): Array<T & { rank: number; rankDelta: number }> {
  const sorted = [...entries].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    return a.id - b.id;
  });

  let currentRank = 1;
  return sorted.map((entry, idx) => {
    if (idx > 0 && entry.points < sorted[idx - 1].points) {
      currentRank = idx + 1;
    }
    const rankDelta = entry.prevRank - currentRank;
    return {
      ...entry,
      rank: currentRank,
      rankDelta,
    };
  });
}

export interface PrizeTier {
  label: string;
  sharePct: number;
  points: number;
}

export function computePrizeDistribution(prizePool: number, maxSpots: number): PrizeTier[] {
  if (prizePool <= 0) return [];
  if (maxSpots <= 2) {
    return [{ label: 'Rank #1', sharePct: 100, points: prizePool }];
  }
  if (maxSpots <= 10) {
    return [
      { label: 'Rank #1', sharePct: 50, points: Math.round(prizePool * 0.5) },
      { label: 'Rank #2', sharePct: 30, points: Math.round(prizePool * 0.3) },
      { label: 'Rank #3', sharePct: 20, points: Math.round(prizePool * 0.2) },
    ];
  }
  return [
    { label: 'Rank #1', sharePct: 45, points: Math.round(prizePool * 0.45) },
    { label: 'Rank #2', sharePct: 25, points: Math.round(prizePool * 0.25) },
    { label: 'Rank #3', sharePct: 15, points: Math.round(prizePool * 0.15) },
    { label: 'Rank #4–5', sharePct: 15, points: Math.round((prizePool * 0.15) / 2) },
  ];
}

export function parsePrizeStructure(json: string): PrizeTier[] {
  try {
    const parsed = JSON.parse(json);
    if (Array.isArray(parsed)) return parsed;
    return [];
  } catch {
    return [];
  }
}

export function generateInviteCode(prefix = 'FXI'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${prefix}-${suffix}`;
}

export function formatCountdown(startTimeIso: string, nowMs = Date.now()): string {
  const diff = new Date(startTimeIso).getTime() - nowMs;
  if (Number.isNaN(diff)) return 'TBD';
  if (diff <= 0) return 'Live / Started';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

/**
 * Normalizes raw provider role strings (e.g., "WK-Batsman", "Batting Allrounder", "Bowler")
 * into canonical fantasy roles. Returns null if the role is missing or unrecognized (never invents).
 */
export function normalizeProviderRole(raw: string | null | undefined): PlayerRole | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.toLowerCase().trim();
  if (!s) return null;
  if (s.includes('wk') || s.includes('wicket') || s.includes('keeper')) return 'WK';
  if (s.includes('allround') || s.includes('all-round') || s === 'ar') return 'AR';
  if (s.includes('bowl')) return 'BOWL';
  if (s.includes('bat')) return 'BAT';
  return null;
}

/**
 * Validates that an image URL is a legitimate remote http(s) URL (excluding generic placeholder icons).
 */
export function sanitizeVerifiedImageUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  if (trimmed.includes('icon512.png') || trimmed.includes('placeholder')) return null;
  return trimmed;
}

export function deriveTeamShort(teamName: string): string {
  const cleaned = teamName.trim().replace(/[^a-zA-Z0-9\s]/g, '');
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TBD';
  if (parts.length === 1) return parts[0].slice(0, 3).toUpperCase();
  if (parts.length === 2) return (parts[0][0] + parts[1].slice(0, 2)).toUpperCase();
  return parts
    .slice(0, 3)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}
