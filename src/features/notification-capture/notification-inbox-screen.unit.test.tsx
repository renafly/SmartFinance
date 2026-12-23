import { fireEvent, render, waitFor } from '@testing-library/react-native';

import Inbox from '@/app/(protected)/notification-inbox';

const mockConfirm = jest.fn();
const mockDismiss = jest.fn();
const mockSetDescription = jest.fn();
const mockConfirmImport = jest.fn(async () => ({ batchId: 'b', imported: 1, ids: [], taggedTransactionIds: [], tagsFailed: false, bankDescriptionsFailed: false }));
let mockMembers: unknown[] = [];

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
jest.mock('@/features/households/hooks', () => ({ useHouseholdMemberDetails: () => ({ data: mockMembers }) }));
jest.mock('@/features/notification-capture/components/CaptureSetupCard', () => ({ CaptureSetupCard: () => null }));
jest.mock('@/features/transaction-import/components/ImportPreviewRowItem', () => ({ ImportPreviewRowItem: () => null }));
jest.mock('@/components/category-picker', () => ({ CategoryPicker: () => null }));
jest.mock('@/components/grouped-account-select', () => ({ GroupedAccountSelect: () => null }));
jest.mock('@/features/tags/components/tag-picker', () => ({ TagPicker: () => null }));
jest.mock('../../../modules/kintally-notification-capture/src', () => ({ NotificationCapture: null }));
jest.mock('@/components/migrated-page', () => {
  const { Pressable, Text, TextInput, View } = require('react-native');
  return {
    Page: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    Field: ({ label, ...props }: { label: string }) => <TextInput accessibilityLabel={label} {...props} />,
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
    state: { consentAt: null },
    accounts: {},
    pending: [],
    isLoading: false,
    isConfirming: false,
    isUndoing: false,
    sync: jest.fn(),
    dismiss: mockDismiss,
    setDescription: mockSetDescription,
    confirm: mockConfirmImport,
    inbox: {
      unmapped: [],
      groups: [
        {
          accountId: 'a1',
          items: [{ id: 'cap-1', title: 'Pagamento', genericTitle: true, postedAt: 0, createdBy: 'u2', direction: 'out', amount: 12, currency: 'EUR', tagIds: [] }],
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

describe('Notification inbox naming a payment', () => {
  it('saves what the reviewer typed and uses it even when confirming straight away', async () => {
    const view = await render(<Inbox />);
    const field = view.getByLabelText('notificationInbox.description');
    expect(field.props.value).toBe('');
    await fireEvent.changeText(field, 'Padaria');
    await fireEvent(view.getByLabelText('notificationInbox.description'), 'blur');
    expect(mockSetDescription).toHaveBeenCalledWith('cap-1', 'Padaria');
    await fireEvent.press(view.getByText('notificationInbox.confirm'));
    await waitFor(() => expect(mockConfirmImport).toHaveBeenCalledWith(expect.objectContaining({ descriptions: { 'cap-1': 'Padaria' } })));
  });
});

describe('Notification inbox away from the capturing phone', () => {
  it('lets the PC review and names the member who captured each payment', async () => {
    mockMembers = ['u1', 'u2'].map((userId) => ({ userId, fullName: `Member ${userId}`, status: 'accepted' }));
    const view = await render(<Inbox />);

    expect(view.getByText('notificationInbox.capturedOnPhone')).toBeTruthy();
    expect(view.getByText('Member u2')).toBeTruthy();
    expect(view.queryByText('Member u1')).toBeNull();
    expect(view.getByText('notificationInbox.confirm')).toBeTruthy();
  });
});
