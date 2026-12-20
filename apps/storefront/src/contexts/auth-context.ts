import { createContext, useContext } from 'react';
import type { Profile } from '@store/shared';

export interface AuthUserSummary {
  id: string;
  email: string | null;
}

export interface AuthContextValue {
  user: AuthUserSummary | null;
  token: string | null;
  profile: Profile | null;
  loading: boolean;
  configured: boolean;
  /** True when running the local in-memory demo preview. */
  demoMode: boolean;
  signIn(email: string, password: string): Promise<void>;
  signUp(
    email: string,
    password: string,
    fullName: string,
  ): Promise<{ needsConfirmation: boolean }>;
  signOut(): Promise<void>;
  refreshProfile(): Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
