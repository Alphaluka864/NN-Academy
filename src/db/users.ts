import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { roles, userRoles, users, userSessions } from './schema.ts';

export type UserRole = 'learner' | 'instructor' | 'admin';

export interface UserRecord {
  id: number;
  publicId?: string;
  uid: string;
  email: string;
  username?: string | null;
  displayName: string | null;
  role: string;
  status?: string;
  emailVerifiedAt?: Date | null;
  preferencesJson: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt: Date;
}

const ROLE_NAME_MAP: Record<UserRole, string> = {
  learner: 'LEARNER',
  instructor: 'INSTRUCTOR',
  admin: 'ADMINISTRATOR',
};

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<UserRecord> {
  try {
    const safeEmail = email || `${uid}@academy.local`;
    const result = await db
      .insert(users)
      .values({
        uid,
        email: safeEmail,
        displayName: displayName ?? null,
        role: 'learner',
        status: 'ACTIVE',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: safeEmail,
          ...(displayName !== undefined ? { displayName } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    const user = result[0];

    // Keep normalized user_roles table synchronized if catalog roles are present
    const normalizedRoleName =
      ROLE_NAME_MAP[(user.role as UserRole) ?? 'learner'] ?? 'LEARNER';
    const roleRows = await db
      .select()
      .from(roles)
      .where(eq(roles.name, normalizedRoleName))
      .limit(1);
    if (roleRows[0]) {
      await db
        .insert(userRoles)
        .values({
          userId: user.id,
          roleId: roleRows[0].id,
        })
        .onConflictDoNothing();
    }

    return user;
  } catch (error) {
    console.error('Database query failed (getOrCreateUser):', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function getUserByUid(uid: string): Promise<UserRecord | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed (getUserByUid):', error);
    throw new Error('Failed to look up user profile.', { cause: error });
  }
}

export async function getUserById(id: number): Promise<UserRecord | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed (getUserById):', error);
    throw new Error('Failed to look up user by ID.', { cause: error });
  }
}

export async function updateUserPreferences(
  uid: string,
  preferences: Record<string, unknown>
): Promise<UserRecord | null> {
  try {
    const rows = await db
      .update(users)
      .set({
        preferencesJson: preferences,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning();
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed (updateUserPreferences):', error);
    throw new Error('Failed to update user preferences.', { cause: error });
  }
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function recordUserSessionHash(
  userId: number,
  rawToken: string,
  ttlMinutes = 60
): Promise<{ id: string; expiresAt: Date }> {
  const sessionTokenHash = hashSessionToken(rawToken);
  const existing = await db
    .select()
    .from(userSessions)
    .where(eq(userSessions.sessionTokenHash, sessionTokenHash))
    .limit(1);
  if (existing[0]) {
    return { id: existing[0].id, expiresAt: existing[0].expiresAt };
  }
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);
  const [inserted] = await db
    .insert(userSessions)
    .values({
      userId,
      sessionTokenHash,
      expiresAt,
    })
    .returning();
  return { id: inserted.id, expiresAt: inserted.expiresAt };
}

export async function isSessionTokenRevoked(rawToken: string): Promise<boolean> {
  const sessionTokenHash = hashSessionToken(rawToken);
  const rows = await db
    .select({ revokedAt: userSessions.revokedAt })
    .from(userSessions)
    .where(eq(userSessions.sessionTokenHash, sessionTokenHash))
    .limit(1);
  return Boolean(rows[0]?.revokedAt);
}

export async function listUserSessionsByUserId(userId: number) {
  const rows = await db
    .select({
      id: userSessions.id,
      userId: userSessions.userId,
      expiresAt: userSessions.expiresAt,
      revokedAt: userSessions.revokedAt,
      createdAt: userSessions.createdAt,
    })
    .from(userSessions)
    .where(eq(userSessions.userId, userId));
  return rows;
}

export async function revokeUserSessionById(sessionId: string) {
  const rows = await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(eq(userSessions.id, sessionId))
    .returning({
      id: userSessions.id,
      userId: userSessions.userId,
      revokedAt: userSessions.revokedAt,
    });
  return rows[0] ?? null;
}

export async function revokeSessionByRawToken(rawToken: string, userId: number): Promise<boolean> {
  const sessionTokenHash = hashSessionToken(rawToken);
  const existing = await db
    .select()
    .from(userSessions)
    .where(eq(userSessions.sessionTokenHash, sessionTokenHash))
    .limit(1);
  if (existing[0]) {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.id, existing[0].id));
    return true;
  }
  await db.insert(userSessions).values({
    userId,
    sessionTokenHash,
    expiresAt: new Date(Date.now() + 60 * 60_000),
    revokedAt: new Date(),
  });
  return true;
}

export async function updateUserProfileFields(
  uid: string,
  updates: { displayName?: string | null; username?: string | null }
): Promise<UserRecord | null> {
  const rows = await db
    .update(users)
    .set({
      ...(updates.displayName !== undefined ? { displayName: updates.displayName } : {}),
      ...(updates.username !== undefined ? { username: updates.username } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.uid, uid))
    .returning();
  return rows[0] ?? null;
}

export async function listAllUsers(limit = 50): Promise<UserRecord[]> {
  return db.select().from(users).limit(Math.max(1, Math.min(100, limit)));
}

export async function updateUserAccountStatus(
  userId: number,
  status: 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED' | 'DISABLED'
): Promise<UserRecord | null> {
  const rows = await db
    .update(users)
    .set({ status, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  return rows[0] ?? null;
}
