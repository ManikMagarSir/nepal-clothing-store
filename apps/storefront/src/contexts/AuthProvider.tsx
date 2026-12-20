import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiRequest, ApiError } from '../lib/api';
import type { AuthSession, Profile } from '@store/shared';
import { AuthContext, type AuthContextValue, type AuthUserSummary } from './auth-context';

const TOKEN_STORAGE_KEY = 'nepal-clothing-store-auth-token-v1';

function loadStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Storage may be unavailable; the in-memory session still works for this tab.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const demoMode = import.meta.env.VITE_DEMO_AUTH === 'true';
  const [token, setToken] = useState<string | null>(() => loadStoredToken());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(Boolean(token));

  const clearSession = useCallback(() => {
    storeToken(null);
    setToken(null);
    setProfile(null);
  }, []);

  const loadProfile = useCallback(
    async (accessToken: string) => {
      try {
        const data = await apiRequest<{ profile: Profile }>('/api/me', { token: accessToken });
        setProfile(data.profile);
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clearSession();
        } else {
          setProfile(null);
        }
      }
    },
    [clearSession],
  );

  useEffect(() => {
    if (!token) {
      setProfile(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    apiRequest<{ profile: Profile }>('/api/me', { token })
      .then((data) => {
        if (active) setProfile(data.profile);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clearSession();
        } else {
          setProfile(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, clearSession]);

  const applySession = useCallback((session: AuthSession) => {
    storeToken(session.token);
    setProfile({ ...session.profile, email: session.user.email ?? undefined });
    setToken(session.token);
  }, []);

  const user = useMemo<AuthUserSummary | null>(() => {
    if (!token || !profile) return null;
    return { id: profile.id, email: profile.email ?? null };
  }, [token, profile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      profile,
      loading,
      configured: true,
      demoMode,
      async signIn(email, password) {
        const session = await apiRequest<AuthSession>('/api/auth/login', {
          method: 'POST',
          body: { email: email.trim(), password },
        });
        applySession(session);
      },
      async signUp(email, password, fullName) {
        const session = await apiRequest<AuthSession>('/api/auth/register', {
          method: 'POST',
          body: { email: email.trim(), password, full_name: fullName.trim() },
        });
        applySession(session);
        return { needsConfirmation: false };
      },
      async signOut() {
        clearSession();
      },
      async refreshProfile() {
        if (token) await loadProfile(token);
      },
    }),
    [user, token, profile, loading, demoMode, applySession, clearSession, loadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
