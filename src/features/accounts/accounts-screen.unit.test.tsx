import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import AccountsScreen from '@/app/(protected)/(tabs)/accounts';
import en from '@/locales/en/common.json';
import pt from '@/locales/pt/common.json';
import '@/config/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

jest.setTimeout(60000);

const account = (id: string, name: string, extra = {}) => ({
  id, name, type: 'bank', currency: 'EUR', initial_balance: 0, current_balance: 10, owner_profile_id: 'u1', category_id: null, is_archived: false, ...extra,
});
const ACCOUNTS = [account('a', 'Checking'), account('b', 'Old one', { is_archived: true }), account('c', 'Bills', { owner_profile_id: null })];

let mockAccountsQuery: Record<string, unknown>;
let mockParams: Record<string, string>;
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockArchive = jest.fn();
const mockUnarchive = jest.fn();
const mockDelete = jest.fn();
const mockConfirm = jest.fn();
const mockToast = jest.fn();
const mockLedger = jest.fn((..._args: unknown[]) => ({ data: { pages: [[]] } }));

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-router', () => ({ router: { setParams: jest.fn() }, useLocalSearchParams: () => mockParams, usePathname: () => '/accounts' }));
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ householdId: 'h1', profile: { id: 'u1', full_name: 'Ana' } }) }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ show: mockToast }) }));
jest.mock('@/providers/ModalProvider', () => ({ useDialog: () => ({ confirm: mockConfirm }) }));
jest.mock('@/components/bug-report-fab', () => ({ BugReportFab: () => null }));
jest.mock('@/features/accounts/hooks', () => ({
  useAccountsWithBalances: () => mockAccountsQuery,
  useCreateAccount: () => ({ mutateAsync: mockCreate }),
  useUpdateAccount: () => ({ mutateAsync: mockUpdate }),
  useArchiveAccount: () => ({ mutateAsync: mockArchive }),
  useUnarchiveAccount: () => ({ mutateAsync: mockUnarchive }),
  useDeleteAccount: () => ({ mutateAsync: mockDelete }),
}));
jest.mock('@/features/households/hooks', () => ({
  useHouseholdMemberDetails: () => ({ data: [{ userId: 'u1', status: 'accepted', fullName: 'Ana', email: null }] }),
}));
jest.mock('@/features/categories/hooks', () => ({ useCategories: () => ({ data: [] }) }));
jest.mock('@/features/saving-pots/hooks', () => ({ useSavingPotBalances: () => ({}), useSavingPotAccountAssignments: () => ({}) }));
jest.mock('@/features/forecast/hooks', () => ({
  useAccountBalanceForecasts: () => ({ forecasts: new Map() }),
  usePotBalanceForecasts: () => ({ forecasts: new Map() }),
}));
jest.mock('@/features/transactions/hooks/useTransactions', () => ({ useAccountLedgerInfinite: (...args: unknown[]) => mockLedger(...args) }));
jest.mock('@/features/tags/hooks/useTags', () => ({ useTags: () => ({}), useTransactionTagMap: () => ({}) }));
jest.mock('@/features/accounts/components/investments-card', () => ({ InvestmentsCard: () => null }));
jest.mock('@/features/dashboard/components/dashboard-network-card', () => ({ DashboardNetworkCard: () => null }));
jest.mock('@/features/financial-insights/components/wage-flow-card', () => ({ WageFlowCard: () => null }));

const show = () => render(<ThemeProvider><AccountsScreen /></ThemeProvider>);
const press = (target: any) => act(async () => { await fireEvent.press(target); });
async function openMenu(owner: string, name: string) {
  await press(screen.getByLabelText(`${owner}: Expand`));
  await press(screen.getByLabelText(`Actions for ${name}`));
}

beforeEach(() => {
  mockAccountsQuery = { data: ACCOUNTS, isLoading: false, isLoadingError: false, refetch: jest.fn() };
  mockParams = {};
  mockCreate.mockResolvedValue({});
  mockDelete.mockResolvedValue(null);
  mockUnarchive.mockResolvedValue({});
});

it('asks before deleting, and does nothing when the answer is no', async () => {
  await show();
  mockConfirm.mockResolvedValue(false);
  await openMenu('Ana', 'Checking');
  await press(screen.getByText('Delete'));
  expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Delete Checking?', destructive: true }));
  expect(mockDelete).not.toHaveBeenCalled();

  mockConfirm.mockResolvedValue(true);
  mockDelete.mockRejectedValue({ code: '23503', message: 'violates foreign key constraint' });
  await press(screen.getByLabelText('Actions for Checking'));
  await press(screen.getByText('Delete'));
  expect(mockDelete).toHaveBeenCalledWith('a');
  expect(mockToast).toHaveBeenCalledWith(en.accounts.inUseError);
});

it('marks an archived account and offers to unarchive it', async () => {
  await show();
  expect(screen.getAllByText('3 accounts loaded, 1 archived.')).toHaveLength(2);
  await openMenu('Ana', 'Old one');
  expect(screen.getByText('Archived')).toBeTruthy();
  await press(screen.getByText('Unarchive'));
  expect(mockUnarchive).toHaveBeenCalledWith({ id: 'b' });
  expect(mockArchive).not.toHaveBeenCalled();
});

it('says the accounts could not be loaded instead of showing a zero total', async () => {
  mockAccountsQuery = { ...mockAccountsQuery, data: undefined, isLoadingError: true };
  await show();
  expect(screen.queryByText(en.accounts.emptyTitle)).toBeNull();
  await press(screen.getByText(en.accounts.retry));
  expect(mockAccountsQuery.refetch).toHaveBeenCalled();
});

it('opens the create form from a link, accepts a decimal comma and keeps the form open when saving fails', async () => {
  mockParams = { create: '1' };
  mockCreate.mockRejectedValueOnce({ message: 'Name already used' });
  await show();
  await fireEvent.changeText(screen.getByPlaceholderText('Main checking'), 'Wallet');
  await fireEvent.changeText(screen.getByPlaceholderText('0'), '10,50');
  const submit = () => press(screen.getAllByText('Create account').at(-1));

  await submit();
  await waitFor(() => expect(screen.getByText('Name already used')).toBeTruthy());
  expect(router.setParams).not.toHaveBeenCalled();

  await submit();
  expect(mockCreate).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Wallet', initial_balance: 10.5, owner_profile_id: 'u1', household_id: 'h1' }));
  expect(router.setParams).toHaveBeenCalledWith({ create: undefined });
});

it('opens the linked account and clears the link on close', async () => {
  mockParams = { account: 'c' };
  await show();
  expect(mockLedger).toHaveBeenLastCalledWith('c', 20);
  await press(screen.getByText('Close'));
  expect(router.setParams).toHaveBeenCalledWith({ account: undefined });
});

it('has every accounts text in both languages', () => {
  expect(Object.keys(pt.accounts).sort()).toEqual(Object.keys(en.accounts).sort());
});
