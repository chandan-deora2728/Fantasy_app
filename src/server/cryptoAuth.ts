import crypto from 'node:crypto';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const configured = (process.env['JWT_SECRET'] ?? '').trim();
  return configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64').toString('utf8');
}

export interface JwtClaims {
  sub: number;
  email: string;
  role: string;
  jti: string;
  iat: number;
  exp: number;
}

export function createJwtToken(params: {
  userId: number;
  email: string;
  role: string;
  ttlSeconds?: number;
}): { token: string; tokenHash: string; expiresAt: Date } {
  const ttl = params.ttlSeconds ?? 7 * 24 * 3600;
  const nowSec = Math.floor(Date.now() / 1000);
  const jti = crypto.randomBytes(16).toString('hex');
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: params.userId,
      email: params.email,
      role: params.role,
      jti,
      iat: nowSec,
      exp: nowSec + ttl,
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(signingInput).digest()
  );
  const token = `${signingInput}.${sig}`;
  return {
    token,
    tokenHash: hashSessionToken(jti),
    expiresAt: new Date((nowSec + ttl) * 1000),
  };
}

export function verifyJwtToken(token: string): JwtClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const signingInput = `${headerB64}.${payloadB64}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(signingInput).digest()
  );
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const claims = JSON.parse(base64UrlDecode(payloadB64)) as JwtClaims;
    if (!claims || typeof claims.sub !== 'number' || typeof claims.jti !== 'string') {
      return null;
    }
    if (typeof claims.exp !== 'number' || claims.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  return { rawToken, tokenHash };
}

export function generatePlayerCode(): string {
  const num = 1000 + crypto.randomInt(0, 8999);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const a = chars[crypto.randomInt(0, chars.length)];
  const b = chars[crypto.randomInt(0, chars.length)];
  return `FXI-${a}${b}${num}`;
}

export function generateResetCode(): string {
  return String(100000 + crypto.randomInt(0, 899999));
}

export function isConfiguredAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const envAdmin = (process.env['ADMIN_EMAIL'] ?? '').trim().toLowerCase();
  const defaultAdmin = 'chandan99832@gmail.com';
  return normalized === defaultAdmin || (envAdmin.length > 0 && normalized === envAdmin);
}
