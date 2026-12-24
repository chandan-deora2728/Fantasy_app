import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  contestEntries,
  contests,
  fantasyScoringRules,
  fantasyTeamPlayers,
  fantasyTeams,
  leaderboards,
  matches,
  playerMatchPoints,
  userBadges,
  users,
  virtualRewards,
} from '../db/schema.ts';
import {
  DEFAULT_SCORING_RULES,
  calculatePlayerPointsBreakdown,
  calculateTeamTotalPoints,
  computePrizeDistribution,
  computeRankings,
  parsePrizeStructure,
  type ScoringRulesConfig,
} from '../game/fantasyEngine.ts';

export async function getScoringRules(): Promise<ScoringRulesConfig> {
  const rows = await db
    .select()
    .from(fantasyScoringRules)
    .where(eq(fantasyScoringRules.id, 'default'))
    .limit(1);

  if (rows.length === 0) return { ...DEFAULT_SCORING_RULES };
  const r = rows[0];
  return {
    runPoint: r.runPoint,
    fourBonus: r.fourBonus,
    sixBonus: r.sixBonus,
    wicketPoint: r.wicketPoint,
    catchPoint: r.catchPoint,
    runOutPoint: r.runOutPoint,
    stumpingPoint: r.stumpingPoint,
    maidenOverPoint: r.maidenOverPoint,
    srThreshold: r.srThreshold,
    srHighBonus: r.srHighBonus,
    econThreshold: r.econThreshold,
    econLowBonus: r.econLowBonus,
    captainMultiplier: r.captainMultiplier,
    viceCaptainMultiplier: r.viceCaptainMultiplier,
    teamSize: r.teamSize,
    maxCredits: r.maxCredits,
    maxPerTeam: r.maxPerTeam,
    minWk: r.minWk,
    maxWk: r.maxWk,
    minBat: r.minBat,
    maxBat: r.maxBat,
    minAr: r.minAr,
    maxAr: r.maxAr,
    minBowl: r.minBowl,
    maxBowl: r.maxBowl,
  };
}

/**
 * Recomputes every player_match_points row (from verified match stats),
 * every fantasy_team total (using fantasy_team_players + C/VC multipliers),
 * and every contest's leaderboards table. Zero fake/random points ever generated.
 */
export async function recalculateMatchScores(matchId: number) {
  const rules = await getScoringRules();
  const pmpRows = await db
    .select()
    .from(playerMatchPoints)
    .where(eq(playerMatchPoints.matchId, matchId));

  const playerPointsMap = new Map<number, number>();
  for (const row of pmpRows) {
    const breakdown = calculatePlayerPointsBreakdown(
      {
        runs: row.runs,
        balls: row.balls,
        fours: row.fours,
        sixes: row.sixes,
        wickets: row.wickets,
        oversBowled: row.oversBowled,
        maidens: row.maidens,
        runsConceded: row.runsConceded,
        catches: row.catches,
        runOuts: row.runOuts,
        stumpings: row.stumpings,
      },
      rules
    );
    playerPointsMap.set(row.playerId, breakdown.total);
    if (breakdown.total !== row.totalPoints) {
      await db
        .update(playerMatchPoints)
        .set({
          totalPoints: breakdown.total,
          breakdownJson: JSON.stringify(breakdown),
          updatedAt: new Date(),
        })
        .where(eq(playerMatchPoints.id, row.id));
    }
  }

  // Recompute fantasy teams from normalized fantasy_team_players
  const teams = await db
    .select()
    .from(fantasyTeams)
    .where(eq(fantasyTeams.matchId, matchId));

  const teamPointsMap = new Map<number, { total: number; capPts: number; vcPts: number }>();
  for (const team of teams) {
    const ftp = await db
      .select()
      .from(fantasyTeamPlayers)
      .where(eq(fantasyTeamPlayers.fantasyTeamId, team.id));

    const total = calculateTeamTotalPoints(
      ftp.map((m) => ({ id: m.playerId, fantasyPoints: playerPointsMap.get(m.playerId) ?? 0 })),
      team.captainPlayerId,
      team.viceCaptainPlayerId,
      rules
    );
    const capBase = playerPointsMap.get(team.captainPlayerId) ?? 0;
    const vcBase = playerPointsMap.get(team.viceCaptainPlayerId) ?? 0;
    const capPts = Math.round(capBase * rules.captainMultiplier * 10) / 10;
    const vcPts = Math.round(vcBase * rules.viceCaptainMultiplier * 10) / 10;
    teamPointsMap.set(team.id, { total, capPts, vcPts });

    await db
      .update(fantasyTeams)
      .set({ totalPoints: total, updatedAt: new Date() })
      .where(eq(fantasyTeams.id, team.id));
  }

  // Recompute contest_entries & leaderboards table
  const matchContests = await db
    .select()
    .from(contests)
    .where(eq(contests.matchId, matchId));

  for (const c of matchContests) {
    const entries = await db
      .select()
      .from(contestEntries)
      .where(eq(contestEntries.contestId, c.id));
    if (entries.length === 0) continue;

    // Keep filledSpots strictly synced to real entries count
    if (c.filledSpots !== entries.length) {
      await db
        .update(contests)
        .set({ filledSpots: entries.length })
        .where(eq(contests.id, c.id));
    }

    const ranked = computeRankings(
      entries.map((e) => ({
        id: e.id,
        userId: e.userId,
        teamId: e.teamId,
        points: teamPointsMap.get(e.teamId)?.total ?? 0,
        prevRank: e.rank,
      }))
    );

    for (const r of ranked) {
      const info = teamPointsMap.get(r.teamId) ?? { total: 0, capPts: 0, vcPts: 0 };
      await db
        .update(contestEntries)
        .set({ points: r.points, prevRank: r.prevRank, rank: r.rank })
        .where(eq(contestEntries.id, r.id));

      const existingLb = await db
        .select({ id: leaderboards.id })
        .from(leaderboards)
        .where(eq(leaderboards.contestEntryId, r.id))
        .limit(1);

      if (existingLb.length > 0) {
        await db
          .update(leaderboards)
          .set({
            rank: r.rank,
            prevRank: r.prevRank,
            totalPoints: r.points,
            captainPoints: info.capPts,
            viceCaptainPoints: info.vcPts,
            updatedAt: new Date(),
          })
          .where(eq(leaderboards.id, existingLb[0].id));
      } else {
        await db.insert(leaderboards).values({
          contestId: c.id,
          contestEntryId: r.id,
          userId: r.userId,
          teamId: r.teamId,
          rank: r.rank,
          prevRank: r.prevRank,
          totalPoints: r.points,
          captainPoints: info.capPts,
          viceCaptainPoints: info.vcPts,
        });
      }
    }
  }

  return { rules, playerCount: pmpRows.length, teamCount: teams.length };
}

