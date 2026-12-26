import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '@/config/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { CaptureAccessPrompt, PROMPT_KEY } from './CaptureAccessPrompt';

jest.mock('@/components/bug-report-fab', () => ({ BugReportFab: () => null }));
const mockStorage = new Map<string, string>();
jest.mock('@/shared/lib/persistent-storage', () => ({
  getPersistentString: (key: string) => mockStorage.get(key) ?? null,
  setPersistentString: (key: string, value: string) => void mockStorage.set(key, value),
}));
const mockCapture = { isAccessGranted: jest.fn(() => false), openAccessSettings: jest.fn() };
jest.mock('../../../../modules/kintally-notification-capture/src', () => ({
  get NotificationCapture() {
    return mockCapture;
  },
}));
let mockFlag = true;
jest.mock('@/providers/FeatureFlagProvider', () => ({ useFeatureFlag: () => mockFlag }));
let mockIsDemo = false;
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ profile: { id: 'u1' }, householdId: 'h1', isDemo: mockIsDemo }) }));
const mockApp = { installedAt: 1000, version: '1.4.0', build: '42' };
jest.mock('expo-application', () => ({
  getInstallationTimeAsync: async () => new Date(mockApp.installedAt),
  get nativeApplicationVersion() {
    return mockApp.version;
  },
  get nativeBuildVersion() {
    return mockApp.build;
  },
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) } }));
const mockSave = jest.fn();
jest.mock('../store', () => ({
  loadCaptureState: () => ({ consentAt: null, accounts: {}, pending: [] }),
  saveCaptureState: (scope: string, state: unknown) => mockSave(scope, state),
}));

const title = 'Read bank notifications?';
const shows = async () => {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ThemeProvider>
        <CaptureAccessPrompt />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  await act(async () => {});
  return view;
};

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  // The prompt is Android-only; jest-expo runs as iOS by default.
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  mockStorage.clear();
  jest.clearAllMocks();
  mockFlag = true;
  mockIsDemo = false;
  mockCapture.isAccessGranted.mockReturnValue(false);
  Object.assign(mockApp, { installedAt: 1000, version: '1.4.0', build: '42' });
});

describe('CaptureAccessPrompt (first run on a phone)', () => {
  it('never asks in the shared demo account', async () => {
    mockIsDemo = true;
    await shows();
    expect(screen.queryByText(title)).toBeNull();
  });

  it('asks once per install and version: Not now remembers it', async () => {
    const first = await shows();
    expect(screen.getByText(title)).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByText('Not now')));
    expect(screen.queryByText(title)).toBeNull();
    expect(mockStorage.get(PROMPT_KEY)).toBe('1000|1.4.0|42');
    expect(mockCapture.openAccessSettings).not.toHaveBeenCalled();

    await act(async () => first.unmount());
    await shows();
    expect(screen.queryByText(title)).toBeNull();
  });

  const dismissThenReopenAfter = async (change: () => void) => {
    const first = await shows();
    await act(async () => fireEvent.press(screen.getByText('Not now')));
    await act(async () => first.unmount());
    change();
    await shows();
  };

  it('asks again after an update (new build)', async () => {
    await dismissThenReopenAfter(() => {
      mockApp.build = '43';
    });
    expect(screen.getByText(title)).toBeTruthy();
  });

  it('asks again after a reinstall, even if a backup restored the old answer', async () => {
    // Auto Backup can restore the stored answer; the install time still changes.
    await dismissThenReopenAfter(() => {
      mockApp.installedAt = 5000;
    });
    expect(screen.getByText(title)).toBeTruthy();
  });

  it('Allow records consent, opens notification access and then the bank picker', async () => {
    await shows();
    await act(async () => fireEvent.press(screen.getByText('Allow')));
    expect(mockSave).toHaveBeenCalledWith('u1:h1', expect.objectContaining({ consentAt: expect.any(Number) }));
    expect(mockCapture.openAccessSettings).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/notification-inbox');
    expect(mockStorage.get(PROMPT_KEY)).toBe('1000|1.4.0|42');
    expect(screen.queryByText(title)).toBeNull();
  });

  it('never asks when access is already granted or the feature is off', async () => {
    mockCapture.isAccessGranted.mockReturnValue(true);
    const granted = await shows();
    expect(screen.queryByText(title)).toBeNull();
    await act(async () => granted.unmount());

    mockCapture.isAccessGranted.mockReturnValue(false);
    mockFlag = false;
    await shows();
    await waitFor(() => expect(screen.queryByText(title)).toBeNull());
  });
});
