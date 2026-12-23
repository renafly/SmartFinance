import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { UseQueryResult } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';

import { useAccounts, useAccountsWithBalances } from '@/features/accounts/hooks';
import { useCategories } from '@/features/categories/hooks';
import { useBudgetTransactions } from '@/features/category-budgets/hooks/useBudgetTransactions';
import { useCategoryBudgets } from '@/features/category-budgets/hooks/useCategoryBudgets';
import { buildCategoryBudgetViewModel } from '@/features/category-budgets/services/category-budget-view-model';
import { usePlannedItems, useResolvedPlannedMonth } from '@/features/planned-items/hooks';
import { useRecurringTransactions } from '@/features/recurring-transactions/hooks';
import { useSavingPotAccountAssignments } from '@/features/saving-pots/hooks';
import { useTransactionAllocationsForTransactions } from '@/features/transactions/hooks/useTransactionAllocations';
import { useHouseholdEffectiveAmounts } from '@/features/transactions/hooks/useTransactionReimbursements';
import { useAllTransactions } from '@/features/transactions/hooks/useTransactions';
import { expandTransactionAllocationLegs, type BasicAllocationRow } from '@/features/transactions/utils/transaction-allocations';
import { getLocalCalendarDate, parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { useAuth } from '@/providers/AuthProvider';

import { buildFreeToSpend } from '../free-to-spend';
import type { HomeConfig } from '../home-config';
import { excludePotAssignedAccounts } from '../network-config';
import { buildBudgetPace, buildSpending, type HomeSpending } from '../spending';
import type { DashboardAccount } from '../types';
import { buildUpcomingItems, type AccountLeg } from '../upcoming-items';

const EVERYDAY_TYPES = ['bank', 'cash', 'credit_card'];
/** The staleTime in src/config/queryClient.ts. */
const STALE_MS = 60 * 1000;

/** Everything the spending card shows. Read only. `data` is null until every
 * source has loaded: never a partial number. When a later refetch fails, the
 * last complete numbers and their time stay, and `isError` is false. For a
 * screen: it follows the screen's focus. */
export function useHomeSpending(config: HomeConfig): {
  data: HomeSpending | null;
  isError: boolean;
  updatedAt: number | null;
  retry(): void;
} {
  const { householdId } = useAuth();
  const [today, setToday] = useState(() => getLocalCalendarDate());
  const month = today.slice(0, 7);
  const now = parseLocalCalendarDate(today)!;
  const lastMonthStart = getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const monthEnd = getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));

  const balancesQuery = useAccountsWithBalances();
  const accountsQuery = useAccounts();
  const assignmentsQuery = useSavingPotAccountAssignments();
  const transactionsQuery = useAllTransactions({ from: lastMonthStart });
  const splitIds = useMemo(
    () => (transactionsQuery.data ?? []).filter((transaction) => transaction.is_split).map((transaction) => transaction.id),
    [transactionsQuery.data],
  );
  const allocationsQuery = useTransactionAllocationsForTransactions(splitIds);
  const effectiveAmountsQuery = useHouseholdEffectiveAmounts(householdId);
  const rulesQuery = useRecurringTransactions();
  const resolvedQuery = useResolvedPlannedMonth(month);
  const plannedItemsQuery = usePlannedItems();
  const budgetsQuery = useCategoryBudgets(month);
  const categoriesQuery = useCategories('expense');
  const { transactions: budgetTransactions, linkedTransferGroupIds, queries: budgetQueries } = useBudgetTransactions(month);

  const queries: UseQueryResult[] = [
    balancesQuery,
    accountsQuery,
    assignmentsQuery,
    transactionsQuery,
    allocationsQuery,
    effectiveAmountsQuery,
    rulesQuery,
    resolvedQuery,
    plannedItemsQuery,
    budgetsQuery,
    categoriesQuery,
    ...budgetQueries,
  ];
  // allocations are not requested when nothing is split
  const isSettled = queries.every((query) => (query.isSuccess || !query.isEnabled) && query.fetchStatus === 'idle');
  // a source that never loaded counts as 0, so focus asks for it again
  const updatedAt = Math.min(...queries.filter((query) => !query.isPending).map((query) => query.dataUpdatedAt));
  // all of them, not only the old or failed one: new balances with old transactions give a wrong number
  const refetchAll = () =>
    queries.filter((query) => query.isEnabled).forEach((query) => void query.refetch({ cancelRefetch: false }));

  const onActive = useRef(() => {});
  useEffect(() => {
    onActive.current = () => {
      setToday(getLocalCalendarDate());
      if (Date.now() - updatedAt > STALE_MS) refetchAll();
    };
  });
  useFocusEffect(
    useCallback(() => {
      onActive.current();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') onActive.current();
      });
      return () => subscription.remove();
    }, []),
  );

  const balances = balancesQuery.data;
  const activeAccounts = accountsQuery.data;
  const assignments = assignmentsQuery.data;
  const transactions = transactionsQuery.data;
  const allocations = allocationsQuery.data;
  const effectiveAmounts = effectiveAmountsQuery.data;
  const rules = rulesQuery.data;
  const resolved = resolvedQuery.data;
  const plannedItems = plannedItemsQuery.data;
  const budgets = budgetsQuery.data;
  const categories = categoriesQuery.data;

  const complete = useMemo(() => {
    if (
      !isSettled || !balances || !activeAccounts || !assignments || !transactions || !effectiveAmounts ||
      !rules || !resolved || !plannedItems || !budgets || !categories
    ) {
      return null;
    }
    return {
      householdId, today, updatedAt, balances, activeAccounts, assignments, transactions, allocations, effectiveAmounts,
      rules, resolved, plannedItems, budgets, categories, budgetTransactions, linkedTransferGroupIds,
    };
  }, [
    isSettled, householdId, today, updatedAt, balances, activeAccounts, assignments, transactions, allocations, effectiveAmounts,
    rules, resolved, plannedItems, budgets, categories, budgetTransactions, linkedTransferGroupIds,
  ]);

  // The sources land one by one after a change. Only a complete set is used, so
  // the numbers never mix two moments, nor belong to another household or day.
  const [held, setHeld] = useState(complete);
  if (complete && complete !== held) {
    setHeld(complete);
    // a page left open overnight gets no focus event: any refresh moves it to the new day
    setToday(getLocalCalendarDate());
  }
  const sources = held?.householdId === householdId && held.today === today ? held : null;

  const data = useMemo((): HomeSpending | null => {
    if (!sources) return null;
    const {
      balances, activeAccounts, assignments, transactions, allocations, effectiveAmounts,
      rules, resolved, plannedItems, budgets, categories, budgetTransactions, linkedTransferGroupIds,
    } = sources;

    // the balances also list archived accounts, without saying so
    const activeIds = new Set(activeAccounts.map((account) => account.id));
    const everydayAccounts = excludePotAssignedAccounts(
      (balances as DashboardAccount[]).filter((account) => activeIds.has(account.id) && EVERYDAY_TYPES.includes(account.type)),
      assignments.map((assignment) => assignment.account_id),
    );
    const accounts = everydayAccounts
      .filter((account) => !config.excludedAccountIds.includes(account.id))
      .map((account) => ({ id: account.id, current_balance: Number(account.current_balance ?? 0) }));

    const allocationsById = new Map<string, BasicAllocationRow[]>();
    for (const row of (allocations ?? []) as (BasicAllocationRow & { transaction_id: string })[]) {
      // account_balances leaves out a slice paid by a pot, so it must not move an account here
      const slice = row.source_type === 'pot' ? { ...row, amount: 0 } : row;
      allocationsById.set(row.transaction_id, [...(allocationsById.get(row.transaction_id) ?? []), slice]);
    }
    const legs: AccountLeg[] = expandTransactionAllocationLegs(
      transactions.map((transaction) => ({ ...transaction, transactionId: transaction.id })),
      allocationsById,
      assignments,
    ).map((leg) => ({
      id: leg.transactionId, // one id for all slices: a split bill is one upcoming item
      title: leg.title,
      accountId: leg.account_id,
      amount: leg.type === 'income' ? leg.amount : -leg.amount,
      date: leg.transaction_date.slice(0, 10),
      transferGroupId: leg.transfer_group_id,
    }));

    const upcoming = buildUpcomingItems({
      countedAccountIds: new Set(accounts.map((account) => account.id)),
      legs,
      rules,
      planned: resolved.occurrences,
      plannedNames: new Map(plannedItems.map((item) => [item.id, item.name])),
      today,
      monthEnd,
    });

    const budgetView = buildCategoryBudgetViewModel({
      month,
      categories: categories.map((category) => ({ id: category.id, name: category.name, parentId: category.parent_id })),
      budgets,
      transactions: budgetTransactions,
      accounts: activeAccounts,
      // only what was really spent is used, not what is planned
      resolved: { ...resolved, occurrences: [] },
      plannedItemNameById: new Map(),
      linkedTransferGroupIds,
    });

    return {
      free: buildFreeToSpend({ accounts, legs, upcoming, counts: config, today }),
      spending: buildSpending(
        transactions.map((transaction) => ({
          id: transaction.id,
          type: transaction.type,
          amount: transaction.amount,
          date: transaction.transaction_date.slice(0, 10),
          transferGroupId: transaction.transfer_group_id,
        })),
        new Map(effectiveAmounts.map((row) => [row.transaction_id!, Number(row.effective_amount ?? 0)])),
        today,
      ),
      pace: buildBudgetPace(budgetView.entries, today),
      everydayAccounts,
      hasCountedAccounts: accounts.length > 0,
    };
  }, [sources, config, today, month, monthEnd]);

  const isError = !sources && queries.some((query) => query.isError);

  return { data, isError, updatedAt: sources?.updatedAt ?? null, retry: refetchAll };
}
