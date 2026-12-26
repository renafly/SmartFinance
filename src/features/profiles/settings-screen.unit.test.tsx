import { render, screen } from '@testing-library/react-native';

import SettingsScreen from '@/app/(protected)/settings';
import { ThemeProvider } from '@/theme/ThemeProvider';

let mockIsDemo = false;
jest.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({ householdId: 'h1', profile: { id: 'u1', email: 'u1@example.com' }, isDemo: mockIsDemo }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-document-picker', () => ({}));
jest.mock('@/providers/ModalProvider', () => ({ useDialog: () => ({ confirm: jest.fn(), alert: jest.fn() }) }));
jest.mock('@/providers/FeatureFlagProvider', () => ({ useFeatureFlag: () => true }));
jest.mock('@/components/selection-shell', () => ({ DropdownMenu: () => null, SelectionShell: () => null }));
jest.mock('@/components/migrated-page', () => {
  const { Text, View } = jest.requireActual('react-native');
  const Box = ({ title, children }: any) => <View>{title ? <Text>{title}</Text> : null}{children}</View>;
  return { Page: Box, Card: Box, Section: Box, Field: () => null, Button: ({ label }: any) => <Text>{label}</Text> };
});
jest.mock('@/features/households/hooks', () => {
  const idle = () => ({ mutateAsync: jest.fn(), isPending: false });
  return {
    useMyHouseholds: () => ({ data: [] }), useCreateHousehold: idle, useDefaultHousehold: idle,
    useDeleteHousehold: idle, useUpdateHousehold: idle,
  };
});
jest.mock('@/features/profiles/hooks', () => {
  const idle = () => ({ mutateAsync: jest.fn() });
  return { useUpdatePreferredCurrency: idle, useUpdateLocale: idle, useUpdateTheme: idle };
});
jest.mock('@/features/household-backup/services/household-backup.service', () => ({ householdBackupService: {} }));
jest.mock('@/features/household-backup/hooks', () => {
  const idle = () => ({ mutateAsync: jest.fn(), isPending: false });
  return { useExportHouseholdBackup: idle, useImportHouseholdBackup: idle };
});
jest.mock('@/features/onboarding', () => ({ useOnboarding: () => ({ openGuide: jest.fn() }) }));
jest.mock('@/features/feedback', () => ({ usePlatformAdminAccess: () => ({ data: false }) }));
jest.mock('@/features/cookie-consent/core', () => ({ useCookieConsent: () => ({ openPreferences: jest.fn() }) }));
jest.mock('@/features/transaction-intelligence/ai-settings', () => ({
  useAiSettings: () => ({ data: undefined }), useAiUsage: () => ({ data: undefined }),
  useUpdateAiSettings: () => ({ mutateAsync: jest.fn() }),
}));

const notInDemo = ['settings.groups.ai', 'settings.openFeedback', 'notificationInbox.title'];

test('a normal account has AI, feedback and automatic tracking', async () => {
  mockIsDemo = false;
  await render(<ThemeProvider><SettingsScreen /></ThemeProvider>);
  for (const key of notInDemo) expect(screen.getByText(key)).toBeTruthy();
});

test('the shared demo has none of them, and keeps the rest', async () => {
  mockIsDemo = true;
  await render(<ThemeProvider><SettingsScreen /></ThemeProvider>);
  for (const key of notInDemo) expect(screen.queryByText(key)).toBeNull();
  expect(screen.getByText('settings.language')).toBeTruthy();
  expect(screen.getByText('onboarding.restart')).toBeTruthy();
});
