import { act, renderHook } from '@testing-library/react-native';

import i18n from '@/config/i18n';
import { AUTH_ACCESS_ALLOWLIST, DEMO_EMAIL } from '@/features/auth/access';
import { supabase } from '@/shared/lib/supabase/client';
import { useSession } from '@/shared/session';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { usePrivacyStore } from '@/stores/privacyStore';
import { useThemeStore } from '@/stores/themeStore';

import { AuthProvider, useAuth } from './AuthProvider';

jest.mock('@/shared/lib/supabase/client', () => ({
  supabase: {
    auth: { getSession: jest.fn(), getClaims: jest.fn(), onAuthStateChange: jest.fn(), signOut: jest.fn() },
  },
}));
jest.mock('@/shared/session', () => ({ useSession: jest.fn() }));
jest.mock('expo-linking', () => ({
  getInitialURL: jest.fn(() => Promise.resolve(null)),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));

const auth = supabase.auth as unknown as Record<string, jest.Mock>;
const REAL_EMAIL = AUTH_ACCESS_ALLOWLIST[1];

async function signedIn(email: string) {
  const session = { user: { id: `id-${email}`, email } };
  let emit: (event: string, next: unknown) => void = () => {};
  auth.getSession.mockResolvedValue({ data: { session }, error: null });
  auth.getClaims.mockResolvedValue({ data: { claims: { sub: session.user.id } }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
  auth.onAuthStateChange.mockImplementation((callback) => {
    emit = callback;
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  });
  const profile = { id: session.user.id, locale: 'en', theme: 'system', preferred_currency: 'EUR' };
  (useSession as jest.Mock).mockImplementation((userId: string | null) => ({
    profile: userId ? profile : null, householdId: userId ? 'h1' : null, loading: false, error: false,
  }));

  const view = await renderHook(() => useAuth(), { wrapper: AuthProvider });
  await act(async () => emit('SIGNED_IN', session));
  return view.result;
}

beforeEach(() => {
  usePreferencesStore.getState().setLanguage('pt');
  useThemeStore.setState({ mode: 'dark' });
  usePrivacyStore.setState({ hideValues: true });
});

test('the demo keeps the visitor\'s language and theme, and shows its amounts', async () => {
  const result = await signedIn(DEMO_EMAIL);

  expect(result.current.isDemo).toBe(true);
  expect(usePreferencesStore.getState().language).toBe('pt');
  expect(useThemeStore.getState().mode).toBe('dark');
  expect(usePrivacyStore.getState().hideValues).toBe(false);
});

test('the demo\'s settings show the language a first-time visitor reads the app in', async () => {
  await i18n.changeLanguage('pt');
  usePreferencesStore.setState({ language: 'en' }); // nothing stored yet
  await signedIn(DEMO_EMAIL);

  expect(usePreferencesStore.getState().language).toBe('pt');
});

test('a normal account applies its own language and theme, and starts hidden', async () => {
  usePrivacyStore.setState({ hideValues: false });
  const result = await signedIn(REAL_EMAIL);

  expect(result.current.isDemo).toBe(false);
  expect(usePreferencesStore.getState().language).toBe('en');
  expect(useThemeStore.getState().mode).toBe('system');
  expect(usePrivacyStore.getState().hideValues).toBe(true);
});

test('leaving the demo ends only this visitor\'s session', async () => {
  const result = await signedIn(DEMO_EMAIL);
  await act(() => result.current.logout());

  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
});

test('a normal sign-out is unchanged', async () => {
  const result = await signedIn(REAL_EMAIL);
  await act(() => result.current.logout());

  expect(auth.signOut).toHaveBeenCalledWith();
});
