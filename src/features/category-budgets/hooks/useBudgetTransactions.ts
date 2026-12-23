import { useMemo } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

import { useHouseholdLinks } from '@/features/replenishments/hooks/useReplenishmentLinks';
import { getLinkedTransferGroupIds } from '@/features/replenishments/linked-transfer-groups';
import { useTransactionAllocationsForTransactions } from '@/features/transactions/hooks/useTransactionAllocations';
import { useHouseholdEffectiveAmounts } from '@/features/transactions/hooks/useTransactionReimbursements';
import { useAllTransactions } from '@/features/transactions/hooks/useTransactions';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { useAuth } from '@/providers/AuthProvider';

import type { CategoryBudgetTransactionLike } from '../services/category-budget-view-model';
import { type PotAllocationLike } from '../services/pot-exclusion';

/** First/last calendar date of `month` ("YYYY-MM"), same local-date convention categoryBrowserPeriodRange (category-browser-data.ts) uses for its own period totals -- kept consistent with that existing feature rather than inventing a second month-bounds convention. */
function monthDateRange(month: string): { from: string; to: string } {
  const [year, monthNumber] = month.split('-').map(Number);
  const from = getLocalCalendarDate(new Date(year, (monthNumber ?? 1) - 1, 1));
  const to = getLocalCalendarDate(new Date(year, monthNumber ?? 1, 0));
  return { from, to };
}

/** A month's transactions as category budgets count them. `isLoading` is also
 * true while the replenishment links refetch; a caller that keeps old numbers
 * on screen reads `queries` instead. */
export function useBudgetTransactions(month: string, occurrenceIdByTransactionId?: ReadonlyMap<string, string>): {
  transactions: CategoryBudgetTransactionLike[];
  linkedTransferGroupIds: ReadonlySet<string>;
  isLoading: boolean;
  isError: boolean;
  queries: UseQueryResult[];
} {
  const { from, to } = useMemo(() => monthDateRange(month), [month]);
  // useAllTransactions (not useTransactions) -- pages through every row
  // rather than truncating at PostgREST's default page size, same reason
  // categories.tsx's own category-browser totals use it (see
  // categoryBrowserPeriodRange): a budget figure the user relies on must
  // never silently under-count a high-volume month.
  const transactionsQuery = useAllTransactions({ from, to });
  // Spent-so-far is net of reimbursements, the same basis as Monthly Budget
  // (monthly_summary / monthly_category_spending). Only transactions that
  // actually have a reimbursement are in this map.
  const { householdId } = useAuth();
  const replenishmentLinksQuery = useHouseholdLinks(householdId);
  const linkedTransferGroupIds = useMemo(
    () => replenishmentLinksQuery.data
      ? getLinkedTransferGroupIds(replenishmentLinksQuery.data.links, replenishmentLinksQuery.data.transactions)
      : new Set<string>(),
    [replenishmentLinksQuery.data],
  );
  const effectiveAmountsQuery = useHouseholdEffectiveAmounts(householdId);
  const effectiveAmountById = useMemo(
    () =>
      new Map(
        (effectiveAmountsQuery.data ?? [])
          .filter((row) => row.transaction_id)
          .map((row) => [row.transaction_id as string, Number(row.effective_amount ?? 0)]),
      ),
    [effectiveAmountsQuery.data],
  );

  // Only bank-account money counts (see pot-exclusion.ts). Split expenses
  // need their funding breakdown so only the bank-funded slices count.
  const splitExpenseIds = useMemo(
    () => (transactionsQuery.data ?? []).filter((transaction) => transaction.type === 'expense' && transaction.is_split).map((transaction) => transaction.id),
    [transactionsQuery.data],
  );
  const allocationsQuery = useTransactionAllocationsForTransactions(splitExpenseIds);
  const allocationsByTransactionId = useMemo(() => {
    const map = new Map<string, PotAllocationLike[]>();
    for (const row of allocationsQuery.data ?? []) {
      const list = map.get(row.transaction_id) ?? [];
      list.push({
        sourceType: row.source_type === 'pot' ? 'pot' : 'account',
        accountId: row.account_id,
        potId: row.pot_id,
        amount: Number(row.amount ?? 0),
      });
      map.set(row.transaction_id, list);
    }
    return map;
  }, [allocationsQuery.data]);

  const transactions = useMemo(
    () =>
      (transactionsQuery.data ?? []).map((transaction) => {
        // A transaction this app generated directly (confirm_planned_item_
        // occurrence/confirm_planned_item_month) carries its own occurrence
        // id; one linked afterward to a pre-existing transaction only shows
        // up in the matches lookup instead. A transaction is never both.
        const linkedOccurrenceId = transaction.planned_item_occurrence_id ?? occurrenceIdByTransactionId?.get(transaction.id) ?? null;
        return {
          id: transaction.id,
          type: transaction.type,
          amount:
            transaction.type === 'expense'
              ? (effectiveAmountById.get(transaction.id) ?? transaction.amount)
              : transaction.amount,
          accountId: transaction.account_id,
          title: transaction.title,
          transactionDate: transaction.transaction_date,
          accountName: transaction.account?.name ?? '',
          categoryId: transaction.category_id,
          transferGroupId: transaction.transfer_group_id,
          linkedOccurrenceId,
          isAutoCreatedTransaction: !!transaction.planned_item_occurrence_id,
          potId: transaction.pot_id ?? null,
          allocations: allocationsByTransactionId.get(transaction.id) ?? null,
        };
      }),
    [transactionsQuery.data, occurrenceIdByTransactionId, effectiveAmountById, allocationsByTransactionId],
  );

  return {
    transactions,
    linkedTransferGroupIds,
    isLoading: allocationsQuery.isLoading || replenishmentLinksQuery.isFetching,
    isError: replenishmentLinksQuery.isError,
    queries: [transactionsQuery, replenishmentLinksQuery, effectiveAmountsQuery, allocationsQuery],
  };
}
