import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { StoreSettings } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { SettingsContext, type SettingsContextValue } from './settings-context';

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ settings: StoreSettings }>('/api/settings');
      setSettings(data.settings);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const value = useMemo<SettingsContextValue>(
    () => ({ settings, loading, error, reload }),
    [settings, loading, error, reload],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
