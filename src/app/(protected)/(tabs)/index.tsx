import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { Amount } from '@/components/amount';
import { Card, Page, Section, formatCurrency, formatDate, Button } from '@/components/migrated-page';
import { Badge, EmptyState, MetricCard } from '@/components/data-surface';
import { SelectionOptionRow, SelectionShell, SelectionTrigger } from '@/components/selection-shell';
import { AuthLoadingTransition } from '@/features/auth/components/auth-loading-transition';
import { useTheme } from '@/theme/ThemeProvider';
import { textStyles, typography } from '@/theme/typography';
import { SegmentedControl } from '@/components/segmented-control';
import { spacing } from '@/theme/spacing';
import { useResponsiveMetrics } from '@/theme/responsive';
import { radius } from '@/theme/radius';
import { displayCurrency } from '@/shared/lib/mask-currency';
import { usePrivacyStore } from '@/stores/privacyStore';
import { generateColorShades } from '@/shared/lib/color';

import { useAuth } from '../../../providers/AuthProvider';
import { useHouseholdMemberDetails } from '../../../features/households/hooks/useHouseholdMemberDetails';
import { useDefaultHousehold, useMyHouseholds } from '../../../features/households/hooks';
import { HouseholdSetupCard } from '../../../features/households/components/household-setup-card';
import { accountsService } from '../../../features/accounts/services/accounts.service';
import { transactionsService } from '../../../features/transactions/services/transaction.service';
import { savingPotsService } from '../../../features/saving-pots/services/saving-pots.service';
import { useSavingPotAccountAssignments } from '../../../features/saving-pots/hooks';
import {
  useAllTransactions,
  useTransactionMovementsInfinite,
  useTransactionMovementsSummary,
} from '../../../features/transactions/hooks/useTransactions';
import { usePendingCaptures } from '@/features/notification-capture/hooks/useNotificationInbox';
import { resolveMovementKind } from '@/features/transactions/utils/transaction-amount';
import { useHouseholdReimbursements } from '../../../features/transactions/hooks/useTransactionReimbursements';
import { transactionAllocationsService } from '../../../features/transactions/services/transaction-allocations.service';
import {
  expandTransactionAllocationLegs,
  type BasicAllocationRow,
} from '../../../features/transactions/utils/transaction-allocations';

import { AllocationDonut } from '../../../features/dashboard/components/allocation-donut';
import { AllocationLegend } from '../../../features/dashboard/components/allocation-legend';
import { AccountsNetworkSection } from '../../../features/dashboard/components/accounts-network-section';
import { getPersonLabel, sumBalances } from '../../../features/dashboard/utils';
import { getLocalCalendarDate } from '../../../features/transactions/utils/transaction-create-form';
import {
  buildAccountAccentPalette,
  buildAccountNetworkNodes,
  buildPotNetworkNodes,
  combineDashboardNetworkNodes,
} from '../../../features/dashboard/network-data';
import {
  buildDefaultDashboardNetworkConfig,
  excludePotAssignedAccounts,
  filterAccountsByDashboardNetworkConfig,
  filterPotsByDashboardNetworkConfig,
  getAccountNetworkGroup,
  type DashboardNetworkConfigGroup,
} from '../../../features/dashboard/network-config';
import {
  useDashboardNetworkConfigQuery,
  useSaveDashboardNetworkConfig,
} from '../../../features/dashboard/hooks/useDashboardNetworkConfig';
import {
  DashboardNetworkConfigPanel,
  type DashboardNetworkConfigGroupDef,
} from '../../../features/dashboard/components/dashboard-network-config-panel';
import type { DashboardAccount, DashboardPot, MemberDetails, AllocationSegment } from '../../../features/dashboard/types';

import { useCategories } from '../../../features/categories/hooks';

import {
  buildWageFlowConfigFromCategories,
  calculateWageFlow,
  computeDateRange,
  resolveWageFlowColor,
} from '@/features/financial-insights';
import {
  WageFlowChart,
  WageFlowCategoryMenu,
  type WageFlowChartBucket,
} from '@/features/financial-insights/components/insight-charts';
import { WageFlowDetailsPanel } from '@/features/financial-insights/components/wage-flow-details-panel';
function formatSignedCurrency(value: number) {
  return `${value > 0 ? '+' : ''}${formatCurrency(value)}`;
}

type WageFlowRangePreset = '1m' | 'last_month' | '3m' | '6m' | '9m' | '12m' | '24m';

