import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { UnleashClient } from 'unleash-proxy-client';
import { DEFAULT_FLAGS, type FeatureFlagKey } from '../services/FeatureService';

type FeatureFlagContextValue = {
  isEnabled: (key: FeatureFlagKey) => boolean;
  ready: boolean;
};

const FeatureFlagContext = createContext<FeatureFlagContextValue>({
  isEnabled: (key) => DEFAULT_FLAGS[key],
  ready: false,
});

// Reads Unleash proxy URL/client key from .env (EXPO_PUBLIC_UNLEASH_URL,
// EXPO_PUBLIC_UNLEASH_CLIENT_KEY - see item 45). Falls back to
// DEFAULT_FLAGS (local fallback) if those aren't set or the client
// fails to start, so a missing Unleash proxy never crashes the app.
const UNLEASH_URL = process.env.EXPO_PUBLIC_UNLEASH_URL;
const UNLEASH_CLIENT_KEY = process.env.EXPO_PUBLIC_UNLEASH_CLIENT_KEY;
const UNLEASH_CONFIGURED = Boolean(UNLEASH_URL && UNLEASH_CLIENT_KEY);

export function FeatureFlagProvider({ children }: PropsWithChildren) {
  const [client, setClient] = useState<UnleashClient | null>(null);
  // Without Unleash the local fallback flags are ready at once.
  const [ready, setReady] = useState(!UNLEASH_CONFIGURED);

  useEffect(() => {
    const url = UNLEASH_URL;
    const clientKey = UNLEASH_CLIENT_KEY;

    if (!url || !clientKey) {
      console.warn('[Kintally] Unleash env vars missing, using local fallback flags.');
      return;
    }

    const unleash = new UnleashClient({
      url,
      clientKey,
      appName: 'Kintally',
      refreshInterval: 30,
    });

    unleash.on('ready', () => setReady(true));
    unleash.on('error', (err: unknown) => console.warn('[Kintally] Unleash error, using local fallback:', err));
    unleash.start();
    // Subscribing to the Unleash SDK, an outside system: an effect is the right place.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setClient(unleash);

    return () => unleash.stop();
  }, []);

  function isEnabled(key: FeatureFlagKey): boolean {
    if (!client || !ready) return DEFAULT_FLAGS[key];
    try {
      return client.isEnabled(key);
    } catch {
      return DEFAULT_FLAGS[key];
    }
  }

  return <FeatureFlagContext.Provider value={{ isEnabled, ready }}>{children}</FeatureFlagContext.Provider>;
}

export function useFeatureFlag(key: FeatureFlagKey): boolean {
  return useContext(FeatureFlagContext).isEnabled(key);
}
