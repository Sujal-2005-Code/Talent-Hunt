'use client';

import * as React from 'react';
import { apiFetch } from '@/lib/api-client';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  roles?: string[];
  permissions?: string[];
  onboardingComplete?: boolean;
  status: string;
  createdAt: string;
}

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthMeResponse {
  success: true;
  data: AuthUser;
  timestamp: string;
}

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  isLoggingOut: boolean;
  refreshSession: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

const FALLBACK_AUTH_CONTEXT: AuthContextValue = {
  status: 'unauthenticated',
  user: null,
  isLoggingOut: false,
  refreshSession: async () => null,
  logout: async () => {},
};

async function fetchCurrentUser(): Promise<AuthUser | null> {
  try {
    const response = await apiFetch<AuthMeResponse>('/api/auth/me', {
      method: 'GET',
      cache: 'no-store',
    });
    return response.data;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<AuthStatus>('loading');
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);

  const refreshSession = React.useCallback(async (): Promise<AuthUser | null> => {
    const authenticatedUser = await fetchCurrentUser();
    setUser(authenticatedUser);
    setStatus(authenticatedUser ? 'authenticated' : 'unauthenticated');
    return authenticatedUser;
  }, []);

  React.useEffect(() => {
    let active = true;

    void fetchCurrentUser().then((authenticatedUser) => {
      if (!active) {
        return;
      }
      setUser(authenticatedUser);
      setStatus(authenticatedUser ? 'authenticated' : 'unauthenticated');
    });

    return () => {
      active = false;
    };
  }, []);

  const logout = React.useCallback(async (): Promise<void> => {
    if (isLoggingOut) {
      return;
    }
    setIsLoggingOut(true);
    try {
      await apiFetch<{ success: true; data: { loggedOut: true } }>('/api/auth/logout', {
        method: 'POST',
      });
    } finally {
      setUser(null);
      setStatus('unauthenticated');
      setIsLoggingOut(false);
    }
  }, [isLoggingOut]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isLoggingOut,
      refreshSession,
      logout,
    }),
    [status, user, isLoggingOut, refreshSession, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return React.useContext(AuthContext) ?? FALLBACK_AUTH_CONTEXT;
}
