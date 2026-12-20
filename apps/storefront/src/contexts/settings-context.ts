import { createContext, useContext } from 'react';
import type { StoreSettings } from '@store/shared';

export interface SettingsContextValue {
  settings: StoreSettings | null;
  loading: boolean;
  error: string | null;
  reload(): Promise<void>;
}

export const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used within SettingsProvider');
  return context;
}
