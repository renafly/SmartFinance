import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import AccountsScreen from '@/app/(protected)/(tabs)/accounts';
import en from '@/locales/en/common.json';
import pt from '@/locales/pt/common.json';
import '@/config/i18n';
import { usePrivacyStore } from '@/stores/privacyStore';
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
const mockLedger = jest.fn((..._args: unknown[]): Record<string, unknown> => ({ data: { pages: [[]] } }));
let mockForecasts = new Map();
let mockWidth = 750;

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/theme/responsive', () => {
  const actual = jest.requireActual('@/theme/responsive');
  return { ...actual, useResponsiveMetrics: () => actual.getResponsiveMetrics(mockWidth) };
});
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
jest.mock('@/features/accounts/hooks/useAccountValuations', () => ({
  useAccountValuations: () => ({ data: [{ account_id: 'd', as_of: '2026-12-01', value: 25 }] }),
  useSaveAccountValuation: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock('@/features/forecast/hooks', () => ({ useAccountBalanceForecasts: () => ({ forecasts: mockForecasts, isLoading: false }) }));
jest.mock('@/features/transactions/hooks/useTransactions', () => ({ useAccountLedgerInfinite: (...args: unknown[]) => mockLedger(...args) }));
jest.mock('@/features/tags/hooks/useTags', () => ({ useTags: () => ({}), useTransactionTagMap: () => ({}) }));
jest.mock('@/features/financial-insights/components/wage-flow-card', () => ({ WageFlowCard: () => null }));

const show = () => render(<ThemeProvider><AccountsScreen /></ThemeProvider>);
const press = (target: any) => act(async () => { await fireEvent.press(target); });
async function openMenu(name: string) {
  await press(screen.getByLabelText(`Actions for ${name}`));
}

beforeEach(() => {
  usePrivacyStore.setState({ hideValues: false });
  mockAccountsQuery = { data: ACCOUNTS, isLoading: false, isLoadingError: false, refetch: jest.fn() };
  mockParams = {};
  mockForecasts = new Map();
  mockWidth = 750;
  mockCreate.mockResolvedValue({});
  mockDelete.mockResolvedValue(null);
  mockUnarchive.mockResolvedValue({});
});

it('asks before deleting, and does nothing when the answer is no', async () => {
  await show();
  mockConfirm.mockResolvedValue(false);
  await openMenu('Checking');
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

it('folds archived accounts away, counts them in the total and offers to unarchive them', async () => {
  await show();
  expect(screen.getAllByText('€30.00').length).toBeGreaterThan(0);
  expect(screen.queryByText('Old one')).toBeNull();
  await press(screen.getByText('1 archived account, counted in the total'));
  await openMenu('Old one');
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
  await press(screen.getByLabelText('Close'));
  expect(router.setParams).toHaveBeenCalledWith({ account: undefined });
});

it('filters the list by type and by owner, and clears both', async () => {
  mockAccountsQuery = { ...mockAccountsQuery, data: [...ACCOUNTS, account('d', 'Broker', { type: 'investment', current_balance: 20 })] };
  await show();
  expect(screen.getByText('€25.00')).toBeTruthy();
  await press(screen.getAllByText('Investment')[0]);
  expect(screen.queryByText('Checking')).toBeNull();
  await press(screen.getAllByText('Shared')[0]);
  expect(screen.getByText(en.accounts.noMatchTitle)).toBeTruthy();
  await press(screen.getByText(en.accounts.clearFilters));
  expect(screen.getByText('Checking')).toBeTruthy();
  expect(screen.getByText('Broker')).toBeTruthy();
});

it.each([750, 1440])('warns before an account goes below zero and shows its details at %i px', async (width) => {
  mockWidth = width;
  mockForecasts = new Map([['a', { currentBalance: 10, monthlyMovement: -6, sources: [], timeline: [{ month: '2027-01', movement: -6, balance: 4 }, { month: '2027-02', movement: -6, balance: -2 }] }]]);
  mockLedger.mockReturnValue({ data: { pages: [[{ movement_id: 'm', title: 'Groceries', amount: 6, movement_kind: 'expense', transaction_date: '2026-12-20', running_balance: 10 }]] } });
  await show();
  expect(screen.getByText(/^Below zero in /)).toBeTruthy();
  expect(screen.queryByText('Groceries')).toBeNull();
  await press(screen.getAllByText('Checking')[0]);
  expect(screen.getByText(/^Goes below zero in /)).toBeTruthy();
  expect(screen.getByText('Groceries')).toBeTruthy();

  await press(screen.getByText(en.accounts.seeHistory));
  expect(screen.getByText(en.accounts.accountTransfersSubtitle)).toBeTruthy();
  await press(screen.getAllByText('Close').at(-1));
  await press(screen.getByLabelText('Close'));
  expect(screen.queryByText('Groceries')).toBeNull();
});

it('has every accounts text in both languages', () => {
  expect(Object.keys(pt.accounts).sort()).toEqual(Object.keys(en.accounts).sort());
});
