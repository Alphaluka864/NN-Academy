import { AuthFetchFn, apiRequest } from './client';

export interface UserSessionSummary {
  id: string;
  userId: number;
  active: boolean;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface UserIdentityProfile {
  id: number;
  uid: string;
  email: string;
  username?: string | null;
  displayName: string | null;
  role: string;
  status: string;
  preferences: Record<string, unknown>;
}

export async function fetchCurrentAuthUser(authFetch: AuthFetchFn) {
  const res = await apiRequest<{ user: UserIdentityProfile }>(authFetch, '/api/v1/auth/me');
  return res.data.user;
}

export async function logoutCurrentAuthSession(authFetch: AuthFetchFn) {
  const res = await apiRequest<{ loggedOut: boolean }>(authFetch, '/api/v1/auth/logout', {
    method: 'POST',
  });
  return res.data;
}

export async function listMySessions(authFetch: AuthFetchFn) {
  const res = await apiRequest<UserSessionSummary[]>(authFetch, '/api/v1/auth/sessions');
  return res.data;
}

export async function revokeMySession(authFetch: AuthFetchFn, sessionId: string) {
  const res = await apiRequest<{ revoked: boolean; sessionId: string }>(
    authFetch,
    `/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE' }
  );
  return res.data;
}

export async function updateMyProfile(
  authFetch: AuthFetchFn,
  patch: {
    displayName?: string | null;
    username?: string | null;
    preferences?: Record<string, unknown>;
  }
) {
  const res = await apiRequest<{ user: UserIdentityProfile }>(authFetch, '/api/v1/users/me', {
    method: 'PATCH',
    json: patch,
  });
  return res.data.user;
}
