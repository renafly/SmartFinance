import { act, fireEvent, render, screen } from '@testing-library/react-native';

import BudgetScreen from '@/app/(protected)/(tabs)/budget';
import i18n from '@/config/i18n';
import en from '@/locales/en/common.json';
import type { PlannedItemWithDestinations } from '@/features/planned-items/types';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { usePrivacyStore } from '@/stores/privacyStore';
import { ThemeProvider } from '@/theme/ThemeProvider';

jest.setTimeout(60000);

const plan = en.budget.plan;
const loaded = (data: unknown) => ({ data, isLoading: false, isLoadingError: false, refetch: jest.fn(async () => ({ data })) });
const failed = () => ({ data: undefined, isLoading: false, isLoadingError: true, refetch: jest.fn() });

function item(id: string, name: string, extra: Partial<PlannedItemWithDestinations>): PlannedItemWithDestinations {
  return {
    id, name, householdId: 'h1', direction: 'inflow', amount: 100, sourceAccountId: null, categoryId: 'cat', ownerMemberId: null, isEstimate: false,
    allocationMode: 'single', recurrenceType: 'monthly', recurrenceMonths: null, recurrenceIntervalMonths: null, oneTimeMonth: null, startMonth: null, endMonth: null,
    isActive: true, definitionVersion: 1, notes: null, deletedAt: null, createdBy: null, createdAt: '', updatedAt: '',
    destinations: [{ id: `${id}-d`, plannedItemId: id, destinationAccountId: 'main', amount: null, percent: null, categoryId: null, sortOrder: 0, createdAt: '', updatedAt: '' }],
    ...extra,
  };
}
const movement = (id: string, name: string, amount: number) => {
  const base = item(id, name, { direction: 'outflow', amount, sourceAccountId: 'main' });
  return { ...base, destinations: [{ ...base.destinations[0], destinationAccountId: 'savings' }] };
};

