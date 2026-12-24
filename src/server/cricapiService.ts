import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  apiSyncLogs,
  matches,
  matchSquads,
  playerMatchPoints,
  players,
  scoringEvents,
  teams,
  tournaments,
} from '../db/schema.ts';
import {
  calculatePlayerPointsBreakdown,
  deriveTeamShort,
  normalizeProviderRole,
  sanitizeVerifiedImageUrl,
  type ScoringRulesConfig,
} from '../game/fantasyEngine.ts';

const CRICAPI_BASE_URL = 'https://api.cricapi.com/v1/';
const DEFAULT_TIMEOUT_MS = 10000;
const MAX_RETRIES = 2;

export interface CricApiInfo {
  hitsToday?: number;
  hitsLimit?: number;
  credits?: number;
  server?: number;
  offsetRows?: number;
  totalRows?: number;
  queryTime?: number;
}

export interface CricApiResponse<T = unknown> {
  status: string;
  reason?: string;
  data?: T;
  info?: CricApiInfo;
}

export interface CricApiTeamInfo {
  name?: string;
  shortname?: string;
  img?: string;
}

export interface CricApiScoreEntry {
  r?: number;
  w?: number;
  o?: number;
  inning?: string;
}

export interface CricApiMatch {
  id: string;
  name?: string;
  matchType?: string;
  status?: string;
  venue?: string;
  date?: string;
  dateTimeGMT?: string;
  teams?: string[];
  teamInfo?: CricApiTeamInfo[];
  score?: CricApiScoreEntry[];
  series_id?: string;
  fantasyEnabled?: boolean;
  bbbEnabled?: boolean;
  hasSquad?: boolean;
  matchStarted?: boolean;
  matchEnded?: boolean;
}

export interface CricApiPlayer {
  id: string;
  name: string;
  country?: string;
  dateOfBirth?: string;
  role?: string;
  battingStyle?: string;
  bowlingStyle?: string;
  placeOfBirth?: string;
  playerImg?: string;
  stats?: Array<Record<string, unknown>>;
}

interface CacheEntry {
  expiresAt: number;
  value: CricApiResponse<unknown>;
}

const responseCache = new Map<string, CacheEntry>();

let lastKnownQuota: {
  hitsToday: number | null;
  hitsLimit: number | null;
  creditsRemaining: number | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
} = {
  hitsToday: null,
  hitsLimit: null,
  creditsRemaining: null,
  lastSuccessAt: null,
  lastError: null,
  lastErrorAt: null,
};

export function isCricApiConfigured(): boolean {
  const key = (process.env['CRICAPI_API_KEY'] ?? '').trim();
  return key.length > 0;
}

export function getCricApiHealthSnapshot() {
  return {
    configured: isCricApiConfigured(),
    baseUrl: CRICAPI_BASE_URL,
    ...lastKnownQuota,
    cacheEntries: responseCache.size,
  };
}

function getApiKeyOrThrow(): string {
  const key = (process.env['CRICAPI_API_KEY'] ?? '').trim();
  if (!key) {
    throw new Error(
      'Unable to connect to Cricket Data API. CRICAPI_API_KEY is not configured in server environment variables.'
    );
  }
  return key;
}

function sanitizeErrorForLog(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  // Strip any accidental apikey query parameter from error strings
  return msg.replace(/apikey=[^&\s]+/gi, 'apikey=***');
}

async function logApiCall(entry: {
  endpoint: string;
  status: 'success' | 'error' | 'unavailable' | 'rate_limited';
  httpStatus?: number | null;
  recordsSynced?: number;
  info?: CricApiInfo;
  errorMessage?: string | null;
}) {
  try {
    await db.insert(apiSyncLogs).values({
      endpoint: entry.endpoint,
      status: entry.status,
      httpStatus: entry.httpStatus ?? null,
      recordsSynced: entry.recordsSynced ?? 0,
      hitsToday: typeof entry.info?.hitsToday === 'number' ? entry.info.hitsToday : null,
      hitsLimit: typeof entry.info?.hitsLimit === 'number' ? entry.info.hitsLimit : null,
      creditsRemaining: typeof entry.info?.credits === 'number' ? entry.info.credits : null,
      queryTimeMs: typeof entry.info?.queryTime === 'number' ? Math.round(entry.info.queryTime) : null,
      errorMessage: entry.errorMessage ?? null,
    });
  } catch (logErr) {
    console.error('Failed to persist api_sync_logs row:', sanitizeErrorForLog(logErr));
  }
}

