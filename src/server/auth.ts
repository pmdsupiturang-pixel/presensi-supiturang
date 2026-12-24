import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq, and, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { sessions, users } from '../db/schema.ts';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function normalizePasswordInput(raw: string): string {
  return raw;
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface SessionUser {
  id: number;
  username: string;
  email: string | null;
  fullName: string;
  nrp: string | null;
  positionKey: string;
  positionLabel: string;
  role: 'admin' | 'perangkat';
  mustChangePassword: boolean;
  isActive: boolean;
  avatarMediaId: string | null;
}

export interface AuthRequest extends Request {
  user?: SessionUser;
  sessionTokenHash?: string;
}

export async function createSession(userId: number): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    tokenHash,
    userId,
    expiresAt,
  });

  return { token, expiresAt };
}

export async function revokeSession(tokenHash: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export async function resolveUserFromToken(token: string): Promise<{ user: SessionUser; tokenHash: string } | null> {
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      fullName: users.fullName,
      nrp: users.nrp,
      positionKey: users.positionKey,
      positionLabel: users.positionLabel,
      role: users.role,
      mustChangePassword: users.mustChangePassword,
      isActive: users.isActive,
      avatarMediaId: users.avatarMediaId,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  if (rows.length === 0) return null;
  const u = rows[0];
  if (!u.isActive) return null;

  return {
    user: {
      ...u,
      role: u.role === 'admin' ? 'admin' : 'perangkat',
    },
    tokenHash,
  };
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk kembali.' });
    return;
  }
  try {
    const resolved = await resolveUserFromToken(token);
    if (!resolved) {
      res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' });
      return;
    }
    req.user = resolved.user;
    req.sessionTokenHash = resolved.tokenHash;
    next();
  } catch (err) {
    console.error('Session verification error:', err);
    res.status(500).json({ error: 'Gagal memverifikasi sesi.' });
  }
}

export function requirePasswordChanged(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  if (req.user.mustChangePassword) {
    res.status(403).json({
      error: 'Anda wajib mengganti kata sandi awal sebelum mengakses fitur ini.',
      code: 'MUST_CHANGE_PASSWORD',
    });
    return;
  }
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  if (req.user.mustChangePassword) {
    res.status(403).json({
      error: 'Anda wajib mengganti kata sandi awal terlebih dahulu.',
      code: 'MUST_CHANGE_PASSWORD',
    });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak. Fitur ini hanya untuk Admin Pemerintah Desa.' });
    return;
  }
  next();
}