export default function DashboardScreen() {
  const { t } = useTranslation('common');
  const { profile, householdId, isLoading: isAuthLoading, sessionError } = useAuth();
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const membersQuery = useHouseholdMemberDetails();
  const householdsQuery = useMyHouseholds();
  const setDefaultHousehold = useDefaultHousehold();
  const [householdPickerOpen, setHouseholdPickerOpen] = useState(false);
  const currentMonthBounds = useMemo(() => {
    const now = new Date();
    return {
      start: getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth(), 1)),
      end: getLocalCalendarDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
  }, []);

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

  const isPreparingDashboard = [
    accountsQuery,
    monthlyTransactionsQuery,
    savingPotsQuery,
    savingPotBalancesQuery,
    membersQuery,
    householdsQuery,
    categoriesQuery,
    dashboardNetworkConfigQuery,
    savingPotAssignmentsQuery,
  ].some((query) => query.isPending && query.fetchStatus === 'fetching');

  const accounts = (accountsQuery.data ?? []) as DashboardAccount[];
  const categories = (categoriesQuery.data ?? []) as any[];
  const savingPots = (savingPotsQuery.data ?? []) as DashboardPot[];
  const savingPotBalances = (savingPotBalancesQuery.data ?? []) as DashboardPot[];
  const members = (membersQuery.data ?? []) as MemberDetails[];
  const households = householdsQuery.data ?? [];
  const currentHousehold = households.find((item: any) => item.id === householdId);
  const currentHouseholdName = currentHousehold?.name?.trim() || t('settings.currentHouseholdLabel');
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

  const netWorthTotal = investmentTotal + savingsAccountTotal;
  // This month's money in and out, same numbers as the Activity summary;
  // transfers move money between the household's own accounts, so they're left out.
  const monthSummary = useTransactionMovementsSummary({
    from: currentMonthBounds.start,
    to: currentMonthBounds.end,
    excludeTransfers: true,
  }).data;
  const latestMovements = (useTransactionMovementsInfinite({}, 3).data?.pages[0] ?? []).slice(0, 3) as any[];
  const pendingCaptureCount = usePendingCaptures(householdId ?? '', profile?.id ?? '').data?.length ?? 0;
  // Month-to-date movement of the same accounts that make up net worth.
  const netWorthMonthlyChange = investmentMonthlyChange + savingsMonthlyChange;
  // With values hidden, don't leak the direction through color or icon either.
  const netWorthDeltaColor = hideValues
    ? colors.textSecondary
    : netWorthMonthlyChange < 0
      ? colors.financialNegative
      : colors.financialPositive;

  const allocationSegments = useMemo<AllocationSegment[]>(
    () => [
      {
        key: 'invested',
        label: t('dashboard.invested'),
        value: investmentTotal,
        color: colors.financialInvested,
        icon: 'trending-up-outline',
      },
      {
        key: 'savings',
        label: t('dashboard.savingsAccounts'),
        value: savingsAccountTotal,
        color: colors.financialGoal,
        icon: 'file-tray-full-outline',
      },
    ],
    [colors.financialInvested, colors.financialGoal, investmentTotal, savingsAccountTotal, t],
  );

  const accountAccentPalette = useMemo(
    () =>
      buildAccountAccentPalette({
        primary: colors.primary,
        financialPositive: colors.financialPositive,
        financialNeutral: colors.financialNeutral,
        financialGoal: colors.financialGoal,
        financialAttention: colors.financialAttention,
        info: colors.info,
        warning: colors.warning,
        destructive: colors.destructive,
      }),
    [colors.destructive, colors.financialAttention, colors.financialGoal, colors.financialNeutral, colors.financialPositive, colors.info, colors.primary, colors.warning],
  );
  const everydayAccounts = useMemo(
    () => dashboardEligibleAccounts.filter((account) => getAccountNetworkGroup(account.type) === 'accountIds'),
    [dashboardEligibleAccounts],
  );

  // ---- Accounts network 3D config (which accounts/pots appear as nodes) --
  // Personal, per-profile display preference persisted in the
  // `dashboard_network_configs` Supabase table -- see
  // `useDashboardNetworkConfig` for why this isn't shared household data
  // the way Wage Flow categories are.
  const dashboardNetworkConfigAccounts = useMemo(
    () => dashboardEligibleAccounts.map((account) => ({ id: account.id, type: account.type })),
    [dashboardEligibleAccounts],
  );
  const dashboardNetworkConfigPots = useMemo(
    () => savingPotBalances.map((pot) => ({ id: pot.id })),
    [savingPotBalances],
  );
  const dashboardNetworkDefaultConfig = useMemo(
    () =>
      buildDefaultDashboardNetworkConfig({
        accounts: dashboardNetworkConfigAccounts,
        pots: dashboardNetworkConfigPots,
      }),
    [dashboardNetworkConfigAccounts, dashboardNetworkConfigPots],
  );
  const saveDashboardNetworkConfig = useSaveDashboardNetworkConfig();
  // `undefined` (still loading) and `null` (profile has never customized
  // the network) both fall back to "everything selected".
  const dashboardNetworkConfig = dashboardNetworkConfigQuery.data ?? dashboardNetworkDefaultConfig;
  function setDashboardNetworkGroupSelection(group: DashboardNetworkConfigGroup, ids: string[]) {
    saveDashboardNetworkConfig.mutate({ ...dashboardNetworkConfig, [group]: ids });
  }
  function resetDashboardNetworkConfig() {
    saveDashboardNetworkConfig.mutate(dashboardNetworkDefaultConfig);
  }
  const [networkConfigOpen, setNetworkConfigOpen] = useState(false);

  const filteredNetworkAccounts = useMemo(
    () => filterAccountsByDashboardNetworkConfig(dashboardEligibleAccounts, dashboardNetworkConfig),
    [dashboardEligibleAccounts, dashboardNetworkConfig],
  );
  const filteredNetworkPots = useMemo(
    () => filterPotsByDashboardNetworkConfig(savingPotBalances, dashboardNetworkConfig),
    [savingPotBalances, dashboardNetworkConfig],
  );
  const dashboardNetworkNodes = useMemo(() => {
    const accountNodes = buildAccountNetworkNodes(
      filteredNetworkAccounts,
      memberMap,
      accountAccentPalette,
      t('dashboard.shared'),
      t('dashboard.unnamedPerson'),
    );
    const potNodes = buildPotNetworkNodes(filteredNetworkPots, accountAccentPalette, t('dashboard.pots'));
    return combineDashboardNetworkNodes(accountNodes, potNodes, accountAccentPalette);
  }, [accountAccentPalette, filteredNetworkAccounts, filteredNetworkPots, memberMap, t]);
  const dashboardNetworkTotal = useMemo(
    () => sumBalances(dashboardNetworkNodes, (node) => node.value),
    [dashboardNetworkNodes],
  );

  const dashboardNetworkAccountOptions = useMemo(
    () =>
      everydayAccounts.map((account) => ({
        id: account.id,
        name: account.name,
        subtitle: account.owner_profile_id
          ? getPersonLabel(memberMap.get(account.owner_profile_id), t('dashboard.unnamedPerson'))
          : t('dashboard.shared'),
        balance: Number(account.current_balance ?? account.balance ?? 0),
      })),
    [everydayAccounts, memberMap, t],
  );
  const dashboardNetworkInvestmentOptions = useMemo(
    () =>
      investmentAccounts.map((account) => ({
        id: account.id,
        name: account.name,
        subtitle: account.owner_profile_id
          ? getPersonLabel(memberMap.get(account.owner_profile_id), t('dashboard.unnamedPerson'))
          : t('dashboard.shared'),
        balance: Number(account.current_balance ?? account.balance ?? 0),
      })),
    [investmentAccounts, memberMap, t],
  );
  const dashboardNetworkSavingsOptions = useMemo(
    () =>
      savingsAccounts.map((account) => ({
        id: account.id,
        name: account.name,
        subtitle: account.owner_profile_id
          ? getPersonLabel(memberMap.get(account.owner_profile_id), t('dashboard.unnamedPerson'))
          : t('dashboard.shared'),
        balance: Number(account.current_balance ?? account.balance ?? 0),
      })),
    [savingsAccounts, memberMap, t],
  );
  const dashboardNetworkPotOptions = useMemo(
    () =>
      savingPotBalances.map((pot) => ({
        id: pot.id,
        name: pot.name,
        balance: Number(pot.balance ?? 0),
      })),
    [savingPotBalances],
  );
  const dashboardNetworkConfigGroups: DashboardNetworkConfigGroupDef[] = useMemo(
    () => [
      {
        group: 'accountIds',
        label: t('dashboard.accounts'),
        hint: t('dashboard.networkConfigAccountsHint'),
        emptyLabel: t('insights.wageFlow.noAccounts'),
        iconName: 'wallet-outline',
        options: dashboardNetworkAccountOptions,
      },
      {
        group: 'investmentAccountIds',
        label: t('dashboard.investmentAccountsTitle'),
        hint: t('dashboard.investmentAccountsSubtitle', { count: investmentAccounts.length }),
        emptyLabel: t('dashboard.noInvestmentAccounts'),
        iconName: 'trending-up-outline',
        options: dashboardNetworkInvestmentOptions,
      },
      {
        group: 'savingsAccountIds',
        label: t('dashboard.savingsAccountsTitle'),
        hint: t('dashboard.savingsAccountsSubtitle', { count: savingsAccounts.length }),
        emptyLabel: t('dashboard.noSavingsAccounts'),
        iconName: 'file-tray-full-outline',
        options: dashboardNetworkSavingsOptions,
      },
      {
        group: 'potIds',
        label: t('dashboard.savingPotsTitle'),
        hint: t('dashboard.savingPotsSubtitle', { count: savingPotBalances.length }),
        emptyLabel: t('dashboard.noSavingPots'),
        iconName: 'flag-outline',
        options: dashboardNetworkPotOptions,
      },
    ],
    [
      dashboardNetworkAccountOptions,
      dashboardNetworkInvestmentOptions,
      dashboardNetworkPotOptions,
      dashboardNetworkSavingsOptions,
      investmentAccounts.length,
      savingPotBalances.length,
      savingsAccounts.length,
      t,
    ],
  );
  // ---- end accounts network 3D config -----------------------------------

  const totalInvestmentAccounts = investmentAccounts.length;
  const totalSavingsAccounts = savingsAccounts.length;
  const totalPots = savingPots.length;

  // ---- Wage Flow (moved here from Insights) --------------------------
  const wageFlowNow = useMemo(() => new Date(), []);
  const [wageFlowRangePreset, setWageFlowRangePreset] = useState<WageFlowRangePreset>('1m');
  const wageFlowRange = useMemo(
    () => computeDateRange(wageFlowRangePreset, wageFlowNow),
    [wageFlowNow, wageFlowRangePreset],
  );
  const wageFlowPeriodLabel = useMemo(() => {
    const monthYear = (dateString: string) =>
      new Date(`${dateString}T12:00:00`).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      });
    const fromLabel = monthYear(wageFlowRange.from);
    const toLabel = monthYear(wageFlowRange.to);
    return fromLabel === toLabel ? fromLabel : `${fromLabel} – ${toLabel}`;
  }, [wageFlowRange]);
  const wageFlowTransactionsQuery = useAllTransactions({
    from: wageFlowRange.from,
    to: wageFlowRange.to,
  });
  // Split transactions come back from useAllTransactions as a single row
  // (the raw `transactions` table has no notion of the funding-source
  // breakdown) carrying only their representative account_id and full
  // amount -- exactly what calculateWageFlow's account-matching logic must
  // NOT see, or a split income/expense gets entirely attributed to one
  // account instead of split across whichever accounts it actually moved
  // through. Fetch the allocation rows for just this period's split
  // transactions and expand them into per-account legs before handing the
  // list to calculateWageFlow (see expandTransactionAllocationLegs).
  const wageFlowSplitTransactionIds = useMemo(
    () =>
      ((wageFlowTransactionsQuery.data ?? []) as any[])
        .filter((item) => item.is_split)
        .map((item) => item.id as string),
    [wageFlowTransactionsQuery.data],
  );
  const wageFlowAllocationsQuery = useQuery({
    queryKey: ['transaction-allocations-bulk', wageFlowSplitTransactionIds],
    queryFn: () => transactionAllocationsService.getForTransactions(wageFlowSplitTransactionIds),
    enabled: wageFlowSplitTransactionIds.length > 0,
  });
  const wageFlowAllocationsByTransactionId = useMemo(() => {
    const map = new Map<string, BasicAllocationRow[]>();
    for (const row of (wageFlowAllocationsQuery.data ?? []) as any[]) {
      const list = map.get(row.transaction_id) ?? [];
      list.push(row);
      map.set(row.transaction_id, list);
    }
    return map;
  }, [wageFlowAllocationsQuery.data]);
  const expandedWageFlowTransactions = useMemo(
    () =>
      expandTransactionAllocationLegs(
        (wageFlowTransactionsQuery.data ?? []) as any[],
        wageFlowAllocationsByTransactionId,
        (savingPotAssignmentsQuery.data ?? []) as any[],
      ),
    [wageFlowTransactionsQuery.data, wageFlowAllocationsByTransactionId, savingPotAssignmentsQuery.data],
  );

  // Reimbursements net into the expense they repaid (fully repaid -> hidden,
  // partly repaid -> only what's still missing) instead of showing the
  // expense and then the repayment as income. See
  // netReimbursedWageFlowTransactions.
  const wageFlowReimbursementsQuery = useHouseholdReimbursements(householdId);
  const wageFlowReimbursements = useMemo(
    () =>
      wageFlowReimbursementsQuery.data
        ? wageFlowReimbursementsQuery.data.map((row) => ({
            transactionId: row.transaction_id,
            amount: Number(row.amount),
            accountId: row.source_type === 'account' ? row.account_id : null,
          }))
        : undefined,
    [wageFlowReimbursementsQuery.data],
  );

  const potLabelByAccountId = useMemo(() => {
    const potNames = new Map(savingPots.map((pot) => [pot.id, pot.name]));
    const map = new Map<string, string>();
    for (const assignment of (savingPotAssignmentsQuery.data ?? []) as any[]) {
      const potName = potNames.get(assignment.pot_id);
      if (potName) map.set(assignment.account_id, potName);
    }
    return map;
  }, [savingPotAssignmentsQuery.data, savingPots]);
  const wageFlowOwnerLabelByAccountId = useMemo(() => {
    const sharedLabel = t('dashboard.shared');
    const map = new Map<string, string>();
    for (const account of accounts) {
      const owner = account.owner_profile_id
        ? getPersonLabel(memberMap.get(account.owner_profile_id), sharedLabel)
        : sharedLabel;
      map.set(account.id, owner);
    }
    return map;
  }, [accounts, memberMap, t]);

  const wageFlowAccountOptions = useMemo(
    () =>
      accounts.map((account) => ({
        id: account.id,
        name: account.name,
        type: account.type,
        potLabel: potLabelByAccountId.get(account.id) ?? null,
        ownerLabel: wageFlowOwnerLabelByAccountId.get(account.id) ?? t('dashboard.shared'),
        currentBalance: Number(account.current_balance ?? account.balance ?? 0),
      })),
    [accounts, potLabelByAccountId, t, wageFlowOwnerLabelByAccountId],
  );
  // Transfer destinations show both the account and the pot it backs.
  const wageFlowDestinationLabelById = useMemo(
    () =>
      new Map(
        wageFlowAccountOptions.map((account) => [
          account.id,
          account.potLabel ? `${account.name} (${account.potLabel})` : account.name,
        ]),
      ),
    [wageFlowAccountOptions],
  );
  const wageFlowAccountLabelById = useMemo(
    () => new Map(wageFlowAccountOptions.map((account) => [account.id, account.potLabel ?? account.name])),
    [wageFlowAccountOptions],
  );
  // Wage Flow buckets are the household's main expense categories, straight
  // from the Categories section -- no separate Wage Flow configuration (see
  // buildWageFlowConfigFromCategories).
  const wageFlowConfig = useMemo(
    () => buildWageFlowConfigFromCategories(categories as any[]),
    [categories],
  );

  const [selectedWageFlowKey, setSelectedWageFlowKey] = useState<string | null>(null);
  const [wageFlowMenuCollapsed, setWageFlowMenuCollapsed] = useState(false);
  const [wageFlowDetailsCollapsed, setWageFlowDetailsCollapsed] = useState(false);

  // Shared by both the chart (tapping a segment) and the category menu
  // (tapping a row) so a repeat tap on the already-selected category always
  // deselects it, the same way in either place.
  function handleSelectWageFlowKey(key: string) {
    setSelectedWageFlowKey((current) => (current === key ? null : key));
  }

  const wageFlow = useMemo(
    () =>
      calculateWageFlow({
        transactions: expandedWageFlowTransactions as any,
        accounts: accounts as any,
        categories: categories as any,
        config: wageFlowConfig,
        range: wageFlowRange,
        otherCategoryLabel: t('insights.wageFlow.otherSubcategory'),
        reimbursements: wageFlowReimbursements,
      }),
    [accounts, categories, t, wageFlowConfig, wageFlowRange, expandedWageFlowTransactions, wageFlowReimbursements],
  );
  const wageFlowResultById = useMemo(
    () => new Map(wageFlow.categories.map((category) => [category.id, category])),
    [wageFlow.categories],
  );
  const wageFlowBuckets: WageFlowChartBucket[] = useMemo(
    () =>
      // Always largest share first (ties: larger amount, then name), in the
      // chart and the category menu alike.
      [...wageFlow.categories]
        .sort((a, b) => b.share - a.share || b.amount - a.amount || a.name.localeCompare(b.name))
        .map((category) => {
        const color = resolveWageFlowColor(
          category.colorToken,
          colors as unknown as Record<string, string>,
          colors.financialNeutral,
        );
        // Split this bucket's flow into one shade per contributing
        // subcategory (largest first, closest to the true base color) so
        // the ribbon/bar visually reflects what makes up the total, only
        // when calculateWageFlow found more than one contributing group.
        const shades =
          category.subcategories.length > 1
            ? generateColorShades(color, category.subcategories.length)
            : [];

        return {
          key: category.id,
          label: category.name,
          icon: (category.icon as WageFlowChartBucket['icon']) || 'ellipse-outline',
          amount: category.amount,
          share: category.share,
          color,
          subcategories: category.subcategories.map((sub, index) => ({
            key: sub.id,
            label: sub.name,
            amount: sub.amount,
            share: sub.share,
            color: shades[index] ?? color,
          })),
          matches: category.matches.map((match) => ({
            id: match.id,
            title: match.title,
            amount: match.amount,
            transactionDate: match.transactionDate,
            accountLabel: wageFlowAccountLabelById.get(match.accountId) ?? match.accountId,
            ownerLabel: wageFlowOwnerLabelByAccountId.get(match.accountId) ?? t('dashboard.shared'),
            isTransfer: match.isTransfer,
            categoryId: match.categoryId,
            destinationLabel: match.destinationAccountId
              ? wageFlowDestinationLabelById.get(match.destinationAccountId) ?? null
              : null,
          })),
        };
      }),
    [colors, t, wageFlow.categories, wageFlowAccountLabelById, wageFlowOwnerLabelByAccountId, wageFlowDestinationLabelById],
  );
  const selectedWageFlowCategory =
    wageFlowBuckets.find((bucket) => bucket.key === selectedWageFlowKey) ?? null;

  // ---- end Wage Flow ---------------------------------------------------

  // Household setup is offered only once membership has been *successfully*
  // loaded from the database and is empty. While it's loading, or if the load
  // failed, householdId === null means "unknown", not "no household".
  const needsHouseholdSetup = !isAuthLoading && !sessionError && householdId === null;

  if (needsHouseholdSetup) {
    return (
      <Page
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle', { name: profile?.full_name ? `, ${profile.full_name}` : '' })}
      >
        <HouseholdSetupCard />
      </Page>
    );
  }

  if (isPreparingDashboard || householdId === null) return <AuthLoadingTransition />;

  return (
    <Page
      title={t('dashboard.title')}
      subtitle={t('dashboard.subtitle', { name: profile?.full_name ? `, ${profile.full_name}` : '' })}
      actions={
        households.length <= 1 ? undefined : (
        <SelectionTrigger
          label={t('dashboard.household')}
          valueLabel={currentHouseholdName}
          placeholder={t('dashboard.selectHousehold')}
          iconName="home-outline"
          disabled={setDefaultHousehold.isPending}
          onPress={() => setHouseholdPickerOpen(true)}
        />
        )
      }
    >
      <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: responsive.isPhone ? 'column' : 'row', padding: responsive.isPhone ? spacing(4) : spacing(5) }]}>
        <View style={styles.heroCopy}>
          <Badge label={t('dashboard.netWorthScope')} tone="primary" />
          <Text
            style={[
              styles.heroLabel,
              {
                color: colors.textSecondary,
                fontSize: responsive.isPhone ? typography.fontSize[12] : typography.fontSize[13],
              },
            ]}
          >
            {t('dashboard.netWorthTotal')}
          </Text>
          <Amount
            value={netWorthTotal}
            size="hero"
            style={
              responsive.isPhone && {
                fontSize: textStyles.displayCompact.fontSize,
                lineHeight: textStyles.displayCompact.lineHeight,
              }
            }
          />
          <View style={styles.heroDelta}>
            <Ionicons
              name={hideValues ? 'pulse-outline' : netWorthMonthlyChange < 0 ? 'trending-down-outline' : 'trending-up-outline'}
              size={16}
              color={netWorthDeltaColor}
            />
            <Text
              style={[
                styles.heroDeltaText,
                { color: netWorthDeltaColor },
              ]}
            >
              {t('dashboard.netWorthThisMonth', {
                value: displayCurrency(formatSignedCurrency(netWorthMonthlyChange), hideValues),
              })}
            </Text>
          </View>
          <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
            {t('dashboard.allocationSubtitle')}
          </Text>
          <View style={[styles.heroActions, responsive.isPhone && styles.heroActionsPhone]}>
            <Button
              icon="add"
              label={t('transactions.addTransaction')}
              onPress={() => router.push({ pathname: '/transactions', params: { new: '1' } } as any)}
            />
            <Button icon="wallet-outline" label={t('dashboard.viewAllAccounts')} onPress={() => router.push('/accounts' as any)} variant="secondary" />
            <Button icon="flag-outline" label={t('dashboard.savingPotsTitle')} onPress={() => router.push('/savings' as any)} variant="ghost" />
          </View>
        </View>
        <View style={[styles.allocationPanel, { flexDirection: responsive.isPhone ? 'column' : 'row' }]}>
          <AllocationDonut segments={allocationSegments} total={netWorthTotal} />
          <AllocationLegend segments={allocationSegments} total={netWorthTotal} />
        </View>
      </View>

      {pendingCaptureCount > 0 ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/(protected)/notification-inbox')}
          style={({ pressed }) => [styles.reviewBanner, { backgroundColor: colors.warningSoft }, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="notifications-outline" size={18} color={colors.warning} />
          <Text style={[styles.reviewBannerText, { color: colors.warning }]}>{t('transactions.toReview', { count: pendingCaptureCount })}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.warning} />
        </Pressable>
      ) : null}

      <Card>
        <Section title={t('budget.plannedItems.thisMonth')}>
          <View style={styles.monthRow}>
            <View style={styles.monthCell}>
              <Text style={[styles.monthLabel, { color: colors.textSecondary }]}>{t('transactions.summary.income')}</Text>
              <Amount value={monthSummary?.income_total ?? 0} tone="income" size="title" />
            </View>
            <View style={styles.monthCell}>
              <Text style={[styles.monthLabel, { color: colors.textSecondary }]}>{t('transactions.summary.expense')}</Text>
              <Amount value={monthSummary?.expense_total ?? 0} tone="expense" size="title" />
            </View>
            <View style={styles.monthCell}>
              <Text style={[styles.monthLabel, { color: colors.textSecondary }]}>{t('transactions.summary.net')}</Text>
              <Amount value={(monthSummary?.income_total ?? 0) - (monthSummary?.expense_total ?? 0)} size="title" />
            </View>
          </View>
        </Section>
      </Card>

      {latestMovements.length > 0 ? (
        <Card>
          <Section title={t('transactions.latestTitle')}>
            {latestMovements.map((item) => {
              const kind = resolveMovementKind(item);
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="link"
                  // Transfer legs have no edit link of their own yet; they open the list.
                  onPress={() =>
                    kind === 'transfer'
                      ? router.push('/(protected)/(tabs)/transactions')
                      : router.push({ pathname: '/(protected)/transactions/[id]', params: { id: item.id } })
                  }
                  style={({ pressed }) => [styles.latestRow, { borderColor: colors.border }, pressed && { opacity: 0.85 }]}
                >
                  <View style={styles.latestCopy}>
                    <Text numberOfLines={1} style={[styles.latestTitle, { color: colors.text }]}>{item.title}</Text>
                    <Text style={[styles.monthLabel, { color: colors.textSecondary }]}>{formatDate(item.transaction_date)}</Text>
                  </View>
                  <Amount value={item.amount} tone={kind} />
                </Pressable>
              );
            })}
          </Section>
        </Card>
      ) : null}

      {/* On desktop the network diagram has a lot of empty space around it
          (it's capped at a square ~460px), so the 5 metric cards move into
          a rail beside it instead of a full-width row underneath — better
          use of the extra horizontal room. Phone/tablet keep the original
          stacked order, just as two separate blocks. */}
      <View style={responsive.isDesktop ? styles.networkMetricsRow : styles.networkMetricsStacked}>
        <View style={responsive.isDesktop ? styles.networkColumn : styles.fullWidthColumn}>
          <Section
            title={t('dashboard.networkTitle')}
            subtitle={t('dashboard.networkSubtitle')}
            collapsible
            defaultCollapsed={responsive.isPhone}
            action={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('dashboard.networkConfigButtonLabel')}
                onPress={() => setNetworkConfigOpen(true)}
                style={({ pressed }) => [
                  {
                    width: spacing(9),
                    height: spacing(9),
                    borderRadius: radius.lg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surfaceMuted,
                  },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons name="settings-outline" size={18} color={colors.textSecondary} />
              </Pressable>
            }
          >
            <AccountsNetworkSection nodes={dashboardNetworkNodes} totalValue={dashboardNetworkTotal} />
          </Section>
        </View>

        <View style={responsive.isDesktop ? styles.metricRail : [styles.metricGrid, responsive.isPhone && styles.metricGridPhone]}>
          <MetricCard label={t('dashboard.savingsAccounts')} value={displayCurrency(formatCurrency(savingsAccountTotal), hideValues)} icon="wallet-outline" hint={`${totalSavingsAccounts} ${t('dashboard.account').toLowerCase()}`} />
          <MetricCard label={t('dashboard.invested')} value={displayCurrency(formatCurrency(investmentTotal), hideValues)} icon="trending-up-outline" hint={`${totalInvestmentAccounts} ${t('dashboard.account').toLowerCase()}`} />
          <MetricCard label={t('dashboard.pots')} value={displayCurrency(formatCurrency(savingPotsTotal), hideValues)} icon="flag-outline" hint={`${totalPots} ${t('dashboard.savingPotsTitle').toLowerCase()}`} />
          <MetricCard
            label={t('dashboard.investedThisMonth')}
            value={displayCurrency(formatSignedCurrency(investmentMonthlyChange), hideValues)}
            icon="trending-up-outline"
            hint={`${totalInvestmentAccounts} ${t('dashboard.account').toLowerCase()}`}
          />
          <MetricCard
            label={t('dashboard.addedToSavingsThisMonth')}
            value={displayCurrency(formatSignedCurrency(savingsMonthlyChange), hideValues)}
            icon="add-circle-outline"
            hint={`${totalSavingsAccounts} ${t('dashboard.account').toLowerCase()}`}
          />
        </View>
      </View>

      <Card>
        <Section
          title={t('insights.wageFlow.title')}
          subtitle={t('insights.wageFlow.subtitle')}
        >
          <View style={{ marginBottom: spacing(3) }}>
            <SegmentedControl
              accessibilityLabel={t('insights.wageFlow.periodLabel')}
              value={wageFlowRangePreset}
              onChange={setWageFlowRangePreset}
              options={[
                { value: '1m', label: t('insights.wageFlow.range1Month') },
                { value: 'last_month', label: t('insights.wageFlow.rangeLastMonth') },
                { value: '3m', label: t('insights.wageFlow.range3Months') },
                { value: '6m', label: t('insights.wageFlow.range6Months') },
                { value: '9m', label: t('insights.wageFlow.range9Months') },
                { value: '12m', label: t('insights.wageFlow.range12Months') },
                { value: '24m', label: t('insights.wageFlow.range24Months') },
              ]}
            />
          </View>
          {wageFlow.income > 0 ? (
            <View
              style={{
                flexDirection: responsive.isPhone ? 'column' : 'row',
                gap: spacing(3),
                alignItems: responsive.isPhone ? 'stretch' : 'flex-start',
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <WageFlowChart
                  income={wageFlow.income}
                  buckets={wageFlowBuckets}
                  periodLabel={wageFlowPeriodLabel}
                  selectedKey={selectedWageFlowKey}
                  onSelectKey={handleSelectWageFlowKey}
                />
              </View>
              <View
                style={
                  responsive.isPhone
                    ? { width: '100%' }
                    : { width: wageFlowMenuCollapsed ? spacing(12) : spacing(52) }
                }
              >
                <WageFlowCategoryMenu
                  buckets={wageFlowBuckets}
                  selectedKey={selectedWageFlowKey}
                  onSelectKey={handleSelectWageFlowKey}
                  collapsed={wageFlowMenuCollapsed}
                  onToggleCollapsed={() => setWageFlowMenuCollapsed((c) => !c)}
                />
              </View>
              <View
                style={
                  responsive.isPhone
                    ? { width: '100%' }
                    : { width: wageFlowDetailsCollapsed ? spacing(12) : spacing(80) }
                }
              >
                <WageFlowDetailsPanel
                  category={selectedWageFlowCategory}
                  collapsed={wageFlowDetailsCollapsed}
                  onToggleCollapsed={() => setWageFlowDetailsCollapsed((c) => !c)}
                />
              </View>
            </View>
          ) : (
            <EmptyState title={t('insights.wageFlow.noIncome')} />
          )}
        </Section>
      </Card>

      <DashboardNetworkConfigPanel
        visible={networkConfigOpen}
        onClose={() => setNetworkConfigOpen(false)}
        config={dashboardNetworkConfig}
        groups={dashboardNetworkConfigGroups}
        onChangeGroup={setDashboardNetworkGroupSelection}
        onShowEverything={resetDashboardNetworkConfig}
      />

      <SelectionShell
        visible={householdPickerOpen}
        title={t('dashboard.selectHousehold')}
        closeLabel={t('cancel')}
        onClose={() => setHouseholdPickerOpen(false)}
      >
        <View style={{ gap: spacing(2) }}>
          {households.map((household: any) => (
            <SelectionOptionRow
              key={household.id}
              title={household.name}
              subtitle={household.id === householdId ? t('settings.default') : undefined}
              active={household.id === householdId}
              iconName="home-outline"
              onPress={() => {
                if (household.id === householdId) {
                  setHouseholdPickerOpen(false);
                  return;
                }

                void setDefaultHousehold.mutateAsync(household.id).then(() => setHouseholdPickerOpen(false));
              }}
            />
          ))}
        </View>
      </SelectionShell>
    </Page>
  );
}

const styles = StyleSheet.create({
  reviewBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing(3), minHeight: 52, paddingHorizontal: spacing(4), borderRadius: 16 },
  reviewBannerText: { flex: 1, fontSize: 14, fontWeight: '600' },
  monthRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(5) },
  monthCell: { gap: spacing(1), minWidth: 96 },
  monthLabel: { fontSize: 13 },
  latestRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(3), minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  latestCopy: { flex: 1, minWidth: 0, gap: 2 },
  latestTitle: { fontSize: 15, fontWeight: '500' },
  heroCard: {
    width: '100%',
    alignSelf: 'stretch',
    borderWidth: 1,
    borderRadius: radius.xl,
    gap: spacing(5),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroCopy: {
    flex: 1,
    minWidth: 0,
    gap: spacing(2),
    alignItems: 'flex-start',
  },
  heroLabel: {
    fontWeight: typography.fontWeight.medium as any,
  },
  heroDelta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
  },
  heroDeltaText: {
    ...textStyles.label,
    fontWeight: typography.fontWeight.semibold as any,
    ...textStyles.tabular,
  },
  heroSubtitle: {
    fontSize: typography.fontSize[14],
    lineHeight: typography.lineHeight[20],
  },
  heroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(2),
    marginTop: spacing(1),
  },
  heroActionsPhone: {
    width: '100%',
  },
  allocationPanel: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing(4),
    minWidth: 0,
  },
  networkMetricsRow: {
    width: '100%',
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(4),
  },
  networkMetricsStacked: {
    width: '100%',
    alignSelf: 'stretch',
    gap: spacing(5),
  },
  networkColumn: {
    flex: 1.3,
    minWidth: 0,
  },
  fullWidthColumn: {
    width: '100%',
  },
  metricRail: {
    flex: 1,
    minWidth: spacing(52),
    maxWidth: spacing(72),
    gap: spacing(3),
  },
  metricGrid: {
    width: '100%',
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(3),
  },
  metricGridPhone: {
    flexDirection: 'column',
    flexWrap: 'nowrap',
    gap: spacing(2),
  },
});
