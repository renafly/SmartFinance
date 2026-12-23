import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { repositories } from '@/repositories';
import { accountsRepository } from '@/repositories/accounts.repository';
import { transactionsRepository } from '@/repositories/transactions.repository';

import { createTestQueryClient } from '../../../../test/utils/query-client';
import { DEFAULT_HOME_CONFIG } from '../home-config';
import { useHomeSpending } from './useHomeSpending';

jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ householdId: 'h1', isLoading: false }) }));
jest.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
jest.mock('@/repositories', () => ({
  repositories: {
    savingPots: { listAccountAssignments: jest.fn() },
    transactionAllocations: { listForTransactionIds: jest.fn() },
    transactionReimbursements: { listEffectiveAmountsForHousehold: jest.fn() },
    recurringTransactions: { listForHousehold: jest.fn() },
    accounts: { listForHousehold: jest.fn() },
    plannedItems: {
      listForHousehold: jest.fn(),
      listOccurrencesForMonth: jest.fn(),
      listOccurrenceDestinations: jest.fn(),
      materializeOccurrences: jest.fn(),
    },
    categoryBudgets: { listEffectiveForMonth: jest.fn() },
    categories: { listForHousehold: jest.fn() },
  },
}));
jest.mock('@/repositories/accounts.repository', () => ({
  accountsRepository: { listForHousehold: jest.fn(), listWithBalances: jest.fn() },
}));
jest.mock('@/repositories/transactions.repository', () => ({ transactionsRepository: { listForHousehold: jest.fn() } }));
jest.mock('@/repositories/replenishments.repository', () => ({
  replenishmentsRepository: {
    listHouseholdLinks: async () => ({ data: { allocations: [], routings: [] }, error: null }),
    listTransactions: async () => ({ data: [], error: null }),
  },
}));

const answer = (mock: unknown, data: unknown) => (mock as jest.Mock).mockResolvedValue({ data, error: null });

const account = (id: string, type: string, current_balance = 0) => ({ id, name: id, type, current_balance, is_archived: false });
const transaction = (values: object) => ({
  id: 't1',
  title: 'Shop',
  account_id: 'main',
  amount: 100,
  type: 'expense',
  transaction_date: '2026-12-23T00:00:00+00:00',
  transfer_group_id: null,
  category_id: 'food',
  pot_id: null,
  is_split: false,
  planned_item_occurrence_id: null,
  ...values,
});
const slice = (id: string, amount: number, source: { account_id?: string; pot_id?: string }, transaction_id = 't1') => ({
  id,
  transaction_id,
  source_type: source.pot_id ? 'pot' : 'account',
  account_id: null,
  pot_id: null,
  amount,
  ...source,
});

function setAccounts(rows: ReturnType<typeof account>[], archived: ReturnType<typeof account>[] = []) {
  answer(accountsRepository.listWithBalances, [...rows, ...archived]);
  (accountsRepository.listForHousehold as jest.Mock).mockImplementation(async (_id: string, includeArchived = false) => ({
    data: includeArchived ? [...rows, ...archived] : rows,
    error: null,
  }));
}

async function setup(config = DEFAULT_HOME_CONFIG) {
  const client = createTestQueryClient();
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = await renderHook(() => useHomeSpending(config), { wrapper });
  return { client, result };
}

async function setupLoaded(config = DEFAULT_HOME_CONFIG) {
  const view = await setup(config);
  await waitFor(() => expect(view.result.current.data).not.toBeNull());
  return view;
}

const balanceOn = (view: Awaited<ReturnType<typeof setup>>, date: string) =>
  view.result.current.data!.free.days.find((day) => day.date === date)!.balance;

