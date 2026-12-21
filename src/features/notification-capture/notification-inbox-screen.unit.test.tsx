import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { Inbox } from '@/app/(protected)/notification-inbox';

const mockConfirm = jest.fn();
const mockDismiss = jest.fn();

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/features/transaction-import/hooks/useStatementImport', () => ({ importErrorCode: () => 'generic' }));
jest.mock('@/features/transaction-intelligence/hooks/useAiEnrichment', () => ({
  useAiEnrichment: () => ({ suggestions: [], isEnabled: false, isLoading: false, isError: false }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }),
}));
jest.mock('@/providers/ModalProvider', () => ({ useDialog: () => ({ confirm: mockConfirm }) }));
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ householdId: 'h1', profile: { id: 'u1' } }) }));
jest.mock('@/features/accounts/hooks/useAccounts', () => ({ useAccounts: () => ({ data: [{ id: 'a1', name: 'Card', owner_profile_id: null }] }) }));
jest.mock('@/features/categories/hooks/useCategories', () => ({ useCategories: () => ({ data: [] }) }));
jest.mock('@/features/households/hooks', () => ({ useHouseholdMemberDetails: () => ({ data: [] }) }));
jest.mock('@/features/notification-capture/components/CaptureSetupCard', () => ({ CaptureSetupCard: () => null }));
jest.mock('@/features/transaction-import/components/ImportPreviewRowItem', () => ({ ImportPreviewRowItem: () => null }));
jest.mock('@/components/category-picker', () => ({ CategoryPicker: () => null }));
jest.mock('@/components/grouped-account-select', () => ({ GroupedAccountSelect: () => null }));
jest.mock('@/features/tags/components/tag-picker', () => ({ TagPicker: () => null }));
jest.mock('../../../modules/kintally-notification-capture/src', () => ({ NotificationCapture: {} }));
jest.mock('@/components/migrated-page', () => {
  const { Pressable, Text, View } = require('react-native');
  return {
    Page: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    Section: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    Button: ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) => (
      <Pressable accessibilityRole="button" onPress={disabled ? undefined : onPress}>
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@/features/notification-capture/hooks/useNotificationInbox', () => ({
  useNotificationInbox: () => ({
    state: { consentAt: '2026-12-01' },
    accounts: {},
    pending: [],
    isLoading: false,
    isConfirming: false,
    isUndoing: false,
    sync: jest.fn(),
    dismiss: mockDismiss,
    inbox: {
      unmapped: [],
      groups: [
        {
          accountId: 'a1',
          items: [{ id: 'cap-1', direction: 'out', amount: 12, currency: 'EUR', tagIds: [] }],
          rows: [{ sourceRow: 0, status: 'ready', errors: [], candidate: { categoryId: null } }],
        },
      ],
    },
  }),
}));

describe('Notification inbox dismiss', () => {
  beforeEach(() => jest.clearAllMocks());

  it('keeps the captures when the dismiss confirmation is cancelled', async () => {
    mockConfirm.mockResolvedValueOnce(false);
    const view = await render(<Inbox />);

    await fireEvent.press(view.getByText('notificationInbox.dismiss'));

    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ destructive: true, title: 'notificationInbox.dismissTitle' }));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalled());
    expect(mockDismiss).not.toHaveBeenCalled();
  });

  it('dismisses the selected captures once confirmed', async () => {
    mockConfirm.mockResolvedValueOnce(true);
    const view = await render(<Inbox />);

    await fireEvent.press(view.getByText('notificationInbox.dismiss'));

    await waitFor(() => expect(mockDismiss).toHaveBeenCalledWith(['cap-1']));
  });
});