export async function cricApiRequest<T>(
  endpoint: string,
  params: Record<string, string | number | undefined> = {},
  options: { cacheTtlMs?: number; skipCache?: boolean } = {}
): Promise<CricApiResponse<T>> {
  const apiKey = getApiKeyOrThrow();
  const cleanEndpoint = endpoint.replace(/^\/+/, '');
  const qs = new URLSearchParams();
  qs.set('apikey', apiKey);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).length > 0) {
      qs.set(k, String(v));
    }
  });

  // Cache key intentionally excludes apikey
  const cacheParams = { ...params };
  const cacheKey = `${cleanEndpoint}:${JSON.stringify(cacheParams)}`;
  const ttl = options.cacheTtlMs ?? 45_000;

  if (!options.skipCache) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as CricApiResponse<T>;
    }
  }

  const url = `${CRICAPI_BASE_URL}${cleanEndpoint}?${qs.toString()}`;
  let lastErr: Error | null = null;
  let lastHttpStatus: number | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);
      lastHttpStatus = res.status;

      if (res.status === 429) {
        lastKnownQuota.lastError = 'Rate limit exceeded on Cricket Data API.';
        lastKnownQuota.lastErrorAt = new Date().toISOString();
        await logApiCall({
          endpoint: cleanEndpoint,
          status: 'rate_limited',
          httpStatus: res.status,
          errorMessage: 'HTTP 429 rate limited by provider.',
        });
        throw new Error('Cricket Data API rate limit reached. Please try again later.');
      }

      if (!res.ok) {
        if (res.status >= 500 && attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
          continue;
        }
        throw new Error(`Cricket Data API returned HTTP ${res.status}.`);
      }

      const json = (await res.json()) as CricApiResponse<T>;
      if (json?.info) {
        lastKnownQuota = {
          ...lastKnownQuota,
          hitsToday:
            typeof json.info.hitsToday === 'number' ? json.info.hitsToday : lastKnownQuota.hitsToday,
          hitsLimit:
            typeof json.info.hitsLimit === 'number' ? json.info.hitsLimit : lastKnownQuota.hitsLimit,
          creditsRemaining:
            typeof json.info.credits === 'number' ? json.info.credits : lastKnownQuota.creditsRemaining,
        };
      }

      if (json.status !== 'success') {
        const reason = json.reason || 'Provider returned failure status.';
        const lower = reason.toLowerCase();
        const statusType =
          lower.includes('limit') || lower.includes('quota') ? 'rate_limited' : 'error';
        lastKnownQuota.lastError = reason;
        lastKnownQuota.lastErrorAt = new Date().toISOString();
        await logApiCall({
          endpoint: cleanEndpoint,
          status: statusType,
          httpStatus: res.status,
          info: json.info,
          errorMessage: reason,
        });
        throw new Error(reason);
      }

      lastKnownQuota.lastSuccessAt = new Date().toISOString();
      const count = Array.isArray(json.data) ? json.data.length : json.data ? 1 : 0;
      await logApiCall({
        endpoint: cleanEndpoint,
        status: 'success',
        httpStatus: res.status,
        recordsSynced: count,
        info: json.info,
      });

      if (ttl > 0) {
        responseCache.set(cacheKey, {
          expiresAt: Date.now() + ttl,
          value: json as CricApiResponse<unknown>,
        });
      }
      return json;
    } catch (err) {
      clearTimeout(timer);
      const safeMsg = sanitizeErrorForLog(err);
      lastErr = new Error(safeMsg);
      if (attempt < MAX_RETRIES && !safeMsg.toLowerCase().includes('limit') && !safeMsg.toLowerCase().includes('blocked')) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
        continue;
      }
    }
  }

  const finalMessage = lastErr?.message || 'Unable to connect to Cricket Data API. Please try again.';
  lastKnownQuota.lastError = finalMessage;
  lastKnownQuota.lastErrorAt = new Date().toISOString();
  await logApiCall({
    endpoint: cleanEndpoint,
    status: 'error',
    httpStatus: lastHttpStatus,
    errorMessage: finalMessage,
  });
  throw new Error(finalMessage);
}

// --- Direct Endpoint Wrappers matching CricAPI v1 Docs ---

export function fetchCurrentMatches(offset = 0) {
  return cricApiRequest<CricApiMatch[]>('currentMatches', { offset }, { cacheTtlMs: 30_000 });
}

export function fetchAllMatches(offset = 0) {
  return cricApiRequest<CricApiMatch[]>('matches', { offset }, { cacheTtlMs: 60_000 });
}

export function fetchMatchInfo(matchId: string) {
  return cricApiRequest<CricApiMatch>('match_info', { id: matchId }, { cacheTtlMs: 20_000 });
}

export function fetchSeriesInfo(seriesId: string) {
  return cricApiRequest<{
    info?: {
      id?: string;
      name?: string;
      startdate?: string;
      enddate?: string;
      odi?: number;
      t20?: number;
      test?: number;
      matches?: number;
    };
    matchList?: CricApiMatch[];
  }>('series_info', { id: seriesId }, { cacheTtlMs: 5 * 60_000 });
}

