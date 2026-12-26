import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import i18n from '@/config/i18n';
import { queryClient } from '@/config/queryClient';
import { AuthService } from '@/services/AuthService';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { DemoButton } from './demo-button';

const mockAuth = { session: null as object | null, isDemo: false, restoring: false };
const mockDialog = { confirm: jest.fn(), alert: jest.fn() };
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => mockAuth }));
jest.mock('@/providers/ModalProvider', () => ({ useDialog: () => mockDialog }));
jest.mock('@/services/AuthService', () => ({ AuthService: { signInAsDemo: jest.fn() } }));
jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));

const signIn = AuthService.signInAsDemo as jest.Mock;
const HOME = '/(protected)/(tabs)';

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  Object.assign(mockAuth, { session: null, isDemo: false, restoring: false });
  signIn.mockResolvedValue(undefined);
  mockDialog.alert.mockResolvedValue(undefined);
});

const show = () => render(<ThemeProvider><DemoButton /></ThemeProvider>);
const press = () => act(async () => fireEvent.press(screen.getByRole('button')));

test('signs in, then opens the app', async () => {
  await show();
  await press();

  expect(signIn).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith(HOME);
});

test('shows that it is opening and ignores a second press', async () => {
  let finish = () => {};
  signIn.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
  await show();
  await press();

  expect(screen.getByText('Opening the demo…')).toBeTruthy();
  expect(screen.getByRole('button')).toBeDisabled();
  await press();
  expect(signIn).toHaveBeenCalledTimes(1);

  await act(async () => finish());
  expect(screen.getByText('Try the demo')).toBeTruthy();
});

test('says so when the demo does not open, and stays on the page', async () => {
  signIn.mockRejectedValue(new Error('demo_unavailable'));
  await show();
  await press();

  expect(mockDialog.alert).toHaveBeenCalledWith({
    title: 'The demo didn\'t open',
    message: 'Check your connection and try again.',
  });
  expect(router.replace).not.toHaveBeenCalled();
});

test('asks before replacing a real account, and cancelling changes nothing', async () => {
  mockAuth.session = {};
  mockDialog.confirm.mockResolvedValue(false);
  await show();
  await press();

  expect(mockDialog.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Leave your account?' }));
  expect(signIn).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
});

test('drops the real account\'s loaded data when it opens the demo instead', async () => {
  mockAuth.session = {};
  mockDialog.confirm.mockResolvedValue(true);
  queryClient.setQueryData(['private'], 'real data');
  await show();
  await press();

  expect(queryClient.getQueryData(['private'])).toBeUndefined();
  expect(router.replace).toHaveBeenCalledWith(HOME);
});

test('goes straight in when the demo is already open', async () => {
  Object.assign(mockAuth, { session: {}, isDemo: true });
  await show();
  await press();

  expect(signIn).not.toHaveBeenCalled();
  expect(router.replace).toHaveBeenCalledWith(HOME);
});

test('waits until it knows whether someone is signed in', async () => {
  mockAuth.restoring = true;
  await show();

  expect(screen.getByRole('button')).toBeDisabled();
});
