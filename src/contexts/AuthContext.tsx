import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';

export interface AcademySessionUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: string;
  preferences?: Record<string, unknown>;
}

interface AuthContextValue {
  firebaseUser: User | null;
  sessionUser: AcademySessionUser | null;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const DEFAULT_AUTH_CONTEXT: AuthContextValue = {
  firebaseUser: null,
  sessionUser: null,
  loading: false,
  authError: null,
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
  getAccessToken: async () => null,
  authFetch: (input, init) => fetch(input, init),
};

const AuthContext = createContext<AuthContextValue>(DEFAULT_AUTH_CONTEXT);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [sessionUser, setSessionUser] = useState<AcademySessionUser | null>(null);
  const [loading, setLoading] = useState<boolean>(typeof window !== 'undefined');
  const [authError, setAuthError] = useState<string | null>(null);
  const inMemoryTokenRef = useRef<string | null>(null);

  const syncBackendSession = useCallback(async (user: User) => {
    try {
      const token = await user.getIdToken();
      inMemoryTokenRef.current = token;
      const resp = await fetch('/api/v1/auth/session', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const data = (await resp.json()) as { user?: AcademySessionUser };
        if (data.user) {
          setSessionUser(data.user);
        }
      }
    } catch {
      // keep Firebase user state if session endpoint is momentarily unreachable
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await syncBackendSession(user);
      } else {
        inMemoryTokenRef.current = null;
        setSessionUser(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [syncBackendSession]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      if (cred.user) {
        await syncBackendSession(cred.user);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setAuthError(msg);
    }
  }, [syncBackendSession]);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    inMemoryTokenRef.current = null;
    setSessionUser(null);
    await signOut(auth);
  }, []);

  const getAccessToken = useCallback(async () => {
    if (!firebaseUser) return null;
    const fresh = await firebaseUser.getIdToken();
    inMemoryTokenRef.current = fresh;
    return fresh;
  }, [firebaseUser]);

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers ?? {});
      if (firebaseUser) {
        const token = inMemoryTokenRef.current || (await firebaseUser.getIdToken());
        inMemoryTokenRef.current = token;
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(input, { ...init, headers });
    },
    [firebaseUser]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        sessionUser,
        loading,
        authError,
        signInWithGoogle,
        signOutUser,
        getAccessToken,
        authFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
