import type { PlayerRole, ScoreBreakdown, ScoringRulesConfig } from './game/fantasyEngine';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  username: string;
  playerCode: string;
  avatarUrl: string | null;
  role: 'user' | 'admin' | string;
  pointsBalance: number;
  pointsEarned: number;
  pointsUsed: number;
  lastDailyClaim: string | null;
  createdAt: string;
}

export interface ExtendedUserProfile {
  bio: string | null;
  favoriteTeam: string | null;
  preferredFormat: string | null;
  emailNotifications: boolean;
  totalMatchesPlayed: number;
  totalContestsWon: number;
  totalFantasyPoints: number;
}

export interface Tournament {
  id: number;
  providerSeriesId: string | null;
  name: string;
  shortName: string;
  format: string;
  season: string;
  startDate: string | null;
  endDate: string | null;
  matchesCount: number;
  featured: boolean;
  lastSyncedAt: string | null;
}

export interface MatchScoreEntry {
  r?: number;
  w?: number;
  o?: number;
  inning?: string;
}

export interface MatchItem {
  id: number;
  providerMatchId: string;
  tournamentId: number | null;
  seriesId: string | null;
  tournament?: Tournament | null;
  title: string;
  matchType: string;
  teamAName: string;
  teamAShort: string;
  teamALogoUrl: string | null;
  teamBName: string;
  teamBShort: string;
  teamBLogoUrl: string | null;
  venue: string;
  status: 'live' | 'upcoming' | 'completed' | string;
  rawStatusText: string;
  matchStarted: boolean;
  matchEnded: boolean;
  fantasyEnabled: boolean;
  bbbEnabled: boolean;
  hasSquad: boolean;
  dataSource: string;
  startTime: string;
  scores?: MatchScoreEntry[];
  scoreSummaryA: string;
  scoreSummaryB: string;
  oversText: string;
  resultSummary: string | null;
  scoringUnavailableReason: string | null;
  resultsPublished: boolean;
  maxCredits: number;
  maxPerTeam: number;
  apiUpdateTimestamp: string | null;
  lastSyncedAt: string;
  contestCount?: number;
  topPrizePool?: number;
}

export interface PlayerItem {
  id: number;
  providerPlayerId: string;
  matchId?: number;
  name: string;
  country: string | null;
  teamShort: string;
  teamName: string;
  role: PlayerRole | string | null;
  rawRole: string | null;
  credit: number | null;
  creditConfigured: boolean;
  imageUrl: string | null;
  selectedPct: number | null;
  isPlayingXi: boolean | null;
  runs: number | null;
  balls: number | null;
  fours: number | null;
  sixes: number | null;
  wickets: number | null;
  oversBowled: number | null;
  maidens: number | null;
  runsConceded: number | null;
  catches: number | null;
  runOuts: number | null;
  stumpings: number | null;
  fantasyPoints: number;
  breakdown: ScoreBreakdown | null;
}

export interface ContestItem {
  id: number;
  matchId: number;
  title: string;
  category: 'practice' | 'h2h' | 'small' | 'grand' | 'private' | string;
  entryPoints: number;
  prizePool: number;
  prizeStructureJson: string;
  maxSpots: number;
  filledSpots: number;
  inviteCode: string | null;
  isOfficial: boolean;
  status: 'open' | 'live' | 'completed' | string;
  winnerUserId: number | null;
}

export interface FantasyTeamItem {
  id: number;
  userId: number;
  matchId: number;
  name: string;
  playerIds: number[];
  captainId: number;
  viceCaptainId: number;
  totalCredits: number;
  totalPoints: number;
  locked: boolean;
  createdAt: string;
}

export interface ScoringEventItem {
  id: number;
  providerEventKey: string;
  matchId: number;
  playerId: number | null;
  eventType: string;
  description: string;
  pointsDelta: number;
  breakdownJson: string;
  source: string;
  createdAt: string;
}

export interface LeaderboardRow {
  entryId: number;
  rank: number;
  prevRank: number;
  rankDelta: number;
  points: number;
  captainPoints: number;
  viceCaptainPoints: number;
  rewardPoints: number;
  user: {
    id: number;
    username: string;
    playerCode: string;
    avatarUrl: string | null;
  };
  teamId: number;
  teamName: string;
  captainId: number;
  viceCaptainId: number;
  playerIds: number[];
  isCurrentUser: boolean;
}

export interface VirtualRewardItem {
  id: number;
  type: string;
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

export interface UserBadge {
  id: number;
  badgeCode: string;
  label: string;
  description: string;
  awardedAt: string;
}

export interface MyContestSummary {
  entryId: number;
  rank: number;
  prevRank: number;
  points: number;
  rewardPoints: number;
  teamName: string;
  teamId: number;
  contestId: number;
  contestTitle: string;
  category: string;
  contestStatus: string;
  matchId: number;
  matchTitle: string;
  matchStatus: string;
}

export interface MeDashboardPayload {
  user: UserProfile;
  profile: ExtendedUserProfile | null;
  transactions: VirtualRewardItem[];
  badges: UserBadge[];
  stats: {
    teamsCreated: number;
    contestsJoined: number;
    contestsWon: number;
    totalPoints: number;
  };
  myTeams: FantasyTeamItem[];
  myContests: MyContestSummary[];
}

export interface MatchDetailPayload {
  match: MatchItem;
  players: PlayerItem[];
  contests: ContestItem[];
  events: ScoringEventItem[];
  scoringRules: ScoringRulesConfig;
  myTeams: FantasyTeamItem[];
  myJoinedContestIds: number[];
  canCreateTeam: boolean;
  teamBuilderBlockReason: string | null;
}

export interface GlobalRankRow {
  id: number;
  rank: number;
  username: string;
  playerCode: string;
  avatarUrl: string | null;
  pointsEarned: number;
  pointsBalance: number;
}

export interface ApiSyncLogRow {
  id: number;
  endpoint: string;
  status: string;
  httpStatus: number | null;
  recordsSynced: number;
  hitsToday: number | null;
  hitsLimit: number | null;
  creditsRemaining: number | null;
  queryTimeMs: number | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface AdminLogRow {
  id: number;
  adminUserId: number | null;
  action: string;
  targetType: string;
  targetId: string | null;
  detailsJson: string;
  createdAt: string;
}