export async function publishMatchResults(matchId: number, resultSummary?: string) {
  await recalculateMatchScores(matchId);

  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) throw new Error('Match not found.');

  const matchContests = await db
    .select()
    .from(contests)
    .where(eq(contests.matchId, matchId));

  const winners: Array<{ contestTitle: string; username: string; reward: number }> = [];

  for (const c of matchContests) {
    if (c.status === 'completed') continue;
    const entries = await db
      .select({ entry: contestEntries, user: users })
      .from(contestEntries)
      .innerJoin(users, eq(contestEntries.userId, users.id))
      .where(eq(contestEntries.contestId, c.id));

    const ranked = computeRankings(
      entries.map((row) => ({
        id: row.entry.id,
        userId: row.entry.userId,
        username: row.user.username,
        points: row.entry.points,
        prevRank: row.entry.rank,
      }))
    );

    const prizeTiers = parsePrizeStructure(c.prizeStructureJson);
    const tiers = prizeTiers.length > 0 ? prizeTiers : computePrizeDistribution(c.prizePool, c.maxSpots);

    let winnerUserId: number | null = null;
    for (let i = 0; i < ranked.length; i += 1) {
      const r = ranked[i];
      if (i === 0) winnerUserId = r.userId;

      let reward = 0;
      if (i === 0 && tiers[0]) reward = tiers[0].points;
      else if (i === 1 && tiers[1]) reward = tiers[1].points;
      else if (i === 2 && tiers[2]) reward = tiers[2].points;
      else if ((i === 3 || i === 4) && tiers[3]) reward = tiers[3].points;

      await db
        .update(contestEntries)
        .set({ rank: r.rank, rewardPoints: reward })
        .where(eq(contestEntries.id, r.id));

      if (reward > 0) {
        const [updatedUser] = await db
          .update(users)
          .set({
            pointsBalance: sql`${users.pointsBalance} + ${reward}`,
            pointsEarned: sql`${users.pointsEarned} + ${reward}`,
          })
          .where(eq(users.id, r.userId))
          .returning();

        await db.insert(virtualRewards).values({
          userId: r.userId,
          type: 'contest_win',
          amount: reward,
          balanceAfter: updatedUser.pointsBalance,
          description: `Rank #${r.rank} virtual reward in ${c.title}`,
        });

        if (i === 0) {
          winners.push({ contestTitle: c.title, username: r.username, reward });
          await db.insert(userBadges).values({
            userId: r.userId,
            badgeCode: `WIN_${c.id}`,
            label: 'League Champion',
            description: `Finished #1 in ${c.title}.`,
          });
        }
      }
    }

    await db
      .update(contests)
      .set({ status: 'completed', winnerUserId })
      .where(eq(contests.id, c.id));
  }

  const finalSummary =
    resultSummary?.trim() || match.resultSummary || `${match.title} results published.`;

  await db
    .update(matches)
    .set({
      resultsPublished: true,
      resultSummary: finalSummary,
    })
    .where(eq(matches.id, matchId));

  return { winners, summary: finalSummary };
}
