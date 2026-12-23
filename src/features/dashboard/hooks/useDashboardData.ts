import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/providers/AuthProvider';
import { useHouseholdMemberDetails } from '@/features/households/hooks/useHouseholdMemberDetails';
import { accountsService } from '@/features/accounts/services/accounts.service';
import { transactionsService } from '@/features/transactions/services/transaction.service';
import { savingPotsService } from '@/features/saving-pots/services/saving-pots.service';
import { useSavingPotAccountAssignments } from '@/features/saving-pots/hooks';
import { transactionAllocationsService } from '@/features/transactions/services/transaction-allocations.service';
import { expandTransactionAllocationLegs, type BasicAllocationRow } from '@/features/transactions/utils/transaction-allocations';
import { getPersonLabel, sumBalances } from '@/features/dashboard/utils';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { excludePotAssignedAccounts } from '@/features/dashboard/network-config';
import { useDashboardNetworkConfigQuery } from '@/features/dashboard/hooks/useDashboardNetworkConfig';
import type { DashboardAccount, DashboardPot, MemberDetails } from '@/features/dashboard/types';
import { useCategories } from '@/features/categories/hooks';

/**
 * The dashboard's shared data: accounts, pots, members, categories and the
 * account buckets with pot-backed accounts excluded (so pot money is never
 * counted twice). Used by Home, the accounts network and wage flow; React
 * Query shares the cache, so each query runs once.
 */
