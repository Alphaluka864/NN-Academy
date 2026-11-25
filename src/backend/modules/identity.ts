import crypto from 'crypto';
import { isDatabaseConfigured } from '../../db/index.ts';
import {
  UserRecord,
  getUserByUid,
  listUserSessionsByUserId,
  revokeSessionByRawToken,
  revokeUserSessionById,
  updateUserPreferences,
  updateUserProfileFields,
} from '../../db/users.ts';
import { fallbackSessions } from '../../middleware/auth.ts';
import { ForbiddenError, InfrastructureError, NotFoundError } from '../core/errors.ts';

export interface SessionProfileDto {
  id: number;
  uid: string;
  email: string;
  username?: string | null;
  displayName: string | null;
  role: string;
  status: string;
  preferences: Record<string, unknown>;
}

export interface UserSessionDto {
  id: string;
  userId: number;
  active: boolean;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export function toSessionProfileDto(user: UserRecord): SessionProfileDto {
  return {
    id: user.id,
    uid: user.uid,
    email: user.email,
    username: user.username ?? null,
    displayName: user.displayName,
    role: user.role,
    status: user.status ?? 'ACTIVE',
    preferences: user.preferencesJson ?? {},
  };
}

export async function getIdentityProfile(user: UserRecord): Promise<SessionProfileDto> {
  if (!isDatabaseConfigured()) {
    return toSessionProfileDto(user);
  }
  try {
    const fresh = await getUserByUid(user.uid);
    return toSessionProfileDto(fresh ?? user);
  } catch {
    throw new InfrastructureError('Unable to load user profile.', 503);
  }
}

export async function patchIdentityProfile(
  user: UserRecord,
  input: {
    displayName?: string | null;
    username?: string | null;
    preferences?: Record<string, unknown>;
  }
): Promise<SessionProfileDto> {
  if (!isDatabaseConfigured()) {
    if (input.displayName !== undefined) user.displayName = input.displayName;
    if (input.username !== undefined) user.username = input.username;
    if (input.preferences) {
      user.preferencesJson = { ...(user.preferencesJson ?? {}), ...input.preferences };
    }
    return toSessionProfileDto(user);
  }

  try {
    let latest: UserRecord | null = await getUserByUid(user.uid);
    if (!latest) throw new NotFoundError('User account not found.');

    if (input.displayName !== undefined || input.username !== undefined) {
      latest = await updateUserProfileFields(user.uid, {
        displayName: input.displayName,
        username: input.username,
      });
    }
    if (input.preferences) {
      const merged = { ...(latest?.preferencesJson ?? {}), ...input.preferences };
      latest = await updateUserPreferences(user.uid, merged);
    }
    if (!latest) throw new NotFoundError('User account not found.');
    return toSessionProfileDto(latest);
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    throw new InfrastructureError('Unable to update user profile.', 503);
  }
}

export async function patchUserPreferences(
  user: UserRecord,
  preferences: Record<string, unknown>
): Promise<SessionProfileDto> {
  return patchIdentityProfile(user, { preferences });
}

export async function listUserSessions(user: UserRecord): Promise<UserSessionDto[]> {
  const now = Date.now();
  if (!isDatabaseConfigured()) {
    return Array.from(fallbackSessions.values())
      .filter((s) => s.userId === user.id)
      .map((s) => ({
        id: s.id,
        userId: s.userId,
        active: !s.revokedAt && s.expiresAt.getTime() > now,
        expiresAt: s.expiresAt.toISOString(),
        revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
      }));
  }

  try {
    const rows = await listUserSessionsByUserId(user.id);
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      active: !r.revokedAt && r.expiresAt.getTime() > now,
      expiresAt: r.expiresAt.toISOString(),
      revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch {
    throw new InfrastructureError('Unable to list user sessions.', 503);
  }
}

export async function revokeUserSession(
  requester: UserRecord,
  sessionId: string
): Promise<void> {
  if (!isDatabaseConfigured()) {
    const match = Array.from(fallbackSessions.values()).find((s) => s.id === sessionId);
    if (!match) throw new NotFoundError('Session not found.');
    if (requester.role !== 'admin' && match.userId !== requester.id) {
      throw new ForbiddenError('Access denied: cannot revoke another user session.');
    }
    match.revokedAt = new Date();
    return;
  }

  try {
    const sessions = await listUserSessionsByUserId(requester.id);
    const owned = sessions.find((s) => s.id === sessionId);
    if (!owned && requester.role !== 'admin') {
      throw new ForbiddenError('Access denied: session not owned by current user.');
    }
    const revoked = await revokeUserSessionById(sessionId);
    if (!revoked) throw new NotFoundError('Session not found.');
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) throw error;
    throw new InfrastructureError('Unable to revoke session.', 503);
  }
}

export async function logoutCurrentSession(
  requester: UserRecord,
  rawToken?: string
): Promise<void> {
  if (!rawToken) return;
  if (!isDatabaseConfigured()) {
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const fb = fallbackSessions.get(tokenHash);
    if (fb) {
      fb.revokedAt = new Date();
    } else {
      fallbackSessions.set(tokenHash, {
        id: crypto.randomUUID(),
        userId: requester.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(),
        createdAt: new Date(),
      });
    }
    return;
  }
  await revokeSessionByRawToken(rawToken, requester.id);
}
