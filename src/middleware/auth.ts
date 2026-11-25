import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isDatabaseConfigured } from '../db/index.ts';
import {
  UserRecord,
  UserRole,
  getOrCreateUser,
  isSessionTokenRevoked,
  recordUserSessionHash,
} from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken | { uid: string; email?: string; name?: string };
  dbUser?: UserRecord;
  correlationId?: string;
  sessionToken?: string;
}

export type TokenVerifierFn = (
  token: string
) => Promise<DecodedIdToken | { uid: string; email?: string; name?: string; role?: UserRole }>;

export type UserSyncFn = (uid: string, email: string, displayName?: string | null) => Promise<UserRecord>;

const fallbackUsersByUid = new Map<string, UserRecord>();
export const fallbackSessions = new Map<
  string,
  { id: string; userId: number; tokenHash: string; expiresAt: Date; revokedAt: Date | null; createdAt: Date }
>();
let fallbackSeq = 1;

function createFallbackUser(uid: string, email: string, displayName?: string | null, role?: UserRole): UserRecord {
  const existing = fallbackUsersByUid.get(uid);
  if (existing) {
    existing.email = email || existing.email;
    if (displayName !== undefined) existing.displayName = displayName;
    if (role) existing.role = role;
    existing.updatedAt = new Date();
    return existing;
  }
  const created: UserRecord = {
    id: fallbackSeq++,
    uid,
    email: email || `${uid}@academy.local`,
    displayName: displayName ?? null,
    role: role ?? 'learner',
    status: 'ACTIVE',
    preferencesJson: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  fallbackUsersByUid.set(uid, created);
  return created;
}

export function createAuthMiddleware(options?: {
  verifyToken?: TokenVerifierFn;
  syncUser?: UserSyncFn;
}) {
  const verifyToken: TokenVerifierFn =
    options?.verifyToken ?? ((token: string) => adminAuth.verifyIdToken(token));
  const syncUser: UserSyncFn =
    options?.syncUser ??
    (async (uid: string, email: string, displayName?: string | null) => {
      if (isDatabaseConfigured()) {
        return getOrCreateUser(uid, email, displayName);
      }
      return createFallbackUser(uid, email, displayName);
    });

  const resolveBearerUser = async (authHeader: string | undefined) => {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return null;
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    if (isDatabaseConfigured()) {
      const revoked = await isSessionTokenRevoked(token);
      if (revoked) {
        throw Object.assign(new Error('Session has been revoked.'), { status: 401 });
      }
    } else {
      const fb = fallbackSessions.get(tokenHash);
      if (fb?.revokedAt) {
        throw Object.assign(new Error('Session has been revoked.'), { status: 401 });
      }
    }

    const decoded = await verifyToken(token);
    const email = typeof decoded.email === 'string' ? decoded.email : `${decoded.uid}@academy.local`;
    const displayName =
      'name' in decoded && typeof decoded.name === 'string' ? decoded.name : null;
    const dbUser = await syncUser(decoded.uid, email, displayName);
    if (
      'role' in decoded &&
      typeof decoded.role === 'string' &&
      (Boolean(options?.verifyToken) || !isDatabaseConfigured())
    ) {
      dbUser.role = decoded.role;
    }
    if (dbUser.status === 'SUSPENDED' || dbUser.status === 'DISABLED') {
      throw Object.assign(new Error(`Account is ${dbUser.status.toLowerCase()}.`), { status: 403 });
    }

    if (isDatabaseConfigured()) {
      await recordUserSessionHash(dbUser.id, token, 120).catch(() => {});
    } else if (!fallbackSessions.has(tokenHash)) {
      fallbackSessions.set(tokenHash, {
        id: crypto.randomUUID(),
        userId: dbUser.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 120 * 60_000),
        revokedAt: null,
        createdAt: new Date(),
      });
    }

    return { decoded, dbUser, token };
  };

  const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Unauthorized: Missing Bearer token.',
        code: 'UNAUTHORIZED',
        correlationId: req.correlationId,
        meta: { request_id: req.correlationId ?? null },
      });
      return;
    }

    try {
      const resolved = await resolveBearerUser(authHeader);
      if (!resolved) {
        res.status(401).json({
          error: 'Unauthorized: Empty Bearer token.',
          code: 'UNAUTHORIZED',
          correlationId: req.correlationId,
          meta: { request_id: req.correlationId ?? null },
        });
        return;
      }
      req.user = resolved.decoded;
      req.dbUser = resolved.dbUser;
      req.sessionToken = resolved.token;
      next();
    } catch (error: unknown) {
      const status =
        error && typeof error === 'object' && 'status' in error && (error as { status: number }).status === 403
          ? 403
          : 401;
      console.error('Error verifying authentication token:', error);
      res.status(status).json({
        error: status === 403 ? 'Forbidden: Account suspended or disabled.' : 'Unauthorized: Invalid or revoked token.',
        code: status === 403 ? 'FORBIDDEN' : 'UNAUTHORIZED',
        correlationId: req.correlationId,
        meta: { request_id: req.correlationId ?? null },
      });
    }
  };

  const optionalAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next();
      return;
    }
    try {
      const resolved = await resolveBearerUser(authHeader);
      if (resolved) {
        req.user = resolved.decoded;
        req.dbUser = resolved.dbUser;
        req.sessionToken = resolved.token;
      }
      next();
    } catch (error) {
      const status =
        error && typeof error === 'object' && 'status' in error && (error as { status: number }).status === 403
          ? 403
          : 401;
      console.error('Optional auth token invalid:', error);
      res.status(status).json({
        error:
          status === 403
            ? 'Forbidden: Account suspended or disabled.'
            : 'Unauthorized: Invalid or revoked Bearer token.',
        code: status === 403 ? 'FORBIDDEN' : 'UNAUTHORIZED',
        correlationId: req.correlationId,
        meta: { request_id: req.correlationId ?? null },
      });
    }
  };

  const requireRole = (...allowedRoles: UserRole[]) => {
    return (req: AuthRequest, res: Response, next: NextFunction) => {
      if (!req.dbUser) {
        res.status(401).json({
          error: 'Unauthorized: Authentication required.',
          code: 'UNAUTHORIZED',
          correlationId: req.correlationId,
        });
        return;
      }
      if (!allowedRoles.includes(req.dbUser.role as UserRole)) {
        res.status(403).json({
          error: `Forbidden: Requires role [${allowedRoles.join(', ')}].`,
          code: 'FORBIDDEN',
          correlationId: req.correlationId,
        });
        return;
      }
      next();
    };
  };

  return { requireAuth, optionalAuth, requireRole };
}

const defaultMiddleware = createAuthMiddleware();
export const requireAuth = defaultMiddleware.requireAuth;
export const optionalAuth = defaultMiddleware.optionalAuth;
export const requireRole = defaultMiddleware.requireRole;
