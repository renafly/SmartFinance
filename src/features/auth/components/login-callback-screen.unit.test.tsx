import { render, waitFor } from '@testing-library/react-native';

import { LoginCallbackScreen } from './login-callback-screen';

const mockAlert = jest.fn();
const mockReplace = jest.fn();

jest.mock('expo-linking', () => ({ useURL: () => 'kintally://login-callback' }));
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/theme/ThemeProvider', () => ({ useTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }) }));
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ session: null }) }));
jest.mock('@/providers/ModalProvider', () => ({ useDialog: () => ({ alert: mockAlert }) }));
jest.mock('@/features/auth/redirects', () => ({ consumePendingRedirectTo: () => '/' }));
jest.mock('@/shared/lib/supabase/client', () => ({
  supabase: { auth: { setSession: jest.fn(), exchangeCodeForSession: jest.fn() } },
}));

describe('LoginCallbackScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('explains a failed sign-in with the in-app dialog (Alert.alert is a no-op on web)', async () => {
    await render(<LoginCallbackScreen />);

    await waitFor(() =>
      expect(mockAlert).toHaveBeenCalledWith({
        title: 'auth.googleSignInErrorTitle',
        message: 'auth.googleCallbackErrorMessage',
      }),
    );
    expect(mockReplace).toHaveBeenCalledWith('/(auth)/login');
  });
});