export function fetchPlayersList(offset = 0, search?: string) {
  return cricApiRequest<CricApiPlayer[]>('players', { offset, search }, { cacheTtlMs: 5 * 60_000 });
}

export function fetchPlayerInfo(playerId: string) {
  return cricApiRequest<CricApiPlayer>('players_info', { id: playerId }, { cacheTtlMs: 10 * 60_000 });
}

export function fetchMatchSquad(matchId: string) {
  return cricApiRequest<
    Array<{
      teamName?: string;
      shortname?: string;
      img?: string;
      players?: Array<{
        id: string;
        name: string;
        role?: string;
        battingStyle?: string;
        bowlingStyle?: string;
        country?: string;
        playerImg?: string;
      }>;
    }>
  >('match_squad', { id: matchId }, { cacheTtlMs: 60_000 });
}

export function fetchMatchScorecard(matchId: string) {
  return cricApiRequest<{
    id?: string;
    name?: string;
    status?: string;
    score?: CricApiScoreEntry[];
    scorecard?: Array<{
      inning?: string;
      batting?: Array<{
        batsman?: { id?: string; name?: string };
        'dismissal-text'?: string;
        catcher?: { id?: string; name?: string };
        bowler?: { id?: string; name?: string };
        r?: number;
        b?: number;
        '4s'?: number;
        '6s'?: number;
        sr?: number;
      }>;
      bowling?: Array<{
        bowler?: { id?: string; name?: string };
        o?: number;
        m?: number;
        r?: number;
        w?: number;
        eco?: number;
      }>;
      catching?: Array<{
        catcher?: { id?: string; name?: string };
        catch?: number;
        stumped?: number;
        runout?: number;
      }>;
    }>;
  }>('match_scorecard', { id: matchId }, { cacheTtlMs: 25_000 });
}

export function fetchMatchBbb(matchId: string) {
  return cricApiRequest<Record<string, unknown>>('match_bbb', { id: matchId }, { cacheTtlMs: 15_000 });
}

// --- Database Normalization & Synchronization ---

async function upsertTeam(name: string, shortName?: string, logoUrl?: string | null) {
  const cleanName = name.trim();
  const safeShort = (shortName || deriveTeamShort(cleanName)).slice(0, 8).toUpperCase();
  const safeLogo = sanitizeVerifiedImageUrl(logoUrl);

  const existing = await db.select().from(teams).where(eq(teams.name, cleanName)).limit(1);
  if (existing.length > 0) {
    if (safeLogo && !existing[0].logoUrl) {
      const [updated] = await db
        .update(teams)
        .set({ logoUrl: safeLogo, shortName: safeShort })
        .where(eq(teams.id, existing[0].id))
        .returning();
      return updated;
    }
    return existing[0];
  }

  const [created] = await db
    .insert(teams)
    .values({
      name: cleanName,
      shortName: safeShort,
      logoUrl: safeLogo,
    })
    .returning();
  return created;
}

function classifyMatchStatus(m: CricApiMatch): 'live' | 'upcoming' | 'completed' {
  if (m.matchEnded) return 'completed';
  if (m.matchStarted) return 'live';
  const status = (m.status || '').toLowerCase();
  if (status.includes('won') || status.includes('draw') || status.includes('tie') || status.includes('abandon') || status.includes('no result')) {
    return 'completed';
  }
  return 'upcoming';
}

function formatScoreEntry(entry: CricApiScoreEntry | undefined): string {
  if (!entry) return '';
  const r = typeof entry.r === 'number' ? entry.r : 0;
  const w = typeof entry.w === 'number' ? entry.w : 0;
  const o = typeof entry.o === 'number' ? ` (${entry.o} ov)` : '';
  return `${r}/${w}${o}`;
}

async function upsertTournamentFromSeriesId(seriesId: string | undefined) {
  if (!seriesId) return null;
  const existing = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.providerSeriesId, seriesId))
    .limit(1);
  if (existing.length > 0) return existing[0];

  const [created] = await db
    .insert(tournaments)
    .values({
      providerSeriesId: seriesId,
      name: 'Cricket Series',
      shortName: seriesId.slice(0, 6).toUpperCase(),
      format: 'MIXED',
      season: '',
    })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [retry] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.providerSeriesId, seriesId))
    .limit(1);
  return retry ?? null;
}

