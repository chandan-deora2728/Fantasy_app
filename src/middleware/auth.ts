import type { Request, Response, NextFunction } from 'express';
import { eq, gt, and } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import {
  sessions,
  users,
  userProfiles,
  virtualRewards,
  userBadges,
} from '../db/schema.ts';
import {
  generatePlayerCode,
  hashSessionToken,
  isConfiguredAdminEmail,
  verifyJwtToken,
} from '../server/cryptoAuth.ts';

export type PublicUser = {
  id: number;
  uid: string;
  email: string;
  username: string;
  playerCode: string;
  avatarUrl: string | null;
  role: string;
  pointsBalance: number;
  pointsEarned: number;
  pointsUsed: number;
  lastDailyClaim: string | null;
  createdAt: Date;
};

export interface AuthRequest extends Request {
  appUser?: PublicUser;
}

export function sanitizeUser(row: typeof users.$inferSelect): PublicUser {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    username: row.username,
    playerCode: row.playerCode,
    avatarUrl: row.avatarUrl,
    role: row.role,
    pointsBalance: row.pointsBalance,
    pointsEarned: row.pointsEarned,
    pointsUsed: row.pointsUsed,
    lastDailyClaim: row.lastDailyClaim,
    createdAt: row.createdAt,
  };
}

async function resolveUserFromToken(token: string): Promise<PublicUser | null> {
  // 1) Try server-signed HS256 JWT with revocable jti stored SHA-256 hashed in PostgreSQL
  const claims = verifyJwtToken(token);
  if (claims) {
    const tokenHash = hashSessionToken(claims.jti);
    const rows = await db
      .select({ user: users })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
      .limit(1);
    if (rows.length > 0) {
      return sanitizeUser(rows[0].user);
    }
    return null;
  }

  // 2) Try legacy opaque 64-hex session token
  if (token.length === 64 && /^[a-f0-9]+$/i.test(token)) {
    const tokenHash = hashSessionToken(token);
    const rows = await db
      .select({ user: users })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
      .limit(1);
    if (rows.length > 0) {
      return sanitizeUser(rows[0].user);
    }
    return null;
  }

  // 3) Try Firebase Auth ID token (Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const uid = decoded.uid;
    const email = (decoded.email ?? `${uid}@google.local`).toLowerCase();
    const displayName = decoded.name ?? email.split('@')[0] ?? 'Manager';
    const role = isConfiguredAdminEmail(email) ? 'admin' : 'user';

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      const updated = existing[0];
      await db
        .insert(userProfiles)
        .values({ userId: updated.id })
        .onConflictDoNothing();
      if (role === 'admin' && updated.role !== 'admin') {
        const [promoted] = await db
          .update(users)
          .set({ role: 'admin' })
          .where(eq(users.id, updated.id))
          .returning();
        return sanitizeUser(promoted);
      }
      return sanitizeUser(updated);
    }

    const byEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (byEmail.length > 0) {
      const [linked] = await db
        .update(users)
        .set({
          uid,
          avatarUrl: decoded.picture ?? byEmail[0].avatarUrl,
          role: role === 'admin' ? 'admin' : byEmail[0].role,
        })
        .where(eq(users.id, byEmail[0].id))
        .returning();
      await db
        .insert(userProfiles)
        .values({ userId: linked.id })
        .onConflictDoNothing();
      return sanitizeUser(linked);
    }

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        username: displayName.slice(0, 28),
        playerCode: generatePlayerCode(),
        avatarUrl: decoded.picture ?? null,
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
      description: 'Joined FANTASY XI and received starter virtual points.',
    });

    return sanitizeUser(created);
  } catch {
    return null;
  }
}

export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token) {
      try {
        const user = await resolveUserFromToken(token);
        if (user) req.appUser = user;
      } catch (err) {
        console.error('Optional auth lookup error:', err);
      }
    }
  }
  next();
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  try {
    const user = await resolveUserFromToken(token);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      return;
    }
    req.appUser = user;
    next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    res.status(500).json({ error: 'Unable to verify authentication right now.' });
  }
}

export function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.appUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.appUser.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}
