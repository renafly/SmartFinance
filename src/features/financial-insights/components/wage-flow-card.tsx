import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Card, Section } from '@/components/migrated-page';
import { EmptyState } from '@/components/data-surface';
import { useTheme } from '@/theme/ThemeProvider';
import { SegmentedControl } from '@/components/segmented-control';
import { spacing } from '@/theme/spacing';
import { useResponsiveMetrics } from '@/theme/responsive';
import { generateColorShades } from '@/shared/lib/color';
import { useAuth } from '@/providers/AuthProvider';
import { useAllTransactions } from '@/features/transactions/hooks/useTransactions';
import { useHouseholdReimbursements } from '@/features/transactions/hooks/useTransactionReimbursements';
import { useHouseholdLinks } from '@/features/replenishments/hooks/useReplenishmentLinks';
import { getLinkedTransferGroupIds } from '@/features/replenishments/linked-transfer-groups';
import { transactionAllocationsService } from '@/features/transactions/services/transaction-allocations.service';
import { expandTransactionAllocationLegs, type BasicAllocationRow } from '@/features/transactions/utils/transaction-allocations';
import { getPersonLabel } from '@/features/dashboard/utils';
import { buildWageFlowConfigFromCategories, calculateWageFlow, computeDateRange, resolveWageFlowColor } from '@/features/financial-insights';
import { WageFlowChart, WageFlowCategoryMenu, type WageFlowChartBucket } from '@/features/financial-insights/components/insight-charts';
import { WageFlowDetailsPanel } from '@/features/financial-insights/components/wage-flow-details-panel';
import { SkeletonRows } from '@/components/skeleton';

import { useDashboardData } from '@/features/dashboard/hooks/useDashboardData';

type WageFlowRangePreset = '1m' | 'last_month' | '3m' | '6m' | '9m' | '12m' | '24m';

/** Where the household's income went, by category, moved from Home to Accounts. */
export function WageFlowCard() {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const { householdId } = useAuth();
  const replenishmentLinksQuery = useHouseholdLinks(householdId);
  const linkedTransferGroupIds = useMemo(
    () => replenishmentLinksQuery.data
      ? getLinkedTransferGroupIds(replenishmentLinksQuery.data.links, replenishmentLinksQuery.data.transactions)
      : new Set<string>(),
    [replenishmentLinksQuery.data],
  );
  const { accounts, categories, memberMap, savingPotAssignmentsQuery, savingPots } = useDashboardData();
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
        linkedTransferGroupIds,
      }),
    [accounts, categories, t, wageFlowConfig, wageFlowRange, expandedWageFlowTransactions, wageFlowReimbursements, linkedTransferGroupIds],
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

  return (
    <Card>
      <Section
        collapsible
        defaultCollapsed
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
        {replenishmentLinksQuery.isFetching ? (
          <SkeletonRows count={2} rowHeight={72} />
        ) : replenishmentLinksQuery.isError ? (
          <Text style={{ color: colors.textSecondary }}>{t('insights.wageFlow.replenishmentLinksUnavailable')}</Text>
        ) : wageFlow.income > 0 ? (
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
  );
}
