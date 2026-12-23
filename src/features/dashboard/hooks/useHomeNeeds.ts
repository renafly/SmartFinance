import type { UseQueryResult } from '@tanstack/react-query';

import { useAccounts } from '@/features/accounts/hooks';
import { usePendingCaptures } from '@/features/notification-capture/hooks/useNotificationInbox';
import { useHouseholdSuggestions, useRoutingSuggestions } from '@/features/replenishments/hooks/useReplenishmentSuggestions';
import { useSavingPotAccountAssignments } from '@/features/saving-pots/hooks';
import { useAllTransactions } from '@/features/transactions/hooks/useTransactions';
import { getLocalCalendarDate, parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { useAuth } from '@/providers/AuthProvider';

import type { HomeBudget } from '../home-budgets';
import { buildNeeds, type Need } from '../needs';
import type { HomeSpending } from '../spending';

/** What to look at next. Links and spare money join the list once they have loaded: neither blocks it. */
export function useHomeNeeds(
  spending: HomeSpending | null,
  budgets: { data: HomeBudget[] | null; queries: UseQueryResult[] },
): { data: Need[] | null; queries: UseQueryResult[] } {
  const { householdId, profile } = useAuth();
  const today = getLocalCalendarDate();
  const now = parseLocalCalendarDate(today)!;
  // the same request as the spending card's
  const transactionsQuery = useAllTransactions({ from: getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)) });
  const capturesQuery = usePendingCaptures(householdId ?? '', profile?.id ?? '');
  const accountsQuery = useAccounts();
  const assignmentsQuery = useSavingPotAccountAssignments();
  const suggestionsQuery = useHouseholdSuggestions(householdId);
  const routingsQuery = useRoutingSuggestions(householdId);

  const queries: UseQueryResult[] = [transactionsQuery, capturesQuery, accountsQuery, assignmentsQuery, ...budgets.queries];
  if (!transactionsQuery.data || !capturesQuery.data || !accountsQuery.data || !assignmentsQuery.data || !budgets.data) {
    return { data: null, queries };
  }

  const data = buildNeeds({
    today,
    transactions: transactionsQuery.data.map((row) => ({
      id: row.id,
      title: row.title,
      amount: Number(row.amount),
      type: row.type,
      accountId: row.account_id,
      date: row.transaction_date.slice(0, 10),
      categoryId: row.category_id,
      transferGroupId: row.transfer_group_id,
      reimbursementId: row.reimbursement_id,
      ruleId: row.generated_by_rule_id,
    })),
    overBudgets: budgets.data
      .filter((budget) => budget.state === 'over')
      .map(({ categoryId, name, left, limit }) => ({ categoryId, name, over: -left, limit })),
    captures: capturesQuery.data.length,
    links: (suggestionsQuery.data?.length ?? 0) + (routingsQuery.data?.length ?? 0),
    freeToSpend: spending?.hasCountedAccounts ? spending.free.freeToSpend : null,
    leftInBudgets: spending?.pace?.left ?? null,
    hasSavings: assignmentsQuery.data.length > 0 || accountsQuery.data.some((account) => account.type === 'savings'),
  });
  return { data, queries };
}