let mockQueries: Record<string, any>;
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockConfirmMonth = jest.fn();
const mockToast = jest.fn();

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ householdId: 'h1', profile: { id: 'u1' } }) }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ show: mockToast }) }));
jest.mock('@/providers/ModalProvider', () => ({ useDialog: () => ({ confirm: async () => true }) }));
jest.mock('@/features/accounts/hooks', () => ({ useAccounts: () => mockQueries.accounts, useAccountsWithBalances: () => mockQueries.balances }));
jest.mock('@/features/categories/hooks', () => ({ useCategories: () => mockQueries.categories }));
jest.mock('@/features/households/hooks', () => ({ useHouseholdMemberDetails: () => mockQueries.members }));
jest.mock('@/features/saving-pots/hooks', () => ({ useSavingPots: () => ({ data: [] }), useSavingPotAccountAssignments: () => ({ data: [] }) }));
jest.mock('@/features/planned-items/hooks', () => ({
  usePlannedItems: () => mockQueries.items,
  useMonthlyBudgetPeriod: () => mockQueries.period,
  useMonthlyBudgetBatch: () => mockQueries.batch,
  usePlannedItemsPreview: () => mockQueries.preview,
  useMonthlyBudgetBatchTransactions: () => mockQueries.batchTransactions,
  useCreatePlannedItem: () => ({ mutateAsync: mockCreate }),
  useUpdatePlannedItem: () => ({ mutateAsync: mockUpdate }),
  useDeletePlannedItem: () => ({ mutateAsync: jest.fn() }),
  useConfirmPlannedItemMonth: () => ({ mutateAsync: mockConfirmMonth }),
  useRevertMonthlyBudgetMonth: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUndoMonthlyBudgetBatch: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

const show = () => render(<ThemeProvider><BudgetScreen /></ThemeProvider>);
const press = (target: any) => act(async () => { await fireEvent.press(target); });
const type = (target: any, text: string) => act(async () => { await fireEvent.changeText(target, text); });
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(async () => {
  await i18n.changeLanguage('en');
  usePreferencesStore.setState({ currency: 'EUR' });
  usePrivacyStore.setState({ hideValues: false });
  const accounts = [
    { id: 'main', name: 'Checking', type: 'bank', owner_profile_id: 'u1', is_archived: false },
    { id: 'savings', name: 'Savings', type: 'savings', owner_profile_id: 'u1', is_archived: false },
  ];
  mockQueries = {
    accounts: loaded(accounts),
    balances: loaded(accounts.map((account) => ({ ...account, current_balance: 5000 }))),
    categories: loaded([{ id: 'cat', name: 'Transfer' }]),
    members: loaded([{ userId: 'u1', status: 'accepted', fullName: 'Ana', email: null }]),
    items: loaded([item('salary', 'Salary', { amount: 1000 }), movement('invest', 'Investing', 1200), movement('trip', 'Trip', 50)]),
    period: loaded(null),
    batch: loaded(null),
    preview: loaded({ occurrences: [] }),
    batchTransactions: loaded([]),
  };
  mockCreate.mockResolvedValue({ id: 'new-1' });
  mockConfirmMonth.mockResolvedValue({});
});

it('does not create a new income twice when creating the month fails and is tried again', async () => {
  mockConfirmMonth.mockRejectedValueOnce({ message: 'timeout' });
  await show();
  await press(button(plan.addAnotherIncome));
  await type(screen.getByLabelText(plan.amount), '500');
  await press(button(plan.createAllTransfers));
  expect(mockToast).toHaveBeenLastCalledWith(`${plan.createErrorToast} (timeout)`);
  await press(button(plan.createAllTransfers));

  expect(mockConfirmMonth).toHaveBeenCalledTimes(2);
  expect(mockCreate).toHaveBeenCalledTimes(1);
  expect(mockUpdate).not.toHaveBeenCalled();
});

it.each(['items', 'balances', 'period', 'batch', 'members'])('offers a retry instead of an empty plan when %s fail to load', async (name) => {
  mockQueries[name] = failed();
  await show();
  expect(screen.getByText(plan.loadFailed)).toBeTruthy();
  expect(screen.queryByText(plan.totalIncome)).toBeNull();
  expect(screen.queryByText(plan.createAllTransfers)).toBeNull();
  await press(button(en.dashboard.home.retry));
  expect(mockQueries[name].refetch).toHaveBeenCalledTimes(1);
});

it('does not offer to create a month before knowing whether it already was', async () => {
  mockQueries.batch = { ...failed(), isLoading: true, isLoadingError: false };
  await show();
  await press(button(plan.createAllTransfers));
  expect(mockConfirmMonth).not.toHaveBeenCalled();
});

it('keeps Undo but claims no totals when the details of a created month fail to load', async () => {
  mockQueries.batch = loaded({ id: 'b1', transfer_count: 1, transfer_total: 1200, income_count: 1, income_total: 1000 });
  mockQueries.preview = failed();
  await show();
  expect(screen.getByText(plan.createdLoadFailed)).toBeTruthy();
  expect(screen.queryByText(plan.savedNothing)).toBeNull();
  expect(screen.queryByText(plan.totalIncome)).toBeNull();
  expect(screen.getByText('1 transfer created')).toBeTruthy();
  expect(button(plan.undoBatch)).toBeTruthy();
});

it('keeps an open movement edit: nothing else can be opened over it', async () => {
  await show();
  await press(screen.getByText('Trip'));
  await press(screen.getByText('Investing'));
  await press(screen.getAllByRole('button', { name: plan.editMovement })[0]);
  expect(screen.getByText(plan.editMovementTitle)).toBeTruthy();
  expect(screen.queryByRole('button', { name: plan.editMovement })).toBeNull();
  expect(screen.queryByRole('button', { name: plan.addMovement })).toBeNull();
});

it('masks typed amounts while values are hidden, except the one being edited', async () => {
  usePrivacyStore.setState({ hideValues: true });
  await show();
  const amount = () => screen.getByLabelText(`${plan.amount} · Salary`);
  expect(amount().props.value).toBe('••••');
  await act(async () => { await fireEvent(amount(), 'focus'); });
  expect(amount().props.value).toBe('1000');
});

it('says why an account is flagged', async () => {
  await show();
  expect(screen.getByText("You're moving €250.00 more out of Checking than comes in this month.")).toBeTruthy();
});

it('counts an estimate income once it is edited', async () => {
  mockQueries.items = loaded([item('bonus', 'Bonus', { amount: 300, isEstimate: true })]);
  await show();
  expect(screen.getAllByText('€0.00').length).toBeGreaterThan(0);
  await type(screen.getByLabelText(`${plan.amount} · Bonus`), '350');
  // the total counts up to it
  expect(await screen.findByText('€350.00')).toBeTruthy();
});

it('writes the repeat schedule in Portuguese', async () => {
  await i18n.changeLanguage('pt');
  mockQueries.items = loaded([item('q', 'Trimestral', { recurrenceType: 'interval', recurrenceIntervalMonths: 3, startMonth: '2020-01-01' })]);
  await show();
  await press(button('Mais opções'));
  expect(screen.getByText(/A cada 3 meses/)).toBeTruthy();
  expect(screen.getByText('A contar de janeiro de 2020')).toBeTruthy();
  expect(screen.queryByText(/Every/)).toBeNull();
});
