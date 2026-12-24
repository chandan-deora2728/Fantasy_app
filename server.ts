import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, gt, ilike, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  adminLogs,
  apiSyncLogs,
  contestEntries,
  contests,
  fantasyScoringRules,
  fantasyTeamPlayers,
  fantasyTeams,
  leaderboards,
  matches,
  matchSquads,
  passwordResets,
  playerMatchPoints,
  players,
  scoringEvents,
  sessions,
  tournaments,
  userBadges,
  userProfiles,
  users,
  virtualRewards,
} from './src/db/schema.ts';
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  sanitizeUser,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  createJwtToken,
  generatePlayerCode,
  generateResetCode,
  hashPassword,
  hashSessionToken,
  isConfiguredAdminEmail,
  verifyJwtToken,
  verifyPassword,
} from './src/server/cryptoAuth.ts';
import { ensureSeedData } from './src/server/seedData.ts';
import {
  getScoringRules,
  publishMatchResults,
  recalculateMatchScores,
} from './src/server/scoringService.ts';
import {
  getCricApiHealthSnapshot,
  isCricApiConfigured,
  probeCricApiCapabilities,
  syncMatchesFromCricApi,
  syncMatchScorecardPointsToDb,
  syncMatchSquadToDb,
  syncPlayerDetailToDb,
  syncPlayersDirectoryToDb,
  syncSeriesDetailsToDb,
} from './src/server/cricapiService.ts';
import {
  computePrizeDistribution,
  generateInviteCode,
  validateFantasyTeam,
  type PlayerRole,
} from './src/game/fantasyEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Lightweight in-memory sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function createRateLimiter(bucket: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || entry.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (entry.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
      return;
    }
    entry.count += 1;
    next();
  };
}

async function logAdminAction(
  adminUserId: number,
  action: string,
  targetType: string,
  targetId?: string | number,
  details?: Record<string, unknown>
) {
  try {
    await db.insert(adminLogs).values({
      adminUserId,
      action,
      targetType,
      targetId: targetId !== undefined ? String(targetId) : null,
      detailsJson: JSON.stringify(details ?? {}),
    });
  } catch (err) {
    console.error('Failed to persist admin_logs entry:', err);
  }
}

