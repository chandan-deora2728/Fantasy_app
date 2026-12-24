import { db } from '../db/index.ts';
import { fantasyScoringRules } from '../db/schema.ts';
import { DEFAULT_SCORING_RULES } from '../game/fantasyEngine.ts';

/**
 * Ensures only default configurable scoring rules exist in PostgreSQL.
 * Per Honest Data Policy: NO dummy matches, fake players, bot users, or fake contest entries are ever seeded.
 */
export async function ensureSeedData(): Promise<void> {
  await db
    .insert(fantasyScoringRules)
    .values({
      id: 'default',
      runPoint: DEFAULT_SCORING_RULES.runPoint,
      fourBonus: DEFAULT_SCORING_RULES.fourBonus,
      sixBonus: DEFAULT_SCORING_RULES.sixBonus,
      wicketPoint: DEFAULT_SCORING_RULES.wicketPoint,
      catchPoint: DEFAULT_SCORING_RULES.catchPoint,
      runOutPoint: DEFAULT_SCORING_RULES.runOutPoint,
      stumpingPoint: DEFAULT_SCORING_RULES.stumpingPoint,
      maidenOverPoint: DEFAULT_SCORING_RULES.maidenOverPoint,
      srThreshold: DEFAULT_SCORING_RULES.srThreshold,
      srHighBonus: DEFAULT_SCORING_RULES.srHighBonus,
      econThreshold: DEFAULT_SCORING_RULES.econThreshold,
      econLowBonus: DEFAULT_SCORING_RULES.econLowBonus,
      captainMultiplier: DEFAULT_SCORING_RULES.captainMultiplier,
      viceCaptainMultiplier: DEFAULT_SCORING_RULES.viceCaptainMultiplier,
      teamSize: DEFAULT_SCORING_RULES.teamSize ?? 11,
      maxCredits: DEFAULT_SCORING_RULES.maxCredits ?? 100,
      maxPerTeam: DEFAULT_SCORING_RULES.maxPerTeam ?? 7,
      minWk: DEFAULT_SCORING_RULES.minWk ?? 1,
      maxWk: DEFAULT_SCORING_RULES.maxWk ?? 4,
      minBat: DEFAULT_SCORING_RULES.minBat ?? 3,
      maxBat: DEFAULT_SCORING_RULES.maxBat ?? 6,
      minAr: DEFAULT_SCORING_RULES.minAr ?? 1,
      maxAr: DEFAULT_SCORING_RULES.maxAr ?? 4,
      minBowl: DEFAULT_SCORING_RULES.minBowl ?? 3,
      maxBowl: DEFAULT_SCORING_RULES.maxBowl ?? 6,
    })
    .onConflictDoNothing();
}