describe('useHomeSpending', () => {
  beforeEach(() => {
    // only the date is fixed: React Query keeps its real timers
    jest.useFakeTimers({
      now: new Date(2026, 11, 23, 12),
      doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance'],
    });
    jest.clearAllMocks();
    setAccounts([account('main', 'bank', 500)]);
    answer(transactionsRepository.listForHousehold, []);
    answer(repositories.savingPots.listAccountAssignments, []);
    answer(repositories.transactionAllocations.listForTransactionIds, []);
    answer(repositories.transactionReimbursements.listEffectiveAmountsForHousehold, []);
    answer(repositories.recurringTransactions.listForHousehold, []);
    answer(repositories.accounts.listForHousehold, [account('main', 'bank')]);
    answer(repositories.plannedItems.listForHousehold, []);
    answer(repositories.plannedItems.listOccurrencesForMonth, []);
    answer(repositories.plannedItems.listOccurrenceDestinations, []);
    answer(repositories.categoryBudgets.listEffectiveForMonth, []);
    answer(repositories.categories.listForHousehold, []);
  });

  afterEach(() => jest.useRealTimers());

  it('counts bank, cash and card accounts only', async () => {
    setAccounts([
      account('main', 'bank', 500),
      account('wallet', 'cash', 20),
      account('card', 'credit_card', -100),
      account('savings', 'savings', 1000),
      account('fund', 'investment', 2000),
    ]);
    const { result } = await setupLoaded();
    expect(result.current.data!.everydayAccounts.map(({ id }) => id)).toEqual(['main', 'wallet', 'card']);
    expect(result.current.data).toMatchObject({ hasCountedAccounts: true, pace: null, free: { freeToSpend: 420 } });
  });

  it('leaves out archived accounts', async () => {
    setAccounts([account('main', 'bank', 500)], [account('old', 'bank', 300)]);
    const { result } = await setupLoaded();
    expect(result.current.data!.everydayAccounts.map(({ id }) => id)).toEqual(['main']);
    expect(result.current.data!.free.balanceToday).toBe(500);
  });

  it('leaves out accounts that back a pot, and accounts the person excluded', async () => {
    setAccounts([account('main', 'bank', 500), account('potBank', 'bank', 300), account('joint', 'bank', 70)]);
    answer(repositories.savingPots.listAccountAssignments, [{ pot_id: 'pot', account_id: 'potBank' }]);
    const { result } = await setupLoaded({ ...DEFAULT_HOME_CONFIG, excludedAccountIds: ['joint'] });
    expect(result.current.data!.everydayAccounts.map(({ id }) => id)).toEqual(['main', 'joint']);
    expect(result.current.data!.free.balanceToday).toBe(500);
  });

  it('says when no account counts', async () => {
    const { result } = await setupLoaded({ ...DEFAULT_HOME_CONFIG, excludedAccountIds: ['main'] });
    expect(result.current.data).toMatchObject({ hasCountedAccounts: false, everydayAccounts: [{ id: 'main' }] });
  });

  it('spreads a split transaction over its accounts', async () => {
    setAccounts([account('main', 'bank', 500), account('savings', 'savings', 1000)]);
    answer(transactionsRepository.listForHousehold, [transaction({ is_split: true })]);
    answer(repositories.transactionAllocations.listForTransactionIds, [
      slice('a', 60, { account_id: 'main' }),
      slice('b', 40, { account_id: 'savings' }),
    ]);
    const view = await setupLoaded();
    expect(balanceOn(view, '2026-12-22')).toBe(560);
    expect(view.result.current.data!.spending.monthTotal).toBe(100);
  });

  it('ignores the slice of a split paid by a pot, which changes no account balance', async () => {
    answer(transactionsRepository.listForHousehold, [transaction({ is_split: true })]);
    answer(repositories.transactionAllocations.listForTransactionIds, [
      slice('a', 60, { account_id: 'main' }),
      slice('b', 40, { pot_id: 'pot' }),
    ]);
    expect(balanceOn(await setupLoaded(), '2026-12-22')).toBe(560);
  });

  it('takes a transaction linked to a pot from its account', async () => {
    answer(transactionsRepository.listForHousehold, [transaction({ pot_id: 'pot' })]);
    expect(balanceOn(await setupLoaded(), '2026-12-22')).toBe(600);
  });

  it('shows a future split as one bill', async () => {
    setAccounts([account('main', 'bank', 440), account('wallet', 'cash', -40)]);
    answer(transactionsRepository.listForHousehold, [
      transaction({ is_split: true, transaction_date: '2026-12-28T00:00:00+00:00' }),
    ]);
    answer(repositories.transactionAllocations.listForTransactionIds, [
      slice('a', 60, { account_id: 'main' }),
      slice('b', 40, { account_id: 'wallet' }),
    ]);
    const { free } = (await setupLoaded()).result.current.data!;
    expect(free.items).toEqual([expect.objectContaining({ title: 'Shop', amount: -100, date: '2026-12-28' })]);
    expect(free).toMatchObject({ balanceToday: 500, freeToSpend: 400 });
  });

  it('nets reimbursements in spending, but not in balances', async () => {
    answer(transactionsRepository.listForHousehold, [transaction({})]);
    answer(repositories.transactionReimbursements.listEffectiveAmountsForHousehold, [{ transaction_id: 't1', effective_amount: 30 }]);
    answer(repositories.categories.listForHousehold, [{ id: 'food', name: 'Food', parent_id: null }]);
    answer(repositories.categoryBudgets.listEffectiveForMonth, [{ id: 'b1', category_id: 'food', amount: 310, effective_month: '2026-12-01' }]);
    const view = await setupLoaded();
    expect(view.result.current.data!.spending.monthTotal).toBe(30);
    expect(view.result.current.data!.pace).toEqual({ left: 280, ahead: -200 });
    expect(balanceOn(view, '2026-12-22')).toBe(600);
  });

  it('loads transactions from the first day of last month, with no end date', async () => {
    await setupLoaded();
    const filters = (transactionsRepository.listForHousehold as jest.Mock).mock.calls.map(([, value]) => value);
    expect(filters).toContainEqual({ from: '2026-11-01', limit: 500, offset: 0 });
  });

  it('gives no data and an error when any source fails', async () => {
    const list = repositories.plannedItems.listForHousehold as jest.Mock;
    list.mockResolvedValue({ data: null, error: new Error('offline') });
    const { result } = await setup();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current).toMatchObject({ data: null, updatedAt: null });

    answer(list, []);
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(result.current.isError).toBe(false);
    expect(result.current.updatedAt).toEqual(expect.any(Number));
  });

  it('keeps the numbers while a new split transaction loads its accounts', async () => {
    const { client, result } = await setupLoaded();
    const before = result.current.data;

    let resolve!: (value: unknown) => void;
    answer(transactionsRepository.listForHousehold, [transaction({ is_split: true })]);
    (repositories.transactionAllocations.listForTransactionIds as jest.Mock).mockReturnValue(new Promise((done) => (resolve = done)));
    await act(async () => void client.invalidateQueries());
    await waitFor(() => expect(repositories.transactionAllocations.listForTransactionIds).toHaveBeenCalled());
    expect(result.current.data).toEqual(before);

    await act(async () => resolve({ data: [slice('a', 60, { account_id: 'main' }), slice('b', 40, { pot_id: 'pot' })], error: null }));
    await waitFor(() => expect(result.current.data!.spending.monthTotal).toBe(100));
  });

  it('never writes', async () => {
    answer(repositories.plannedItems.listForHousehold, [
      {
        id: 'p1',
        name: 'Rent',
        direction: 'outflow',
        amount: 200,
        source_account_id: 'main',
        category_id: 'food',
        is_estimate: false,
        allocation_mode: 'single',
        recurrence_type: 'monthly',
        is_active: true,
        definition_version: 1,
        planned_item_destinations: [],
      },
    ]);
    const { result } = await setupLoaded();
    expect(result.current.data!.free.items).toEqual([expect.objectContaining({ title: 'Rent', amount: -200, anyDay: true })]);
    expect(repositories.plannedItems.materializeOccurrences).not.toHaveBeenCalled();
  });
});
