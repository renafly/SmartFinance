import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';

import { Amount } from '@/components/amount';
import { Card, Page, Section, formatCurrency, formatDate, Button } from '@/components/migrated-page';
import { Badge, MetricCard } from '@/components/data-surface';
import { SelectionOptionRow, SelectionShell, SelectionTrigger } from '@/components/selection-shell';
import { AuthLoadingTransition } from '@/features/auth/components/auth-loading-transition';
import { useTheme } from '@/theme/ThemeProvider';
import { textStyles, typography } from '@/theme/typography';
import { spacing } from '@/theme/spacing';
import { useResponsiveMetrics } from '@/theme/responsive';
import { radius } from '@/theme/radius';
import { displayCurrency } from '@/shared/lib/mask-currency';
import { usePrivacyStore } from '@/stores/privacyStore';

import { useAuth } from '../../../providers/AuthProvider';
import { useDefaultHousehold, useMyHouseholds } from '../../../features/households/hooks';
import { HouseholdSetupCard } from '../../../features/households/components/household-setup-card';
import { useTransactionMovementsInfinite, useTransactionMovementsSummary } from '../../../features/transactions/hooks/useTransactions';
import { usePendingCaptures } from '@/features/notification-capture/hooks/useNotificationInbox';
import { resolveMovementKind } from '@/features/transactions/utils/transaction-amount';

import { AllocationDonut } from '../../../features/dashboard/components/allocation-donut';
import { AllocationLegend } from '../../../features/dashboard/components/allocation-legend';
import type { AllocationSegment } from '../../../features/dashboard/types';


import { useDashboardData } from '@/features/dashboard/hooks/useDashboardData';
import { FirstRunCard } from '@/features/onboarding/first-run-card';
function formatSignedCurrency(value: number) {
  return `${value > 0 ? '+' : ''}${formatCurrency(value)}`;
}


export default function DashboardScreen() {
  const { t } = useTranslation('common');
  const { profile, householdId, isLoading: isAuthLoading, sessionError } = useAuth();
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const {
    accountsQuery,
    categoriesQuery,
    currentMonthBounds,
    dashboardNetworkConfigQuery,
    investmentAccounts,
    investmentMonthlyChange,
    investmentTotal,
    membersQuery,
    monthlyTransactionsQuery,
    savingPotAssignmentsQuery,
    savingPotBalancesQuery,
    savingPots,
    savingPotsQuery,
    savingPotsTotal,
    savingsAccountTotal,
    savingsAccounts,
    savingsMonthlyChange,
  } = useDashboardData();
  const householdsQuery = useMyHouseholds();
  const setDefaultHousehold = useDefaultHousehold();
  const [householdPickerOpen, setHouseholdPickerOpen] = useState(false);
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

  const households = householdsQuery.data ?? [];
  const currentHousehold = households.find((item: any) => item.id === householdId);
  const currentHouseholdName = currentHousehold?.name?.trim() || t('settings.currentHouseholdLabel');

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

  const totalInvestmentAccounts = investmentAccounts.length;
  const totalSavingsAccounts = savingsAccounts.length;
  const totalPots = savingPots.length;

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
      {accountsQuery.data?.length === 0 ? <FirstRunCard /> : null}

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
            value={accountsQuery.data ? netWorthTotal : undefined}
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
              <Amount value={monthSummary?.income_total} tone="income" size="title" />
            </View>
            <View style={styles.monthCell}>
              <Text style={[styles.monthLabel, { color: colors.textSecondary }]}>{t('transactions.summary.expense')}</Text>
              <Amount value={monthSummary?.expense_total} tone="expense" size="title" />
            </View>
            <View style={styles.monthCell}>
              <Text style={[styles.monthLabel, { color: colors.textSecondary }]}>{t('transactions.summary.net')}</Text>
              <Amount value={monthSummary && (monthSummary.income_total ?? 0) - (monthSummary.expense_total ?? 0)} size="title" />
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
                  key={item.movement_id}
                  accessibilityRole="link"
                  // Transfer legs have no edit link of their own yet; they open the list.
                  onPress={() =>
                    kind === 'transfer'
                      ? router.push('/(protected)/(tabs)/transactions')
                      : router.push({ pathname: '/(protected)/transactions/[id]', params: { id: item.transaction_id } })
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

      <View style={[styles.metricGrid, responsive.isPhone && styles.metricGridPhone]}>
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