export async function upsertMatchFromCricApi(m: CricApiMatch) {
  if (!m || !m.id) return null;
  const teamAInfo = m.teamInfo?.[0];
  const teamBInfo = m.teamInfo?.[1];
  const teamAName = teamAInfo?.name || m.teams?.[0] || 'Team A';
  const teamBName = teamBInfo?.name || m.teams?.[1] || 'Team B';
  const teamA = await upsertTeam(teamAName, teamAInfo?.shortname, teamAInfo?.img);
  const teamB = await upsertTeam(teamBName, teamBInfo?.shortname, teamBInfo?.img);
  const tournament = await upsertTournamentFromSeriesId(m.series_id);

  const status = classifyMatchStatus(m);
  const startStr = m.dateTimeGMT || m.date;
  const parsedDate = startStr ? new Date(startStr.endsWith('Z') ? startStr : `${startStr}Z`) : new Date();
  const safeStart = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const scores = Array.isArray(m.score) ? m.score : [];
  const scoreSummaryA = formatScoreEntry(scores[0]);
  const scoreSummaryB = formatScoreEntry(scores[1]);
  const lastInning = scores.length > 0 ? scores[scores.length - 1] : undefined;
  const oversText = typeof lastInning?.o === 'number' ? `${lastInning.o} ov` : '';
  const now = new Date();

  let scoringReason: string | null = null;
  if (!m.fantasyEnabled) {
    scoringReason = 'Provider does not enable fantasy scorecard/points data for this match (fantasyEnabled = false).';
  }

  const values = {
    providerMatchId: m.id,
    tournamentId: tournament?.id ?? null,
    seriesId: m.series_id ?? null,
    title: m.name || `${teamAName} vs ${teamBName}`,
    matchType: (m.matchType || 'unknown').toLowerCase(),
    teamAId: teamA.id,
    teamBId: teamB.id,
    teamAName: teamA.name,
    teamAShort: teamA.shortName,
    teamALogoUrl: teamA.logoUrl,
    teamBName: teamB.name,
    teamBShort: teamB.shortName,
    teamBLogoUrl: teamB.logoUrl,
    venue: m.venue || 'Venue currently unavailable',
    status,
    rawStatusText: m.status || '',
    matchStarted: Boolean(m.matchStarted),
    matchEnded: Boolean(m.matchEnded),
    fantasyEnabled: Boolean(m.fantasyEnabled),
    bbbEnabled: Boolean(m.bbbEnabled),
    hasSquad: Boolean(m.hasSquad),
    dataSource: 'cricapi',
    startTime: safeStart,
    scoreJson: JSON.stringify(scores),
    scoreSummaryA,
    scoreSummaryB,
    oversText,
    resultSummary: status === 'completed' ? m.status || null : null,
    scoringUnavailableReason: scoringReason,
    apiUpdateTimestamp: now,
    lastSyncedAt: now,
  };

  const existing = await db
    .select()
    .from(matches)
    .where(eq(matches.providerMatchId, m.id))
    .limit(1);

  if (existing.length > 0) {
    const [updated] = await db
      .update(matches)
      .set(values)
      .where(eq(matches.id, existing[0].id))
      .returning();
    return updated;
  }

  const [created] = await db.insert(matches).values(values).returning();
  return created;
}

export async function syncMatchesFromCricApi(): Promise<{
  syncedCount: number;
  currentCount: number;
  allCount: number;
  errors: string[];
}> {
  const errors: string[] = [];
  let currentCount = 0;
  let allCount = 0;
  const seen = new Set<string>();

  try {
    const res = await fetchCurrentMatches(0);
    const list = Array.isArray(res.data) ? res.data : [];
    for (const m of list) {
      if (m?.id && !seen.has(m.id)) {
        seen.add(m.id);
        await upsertMatchFromCricApi(m);
        currentCount += 1;
      }
    }
  } catch (err) {
    errors.push(`currentMatches: ${sanitizeErrorForLog(err)}`);
  }

  try {
    const res = await fetchAllMatches(0);
    const list = Array.isArray(res.data) ? res.data : [];
    for (const m of list) {
      if (m?.id && !seen.has(m.id)) {
        seen.add(m.id);
        await upsertMatchFromCricApi(m);
        allCount += 1;
      }
    }
  } catch (err) {
    errors.push(`matches: ${sanitizeErrorForLog(err)}`);
  }

  if (currentCount + allCount === 0 && errors.length > 0) {
    throw new Error(errors.join(' | '));
  }

  return { syncedCount: seen.size, currentCount, allCount, errors };
}

