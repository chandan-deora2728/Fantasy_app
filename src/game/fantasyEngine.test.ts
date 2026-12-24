import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SCORING_RULES,
  calculatePlayerFantasyPoints,
  calculatePlayerPointsBreakdown,
  calculateTeamTotalPoints,
  computeRankings,
  normalizeProviderRole,
  sanitizeVerifiedImageUrl,
  validateFantasyTeam,
} from './fantasyEngine.ts';

test('calculatePlayerPointsBreakdown computes runs, boundaries, wickets, stumpings, maidens, SR, and econ bonuses', () => {
  const b = calculatePlayerPointsBreakdown(
    {
      runs: 52,
      balls: 30, // SR 173.3 >= 150 (+6)
      fours: 5, // +5
      sixes: 2, // +4
      wickets: 3, // +75 + 6 (3W haul)
      oversBowled: 4,
      maidens: 1, // +12
      runsConceded: 22, // econ 5.5 <= 6.5 (+6)
      catches: 1, // +8
      runOuts: 0,
      stumpings: 1, // +12
    },
    DEFAULT_SCORING_RULES
  );
  // 52 + 5 + 4 + 8(50m) + 6(SR) + 75(W) + 6(3W) + 12(M) + 6(econ) + 8(C) + 12(ST) = 194
  assert.equal(b.total, 194);
  assert.equal(calculatePlayerFantasyPoints({
    runs: 52, balls: 30, fours: 5, sixes: 2, wickets: 3, oversBowled: 4, maidens: 1, runsConceded: 22, catches: 1, runOuts: 0, stumpings: 1
  }, DEFAULT_SCORING_RULES), 194);
});

test('calculateTeamTotalPoints applies 2x captain and 1.5x vice-captain multipliers', () => {
  const total = calculateTeamTotalPoints(
    [
      { id: 1, fantasyPoints: 50 },
      { id: 2, fantasyPoints: 40 },
      { id: 3, fantasyPoints: 20 },
    ],
    1,
    2,
    DEFAULT_SCORING_RULES
  );
  assert.equal(total, 180);
});

test('validateFantasyTeam rejects missing credits honestly and enforces role/team/credit caps', () => {
  const squad = [
    { id: 1, teamShort: 'IND', role: 'WK' as const, credit: 9.0 },
    { id: 2, teamShort: 'IND', role: 'BAT' as const, credit: 10.0 },
    { id: 3, teamShort: 'IND', role: 'BAT' as const, credit: 9.5 },
    { id: 4, teamShort: 'AUS', role: 'BAT' as const, credit: 9.0 },
    { id: 5, teamShort: 'IND', role: 'AR' as const, credit: 9.5 },
    { id: 6, teamShort: 'AUS', role: 'AR' as const, credit: 8.5 },
    { id: 7, teamShort: 'IND', role: 'BOWL' as const, credit: 9.0 },
    { id: 8, teamShort: 'AUS', role: 'BOWL' as const, credit: 8.5 },
    { id: 9, teamShort: 'AUS', role: 'BOWL' as const, credit: 8.5 },
    { id: 10, teamShort: 'AUS', role: 'BAT' as const, credit: 8.5 },
    { id: 11, teamShort: 'IND', role: 'BOWL' as const, credit: 8.5 },
  ];
  const ok = validateFantasyTeam(squad, squad.map((p) => p.id), 2, 7, 100, 7);
  assert.equal(ok.valid, true);
  assert.equal(ok.creditsUsed, 98.5);

  const missingCred = squad.map((p, idx) => (idx === 0 ? { ...p, credit: null } : p));
  const bad = validateFantasyTeam(missingCred, missingCred.map((p) => p.id), 2, 7, 100, 7);
  assert.equal(bad.valid, false);
});

test('computeRankings orders descending and computes rankDelta', () => {
  const ranked = computeRankings([
    { id: 10, points: 100, prevRank: 3 },
    { id: 11, points: 250, prevRank: 2 },
    { id: 12, points: 250, prevRank: 1 },
  ]);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[1].rank, 1);
  assert.equal(ranked[2].rank, 3);
  assert.equal(ranked[0].rankDelta, 1); // id 11 moved from prevRank 2 -> rank 1 = +1
});

test('normalizeProviderRole and sanitizeVerifiedImageUrl never invent data', () => {
  assert.equal(normalizeProviderRole('WK-Batsman'), 'WK');
  assert.equal(normalizeProviderRole('Batting Allrounder'), 'AR');
  assert.equal(normalizeProviderRole('Left-arm fast bowler'), 'BOWL');
  assert.equal(normalizeProviderRole('Top order Batter'), 'BAT');
  assert.equal(normalizeProviderRole(null), null);
  assert.equal(normalizeProviderRole('Unknown'), null);

  assert.equal(sanitizeVerifiedImageUrl('https://h.cricapi.com/img/icon512.png'), null);
  assert.equal(sanitizeVerifiedImageUrl('https://g.cricapi.com/iapi/123-456.jpg'), 'https://g.cricapi.com/iapi/123-456.jpg');
  assert.equal(sanitizeVerifiedImageUrl('javascript:alert(1)'), null);
});