async function bootstrapServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: { origin: false },
  });

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Basic rate limits
  app.use('/api', createRateLimiter('api', 180, 60_000));
  app.use('/api/auth', createRateLimiter('auth', 30, 60_000));

  // Lazy one-time init of default scoring rules on first /api request
  let initPromise: Promise<void> | null = null;
  const ensureInitializedOnce = async () => {
    if (!initPromise) {
      initPromise = ensureSeedData().catch((err) => {
        initPromise = null;
        console.error('Scoring rules init error:', err);
      });
    }
    await initPromise;
  };

  app.use('/api', async (_req, _res, next) => {
    await ensureInitializedOnce();
    next();
  });

  // Socket.IO room subscriptions
  io.on('connection', (socket) => {
    socket.on('join:match', (matchId: number) => {
      if (Number.isInteger(Number(matchId))) {
        socket.join(`match:${Number(matchId)}`);
      }
    });
    socket.on('leave:match', (matchId: number) => {
      if (Number.isInteger(Number(matchId))) {
        socket.leave(`match:${Number(matchId)}`);
      }
    });
  });

  const emitMatchUpdate = async (matchId: number) => {
    const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
    const events = await db
      .select()
      .from(scoringEvents)
      .where(eq(scoringEvents.matchId, matchId))
      .orderBy(desc(scoringEvents.id))
      .limit(20);
    io.to(`match:${matchId}`).emit('scores:updated', {
      matchId,
      match: match ?? null,
      events,
    });
    io.emit('dashboard:updated', { matchId });
  };

  // --- Scheduled Background Sync (active ONLY when CRICAPI_API_KEY is configured) ---
  const syncIntervalMs = Math.max(60_000, Number(process.env['SYNC_INTERVAL_MS'] ?? 180_000));
  let bgSyncRunning = false;
  const runScheduledSync = async () => {
    if (!isCricApiConfigured() || bgSyncRunning) return;
    bgSyncRunning = true;
    try {
      await syncMatchesFromCricApi();
      const liveFantasyMatches = await db
        .select()
        .from(matches)
        .where(and(eq(matches.status, 'live'), eq(matches.fantasyEnabled, true)));
      const rules = await getScoringRules();
      for (const lm of liveFantasyMatches.slice(0, 5)) {
        try {
          await syncMatchScorecardPointsToDb(lm.id, rules);
          await recalculateMatchScores(lm.id);
          await emitMatchUpdate(lm.id);
        } catch (err) {
          console.error(`Live scorecard sync failed for match ${lm.providerMatchId}:`, err);
        }
      }
      io.emit('dashboard:updated', {});
    } catch (err) {
      console.error('Scheduled CricAPI sync failed:', err);
    } finally {
      bgSyncRunning = false;
    }
  };
  setInterval(runScheduledSync, syncIntervalMs);

  // --- PLATFORM & API STATUS ---
  app.get('/api/meta/status', async (_req, res) => {
    try {
      const rules = await getScoringRules();
      const health = getCricApiHealthSnapshot();
      const [matchCount] = await db.select({ count: sql<number>`count(*)::int` }).from(matches);
      const [lastSync] = await db
        .select({ createdAt: apiSyncLogs.createdAt, status: apiSyncLogs.status })
        .from(apiSyncLogs)
        .where(eq(apiSyncLogs.status, 'success'))
        .orderBy(desc(apiSyncLogs.id))
        .limit(1);

      res.json({
        platform: 'FANTASY XI',
        providerName: 'Cricket Data API (CricAPI v1)',
        cricApiConfigured: health.configured,
        lastSuccessfulSyncAt: lastSync?.createdAt ?? health.lastSuccessAt,
        lastError: health.lastError,
        matchCount: matchCount?.count ?? 0,
        hitsToday: health.hitsToday,
        hitsLimit: health.hitsLimit,
        scoringRules: rules,
      });
    } catch (error) {
      console.error('Status route failed:', error);
      res.status(500).json({ error: 'Unable to load platform status.' });
    }
  });

  // --- AUTH ROUTES (JWT + scrypt + revocable DB sessions) ---
  const signupSchema = z.object({
    email: z.string().email().max(120),
    password: z.string().min(6).max(72),
    username: z.string().min(2).max(28),
  });

  app.post('/api/auth/signup', async (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid username (2–28 chars), email, and 6+ char password.' });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const username = parsed.data.username.trim();
    const passwordHash = hashPassword(parsed.data.password);

    try {
      const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const role = isConfiguredAdminEmail(email) ? 'admin' : 'user';
      const [created] = await db
        .insert(users)
        .values({
          uid: `local:${email}:${Date.now()}`,
          email,
          passwordHash,
          username,
          playerCode: generatePlayerCode(),
          role,
          pointsBalance: 1500,
          pointsEarned: 1500,
          pointsUsed: 0,
        })
        .returning();

      await db.insert(userProfiles).values({ userId: created.id }).onConflictDoNothing();

      await db.insert(virtualRewards).values({
        userId: created.id,
        type: 'signup_bonus',
        amount: 1500,
        balanceAfter: 1500,
        description: 'Welcome bonus virtual points',
      });

      await db.insert(userBadges).values({
        userId: created.id,
        badgeCode: 'ROOKIE_XI',
        label: 'Founding Manager',
        description: 'Created your FANTASY XI club and received 1,500 virtual points.',
      });

      const jwt = createJwtToken({ userId: created.id, email: created.email, role: created.role });
      await db.insert(sessions).values({
        tokenHash: jwt.tokenHash,
        userId: created.id,
        expiresAt: jwt.expiresAt,
      });

      res.status(201).json({ token: jwt.token, user: sanitizeUser(created) });
    } catch (error) {
      console.error('Signup failed:', error);
      res.status(500).json({ error: 'Could not create account. Please try again.' });
    }
  });

  const loginSchema = z.object({
    email: z.string().email().max(120),
    password: z.string().min(1).max(72),
  });

  app.post('/api/auth/login', async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    try {
      const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (rows.length === 0 || !verifyPassword(parsed.data.password, rows[0].passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const user = rows[0];
      const jwt = createJwtToken({ userId: user.id, email: user.email, role: user.role });
      await db.insert(sessions).values({
        tokenHash: jwt.tokenHash,
        userId: user.id,
        expiresAt: jwt.expiresAt,
      });

      res.json({ token: jwt.token, user: sanitizeUser(user) });
    } catch (error) {
      console.error('Login failed:', error);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    try {
      const header = req.headers.authorization;
      if (header && header.startsWith('Bearer ')) {
        const token = header.slice('Bearer '.length).trim();
        const claims = verifyJwtToken(token);
        if (claims) {
          await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(claims.jti)));
        } else if (token.length === 64) {
          await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(token)));
        }
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Logout error:', error);
      res.status(500).json({ error: 'Logout failed.' });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid account email.' });
      return;
    }
    try {
      const rows = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (rows.length === 0) {
        res.json({ message: 'If an account matches this email, a reset code has been generated.' });
        return;
      }
      const code = generateResetCode();
      await db.insert(passwordResets).values({
        email,
        code,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      res.json({
        message: 'Reset code generated (valid 15 minutes).',
        demoResetCode: code,
      });
    } catch (error) {
      console.error('Forgot password error:', error);
      res.status(500).json({ error: 'Could not generate reset code.' });
    }
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      code: z.string().min(4).max(10),
      newPassword: z.string().min(6).max(72),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter email, reset code, and a 6+ character password.' });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    try {
      const rows = await db
        .select()
        .from(passwordResets)
        .where(
          and(
            eq(passwordResets.email, email),
            eq(passwordResets.code, parsed.data.code.trim()),
            eq(passwordResets.used, false),
            gt(passwordResets.expiresAt, new Date())
          )
        )
        .orderBy(desc(passwordResets.id))
        .limit(1);

      if (rows.length === 0) {
        res.status(400).json({ error: 'Invalid or expired reset code.' });
        return;
      }

      await db
        .update(users)
        .set({ passwordHash: hashPassword(parsed.data.newPassword) })
        .where(eq(users.email, email));
      await db
        .update(passwordResets)
        .set({ used: true })
        .where(eq(passwordResets.id, rows[0].id));

      res.json({ message: 'Password updated successfully. You can sign in now.' });
    } catch (error) {
      console.error('Reset password error:', error);
      res.status(500).json({ error: 'Could not reset password.' });
    }
  });

  // --- AUTHENTICATED USER DASHBOARD ---
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.appUser!.id;
      const [freshUser] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      await db.insert(userProfiles).values({ userId }).onConflictDoNothing();
      const [profile] = await db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.userId, userId))
        .limit(1);

      const rewards = await db
        .select()
        .from(virtualRewards)
        .where(eq(virtualRewards.userId, userId))
        .orderBy(desc(virtualRewards.id))
        .limit(30);

      const badges = await db
        .select()
        .from(userBadges)
        .where(eq(userBadges.userId, userId))
        .orderBy(desc(userBadges.id));

      const myTeamsRows = await db
        .select()
        .from(fantasyTeams)
        .where(eq(fantasyTeams.userId, userId))
        .orderBy(desc(fantasyTeams.id));

      const myTeams = await Promise.all(
        myTeamsRows.map(async (t) => {
          const members = await db
            .select({ playerId: fantasyTeamPlayers.playerId })
            .from(fantasyTeamPlayers)
            .where(eq(fantasyTeamPlayers.fantasyTeamId, t.id));
          return {
            ...t,
            captainId: t.captainPlayerId,
            viceCaptainId: t.viceCaptainPlayerId,
            playerIds: members.map((m) => m.playerId),
          };
        })
      );

      const myEntries = await db
        .select({
          entry: contestEntries,
          contest: contests,
          match: matches,
          team: fantasyTeams,
        })
        .from(contestEntries)
        .innerJoin(contests, eq(contestEntries.contestId, contests.id))
        .innerJoin(matches, eq(contests.matchId, matches.id))
        .innerJoin(fantasyTeams, eq(contestEntries.teamId, fantasyTeams.id))
        .where(eq(contestEntries.userId, userId))
        .orderBy(desc(contestEntries.id));

      const contestsWon = myEntries.filter(
        (e) => e.contest.status === 'completed' && e.entry.rank === 1
      ).length;
      const totalPoints =
        Math.round(myEntries.reduce((acc, e) => acc + e.entry.points, 0) * 10) / 10;

      res.json({
        user: sanitizeUser(freshUser),
        profile: profile ?? null,
        transactions: rewards,
        badges,
        stats: {
          teamsCreated: myTeams.length,
          contestsJoined: myEntries.length,
          contestsWon,
          totalPoints,
        },
        myTeams,
        myContests: myEntries.map((row) => ({
          entryId: row.entry.id,
          rank: row.entry.rank,
          prevRank: row.entry.prevRank,
          points: row.entry.points,
          rewardPoints: row.entry.rewardPoints,
          teamName: row.team.name,
          teamId: row.team.id,
          contestId: row.contest.id,
          contestTitle: row.contest.title,
          category: row.contest.category,
          contestStatus: row.contest.status,
          matchId: row.match.id,
          matchTitle: row.match.title,
          matchStatus: row.match.status,
        })),
      });
    } catch (error) {
      console.error('Failed to fetch /api/me:', error);
      res.status(500).json({ error: 'Could not load profile dashboard.' });
    }
  });

  app.patch('/api/me/profile', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      username: z.string().min(2).max(28),
      avatarUrl: z.string().max(400).optional().nullable(),
      bio: z.string().max(240).optional().nullable(),
      favoriteTeam: z.string().max(60).optional().nullable(),
      preferredFormat: z.enum(['T20', 'ODI', 'TEST', 'ALL']).optional(),
      emailNotifications: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter valid profile details.' });
      return;
    }
    const avatarUrl = parsed.data.avatarUrl ?? null;
    if (avatarUrl && !/^https?:\/\//i.test(avatarUrl)) {
      res.status(400).json({ error: 'Avatar URL must use http or https.' });
      return;
    }

    try {
      const userId = req.appUser!.id;
      const [updated] = await db
        .update(users)
        .set({ username: parsed.data.username.trim(), avatarUrl })
        .where(eq(users.id, userId))
        .returning();

      await db.insert(userProfiles).values({ userId }).onConflictDoNothing();
      await db
        .update(userProfiles)
        .set({
          bio: parsed.data.bio ?? null,
          favoriteTeam: parsed.data.favoriteTeam ?? null,
          preferredFormat: parsed.data.preferredFormat ?? 'T20',
          emailNotifications: parsed.data.emailNotifications ?? true,
          updatedAt: new Date(),
        })
        .where(eq(userProfiles.userId, userId));

      res.json({ user: sanitizeUser(updated) });
    } catch (error) {
      console.error('Profile update failed:', error);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  app.post('/api/wallet/claim-daily', requireAuth, async (req: AuthRequest, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const userId = req.appUser!.id;
    try {
      const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (u.lastDailyClaim === today) {
        res.status(409).json({ error: 'Daily virtual bonus already claimed today.' });
        return;
      }
      const reward = 200;
      const [updated] = await db
        .update(users)
        .set({
          pointsBalance: sql`${users.pointsBalance} + ${reward}`,
          pointsEarned: sql`${users.pointsEarned} + ${reward}`,
          lastDailyClaim: today,
        })
        .where(eq(users.id, userId))
        .returning();

      await db.insert(virtualRewards).values({
        userId,
        type: 'daily_reward',
        amount: reward,
        balanceAfter: updated.pointsBalance,
        description: `Daily login virtual reward (${today})`,
      });

      res.json({ reward, user: sanitizeUser(updated) });
    } catch (error) {
      console.error('Daily reward claim error:', error);
      res.status(500).json({ error: 'Could not claim daily reward.' });
    }
  });

  // --- REAL CRICKET DATA: MATCHES, TOURNAMENTS, PLAYERS ---
  app.get('/api/tournaments', async (_req, res) => {
    try {
      const rows = await db.select().from(tournaments).orderBy(desc(tournaments.lastSyncedAt), tournaments.id);
      res.json({ tournaments: rows });
    } catch (error) {
      console.error('Fetch tournaments error:', error);
      res.status(500).json({ error: 'Unable to load tournaments.' });
    }
  });

  app.get('/api/matches', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const allTournaments = await db.select().from(tournaments);
      const tMap = new Map(allTournaments.map((t) => [t.id, t]));
      const allMatches = await db.select().from(matches).orderBy(matches.startTime);
      const allContests = await db.select().from(contests);
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';

      const enriched = allMatches
        .filter((m) => statusFilter === 'all' || m.status === statusFilter)
        .map((m) => {
          const matchContests = allContests.filter((c) => c.matchId === m.id);
          const topPrize = matchContests.reduce((acc, c) => Math.max(acc, c.prizePool), 0);
          return {
            ...m,
            scores: (() => {
              try {
                return JSON.parse(m.scoreJson);
              } catch {
                return [];
              }
            })(),
            tournament: m.tournamentId ? tMap.get(m.tournamentId) ?? null : null,
            contestCount: matchContests.length,
            topPrizePool: topPrize,
          };
        });

      const health = getCricApiHealthSnapshot();
      res.json({
        matches: enriched,
        tournaments: allTournaments,
        provider: {
          configured: health.configured,
          name: 'Cricket Data API (CricAPI v1)',
          lastSuccessAt: health.lastSuccessAt,
          lastError: health.lastError,
        },
      });
    } catch (error) {
      console.error('Fetch matches error:', error);
      res.status(500).json({ error: 'Unable to load matches.' });
    }
  });

  // Trigger a real CricAPI match sync (public retry or scheduled)
  app.post('/api/matches/sync', createRateLimiter('sync', 6, 60_000), async (_req, res) => {
    if (!isCricApiConfigured()) {
      res.status(503).json({
        error: 'Unable to connect to Cricket Data API. CRICAPI_API_KEY is not configured in server secrets.',
        configured: false,
      });
      return;
    }
    try {
      const outcome = await syncMatchesFromCricApi();
      io.emit('dashboard:updated', {});
      res.json(outcome);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect to Cricket Data API. Please try again.';
      res.status(502).json({ error: msg, configured: true });
    }
  });

  app.get('/api/matches/:id', optionalAuth, async (req: AuthRequest, res) => {
    const matchId = Number(req.params.id);
    if (!Number.isInteger(matchId)) {
      res.status(400).json({ error: 'Invalid match ID.' });
      return;
    }
    try {
      const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const [tournament] = match.tournamentId
        ? await db.select().from(tournaments).where(eq(tournaments.id, match.tournamentId)).limit(1)
        : [undefined];

      // Real squad linked to verified players + verified player_match_points
      const squadRows = await db
        .select({ squad: matchSquads, player: players })
        .from(matchSquads)
        .innerJoin(players, eq(matchSquads.playerId, players.id))
        .where(eq(matchSquads.matchId, matchId));

      const pmpRows = await db
        .select()
        .from(playerMatchPoints)
        .where(eq(playerMatchPoints.matchId, matchId));
      const pmpMap = new Map(pmpRows.map((p) => [p.playerId, p]));

      // Real selection percentages derived strictly from saved fantasy_team_players
      const matchTeams = await db
        .select({ id: fantasyTeams.id })
        .from(fantasyTeams)
        .where(eq(fantasyTeams.matchId, matchId));
      const totalSavedTeams = matchTeams.length;
      const selectionCounts = new Map<number, number>();
      if (totalSavedTeams > 0) {
        for (const t of matchTeams) {
          const members = await db
            .select({ playerId: fantasyTeamPlayers.playerId })
            .from(fantasyTeamPlayers)
            .where(eq(fantasyTeamPlayers.fantasyTeamId, t.id));
          for (const m of members) {
            selectionCounts.set(m.playerId, (selectionCounts.get(m.playerId) ?? 0) + 1);
          }
        }
      }

      const enrichedPlayers = squadRows.map(({ squad, player }) => {
        const pmp = pmpMap.get(player.id);
        const selPct =
          totalSavedTeams > 0
            ? Math.round(((selectionCounts.get(player.id) ?? 0) / totalSavedTeams) * 1000) / 10
            : null;
        return {
          id: player.id,
          providerPlayerId: player.providerPlayerId,
          matchId,
          name: player.name,
          country: player.country,
          teamName: squad.teamName,
          teamShort: squad.teamShort,
          role: squad.role ?? player.role,
          rawRole: player.rawRole,
          credit: squad.credit,
          creditConfigured: squad.creditConfigured,
          imageUrl: player.imageUrl,
          selectedPct: selPct,
          isPlayingXi: squad.isPlayingXi,
          runs: pmp?.runs ?? null,
          balls: pmp?.balls ?? null,
          fours: pmp?.fours ?? null,
          sixes: pmp?.sixes ?? null,
          wickets: pmp?.wickets ?? null,
          oversBowled: pmp?.oversBowled ?? null,
          maidens: pmp?.maidens ?? null,
          runsConceded: pmp?.runsConceded ?? null,
          catches: pmp?.catches ?? null,
          runOuts: pmp?.runOuts ?? null,
          stumpings: pmp?.stumpings ?? null,
          fantasyPoints: pmp?.totalPoints ?? 0,
          breakdown: pmp ? JSON.parse(pmp.breakdownJson || '{}') : null,
        };
      });

      const matchContests = await db
        .select()
        .from(contests)
        .where(eq(contests.matchId, matchId))
        .orderBy(desc(contests.prizePool));

      const events = await db
        .select()
        .from(scoringEvents)
        .where(eq(scoringEvents.matchId, matchId))
        .orderBy(desc(scoringEvents.id))
        .limit(25);

      const rules = await getScoringRules();

      const myTeamsRows = req.appUser
        ? await db
            .select()
            .from(fantasyTeams)
            .where(and(eq(fantasyTeams.matchId, matchId), eq(fantasyTeams.userId, req.appUser.id)))
            .orderBy(desc(fantasyTeams.id))
        : [];

      const myTeams = await Promise.all(
        myTeamsRows.map(async (t) => {
          const members = await db
            .select({ playerId: fantasyTeamPlayers.playerId })
            .from(fantasyTeamPlayers)
            .where(eq(fantasyTeamPlayers.fantasyTeamId, t.id));
          return {
            ...t,
            captainId: t.captainPlayerId,
            viceCaptainId: t.viceCaptainPlayerId,
            playerIds: members.map((m) => m.playerId),
          };
        })
      );

      const myJoinedContestIds = req.appUser
        ? (
            await db
              .select({ contestId: contestEntries.contestId })
              .from(contestEntries)
              .innerJoin(contests, eq(contestEntries.contestId, contests.id))
              .where(and(eq(contestEntries.userId, req.appUser.id), eq(contests.matchId, matchId)))
          ).map((r) => r.contestId)
        : [];

      const allCreditsConfigured =
        enrichedPlayers.length >= (rules.teamSize ?? 11) &&
        enrichedPlayers.every((p) => p.credit !== null && p.credit !== undefined);

      res.json({
        match: {
          ...match,
          scores: (() => {
            try {
              return JSON.parse(match.scoreJson);
            } catch {
              return [];
            }
          })(),
          tournament: tournament ?? null,
        },
        players: enrichedPlayers,
        contests: matchContests,
        events,
        scoringRules: rules,
        myTeams,
        myJoinedContestIds,
        canCreateTeam:
          match.fantasyEnabled &&
          !match.matchStarted &&
          !match.matchEnded &&
          allCreditsConfigured,
        teamBuilderBlockReason: !match.fantasyEnabled
          ? 'Team creation is disabled because Cricket Data API reports fantasyEnabled = false for this match.'
          : match.matchStarted || match.matchEnded
          ? 'Team creation and editing are locked because the match has already started.'
          : enrichedPlayers.length < (rules.teamSize ?? 11)
          ? 'Verified match squad data is not yet available from Cricket Data API.'
          : !allCreditsConfigured
          ? 'Squad players are synced, waiting for administrator to configure credits before opening team creation.'
          : null,
      });
    } catch (error) {
      console.error('Fetch match detail error:', error);
      res.status(500).json({ error: 'Unable to load match details.' });
    }
  });

  app.get('/api/players', async (req, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const rows = search
        ? await db
            .select()
            .from(players)
            .where(ilike(players.name, `%${search}%`))
            .orderBy(players.name)
            .limit(50)
        : await db.select().from(players).orderBy(desc(players.lastSyncedAt), players.name).limit(50);
      res.json({
        players: rows.map((p) => ({
          ...p,
          stats: (() => {
            try {
              return JSON.parse(p.statsJson);
            } catch {
              return [];
            }
          })(),
        })),
      });
    } catch (error) {
      console.error('List players error:', error);
      res.status(500).json({ error: 'Unable to load players.' });
    }
  });

  // --- FANTASY TEAMS (strict backend validation & match lock) ---
  const createTeamSchema = z.object({
    matchId: z.number().int().positive(),
    name: z.string().min(2).max(32),
    playerIds: z.array(z.number().int().positive()).min(1).max(15),
    captainId: z.number().int().positive(),
    viceCaptainId: z.number().int().positive(),
  });

  app.post('/api/teams', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid team name, squad selection, Captain, and Vice-Captain.' });
      return;
    }
    try {
      const [match] = await db
        .select()
        .from(matches)
        .where(eq(matches.id, parsed.data.matchId))
        .limit(1);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      if (!match.fantasyEnabled) {
        res.status(400).json({ error: 'Fantasy team creation is disabled for matches without fantasyEnabled = true.' });
        return;
      }
      if (match.matchStarted || match.matchEnded || new Date(match.startTime).getTime() <= Date.now()) {
        res.status(400).json({ error: 'Team editing is locked because this match has already started.' });
        return;
      }

      const rules = await getScoringRules();
      const squadRows = await db
        .select({ squad: matchSquads, player: players })
        .from(matchSquads)
        .innerJoin(players, eq(matchSquads.playerId, players.id))
        .where(eq(matchSquads.matchId, match.id));

      if (squadRows.length < (rules.teamSize ?? 11)) {
        res.status(400).json({ error: 'Verified squad data is not yet available for this match.' });
        return;
      }

      const validation = validateFantasyTeam(
        squadRows.map(({ squad, player }) => ({
          id: player.id,
          teamShort: squad.teamShort,
          role: (squad.role ?? player.role) as PlayerRole | null,
          credit: squad.credit,
        })),
        parsed.data.playerIds,
        parsed.data.captainId,
        parsed.data.viceCaptainId,
        match.maxCredits || rules.maxCredits || 100,
        match.maxPerTeam || rules.maxPerTeam || 7,
        rules
      );

      if (!validation.valid) {
        res.status(400).json({ error: validation.errors[0], errors: validation.errors });
        return;
      }

      const [team] = await db
        .insert(fantasyTeams)
        .values({
          userId: req.appUser!.id,
          matchId: match.id,
          name: parsed.data.name.trim(),
          captainPlayerId: parsed.data.captainId,
          viceCaptainPlayerId: parsed.data.viceCaptainId,
          totalCredits: validation.creditsUsed,
          totalPoints: 0,
        })
        .returning();

      await db.insert(fantasyTeamPlayers).values(
        parsed.data.playerIds.map((pid) => ({
          fantasyTeamId: team.id,
          playerId: pid,
          isCaptain: pid === parsed.data.captainId,
          isViceCaptain: pid === parsed.data.viceCaptainId,
        }))
      );

      const existingBadges = await db
        .select({ code: userBadges.badgeCode })
        .from(userBadges)
        .where(eq(userBadges.userId, req.appUser!.id));
      if (!existingBadges.some((b) => b.code === 'FIRST_XI')) {
        await db.insert(userBadges).values({
          userId: req.appUser!.id,
          badgeCode: 'FIRST_XI',
          label: 'Tactician',
          description: 'Built and validated your first real-match fantasy squad.',
        });
      }

      res.status(201).json({
        team: {
          ...team,
          captainId: team.captainPlayerId,
          viceCaptainId: team.viceCaptainPlayerId,
          playerIds: parsed.data.playerIds,
        },
      });
    } catch (error) {
      console.error('Create team error:', error);
      res.status(500).json({ error: 'Could not save fantasy team.' });
    }
  });

  // --- CONTESTS & LEADERBOARDS ---
  app.post('/api/contests/private', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      matchId: z.number().int().positive(),
      title: z.string().min(3).max(40),
      entryPoints: z.number().int().min(0).max(5000),
      maxSpots: z.number().int().min(2).max(50),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide valid title, virtual entry points, and spots (2–50).' });
      return;
    }
    try {
      const [match] = await db.select().from(matches).where(eq(matches.id, parsed.data.matchId)).limit(1);
      if (!match || !match.fantasyEnabled) {
        res.status(400).json({ error: 'Contests are only available for fantasyEnabled matches.' });
        return;
      }
      const prizePool = Math.round(parsed.data.entryPoints * parsed.data.maxSpots);
      const inviteCode = generateInviteCode('PVT');
      const [created] = await db
        .insert(contests)
        .values({
          matchId: match.id,
          title: parsed.data.title.trim(),
          category: 'private',
          entryPoints: parsed.data.entryPoints,
          prizePool,
          prizeStructureJson: JSON.stringify(computePrizeDistribution(prizePool, parsed.data.maxSpots)),
          maxSpots: parsed.data.maxSpots,
          filledSpots: 0,
          inviteCode,
          isOfficial: false,
          createdByUserId: req.appUser!.id,
          status: 'open',
        })
        .returning();
      res.status(201).json({ contest: created });
    } catch (error) {
      console.error('Create private contest error:', error);
      res.status(500).json({ error: 'Could not create private contest.' });
    }
  });

  app.post('/api/contests/join-by-code', requireAuth, async (req: AuthRequest, res) => {
    const code = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';
    if (!code) {
      res.status(400).json({ error: 'Enter a valid invite code.' });
      return;
    }
    try {
      const [contest] = await db
        .select()
        .from(contests)
        .where(eq(contests.inviteCode, code))
        .limit(1);
      if (!contest) {
        res.status(404).json({ error: 'No private contest found with that invite code.' });
        return;
      }
      res.json({ contest });
    } catch (error) {
      console.error('Join by code error:', error);
      res.status(500).json({ error: 'Could not verify invite code.' });
    }
  });

  app.post('/api/contests/:id/join', requireAuth, async (req: AuthRequest, res) => {
    const contestId = Number(req.params.id);
    const teamId = Number(req.body?.teamId);
    if (!Number.isInteger(contestId) || !Number.isInteger(teamId)) {
      res.status(400).json({ error: 'Valid contest and team selection required.' });
      return;
    }
    try {
      const [contest] = await db.select().from(contests).where(eq(contests.id, contestId)).limit(1);
      if (!contest) {
        res.status(404).json({ error: 'Contest not found.' });
        return;
      }
      if (contest.status !== 'open') {
        res.status(400).json({ error: 'This contest is no longer open for entries.' });
        return;
      }
      if (contest.filledSpots >= contest.maxSpots) {
        res.status(400).json({ error: 'This contest is full.' });
        return;
      }

      const [match] = await db.select().from(matches).where(eq(matches.id, contest.matchId)).limit(1);
      if (match && (match.matchStarted || match.matchEnded)) {
        res.status(400).json({ error: 'Entries are closed because the match has already started.' });
        return;
      }

      const [team] = await db
        .select()
        .from(fantasyTeams)
        .where(and(eq(fantasyTeams.id, teamId), eq(fantasyTeams.userId, req.appUser!.id)))
        .limit(1);
      if (!team || team.matchId !== contest.matchId) {
        res.status(400).json({ error: 'Select one of your fantasy teams for this match.' });
        return;
      }

      const existingEntry = await db
        .select({ id: contestEntries.id })
        .from(contestEntries)
        .where(and(eq(contestEntries.contestId, contestId), eq(contestEntries.teamId, teamId)))
        .limit(1);
      if (existingEntry.length > 0) {
        res.status(409).json({ error: 'This team has already joined this contest.' });
        return;
      }

      const [u] = await db.select().from(users).where(eq(users.id, req.appUser!.id)).limit(1);
      if (u.pointsBalance < contest.entryPoints) {
        res.status(400).json({ error: `Not enough virtual points. Need ${contest.entryPoints} pts.` });
        return;
      }

      if (contest.entryPoints > 0) {
        const [updatedUser] = await db
          .update(users)
          .set({
            pointsBalance: sql`${users.pointsBalance} - ${contest.entryPoints}`,
            pointsUsed: sql`${users.pointsUsed} + ${contest.entryPoints}`,
          })
          .where(eq(users.id, u.id))
          .returning();

        await db.insert(virtualRewards).values({
          userId: u.id,
          type: 'contest_entry',
          amount: -contest.entryPoints,
          balanceAfter: updatedUser.pointsBalance,
          description: `Joined ${contest.title}`,
        });
      }

      const [entry] = await db
        .insert(contestEntries)
        .values({
          contestId,
          userId: u.id,
          teamId,
          rank: contest.filledSpots + 1,
          prevRank: contest.filledSpots + 1,
          points: team.totalPoints,
        })
        .returning();

      await db
        .update(contests)
        .set({ filledSpots: sql`${contests.filledSpots} + 1` })
        .where(eq(contests.id, contestId));

      await recalculateMatchScores(contest.matchId);
      io.emit('contest:updated', { contestId, matchId: contest.matchId });
      await emitMatchUpdate(contest.matchId);

      res.status(201).json({ entry });
    } catch (error) {
      console.error('Join contest error:', error);
      res.status(500).json({ error: 'Could not join contest.' });
    }
  });

  app.get('/api/contests/:id/leaderboard', optionalAuth, async (req: AuthRequest, res) => {
    const contestId = Number(req.params.id);
    if (!Number.isInteger(contestId)) {
      res.status(400).json({ error: 'Invalid contest ID.' });
      return;
    }
    try {
      const [contest] = await db.select().from(contests).where(eq(contests.id, contestId)).limit(1);
      if (!contest) {
        res.status(404).json({ error: 'Contest not found.' });
        return;
      }

      const rows = await db
        .select({
          entry: contestEntries,
          lb: leaderboards,
          user: {
            id: users.id,
            username: users.username,
            playerCode: users.playerCode,
            avatarUrl: users.avatarUrl,
          },
          team: fantasyTeams,
        })
        .from(contestEntries)
        .leftJoin(leaderboards, eq(leaderboards.contestEntryId, contestEntries.id))
        .innerJoin(users, eq(contestEntries.userId, users.id))
        .innerJoin(fantasyTeams, eq(contestEntries.teamId, fantasyTeams.id))
        .where(eq(contestEntries.contestId, contestId))
        .orderBy(desc(contestEntries.points), contestEntries.id);

      const enriched = await Promise.all(
        rows.map(async (r, i) => {
          const members = await db
            .select({ playerId: fantasyTeamPlayers.playerId })
            .from(fantasyTeamPlayers)
            .where(eq(fantasyTeamPlayers.fantasyTeamId, r.team.id));
          return {
            entryId: r.entry.id,
            rank: r.lb?.rank ?? i + 1,
            prevRank: r.lb?.prevRank ?? r.entry.prevRank,
            rankDelta: (r.lb?.prevRank ?? r.entry.prevRank) - (r.lb?.rank ?? i + 1),
            points: r.entry.points,
            captainPoints: r.lb?.captainPoints ?? 0,
            viceCaptainPoints: r.lb?.viceCaptainPoints ?? 0,
            rewardPoints: r.entry.rewardPoints,
            user: r.user,
            teamId: r.team.id,
            teamName: r.team.name,
            captainId: r.team.captainPlayerId,
            viceCaptainId: r.team.viceCaptainPlayerId,
            playerIds: members.map((m) => m.playerId),
            isCurrentUser: req.appUser ? r.user.id === req.appUser.id : false,
          };
        })
      );

      res.json({ contest, leaderboard: enriched });
    } catch (error) {
      console.error('Leaderboard fetch error:', error);
      res.status(500).json({ error: 'Unable to load contest leaderboard.' });
    }
  });

  app.get('/api/leaderboard/global', async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: users.id,
          username: users.username,
          playerCode: users.playerCode,
          avatarUrl: users.avatarUrl,
          pointsEarned: users.pointsEarned,
          pointsBalance: users.pointsBalance,
        })
        .from(users)
        .orderBy(desc(users.pointsEarned), users.id)
        .limit(50);
      res.json({ leaderboard: rows.map((u, idx) => ({ ...u, rank: idx + 1 })) });
    } catch (error) {
      console.error('Global leaderboard error:', error);
      res.status(500).json({ error: 'Unable to load global rankings.' });
    }
  });

  // --- ADMIN DASHBOARD & API MONITORING (RBAC Protected) ---
  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const allUsers = await db.select().from(users).orderBy(desc(users.id));
      const allTournaments = await db.select().from(tournaments).orderBy(desc(tournaments.lastSyncedAt), tournaments.id);
      const allMatches = await db.select().from(matches).orderBy(desc(matches.lastSyncedAt), desc(matches.id));
      const allContests = await db.select().from(contests).orderBy(desc(contests.id));
      const rules = await getScoringRules();
      const recentSyncLogs = await db
        .select()
        .from(apiSyncLogs)
        .orderBy(desc(apiSyncLogs.id))
        .limit(40);
      const recentScoringLogs = await db
        .select()
        .from(scoringEvents)
        .orderBy(desc(scoringEvents.id))
        .limit(30);
      const recentAdminLogs = await db
        .select()
        .from(adminLogs)
        .orderBy(desc(adminLogs.id))
        .limit(30);
      const [entryCount] = await db.select({ count: sql<number>`count(*)::int` }).from(contestEntries);
      const [teamCount] = await db.select({ count: sql<number>`count(*)::int` }).from(fantasyTeams);
      const [playerCount] = await db.select({ count: sql<number>`count(*)::int` }).from(players);

      res.json({
        stats: {
          totalUsers: allUsers.length,
          totalMatches: allMatches.length,
          totalPlayers: playerCount?.count ?? 0,
          totalContests: allContests.length,
          totalEntries: entryCount?.count ?? 0,
          totalTeams: teamCount?.count ?? 0,
        },
        apiHealth: getCricApiHealthSnapshot(),
        users: allUsers.map(sanitizeUser),
        tournaments: allTournaments,
        matches: allMatches,
        contests: allContests,
        scoringRules: rules,
        apiSyncLogs: recentSyncLogs,
        scoringLogs: recentScoringLogs,
        adminLogs: recentAdminLogs,
      });
    } catch (error) {
      console.error('Admin overview failed:', error);
      res.status(500).json({ error: 'Unable to load admin overview.' });
    }
  });

  app.get('/api/admin/cricapi/capabilities', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const result = await probeCricApiCapabilities();
      res.json(result);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Capability probe failed.',
      });
    }
  });

  app.post('/api/admin/cricapi/sync-matches', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const outcome = await syncMatchesFromCricApi();
      await logAdminAction(req.appUser!.id, 'sync_matches', 'cricapi', 'all', outcome);
      io.emit('dashboard:updated', {});
      res.json(outcome);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to sync matches from Cricket Data API.',
      });
    }
  });

  app.post('/api/admin/cricapi/sync-series/:seriesId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const sid = String(req.params.seriesId);
      const outcome = await syncSeriesDetailsToDb(sid);
      await logAdminAction(req.appUser!.id, 'sync_series', 'series', sid, outcome);
      io.emit('dashboard:updated', {});
      res.json(outcome);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Failed to sync series details.',
      });
    }
  });

  app.post('/api/admin/cricapi/sync-squad/:matchId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const matchId = Number(req.params.matchId);
    if (!Number.isInteger(matchId)) {
      res.status(400).json({ error: 'Invalid match ID.' });
      return;
    }
    try {
      const outcome = await syncMatchSquadToDb(matchId);
      await logAdminAction(req.appUser!.id, 'sync_squad', 'match', matchId, outcome);
      await emitMatchUpdate(matchId);
      res.json(outcome);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Failed to sync match squad.',
      });
    }
  });

  app.post('/api/admin/cricapi/sync-scorecard/:matchId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const matchId = Number(req.params.matchId);
    if (!Number.isInteger(matchId)) {
      res.status(400).json({ error: 'Invalid match ID.' });
      return;
    }
    try {
      const rules = await getScoringRules();
      const outcome = await syncMatchScorecardPointsToDb(matchId, rules);
      await recalculateMatchScores(matchId);
      await logAdminAction(req.appUser!.id, 'sync_scorecard', 'match', matchId, outcome);
      await emitMatchUpdate(matchId);
      res.json(outcome);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Failed to sync match scorecard.',
      });
    }
  });

  app.post('/api/admin/cricapi/sync-players', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const offset = Number(req.body?.offset ?? 0);
    const search = typeof req.body?.search === 'string' ? req.body.search.trim() : undefined;
    try {
      const outcome = await syncPlayersDirectoryToDb(offset, search);
      await logAdminAction(req.appUser!.id, 'sync_players', 'players', offset, outcome);
      res.json(outcome);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Failed to sync players directory.',
      });
    }
  });

  app.post('/api/admin/cricapi/sync-player/:providerPlayerId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const pid = String(req.params.providerPlayerId);
    try {
      const player = await syncPlayerDetailToDb(pid);
      await logAdminAction(req.appUser!.id, 'sync_player_info', 'player', pid);
      res.json({ player });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Failed to sync player details.',
      });
    }
  });

  app.get('/api/admin/matches/:matchId/squad', requireAuth, requireAdmin, async (req, res) => {
    const matchId = Number(req.params.matchId);
    if (!Number.isInteger(matchId)) {
      res.status(400).json({ error: 'Invalid match ID.' });
      return;
    }
    try {
      const rows = await db
        .select({ squad: matchSquads, player: players })
        .from(matchSquads)
        .innerJoin(players, eq(matchSquads.playerId, players.id))
        .where(eq(matchSquads.matchId, matchId));
      res.json({
        squad: rows.map((r) => ({
          id: r.squad.id,
          playerId: r.player.id,
          providerPlayerId: r.player.providerPlayerId,
          name: r.player.name,
          teamName: r.squad.teamName,
          teamShort: r.squad.teamShort,
          role: r.squad.role ?? r.player.role,
          credit: r.squad.credit,
          creditConfigured: r.squad.creditConfigured,
        })),
      });
    } catch (error) {
      console.error('Fetch admin squad failed:', error);
      res.status(500).json({ error: 'Unable to load match squad.' });
    }
  });

  app.patch('/api/admin/squad/:squadId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const squadId = Number(req.params.squadId);
    const schema = z.object({
      credit: z.number().min(5).max(12).optional(),
      role: z.enum(['WK', 'BAT', 'AR', 'BOWL']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(squadId) || !parsed.success) {
      res.status(400).json({ error: 'Provide valid credit (5.0–12.0) or role.' });
      return;
    }
    try {
      const updates: Partial<typeof matchSquads.$inferInsert> = {};
      if (parsed.data.credit !== undefined) {
        updates.credit = Math.round(parsed.data.credit * 10) / 10;
        updates.creditConfigured = true;
      }
      if (parsed.data.role !== undefined) {
        updates.role = parsed.data.role;
      }
      const [updated] = await db
        .update(matchSquads)
        .set(updates)
        .where(eq(matchSquads.id, squadId))
        .returning();
      await logAdminAction(req.appUser!.id, 'update_squad_player', 'match_squad', squadId, parsed.data);
      res.json({ squadPlayer: updated });
    } catch (error) {
      console.error('Update squad player failed:', error);
      res.status(500).json({ error: 'Failed to update squad player.' });
    }
  });

  app.put('/api/admin/scoring-rules', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const schema = z.object({
      runPoint: z.number().min(0).max(10),
      fourBonus: z.number().min(0).max(10),
      sixBonus: z.number().min(0).max(20),
      wicketPoint: z.number().min(5).max(60),
      catchPoint: z.number().min(0).max(30),
      runOutPoint: z.number().min(0).max(30),
      stumpingPoint: z.number().min(0).max(30),
      maidenOverPoint: z.number().min(0).max(30),
      srThreshold: z.number().min(80).max(250),
      srHighBonus: z.number().min(0).max(20),
      econThreshold: z.number().min(3).max(12),
      econLowBonus: z.number().min(0).max(20),
      captainMultiplier: z.number().min(1).max(3),
      viceCaptainMultiplier: z.number().min(1).max(2.5),
      maxCredits: z.number().min(50).max(150).default(100),
      maxPerTeam: z.number().int().min(4).max(10).default(7),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid scoring rule values.' });
      return;
    }
    try {
      const [updated] = await db
        .update(fantasyScoringRules)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(fantasyScoringRules.id, 'default'))
        .returning();

      const allMatches = await db.select({ id: matches.id }).from(matches);
      for (const m of allMatches) {
        await recalculateMatchScores(m.id);
      }
      await logAdminAction(req.appUser!.id, 'update_scoring_rules', 'scoring_rules', 'default', parsed.data);
      io.emit('dashboard:updated', {});
      res.json({ scoringRules: updated });
    } catch (error) {
      console.error('Update scoring rules failed:', error);
      res.status(500).json({ error: 'Failed to update scoring rules.' });
    }
  });

  app.post('/api/admin/matches/:id/recalculate', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const matchId = Number(req.params.id);
    if (!Number.isInteger(matchId)) {
      res.status(400).json({ error: 'Invalid match ID.' });
      return;
    }
    try {
      const result = await recalculateMatchScores(matchId);
      await logAdminAction(req.appUser!.id, 'recalculate_match', 'match', matchId, result);
      await emitMatchUpdate(matchId);
      res.json(result);
    } catch (error) {
      console.error('Recalculate error:', error);
      res.status(500).json({ error: 'Failed to recalculate match scores.' });
    }
  });

  app.post('/api/admin/contests', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const schema = z.object({
      matchId: z.number().int().positive(),
      title: z.string().min(3).max(60),
      category: z.enum(['practice', 'h2h', 'small', 'grand', 'private']),
      entryPoints: z.number().int().min(0).max(5000),
      prizePool: z.number().int().min(0).max(100000),
      maxSpots: z.number().int().min(2).max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid contest fields.' });
      return;
    }
    try {
      const [created] = await db
        .insert(contests)
        .values({
          ...parsed.data,
          prizeStructureJson: JSON.stringify(computePrizeDistribution(parsed.data.prizePool, parsed.data.maxSpots)),
          inviteCode: parsed.data.category === 'private' ? generateInviteCode('VIP') : null,
          isOfficial: true,
          filledSpots: 0,
          status: 'open',
        })
        .returning();
      await logAdminAction(req.appUser!.id, 'create_contest', 'contest', created.id, parsed.data);
      io.emit('dashboard:updated', { matchId: created.matchId });
      res.status(201).json({ contest: created });
    } catch (error) {
      console.error('Admin create contest error:', error);
      res.status(500).json({ error: 'Failed to create contest.' });
    }
  });

  app.post('/api/admin/matches/:id/publish', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const matchId = Number(req.params.id);
    if (!Number.isInteger(matchId)) {
      res.status(400).json({ error: 'Invalid match ID.' });
      return;
    }
    try {
      const outcome = await publishMatchResults(matchId, req.body?.resultSummary);
      await logAdminAction(req.appUser!.id, 'publish_results', 'match', matchId, outcome);
      io.emit('match:published', { matchId, ...outcome });
      await emitMatchUpdate(matchId);
      res.json(outcome);
    } catch (error) {
      console.error('Publish results error:', error);
      res.status(500).json({ error: 'Failed to publish match results.' });
    }
  });

  app.patch('/api/admin/users/:id/role', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const targetId = Number(req.params.id);
    const role = req.body?.role === 'admin' ? 'admin' : 'user';
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    try {
      const [updated] = await db
        .update(users)
        .set({ role })
        .where(eq(users.id, targetId))
        .returning();
      await logAdminAction(req.appUser!.id, 'change_user_role', 'user', targetId, { role });
      res.json({ user: sanitizeUser(updated) });
    } catch (error) {
      console.error('Admin update role error:', error);
      res.status(500).json({ error: 'Failed to update user role.' });
    }
  });

  // --- VITE DEV / STATIC PROD ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`FANTASY XI server listening on http://0.0.0.0:${port}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
