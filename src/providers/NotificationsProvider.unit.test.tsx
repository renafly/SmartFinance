import { render } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { registerWebPushDevice } from '@/features/notifications/web-push';

import { NotificationsProvider } from './NotificationsProvider';

let mockIsDemo = false;
jest.mock('./AuthProvider', () => ({ useAuth: () => ({ profile: { id: 'u1' }, isDemo: mockIsDemo }) }));
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ profile: { id: 'u1' }, isDemo: mockIsDemo }) }));
jest.mock('./ToastProvider', () => ({ useToast: () => ({ show: jest.fn() }) }));
jest.mock('@/features/notifications/hooks', () => ({ useNotifications: () => ({ data: [] }) }));
jest.mock('@/features/notifications/services/notifications.service', () => ({ notificationsService: { registerPushDevice: jest.fn() } }));
jest.mock('@/features/notifications/web-push', () => ({ registerWebPushDevice: jest.fn(() => Promise.resolve()) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('@/shared/lib/supabase/client', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: jest.fn() } };
});

const originalOS = Platform.OS;

beforeEach(() => {
  mockIsDemo = false;
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  Object.defineProperty(globalThis, 'Notification', { value: { permission: 'granted' }, configurable: true });
});

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  Reflect.deleteProperty(globalThis, 'Notification');
});

test('registers this browser for a normal account', async () => {
  await render(<NotificationsProvider>{null}</NotificationsProvider>);
  expect(registerWebPushDevice).toHaveBeenCalledWith('u1');
});

test('does not register a visitor\'s browser in the shared demo', async () => {
  mockIsDemo = true;
  await render(<NotificationsProvider>{null}</NotificationsProvider>);
  expect(registerWebPushDevice).not.toHaveBeenCalled();
});