export function useDashboardData() {
  const { t } = useTranslation('common');
  const { householdId } = useAuth();
  const membersQuery = useHouseholdMemberDetails();
  // Not memoized: a page left open into a new month moves to it on the next render.
  const now = new Date();
  const currentMonthBounds = {
    start: getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth(), 1)),
    end: getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };

  const accountsQuery = useQuery({
    queryKey: ['dashboard', 'accounts', householdId],
    queryFn: () => accountsService.getAccountsWithBalances(householdId!),
    enabled: !!householdId,
  });

  const monthlyTransactionsQuery = useQuery({
    queryKey: ['dashboard', 'monthly-account-transactions', householdId, currentMonthBounds],
    queryFn: () => transactionsService.getTransactions(householdId!, {
      from: currentMonthBounds.start,
      to: currentMonthBounds.end,
    }),
    enabled: !!householdId,
  });

  const savingPotsQuery = useQuery({
    queryKey: ['dashboard', 'saving-pots', householdId],
    queryFn: () => savingPotsService.getSavingPots(householdId!),
    enabled: !!householdId,
  });

  const savingPotBalancesQuery = useQuery({
    queryKey: ['dashboard', 'saving-pot-balances', householdId],
    queryFn: () => savingPotsService.getBalances(householdId!),
    enabled: !!householdId,
  });

  // Which accounts back a saving pot -- needed up here (rather than beside
  // Wage Flow further down, where this hook used to live) so the
  // investment/savings/everyday account totals below can exclude
  // pot-backed accounts and avoid double-counting the same balance under
  // both a pot and its backing account's bucket.
  const savingPotAssignmentsQuery = useSavingPotAccountAssignments();

  // Filtered to expense categories since that's the only kind Wage Flow
  // category rules (and the old category network section) ever needed.
  const categoriesQuery = useCategories('expense');

  // Personal, per-profile display preference for the 3D accounts network --
  // declared up here (rather than beside where it's used, further down) so
  // it can gate `isPreparingDashboard` the same way the other queries do.
  const dashboardNetworkConfigQuery = useDashboardNetworkConfigQuery();

  const accounts = (accountsQuery.data ?? []) as DashboardAccount[];
  const categories = (categoriesQuery.data ?? []) as any[];
  const savingPots = (savingPotsQuery.data ?? []) as DashboardPot[];
  const savingPotBalances = (savingPotBalancesQuery.data ?? []) as DashboardPot[];
  const members = (membersQuery.data ?? []) as MemberDetails[];
  // Same problem as Wage Flow below: a split transaction comes back from
  // getTransactions as one row carrying its representative account_id and
  // full amount, which would dump this month's entire change onto one
  // account/bucket instead of spreading it across every account it actually
  // moved through. Expand split rows into per-account legs (see
  // expandTransactionAllocationLegs) before bucketing by account_id.
  const monthlySplitTransactionIds = useMemo(
    () =>
      ((monthlyTransactionsQuery.data ?? []) as any[])
        .filter((item) => item.is_split)
        .map((item) => item.id as string),
    [monthlyTransactionsQuery.data],
  );
  const monthlyAllocationsQuery = useQuery({
    queryKey: ['transaction-allocations-bulk', monthlySplitTransactionIds],
    queryFn: () => transactionAllocationsService.getForTransactions(monthlySplitTransactionIds),
    enabled: monthlySplitTransactionIds.length > 0,
  });
  const monthlyAllocationsByTransactionId = useMemo(() => {
    const map = new Map<string, BasicAllocationRow[]>();
    for (const row of (monthlyAllocationsQuery.data ?? []) as any[]) {
      const list = map.get(row.transaction_id) ?? [];
      list.push(row);
      map.set(row.transaction_id, list);
    }
    return map;
  }, [monthlyAllocationsQuery.data]);
  const expandedMonthlyTransactions = useMemo(
    () =>
      expandTransactionAllocationLegs(
        (monthlyTransactionsQuery.data ?? []) as any[],
        monthlyAllocationsByTransactionId,
        (savingPotAssignmentsQuery.data ?? []) as any[],
      ),
    [monthlyTransactionsQuery.data, monthlyAllocationsByTransactionId, savingPotAssignmentsQuery.data],
  );
  const monthlyBalanceChangesByAccount = useMemo(() => {
    const totals = new Map<string, number>();
    for (const transaction of expandedMonthlyTransactions as any[]) {
      if (!transaction.account_id) continue;
      const signedAmount = Number(transaction.amount ?? 0) * (transaction.type === 'income' ? 1 : -1);
      totals.set(transaction.account_id, (totals.get(transaction.account_id) ?? 0) + signedAmount);
    }
    return totals;
  }, [expandedMonthlyTransactions]);

  const memberMap = useMemo(() => {
    const map = new Map<string, MemberDetails>();
    for (const member of members) {
      map.set(member.userId, member);
    }
    return map;
  }, [members]);

  // Accounts assigned to a saving pot are already fully represented by that
  // pot's balance (see the `saving_pot_balances` view -- a pot's balance is
  // the sum of its assigned accounts' *entire* current balance, and an
  // account can back at most one pot). Every Dashboard total/card/graph
  // built from account-type buckets below (investment/savings/every-day)
  // must exclude these accounts, or that same money gets counted a second
  // time under its account-type bucket on top of the Pots total/nodes.
  // Doesn't touch Wage Flow, which intentionally still lists every account
  // (with its pot as metadata) since "pot" means something different there.
  const potAssignedAccountIds = useMemo(
    () => new Set((savingPotAssignmentsQuery.data ?? []).map((assignment: any) => assignment.account_id)),
    [savingPotAssignmentsQuery.data],
  );
  const dashboardEligibleAccounts = useMemo(
    () => excludePotAssignedAccounts(accounts, potAssignedAccountIds),
    [accounts, potAssignedAccountIds],
  );

  const investmentAccounts = useMemo(
    () =>
      dashboardEligibleAccounts
        .filter((account) => account.type === 'investment' || account.type === 'ppr')
        .slice()
        .sort((a, b) => {
          const typeOrder = (value: string) => (value === 'investment' ? 0 : value === 'ppr' ? 1 : 99);
          const ownerA = a.owner_profile_id ? getPersonLabel(memberMap.get(a.owner_profile_id), t('dashboard.shared')) : t('dashboard.shared');
          const ownerB = b.owner_profile_id ? getPersonLabel(memberMap.get(b.owner_profile_id), t('dashboard.shared')) : t('dashboard.shared');
          return (
            typeOrder(a.type) - typeOrder(b.type) ||
            ownerA.localeCompare(ownerB) ||
            a.name.localeCompare(b.name)
          );
        }),
    [dashboardEligibleAccounts, memberMap, t],
  );

  const savingsAccounts = useMemo(
    () => dashboardEligibleAccounts.filter((account) => account.type === 'savings'),
    [dashboardEligibleAccounts],
  );

  const investmentMonthlyChange = useMemo(
    () =>
      sumBalances(
        investmentAccounts,
        (account) => monthlyBalanceChangesByAccount.get(account.id) ?? 0,
      ),
    [investmentAccounts, monthlyBalanceChangesByAccount],
  );

  const savingsMonthlyChange = useMemo(
    () =>
      sumBalances(
        savingsAccounts,
        (account) => monthlyBalanceChangesByAccount.get(account.id) ?? 0,
      ),
    [monthlyBalanceChangesByAccount, savingsAccounts],
  );

  const investmentTotal = useMemo(
    () => sumBalances(investmentAccounts, (account) => Number(account.current_balance ?? account.balance ?? 0)),
    [investmentAccounts],
  );

  const savingsAccountTotal = useMemo(
    () => sumBalances(savingsAccounts, (account) => Number(account.current_balance ?? account.balance ?? 0)),
    [savingsAccounts],
  );

  const savingPotsTotal = useMemo(
    () => sumBalances(savingPotBalances, (pot) => Number(pot.balance ?? 0)),
    [savingPotBalances],
  );

  return {
    accounts,
    accountsQuery,
    categories,
    categoriesQuery,
    dashboardEligibleAccounts,
    dashboardNetworkConfigQuery,
    expandedMonthlyTransactions,
    investmentAccounts,
    investmentMonthlyChange,
    investmentTotal,
    memberMap,
    members,
    membersQuery,
    monthlyAllocationsByTransactionId,
    monthlyAllocationsQuery,
    monthlyBalanceChangesByAccount,
    monthlySplitTransactionIds,
    monthlyTransactionsQuery,
    potAssignedAccountIds,
    savingPotAssignmentsQuery,
    savingPotBalances,
    savingPotBalancesQuery,
    savingPots,
    savingPotsQuery,
    savingPotsTotal,
    savingsAccountTotal,
    savingsAccounts,
    savingsMonthlyChange,
  };
}
