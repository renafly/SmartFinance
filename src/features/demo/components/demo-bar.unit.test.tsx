import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '@/config/i18n';
import { queryClient } from '@/config/queryClient';
import { supabase } from '@/shared/lib/supabase/client';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { DemoBar } from './demo-bar';

const mockAuth = { isDemo: true, refreshSession: jest.fn() };
const mockConfirm = jest.fn();
const mockToast = jest.fn();
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => mockAuth }));
jest.mock('@/providers/ModalProvider', () => ({ useDialog: () => ({ confirm: mockConfirm }) }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ show: mockToast }) }));
jest.mock('@/shared/lib/supabase/client', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({
  router: { canDismiss: jest.fn(() => true), dismissAll: jest.fn(), navigate: jest.fn() },
}));

const rpc = supabase.rpc as unknown as jest.Mock;

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  mockAuth.isDemo = true;
  mockAuth.refreshSession.mockResolvedValue(undefined);
  mockConfirm.mockResolvedValue(true);
  rpc.mockResolvedValue({ data: 'household', error: null });
});

afterEach(() => queryClient.clear());

const show = () => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={queryClient}><ThemeProvider><DemoBar /></ThemeProvider></QueryClientProvider>
  </SafeAreaProvider>,
);
const press = () => act(async () => fireEvent.press(screen.getByRole('button', { name: 'Reset demo' })));

test('is not there for a normal account', async () => {
  mockAuth.isDemo = false;
  await show();

  expect(screen.queryByText('Reset demo')).toBeNull();
});

test('asks first, and cancelling resets nothing', async () => {
  mockConfirm.mockResolvedValue(false);
  await show();
  await press();

  expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Reset the demo?', destructive: true }));
  expect(rpc).not.toHaveBeenCalled();
});

test('resets once, then opens Home with fresh data', async () => {
  await show();
  await press();

  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith('reset_demo_account');
  expect(mockAuth.refreshSession).toHaveBeenCalledTimes(1);
  expect(router.dismissAll).toHaveBeenCalled();
  expect(router.navigate).toHaveBeenCalledWith('/(protected)/(tabs)');
  expect(mockToast).toHaveBeenCalledWith('Sample data restored');
});

test('says so when the reset fails, and stays on the page', async () => {
  rpc.mockResolvedValue({ data: null, error: new Error('offline') });
  await show();
  await press();

  expect(mockToast).toHaveBeenCalledWith('The demo wasn\'t reset. Try again.');
  expect(router.navigate).not.toHaveBeenCalled();
});
