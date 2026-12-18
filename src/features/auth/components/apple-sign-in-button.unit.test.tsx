import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { AppleSignInButton } from './apple-sign-in-button';

const mockSignInAsync = jest.fn();
const mockSignInWithIdToken = jest.fn();
const mockUpdateUser = jest.fn();
const mockReplace = jest.fn();

jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: () => Promise.resolve(true),
  signInAsync: (...args: unknown[]) => mockSignInAsync(...args),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  AppleAuthenticationButtonType: { CONTINUE: 1 },
  AppleAuthenticationButtonStyle: { WHITE: 0 },
  AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text onPress={onPress}>apple</Text>;
  },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => 'raw-nonce',
  digestStringAsync: (_algorithm: string, value: string) => Promise.resolve(`sha256(${value})`),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
jest.mock('@/shared/lib/supabase/client', () => ({
  supabase: { auth: { signInWithIdToken: (...a: unknown[]) => mockSignInWithIdToken(...a), updateUser: (...a: unknown[]) => mockUpdateUser(...a) } },
}));
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../redirects', () => ({ storePendingRedirectTo: jest.fn(), consumePendingRedirectTo: () => '/(protected)/(tabs)' }));

jest.setTimeout(60000);

describe('AppleSignInButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSignInWithIdToken.mockResolvedValue({ error: null });
    mockUpdateUser.mockResolvedValue({ error: null });
  });

  it('sends Apple the hashed nonce and Supabase the raw one, saves the name, then goes home', async () => {
    mockSignInAsync.mockResolvedValue({ identityToken: 'token', fullName: { givenName: 'Rita', familyName: 'Silva' } });
    await render(<AppleSignInButton />);
    await fireEvent.press(await screen.findByText('apple'));

    expect(mockSignInAsync).toHaveBeenCalledWith(expect.objectContaining({ nonce: 'sha256(raw-nonce)' }));
    expect(mockSignInWithIdToken).toHaveBeenCalledWith({ provider: 'apple', token: 'token', nonce: 'raw-nonce' });
    expect(mockUpdateUser).toHaveBeenCalledWith({ data: { full_name: 'Rita Silva', given_name: 'Rita', family_name: 'Silva' } });
    expect(mockReplace).toHaveBeenCalledWith('/(protected)/(tabs)');
  });

  it('does nothing when the person cancels', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockSignInAsync.mockRejectedValue({ code: 'ERR_REQUEST_CANCELED' });
    await render(<AppleSignInButton />);
    await fireEvent.press(await screen.findByText('apple'));

    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it('reports a failed sign-in', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSignInAsync.mockResolvedValue({ identityToken: 'token', fullName: null });
    mockSignInWithIdToken.mockResolvedValue({ error: new Error('provider disabled') });
    await render(<AppleSignInButton />);
    await fireEvent.press(await screen.findByText('apple'));

    expect(alert).toHaveBeenCalledWith('auth.appleSignInErrorTitle', 'auth.appleSignInErrorMessage');
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
