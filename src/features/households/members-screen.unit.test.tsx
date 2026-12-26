import { fireEvent, render, waitFor } from '@testing-library/react-native';

import MembersScreen from '@/app/(protected)/members';

const mockConfirm = jest.fn();
const mockTransfer = jest.fn();
const mockLeave = jest.fn();
let mockIsDemo = false;
let mockMembers: { userId: string; fullName: string | null; email: string | null; role: string; status: string }[];

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

jest.mock('@/theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: {
      text: '#000', textSecondary: '#555', primary: '#00f', primarySoft: '#eef', border: '#ddd',
      surface: '#fff', surfaceMuted: '#f5f5f5', successSoft: '#efe', success: '#0a0',
      warningSoft: '#ffe', warning: '#aa0', destructiveSoft: '#fee', destructive: '#f00',
    },
  }),
}));

jest.mock('@/providers/ModalProvider', () => ({
  useDialog: () => ({ confirm: mockConfirm }),
}));

jest.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({ householdId: 'h1', profile: { id: 'owner-1' }, isDemo: mockIsDemo }),
}));

jest.mock('@/components/migrated-page', () => {
  const { Pressable, Text, TextInput, View } = require('react-native');
  return {
    Page: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    Section: ({ title, children }: { title: string; children: React.ReactNode }) => (
      <View><Text>{title}</Text>{children}</View>
    ),
    Pill: ({ label }: { label: string }) => <Text>{label}</Text>,
    Button: ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) => (
      <Pressable accessibilityRole="button" onPress={disabled ? undefined : onPress}>
        <Text>{label}</Text>
      </Pressable>
    ),
    Field: ({ label, ...props }: { label: string }) => <TextInput accessibilityLabel={label} {...props} />,
  };
});

jest.mock('../../features/households/hooks', () => {
  const idle = { mutateAsync: jest.fn(), isPending: false };
  return {
    useHouseholdMemberDetails: () => ({ data: mockMembers }),
    useHouseholdMembers: () => ({ data: mockMembers }),
    useHouseholdInvitations: () => ({ data: [] }),
    useMyHouseholdInvitations: () => ({ data: [] }),
    useCreateHouseholdInvitation: () => idle,
    useRevokeHouseholdInvitation: () => idle,
    useAcceptHouseholdInvitation: () => idle,
    useDeclineHouseholdInvitation: () => idle,
    useRemoveHouseholdMember: () => idle,
    useTransferHouseholdOwnership: () => ({ mutateAsync: mockTransfer, isPending: false }),
    useLeaveHousehold: () => ({ mutateAsync: mockLeave, isPending: false }),
  };
});

describe('MembersScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMembers = [
      { userId: 'owner-1', fullName: 'Owner', email: 'o@x.pt', role: 'owner', status: 'accepted' },
      { userId: 'admin-2', fullName: 'Ana', email: 'a@x.pt', role: 'admin', status: 'accepted' },
      { userId: 'member-3', fullName: 'Bruno', email: 'b@x.pt', role: 'member', status: 'accepted' },
    ];
  });

  it('transfers ownership to the member the owner picked, only after confirming', async () => {
    mockConfirm.mockResolvedValueOnce(true);
    const screen = await render(<MembersScreen />);

    // One "Make owner" per non-owner member; press Bruno's (the second), not "the first non-owner".
    await fireEvent.press(screen.getAllByText('members.makeOwner')[1]);

    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'members.transferTitle', destructive: true }));
    await waitFor(() => expect(mockTransfer).toHaveBeenCalledWith({ householdId: 'h1', newOwnerId: 'member-3' }));
  });

  it('does not transfer ownership when the confirmation is cancelled', async () => {
    mockConfirm.mockResolvedValueOnce(false);
    const screen = await render(<MembersScreen />);

    await fireEvent.press(screen.getAllByText('members.makeOwner')[0]);

    await waitFor(() => expect(mockConfirm).toHaveBeenCalled());
    expect(mockTransfer).not.toHaveBeenCalled();
  });

  it('asks for confirmation before leaving the household', async () => {
    mockConfirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const screen = await render(<MembersScreen />);

    await fireEvent.press(screen.getByText('members.leaveHousehold'));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(1));
    expect(mockLeave).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('members.leaveHousehold'));
    await waitFor(() => expect(mockLeave).toHaveBeenCalledWith('h1'));
  });

  it('offers no invitations in the shared demo', async () => {
    mockIsDemo = true;
    const screen = await render(<MembersScreen />);
    mockIsDemo = false;

    expect(screen.queryByText('members.inviteTitle')).toBeNull();
    expect(screen.queryByText('members.pendingTitle')).toBeNull();
    expect(screen.getByText('members.currentTitle')).toBeTruthy();
  });

  it('hides "Make owner" from members who are not the owner', async () => {
    mockMembers = mockMembers.map((m) => (m.userId === 'owner-1' ? { ...m, role: 'admin' } : m.userId === 'admin-2' ? { ...m, role: 'owner' } : m));
    const screen = await render(<MembersScreen />);

    expect(screen.queryByText('members.makeOwner')).toBeNull();
  });
});