export async function syncSeriesDetailsToDb(seriesId: string) {
  const res = await fetchSeriesInfo(seriesId);
  const info = res.data?.info;
  if (info?.id) {
    const existing = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.providerSeriesId, info.id))
      .limit(1);
    const formatParts: string[] = [];
    if (info.t20) formatParts.push('T20');
    if (info.odi) formatParts.push('ODI');
    if (info.test) formatParts.push('TEST');
    const format = formatParts.join('/') || 'MIXED';
    const shortName = info.name
      ? deriveTeamShort(info.name).slice(0, 8)
      : info.id.slice(0, 6).toUpperCase();

    if (existing.length > 0) {
      await db
        .update(tournaments)
        .set({
          name: info.name || existing[0].name,
          shortName,
          format,
          startDate: info.startdate ?? null,
          endDate: info.enddate ?? null,
          matchesCount: info.matches ?? 0,
          lastSyncedAt: new Date(),
        })
        .where(eq(tournaments.id, existing[0].id));
    } else {
      await db.insert(tournaments).values({
        providerSeriesId: info.id,
        name: info.name || 'Cricket Series',
        shortName,
        format,
        startDate: info.startdate ?? null,
        endDate: info.enddate ?? null,
        matchesCount: info.matches ?? 0,
        lastSyncedAt: new Date(),
      });
    }
  }

  const list = Array.isArray(res.data?.matchList) ? res.data!.matchList : [];
  for (const m of list) {
    await upsertMatchFromCricApi(m);
  }
  return { seriesName: info?.name ?? null, matchesSynced: list.length };
}

export async function syncMatchSquadToDb(matchId: number) {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) throw new Error('Match not found.');
  if (!match.hasSquad && !match.fantasyEnabled) {
    return { synced: 0, message: 'Provider indicates squad data is not available for this match yet.' };
  }

  const res = await fetchMatchSquad(match.providerMatchId);
  const squadGroups = Array.isArray(res.data) ? res.data : [];
  let synced = 0;

  for (const grp of squadGroups) {
    const teamName = grp.teamName || 'Unknown Team';
    const team = await upsertTeam(teamName, grp.shortname, grp.img);
    const list = Array.isArray(grp.players) ? grp.players : [];

    for (const p of list) {
      if (!p?.id || !p?.name) continue;
      const normalizedRole = normalizeProviderRole(p.role);
      const safeImg = sanitizeVerifiedImageUrl(p.playerImg);

      let [playerRow] = await db
        .select()
        .from(players)
        .where(eq(players.providerPlayerId, p.id))
        .limit(1);

      if (!playerRow) {
        [playerRow] = await db
          .insert(players)
          .values({
            providerPlayerId: p.id,
            name: p.name.trim(),
            country: p.country ?? null,
            role: normalizedRole,
            rawRole: p.role ?? null,
            battingStyle: p.battingStyle ?? null,
            bowlingStyle: p.bowlingStyle ?? null,
            imageUrl: safeImg,
            lastSyncedAt: new Date(),
          })
          .returning();
      } else {
        await db
          .update(players)
          .set({
            name: p.name.trim(),
            country: p.country ?? playerRow.country,
            role: normalizedRole ?? playerRow.role,
            rawRole: p.role ?? playerRow.rawRole,
            battingStyle: p.battingStyle ?? playerRow.battingStyle,
            bowlingStyle: p.bowlingStyle ?? playerRow.bowlingStyle,
            imageUrl: safeImg ?? playerRow.imageUrl,
            lastSyncedAt: new Date(),
          })
          .where(eq(players.id, playerRow.id));
      }

      const existingLink = await db
        .select()
        .from(matchSquads)
        .where(eq(matchSquads.matchId, match.id))
        .then((rows) => rows.find((r) => r.playerId === playerRow.id));

      if (!existingLink) {
        await db.insert(matchSquads).values({
          matchId: match.id,
          playerId: playerRow.id,
          teamId: team.id,
          teamName: team.name,
          teamShort: team.shortName,
          role: normalizedRole,
          credit: null, // NEVER invent credits
          creditConfigured: false,
          isPlayingXi: null,
        });
      }
      synced += 1;
    }
  }

  return { synced, message: synced > 0 ? `Synced ${synced} players from CricAPI squad.` : 'No squad players returned by provider yet.' };
}

export async function syncPlayersDirectoryToDb(offset = 0, search?: string) {
  const res = await fetchPlayersList(offset, search);
  const list = Array.isArray(res.data) ? res.data : [];
  let synced = 0;

  for (const p of list) {
    if (!p?.id || !p?.name) continue;
    const existing = await db
      .select()
      .from(players)
      .where(eq(players.providerPlayerId, p.id))
      .limit(1);
    if (existing.length > 0) {
      await db
        .update(players)
        .set({ name: p.name.trim(), country: p.country ?? existing[0].country, lastSyncedAt: new Date() })
        .where(eq(players.id, existing[0].id));
    } else {
      await db.insert(players).values({
        providerPlayerId: p.id,
        name: p.name.trim(),
        country: p.country ?? null,
        lastSyncedAt: new Date(),
      });
    }
    synced += 1;
  }

  return { synced, totalRows: res.info?.totalRows ?? null };
}

