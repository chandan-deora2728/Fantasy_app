import {
  boolean,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. users
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  username: text('username').notNull(),
  playerCode: text('player_code').notNull().unique(),
  avatarUrl: text('avatar_url'),
  role: text('role').notNull().default('user'), // 'user' | 'admin'
  pointsBalance: integer('points_balance').notNull().default(1500),
  pointsEarned: integer('points_earned').notNull().default(1500),
  pointsUsed: integer('points_used').notNull().default(0),
  lastDailyClaim: text('last_daily_claim'), // YYYY-MM-DD
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. user_profiles
export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  bio: text('bio'),
  favoriteTeam: text('favorite_team'),
  preferredFormat: text('preferred_format').default('T20'),
  emailNotifications: boolean('email_notifications').notNull().default(true),
  totalMatchesPlayed: integer('total_matches_played').notNull().default(0),
  totalContestsWon: integer('total_contests_won').notNull().default(0),
  totalFantasyPoints: real('total_fantasy_points').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Auth support tables
export const sessions = pgTable('sessions', {
  id: serial('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  email: text('email').notNull(),
  code: text('code').notNull(),
  used: boolean('used').notNull().default(false),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userBadges = pgTable('user_badges', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  badgeCode: text('badge_code').notNull(),
  label: text('label').notNull(),
  description: text('description').notNull(),
  awardedAt: timestamp('awarded_at').defaultNow().notNull(),
});

// 3. tournaments
export const tournaments = pgTable('tournaments', {
  id: serial('id').primaryKey(),
  providerSeriesId: text('provider_series_id').unique(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  format: text('format').notNull().default('T20'),
  season: text('season').notNull().default(''),
  startDate: text('start_date'),
  endDate: text('end_date'),
  matchesCount: integer('matches_count').notNull().default(0),
  featured: boolean('featured').notNull().default(false),
  lastSyncedAt: timestamp('last_synced_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. teams
export const teams = pgTable('teams', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  shortName: text('short_name').notNull(),
  logoUrl: text('logo_url'),
  country: text('country'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. matches
export const matches = pgTable(
  'matches',
  {
    id: serial('id').primaryKey(),
    providerMatchId: text('provider_match_id').notNull().unique(),
    tournamentId: integer('tournament_id').references(() => tournaments.id, {
      onDelete: 'set null',
    }),
    seriesId: text('series_id'),
    title: text('title').notNull(),
    matchType: text('match_type').notNull().default('unknown'), // 't20' | 'odi' | 'test' | etc.
    teamAId: integer('team_a_id').references(() => teams.id, { onDelete: 'set null' }),
    teamBId: integer('team_b_id').references(() => teams.id, { onDelete: 'set null' }),
    teamAName: text('team_a_name').notNull(),
    teamAShort: text('team_a_short').notNull(),
    teamALogoUrl: text('team_a_logo_url'),
    teamBName: text('team_b_name').notNull(),
    teamBShort: text('team_b_short').notNull(),
    teamBLogoUrl: text('team_b_logo_url'),
    venue: text('venue').notNull().default('Venue currently unavailable'),
    status: text('status').notNull().default('upcoming'), // 'live' | 'upcoming' | 'completed'
    rawStatusText: text('raw_status_text').notNull().default(''),
    matchStarted: boolean('match_started').notNull().default(false),
    matchEnded: boolean('match_ended').notNull().default(false),
    fantasyEnabled: boolean('fantasy_enabled').notNull().default(false),
    bbbEnabled: boolean('bbb_enabled').notNull().default(false),
    hasSquad: boolean('has_squad').notNull().default(false),
    dataSource: text('data_source').notNull().default('cricapi'), // 'cricapi'
    startTime: timestamp('start_time').notNull(),
    scoreJson: text('score_json').notNull().default('[]'), // raw verified score array from CricAPI
    scoreSummaryA: text('score_summary_a').notNull().default(''),
    scoreSummaryB: text('score_summary_b').notNull().default(''),
    oversText: text('overs_text').notNull().default(''),
    resultSummary: text('result_summary'),
    scoringUnavailableReason: text('scoring_unavailable_reason'),
    resultsPublished: boolean('results_published').notNull().default(false),
    maxCredits: real('max_credits').notNull().default(100),
    maxPerTeam: integer('max_per_team').notNull().default(7),
    apiUpdateTimestamp: timestamp('api_update_timestamp'),
    lastSyncedAt: timestamp('last_synced_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('matches_status_idx').on(table.status),
    index('matches_start_time_idx').on(table.startTime),
  ]
);

// 6. players
export const players = pgTable(
  'players',
  {
    id: serial('id').primaryKey(),
    providerPlayerId: text('provider_player_id').notNull().unique(),
    name: text('name').notNull(),
    country: text('country'),
    role: text('role'), // nullable: only populated if verified by provider ('WK' | 'BAT' | 'AR' | 'BOWL' | raw)
    rawRole: text('raw_role'),
    battingStyle: text('batting_style'),
    bowlingStyle: text('bowling_style'),
    imageUrl: text('image_url'), // nullable: only populated if verified URL returned by provider
    statsJson: text('stats_json').notNull().default('[]'),
    lastSyncedAt: timestamp('last_synced_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('players_name_idx').on(table.name)]
);

// 7. match_squads
export const matchSquads = pgTable(
  'match_squads',
  {
    id: serial('id').primaryKey(),
    matchId: integer('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    playerId: integer('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    teamId: integer('team_id').references(() => teams.id, { onDelete: 'set null' }),
    teamName: text('team_name').notNull(),
    teamShort: text('team_short').notNull(),
    role: text('role'), // 'WK' | 'BAT' | 'AR' | 'BOWL' | null (never invented)
    credit: real('credit'), // nullable until admin configures or verified source supplies
    creditConfigured: boolean('credit_configured').notNull().default(false),
    isPlayingXi: boolean('is_playing_xi'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('match_squads_match_player_uq').on(table.matchId, table.playerId),
    index('match_squads_match_idx').on(table.matchId),
  ]
);

// 8. fantasy_scoring_rules
export const fantasyScoringRules = pgTable('fantasy_scoring_rules', {
  id: text('id').primaryKey(), // 'default'
  runPoint: real('run_point').notNull().default(1),
  fourBonus: real('four_bonus').notNull().default(1),
  sixBonus: real('six_bonus').notNull().default(2),
  wicketPoint: real('wicket_point').notNull().default(25),
  catchPoint: real('catch_point').notNull().default(8),
  runOutPoint: real('run_out_point').notNull().default(12),
  stumpingPoint: real('stumping_point').notNull().default(12),
  maidenOverPoint: real('maiden_over_point').notNull().default(12),
  srThreshold: real('sr_threshold').notNull().default(150),
  srHighBonus: real('sr_high_bonus').notNull().default(6),
  econThreshold: real('econ_threshold').notNull().default(6.5),
  econLowBonus: real('econ_low_bonus').notNull().default(6),
  captainMultiplier: real('captain_multiplier').notNull().default(2),
  viceCaptainMultiplier: real('vice_captain_multiplier').notNull().default(1.5),
  teamSize: integer('team_size').notNull().default(11),
  maxCredits: real('max_credits').notNull().default(100),
  maxPerTeam: integer('max_per_team').notNull().default(7),
  minWk: integer('min_wk').notNull().default(1),
  maxWk: integer('max_wk').notNull().default(4),
  minBat: integer('min_bat').notNull().default(3),
  maxBat: integer('max_bat').notNull().default(6),
  minAr: integer('min_ar').notNull().default(1),
  maxAr: integer('max_ar').notNull().default(4),
  minBowl: integer('min_bowl').notNull().default(3),
  maxBowl: integer('max_bowl').notNull().default(6),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. fantasy_teams
export const fantasyTeams = pgTable(
  'fantasy_teams',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    matchId: integer('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    captainPlayerId: integer('captain_player_id')
      .references(() => players.id, { onDelete: 'restrict' })
      .notNull(),
    viceCaptainPlayerId: integer('vice_captain_player_id')
      .references(() => players.id, { onDelete: 'restrict' })
      .notNull(),
    totalCredits: real('total_credits').notNull().default(0),
    totalPoints: real('total_points').notNull().default(0),
    locked: boolean('locked').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('fantasy_teams_user_idx').on(table.userId),
    index('fantasy_teams_match_idx').on(table.matchId),
  ]
);

// 10. fantasy_team_players
export const fantasyTeamPlayers = pgTable(
  'fantasy_team_players',
  {
    id: serial('id').primaryKey(),
    fantasyTeamId: integer('fantasy_team_id')
      .references(() => fantasyTeams.id, { onDelete: 'cascade' })
      .notNull(),
    playerId: integer('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    isCaptain: boolean('is_captain').notNull().default(false),
    isViceCaptain: boolean('is_vice_captain').notNull().default(false),
  },
  (table) => [
    uniqueIndex('fantasy_team_players_uq').on(table.fantasyTeamId, table.playerId),
  ]
);

// 11. contests
export const contests = pgTable(
  'contests',
  {
    id: serial('id').primaryKey(),
    matchId: integer('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull(), // 'practice' | 'h2h' | 'small' | 'grand' | 'private'
    entryPoints: integer('entry_points').notNull().default(0),
    prizePool: integer('prize_pool').notNull().default(0),
    prizeStructureJson: text('prize_structure_json').notNull(),
    maxSpots: integer('max_spots').notNull().default(10),
    filledSpots: integer('filled_spots').notNull().default(0),
    inviteCode: text('invite_code').unique(),
    isOfficial: boolean('is_official').notNull().default(true),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('open'), // 'open' | 'live' | 'completed'
    winnerUserId: integer('winner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('contests_match_idx').on(table.matchId)]
);

// 12. contest_entries
export const contestEntries = pgTable(
  'contest_entries',
  {
    id: serial('id').primaryKey(),
    contestId: integer('contest_id')
      .references(() => contests.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    teamId: integer('team_id')
      .references(() => fantasyTeams.id, { onDelete: 'cascade' })
      .notNull(),
    rank: integer('rank').notNull().default(1),
    prevRank: integer('prev_rank').notNull().default(1),
    points: real('points').notNull().default(0),
    rewardPoints: integer('reward_points').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('contest_entries_contest_team_uq').on(table.contestId, table.teamId),
    index('contest_entries_contest_idx').on(table.contestId),
    index('contest_entries_user_idx').on(table.userId),
  ]
);

// 13. scoring_events
export const scoringEvents = pgTable(
  'scoring_events',
  {
    id: serial('id').primaryKey(),
    providerEventKey: text('provider_event_key').notNull().unique(),
    matchId: integer('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    playerId: integer('player_id').references(() => players.id, {
      onDelete: 'set null',
    }),
    eventType: text('event_type').notNull(),
    description: text('description').notNull(),
    pointsDelta: real('points_delta').notNull().default(0),
    breakdownJson: text('breakdown_json').notNull().default('{}'),
    source: text('source').notNull().default('cricapi'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('scoring_events_match_idx').on(table.matchId)]
);

// 14. player_match_points
export const playerMatchPoints = pgTable(
  'player_match_points',
  {
    id: serial('id').primaryKey(),
    matchId: integer('match_id')
      .references(() => matches.id, { onDelete: 'cascade' })
      .notNull(),
    playerId: integer('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    runs: integer('runs').notNull().default(0),
    balls: integer('balls').notNull().default(0),
    fours: integer('fours').notNull().default(0),
    sixes: integer('sixes').notNull().default(0),
    wickets: integer('wickets').notNull().default(0),
    oversBowled: real('overs_bowled').notNull().default(0),
    maidens: integer('maidens').notNull().default(0),
    runsConceded: integer('runs_conceded').notNull().default(0),
    catches: integer('catches').notNull().default(0),
    runOuts: integer('run_outs').notNull().default(0),
    stumpings: integer('stumpings').notNull().default(0),
    strikeRate: real('strike_rate'),
    economyRate: real('economy_rate'),
    totalPoints: real('total_points').notNull().default(0),
    breakdownJson: text('breakdown_json').notNull().default('{}'),
    dataSource: text('data_source').notNull().default('cricapi_scorecard'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('player_match_points_match_player_uq').on(table.matchId, table.playerId),
  ]
);

// 15. leaderboards
export const leaderboards = pgTable(
  'leaderboards',
  {
    id: serial('id').primaryKey(),
    contestId: integer('contest_id')
      .references(() => contests.id, { onDelete: 'cascade' })
      .notNull(),
    contestEntryId: integer('contest_entry_id')
      .references(() => contestEntries.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    teamId: integer('team_id')
      .references(() => fantasyTeams.id, { onDelete: 'cascade' })
      .notNull(),
    rank: integer('rank').notNull().default(1),
    prevRank: integer('prev_rank').notNull().default(1),
    totalPoints: real('total_points').notNull().default(0),
    captainPoints: real('captain_points').notNull().default(0),
    viceCaptainPoints: real('vice_captain_points').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('leaderboards_contest_rank_idx').on(table.contestId, table.rank),
  ]
);

// 16. virtual_rewards
export const virtualRewards = pgTable(
  'virtual_rewards',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // 'signup_bonus' | 'daily_reward' | 'contest_entry' | 'contest_win' | 'admin_adjust'
    amount: integer('amount').notNull(),
    balanceAfter: integer('balance_after').notNull().default(0),
    description: text('description').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('virtual_rewards_user_idx').on(table.userId)]
);

// 17. api_sync_logs
export const apiSyncLogs = pgTable(
  'api_sync_logs',
  {
    id: serial('id').primaryKey(),
    endpoint: text('endpoint').notNull(),
    status: text('status').notNull(), // 'success' | 'error' | 'unavailable' | 'rate_limited'
    httpStatus: integer('http_status'),
    recordsSynced: integer('records_synced').notNull().default(0),
    hitsToday: integer('hits_today'),
    hitsLimit: integer('hits_limit'),
    creditsRemaining: real('credits_remaining'),
    queryTimeMs: integer('query_time_ms'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('api_sync_logs_created_idx').on(table.createdAt)]
);

// 18. admin_logs
export const adminLogs = pgTable(
  'admin_logs',
  {
    id: serial('id').primaryKey(),
    adminUserId: integer('admin_user_id')
      .references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('admin_logs_created_idx').on(table.createdAt)]
);
