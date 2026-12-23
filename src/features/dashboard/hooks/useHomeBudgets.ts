import { useMemo } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

import { useAccounts } from '@/features/accounts/hooks';
import { useCategories } from '@/features/categories/hooks';
import { useBudgetTransactions } from '@/features/category-budgets/hooks/useBudgetTransactions';
import { useCategoryBudgets } from '@/features/category-budgets/hooks/useCategoryBudgets';
import { buildCategoryBudgetViewModel } from '@/features/category-budgets/services/category-budget-view-model';
import { usePlannedItemMatches, useResolvedPlannedMonth } from '@/features/planned-items/hooks';
import { useAllTransactions } from '@/features/transactions/hooks/useTransactions';
import { getLocalCalendarDate, parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';

import { buildHomeBudgets, type HomeBudget } from '../home-budgets';

/** This month's budgets against this month and the last. Read only. `data` is null until every source has loaded. */
export function useHomeBudgets(): { data: HomeBudget[] | null; queries: UseQueryResult[] } {
  const today = getLocalCalendarDate();
  const month = today.slice(0, 7);
  const now = parseLocalCalendarDate(today)!;
  const lastMonth = getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);

  const accountsQuery = useAccounts();
  const categoriesQuery = useCategories('expense');
  const budgetsQuery = useCategoryBudgets(month);
  const resolvedQuery = useResolvedPlannedMonth(month);
  // the same request as useBudgetTransactions, for the column it drops
  const rowsQuery = useAllTransactions({
    from: `${month}-01`,
    to: getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  });
  const occurrenceIds = useMemo(
    () => (resolvedQuery.data?.occurrences ?? []).map(({ occurrence }) => occurrence.id),
    [resolvedQuery.data],
  );
  const matchesQuery = usePlannedItemMatches(occurrenceIds);
  // a payment linked by hand is as fixed as a generated one
  const occurrenceByTransactionId = useMemo(
    () => new Map((matchesQuery.data ?? []).map((match) => [match.transactionId, match.occurrenceId])),
    [matchesQuery.data],
  );
  const current = useBudgetTransactions(month, occurrenceByTransactionId);
  const previous = useBudgetTransactions(lastMonth);

  const queries = [
    accountsQuery,
    categoriesQuery,
    budgetsQuery,
    resolvedQuery,
    rowsQuery,
    matchesQuery,
    ...current.queries,
    ...previous.queries,
  ].filter((query) => query.isEnabled) as UseQueryResult[];

  const accounts = accountsQuery.data;
  const categories = categoriesQuery.data;
  const budgets = budgetsQuery.data;
  const resolved = resolvedQuery.data;
  const rows = rowsQuery.data;
  if (!accounts || !categories || !budgets || !resolved || !rows || queries.some((query) => query.data === undefined)) {
    return { data: null, queries };
  }

  const shared = {
    categories: categories.map((category) => ({ id: category.id, name: category.name, parentId: category.parent_id })),
    budgets,
    accounts,
    plannedItemNameById: new Map<string, string>(),
  };
  const data = buildHomeBudgets({
    entries: buildCategoryBudgetViewModel({
      ...shared,
      month,
      resolved,
      transactions: current.transactions,
      linkedTransferGroupIds: current.linkedTransferGroupIds,
    }).entries,
    // only what was really spent is used of last month
    lastMonthEntries: buildCategoryBudgetViewModel({
      ...shared,
      month: lastMonth,
      resolved: { ...resolved, occurrences: [] },
      transactions: previous.transactions,
      linkedTransferGroupIds: previous.linkedTransferGroupIds,
    }).entries,
    ruleTransactionIds: new Set(rows.filter((row) => row.generated_by_rule_id).map((row) => row.id)),
    today,
  });
  return { data, queries };
}