export async function syncPlayerDetailToDb(providerPlayerId: string) {
  const res = await fetchPlayerInfo(providerPlayerId);
  const p = res.data;
  if (!p?.id) throw new Error('Player details not returned by Cricket Data API.');
  const normalizedRole = normalizeProviderRole(p.role);
  const safeImg = sanitizeVerifiedImageUrl(p.playerImg);

  const existing = await db
    .select()
    .from(players)
    .where(eq(players.providerPlayerId, p.id))
    .limit(1);

  const payload = {
    name: p.name || existing[0]?.name || 'Unknown Player',
    country: p.country ?? null,
    role: normalizedRole,
    rawRole: p.role ?? null,
    battingStyle: p.battingStyle ?? null,
    bowlingStyle: p.bowlingStyle ?? null,
    imageUrl: safeImg,
    statsJson: JSON.stringify(Array.isArray(p.stats) ? p.stats : []),
    lastSyncedAt: new Date(),
  };

  if (existing.length > 0) {
    const [updated] = await db
      .update(players)
      .set(payload)
      .where(eq(players.id, existing[0].id))
      .returning();
    return updated;
  }
  const [created] = await db
    .insert(players)
    .values({ providerPlayerId: p.id, ...payload })
    .returning();
  return created;
}

export async function syncMatchScorecardPointsToDb(
  matchId: number,
  rules: ScoringRulesConfig
): Promise<{ playersUpdated: number; eventsCreated: number; unavailableReason?: string }> {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) throw new Error('Match not found.');
  if (!match.fantasyEnabled) {
    return {
      playersUpdated: 0,
      eventsCreated: 0,
      unavailableReason: 'Fantasy scoring is unavailable because provider returned fantasyEnabled = false for this match.',
    };
  }

  const res = await fetchMatchScorecard(match.providerMatchId);
  const scorecard = res.data?.scorecard;
  if (!Array.isArray(scorecard) || scorecard.length === 0) {
    return {
      playersUpdated: 0,
      eventsCreated: 0,
      unavailableReason: 'No player-wise scorecard data returned yet by Cricket Data API for this match.',
    };
  }

  // Update match scores if present
  if (Array.isArray(res.data?.score) && res.data!.score.length > 0) {
    const scores = res.data!.score;
    await db
      .update(matches)
      .set({
        scoreJson: JSON.stringify(scores),
        scoreSummaryA: formatScoreEntry(scores[0]),
        scoreSummaryB: formatScoreEntry(scores[1]),
        oversText: typeof scores[scores.length - 1]?.o === 'number' ? `${scores[scores.length - 1].o} ov` : match.oversText,
        rawStatusText: res.data?.status || match.rawStatusText,
        apiUpdateTimestamp: new Date(),
        lastSyncedAt: new Date(),
        scoringUnavailableReason: null,
      })
      .where(eq(matches.id, match.id));
  }

  // Aggregate real stats across innings keyed by provider player id
  type AggStat = {
    providerPlayerId: string;
    name: string;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    wickets: number;
    oversBowled: number;
    maidens: number;
    runsConceded: number;
    catches: number;
    runOuts: number;
    stumpings: number;
  };
  const agg = new Map<string, AggStat>();
  const ensure = (pid: string, name: string): AggStat => {
    let cur = agg.get(pid);
    if (!cur) {
      cur = {
        providerPlayerId: pid,
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        wickets: 0,
        oversBowled: 0,
        maidens: 0,
        runsConceded: 0,
        catches: 0,
        runOuts: 0,
        stumpings: 0,
      };
      agg.set(pid, cur);
    }
    return cur;
  };

  for (const inn of scorecard) {
    for (const b of inn.batting ?? []) {
      const pid = b.batsman?.id;
      const name = b.batsman?.name;
      if (!pid || !name) continue;
      const st = ensure(pid, name);
      st.runs += Number(b.r ?? 0);
      st.balls += Number(b.b ?? 0);
      st.fours += Number(b['4s'] ?? 0);
      st.sixes += Number(b['6s'] ?? 0);
    }
    for (const bw of inn.bowling ?? []) {
      const pid = bw.bowler?.id;
      const name = bw.bowler?.name;
      if (!pid || !name) continue;
      const st = ensure(pid, name);
      st.oversBowled += Number(bw.o ?? 0);
      st.maidens += Number(bw.m ?? 0);
      st.runsConceded += Number(bw.r ?? 0);
      st.wickets += Number(bw.w ?? 0);
    }
    for (const c of inn.catching ?? []) {
      const pid = c.catcher?.id;
      const name = c.catcher?.name;
      if (!pid || !name) continue;
      const st = ensure(pid, name);
      st.catches += Number(c.catch ?? 0);
      st.stumpings += Number(c.stumped ?? 0);
      st.runOuts += Number(c.runout ?? 0);
    }
  }

  let playersUpdated = 0;
  let eventsCreated = 0;

  for (const st of agg.values()) {
    let [playerRow] = await db
      .select()
      .from(players)
      .where(eq(players.providerPlayerId, st.providerPlayerId))
      .limit(1);

    if (!playerRow) {
      [playerRow] = await db
        .insert(players)
        .values({
          providerPlayerId: st.providerPlayerId,
          name: st.name,
          lastSyncedAt: new Date(),
        })
        .returning();
    }

    const breakdown = calculatePlayerPointsBreakdown(st, rules);
    const strikeRate = st.balls > 0 ? Math.round((st.runs / st.balls) * 1000) / 10 : null;
    const economyRate = st.oversBowled > 0 ? Math.round((st.runsConceded / st.oversBowled) * 100) / 100 : null;

    const existingPmp = await db
      .select()
      .from(playerMatchPoints)
      .where(eq(playerMatchPoints.matchId, match.id))
      .then((rows) => rows.find((r) => r.playerId === playerRow.id));

    const prevTotal = existingPmp?.totalPoints ?? 0;

    if (existingPmp) {
      await db
        .update(playerMatchPoints)
        .set({
          runs: st.runs,
          balls: st.balls,
          fours: st.fours,
          sixes: st.sixes,
          wickets: st.wickets,
          oversBowled: Math.round(st.oversBowled * 10) / 10,
          maidens: st.maidens,
          runsConceded: st.runsConceded,
          catches: st.catches,
          runOuts: st.runOuts,
          stumpings: st.stumpings,
          strikeRate,
          economyRate,
          totalPoints: breakdown.total,
          breakdownJson: JSON.stringify(breakdown),
          dataSource: 'cricapi_scorecard',
          updatedAt: new Date(),
        })
        .where(eq(playerMatchPoints.id, existingPmp.id));
    } else {
      await db.insert(playerMatchPoints).values({
        matchId: match.id,
        playerId: playerRow.id,
        runs: st.runs,
        balls: st.balls,
        fours: st.fours,
        sixes: st.sixes,
        wickets: st.wickets,
        oversBowled: Math.round(st.oversBowled * 10) / 10,
        maidens: st.maidens,
        runsConceded: st.runsConceded,
        catches: st.catches,
        runOuts: st.runOuts,
        stumpings: st.stumpings,
        strikeRate,
        economyRate,
        totalPoints: breakdown.total,
        breakdownJson: JSON.stringify(breakdown),
        dataSource: 'cricapi_scorecard',
      });
    }

    // Idempotent scoring event keyed by exact stat signature so duplicates never accrue
    const sig = `sc:${match.providerMatchId}:${st.providerPlayerId}:${st.runs}:${st.fours}:${st.sixes}:${st.wickets}:${st.maidens}:${st.catches}:${st.stumpings}:${st.runOuts}`;
    const delta = Math.round((breakdown.total - prevTotal) * 10) / 10;
    if (delta !== 0) {
      const inserted = await db
        .insert(scoringEvents)
        .values({
          providerEventKey: sig,
          matchId: match.id,
          playerId: playerRow.id,
          eventType: 'scorecard_update',
          description: `${playerRow.name}: ${st.runs}R(${st.balls}B), ${st.wickets}W, ${st.catches}C`,
          pointsDelta: delta,
          breakdownJson: JSON.stringify(breakdown),
          source: 'cricapi_scorecard',
        })
        .onConflictDoNothing()
        .returning();
      if (inserted.length > 0) eventsCreated += 1;
    }

    playersUpdated += 1;
  }

  return { playersUpdated, eventsCreated };
}

