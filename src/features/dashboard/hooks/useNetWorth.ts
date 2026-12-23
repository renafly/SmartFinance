import { useMemo } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useAccounts, useAccountsWithBalances } from '@/features/accounts/hooks';
import { useAccountValuations } from '@/features/accounts/hooks/useAccountValuations';
import { useHouseholdMemberDetails } from '@/features/households/hooks/useHouseholdMemberDetails';
import { useSavingPotAccountAssignments } from '@/features/saving-pots/hooks';
import { useAllTransactions } from '@/features/transactions/hooks/useTransactions';
import { transactionAllocationsService } from '@/features/transactions/services/transaction-allocations.service';
import { expandTransactionAllocationLegs, type BasicAllocationRow } from '@/features/transactions/utils/transaction-allocations';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { useAuth } from '@/providers/AuthProvider';

import { buildNetWorth, firstDayNeeded, type NetWorth, type NetWorthAccount, type NetWorthLeg } from '../net-worth';

/** A year of ids does not fit in one URL. */
const ID_CHUNK = 100;

export type NetWorthData = {
  owners: { id: string | null; label: string }[];
  /** undefined = everyone, null = shared */
  of(owner?: string | null): NetWorth;
};

/** Everything the net worth card shows. Read only. `data` is null until every source has loaded. */
export function useNetWorth(): { data: NetWorthData | null; queries: UseQueryResult[] } {
  const { t } = useTranslation('common');
  const { profile } = useAuth();
  const userId = profile?.id;
  const today = getLocalCalendarDate();

  const balancesQuery = useAccountsWithBalances();
  const accountsQuery = useAccounts();
  const assignmentsQuery = useSavingPotAccountAssignments();
  const valuationsQuery = useAccountValuations();
  const membersQuery = useHouseholdMemberDetails();
  // shortcut: loads a year of rows to draw 12 totals; a server-side monthly total is the upgrade.
  const transactionsQuery = useAllTransactions(
    { from: firstDayNeeded(valuationsQuery.data ?? [], today) },
    { enabled: !!valuationsQuery.data },
  );
  const splitIds = useMemo(
    () => (transactionsQuery.data ?? []).filter((row) => row.is_split).map((row) => row.id).sort(),
    [transactionsQuery.data],
  );
  const allocationsQuery = useQuery({
    // under "transactions" so every transaction write refreshes it
    queryKey: ['transactions', 'allocations', 'chunked', splitIds],
    queryFn: async () => {
      const rows = [];
      for (let start = 0; start < splitIds.length; start += ID_CHUNK) {
        rows.push(...(await transactionAllocationsService.getForTransactions(splitIds.slice(start, start + ID_CHUNK))));
      }
      return rows;
    },
    enabled: splitIds.length > 0,
  });

  const balances = balancesQuery.data;
  const activeAccounts = accountsQuery.data;
  const assignments = assignmentsQuery.data;
  const valuations = valuationsQuery.data;
  const members = membersQuery.data;
  const transactions = transactionsQuery.data;
  const allocations = allocationsQuery.data;

  const data = useMemo((): NetWorthData | null => {
    if (!balances || !activeAccounts || !assignments || !valuations || !members || !transactions) return null;
    if (splitIds.length > 0 && !allocations) return null;

    // the balances also list archived accounts, without saying so
    const ownerById = new Map(activeAccounts.map((account) => [account.id, account.owner_profile_id ?? null]));
    const accounts: NetWorthAccount[] = balances.flatMap((account) =>
      account.id && ownerById.has(account.id)
        ? [{ id: account.id, type: String(account.type), owner: ownerById.get(account.id)!, balance: Number(account.current_balance ?? 0) }]
        : [],
    );

    const allocationsById = new Map<string, BasicAllocationRow[]>();
    for (const row of (allocations ?? []) as (BasicAllocationRow & { transaction_id: string })[]) {
      // a slice paid by a pot moves no account, as in useHomeSpending
      const slice = row.source_type === 'pot' ? { ...row, amount: 0 } : row;
      allocationsById.set(row.transaction_id, [...(allocationsById.get(row.transaction_id) ?? []), slice]);
    }
    const legs: NetWorthLeg[] = expandTransactionAllocationLegs(transactions, allocationsById, assignments).map((row) => ({
      accountId: row.account_id,
      amount: row.type === 'income' ? Number(row.amount) : -Number(row.amount),
      date: row.transaction_date.slice(0, 10),
    }));

    const owning = new Set(accounts.map((account) => account.owner));
    const others = members
      .filter((member) => member.userId !== userId && owning.has(member.userId))
      .map((member) => ({ id: member.userId, label: member.fullName?.trim().split(/\s+/)[0] || t('settings.unnamedUser') }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const owners = [
      ...(userId && owning.has(userId) ? [{ id: userId, label: t('dashboard.home.net.you') }] : []),
      ...others,
      ...(owning.has(null) ? [{ id: null, label: t('dashboard.home.net.shared') }] : []),
    ];

    const goalAccountIds = new Set(assignments.map((assignment) => assignment.account_id));
    return {
      owners,
      of: (owner) =>
        buildNetWorth({
          accounts: owner === undefined ? accounts : accounts.filter((account) => account.owner === owner),
          goalAccountIds,
          legs,
          valuations,
          today,
        }),
    };
  }, [balances, activeAccounts, assignments, valuations, members, transactions, allocations, splitIds, userId, today, t]);

  const queries: UseQueryResult[] = [
    balancesQuery,
    accountsQuery,
    assignmentsQuery,
    valuationsQuery,
    membersQuery,
    transactionsQuery,
    allocationsQuery,
  ];

  return { data, queries: queries.filter((query) => query.isEnabled) };
}