export interface EndpointCapability {
  endpoint: string;
  supported: boolean;
  message: string;
}

export async function probeCricApiCapabilities(): Promise<{
  configured: boolean;
  capabilities: EndpointCapability[];
  quota: typeof lastKnownQuota;
}> {
  if (!isCricApiConfigured()) {
    return {
      configured: false,
      capabilities: [
        { endpoint: '/currentMatches', supported: false, message: 'CRICAPI_API_KEY not configured' },
        { endpoint: '/matches', supported: false, message: 'CRICAPI_API_KEY not configured' },
        { endpoint: '/match_info', supported: false, message: 'CRICAPI_API_KEY not configured' },
        { endpoint: '/series_info', supported: false, message: 'CRICAPI_API_KEY not configured' },
        { endpoint: '/players', supported: false, message: 'CRICAPI_API_KEY not configured' },
        { endpoint: '/players_info', supported: false, message: 'CRICAPI_API_KEY not configured' },
        { endpoint: '/match_squad', supported: false, message: 'CRICAPI_API_KEY not configured' },
        { endpoint: '/match_scorecard', supported: false, message: 'CRICAPI_API_KEY not configured' },
        { endpoint: '/match_bbb', supported: false, message: 'CRICAPI_API_KEY not configured' },
      ],
      quota: lastKnownQuota,
    };
  }

  const capabilities: EndpointCapability[] = [];
  let sampleMatchId: string | undefined;
  let sampleSeriesId: string | undefined;
  let sampleFantasyMatchId: string | undefined;
  let sampleBbbMatchId: string | undefined;
  let samplePlayerId: string | undefined;

  try {
    const res = await fetchCurrentMatches(0);
    const list = res.data ?? [];
    sampleMatchId = list[0]?.id;
    sampleSeriesId = list.find((m) => m.series_id)?.series_id;
    sampleFantasyMatchId = list.find((m) => m.fantasyEnabled)?.id;
    sampleBbbMatchId = list.find((m) => m.bbbEnabled)?.id;
    capabilities.push({ endpoint: '/currentMatches', supported: true, message: `OK (${list.length} matches)` });
  } catch (err) {
    capabilities.push({ endpoint: '/currentMatches', supported: false, message: sanitizeErrorForLog(err) });
  }

  try {
    const res = await fetchAllMatches(0);
    const list = res.data ?? [];
    if (!sampleMatchId) sampleMatchId = list[0]?.id;
    if (!sampleSeriesId) sampleSeriesId = list.find((m) => m.series_id)?.series_id;
    capabilities.push({ endpoint: '/matches', supported: true, message: `OK (${list.length} matches)` });
  } catch (err) {
    capabilities.push({ endpoint: '/matches', supported: false, message: sanitizeErrorForLog(err) });
  }

  if (sampleMatchId) {
    try {
      await fetchMatchInfo(sampleMatchId);
      capabilities.push({ endpoint: '/match_info', supported: true, message: 'OK' });
    } catch (err) {
      capabilities.push({ endpoint: '/match_info', supported: false, message: sanitizeErrorForLog(err) });
    }
  }

  if (sampleSeriesId) {
    try {
      await fetchSeriesInfo(sampleSeriesId);
      capabilities.push({ endpoint: '/series_info', supported: true, message: 'OK' });
    } catch (err) {
      capabilities.push({ endpoint: '/series_info', supported: false, message: sanitizeErrorForLog(err) });
    }
  }

  try {
    const res = await fetchPlayersList(0);
    samplePlayerId = res.data?.[0]?.id;
    capabilities.push({ endpoint: '/players', supported: true, message: `OK (${res.data?.length ?? 0} players)` });
  } catch (err) {
    capabilities.push({ endpoint: '/players', supported: false, message: sanitizeErrorForLog(err) });
  }

  if (samplePlayerId) {
    try {
      await fetchPlayerInfo(samplePlayerId);
      capabilities.push({ endpoint: '/players_info', supported: true, message: 'OK' });
    } catch (err) {
      capabilities.push({ endpoint: '/players_info', supported: false, message: sanitizeErrorForLog(err) });
    }
  }

  if (sampleFantasyMatchId) {
    try {
      await fetchMatchSquad(sampleFantasyMatchId);
      capabilities.push({ endpoint: '/match_squad', supported: true, message: 'OK' });
    } catch (err) {
      capabilities.push({ endpoint: '/match_squad', supported: false, message: sanitizeErrorForLog(err) });
    }
    try {
      await fetchMatchScorecard(sampleFantasyMatchId);
      capabilities.push({ endpoint: '/match_scorecard', supported: true, message: 'OK' });
    } catch (err) {
      capabilities.push({ endpoint: '/match_scorecard', supported: false, message: sanitizeErrorForLog(err) });
    }
  } else {
    capabilities.push({ endpoint: '/match_squad', supported: false, message: 'No fantasyEnabled match returned to test entitlement' });
    capabilities.push({ endpoint: '/match_scorecard', supported: false, message: 'No fantasyEnabled match returned to test entitlement' });
  }

  if (sampleBbbMatchId) {
    try {
      await fetchMatchBbb(sampleBbbMatchId);
      capabilities.push({ endpoint: '/match_bbb', supported: true, message: 'OK' });
    } catch (err) {
      capabilities.push({ endpoint: '/match_bbb', supported: false, message: sanitizeErrorForLog(err) });
    }
  } else {
    capabilities.push({ endpoint: '/match_bbb', supported: false, message: 'No bbbEnabled match returned to test entitlement' });
  }

  return { configured: true, capabilities, quota: lastKnownQuota };
}
