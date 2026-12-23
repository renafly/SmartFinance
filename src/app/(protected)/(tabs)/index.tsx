import { useMemo, useState } from 'react';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';

import { Amount } from '@/components/amount';
import { Card, Page, Section, formatCurrency, formatDate, Button } from '@/components/migrated-page';
import { Badge, EmptyState, MetricCard } from '@/components/data-surface';
import { SelectionOptionRow, SelectionShell, SelectionTrigger } from '@/components/selection-shell';
import { SkeletonRows } from '@/components/skeleton';
import { AuthLoadingTransition } from '@/features/auth/components/auth-loading-transition';
import { AllocationDonut } from '@/features/dashboard/components/allocation-donut';
import { AllocationLegend } from '@/features/dashboard/components/allocation-legend';
import { CustomizeHomePanel } from '@/features/dashboard/components/customize-home-panel';
import { SpendingCard } from '@/features/dashboard/components/spending-card';
import type { HomeSection } from '@/features/dashboard/home-config';
import { useDashboardData } from '@/features/dashboard/hooks/useDashboardData';
import { useDashboardHomeConfig } from '@/features/dashboard/hooks/useDashboardHomeConfig';
import { useHomeSpending } from '@/features/dashboard/hooks/useHomeSpending';
import type { AllocationSegment } from '@/features/dashboard/types';
import { HouseholdSetupCard } from '@/features/households/components/household-setup-card';
import { useDefaultHousehold, useMyHouseholds } from '@/features/households/hooks';
import { usePendingCaptures } from '@/features/notification-capture/hooks/useNotificationInbox';
import { FirstRunCard } from '@/features/onboarding/first-run-card';
import { useTransactionMovementsInfinite } from '@/features/transactions/hooks/useTransactions';
import { resolveMovementKind } from '@/features/transactions/utils/transaction-amount';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { useAuth } from '@/providers/AuthProvider';
import { displayCurrency } from '@/shared/lib/mask-currency';
import { usePrivacyStore } from '@/stores/privacyStore';
import { useTheme } from '@/theme/ThemeProvider';
import { textStyles, typography } from '@/theme/typography';
import { spacing } from '@/theme/spacing';
import { useResponsiveMetrics } from '@/theme/responsive';
import { radius } from '@/theme/radius';

/** The sections that exist so far; the settings know more. */
const AVAILABLE = ['spend', 'wealth', 'needs', 'latest'] as const satisfies readonly HomeSection[];

function formatSignedCurrency(value: number) {
  return `${value > 0 ? '+' : ''}${formatCurrency(value)}`;
}

type QueryState = Pick<UseQueryResult, 'isPending' | 'isLoadingError' | 'isPlaceholderData' | 'dataUpdatedAt'>;

/** What a section fed by these queries can show. `updatedAt` is its oldest data. */
function sectionState(queries: QueryState[]) {
  // a failed refetch keeps the data it had
  const isError = queries.some((query) => query.isLoadingError);
  // a placeholder is the previous household's data
  const isPending = queries.some((query) => query.isPending || query.isPlaceholderData);
  return { isError, isPending, updatedAt: isError || isPending ? null : Math.min(...queries.map((query) => query.dataUpdatedAt)) };
}

export default function DashboardScreen() {
  const { t, i18n } = useTranslation('common');
  const { profile, householdId, isLoading: isAuthLoading, sessionError } = useAuth();
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const queryClient = useQueryClient();
  const settings = useDashboardHomeConfig();
  const { config } = settings;
  // Also loaded while the spending section is hidden: Customize lists its accounts.
  const spending = useHomeSpending(config);
  const dashboard = useDashboardData();
  const hasNoAccounts = dashboard.accountsQuery.data?.length === 0;
  // The spending card draws nothing with all its parts off, and has nothing to count without accounts.
  const spendingIsEmpty = hasNoAccounts || (!config.showMainNumber && !config.showDailyAmount && !config.showTimeline);
  const visible = config.sectionOrder.filter(
    (section): section is (typeof AVAILABLE)[number] =>
      (AVAILABLE as readonly HomeSection[]).includes(section) &&
      !config.hiddenSections.includes(section) &&
      !(section === 'spend' && spendingIsEmpty),
  );
  const latestQuery = useTransactionMovementsInfinite({}, 5, { enabled: visible.includes('latest') });
  const capturesQuery = usePendingCaptures(visible.includes('needs') ? (householdId ?? '') : '', profile?.id ?? '');

  const householdsQuery = useMyHouseholds();
  const setDefaultHousehold = useDefaultHousehold();
  const [householdPickerOpen, setHouseholdPickerOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Settings that failed to load are pending again on each refresh; only the first load covers the page.
  // Offline the request waits for a connection, and the defaults will do.
  const [settingsSettled, setSettingsSettled] = useState(false);
  if (!settingsSettled && (!settings.isPending || settings.isPaused)) setSettingsSettled(true);

  const households = householdsQuery.data ?? [];
  const currentHousehold = households.find((item: any) => item.id === householdId);
  const currentHouseholdName = currentHousehold?.name?.trim() || t('settings.currentHouseholdLabel');
  const welcome = t('dashboard.subtitle', { name: profile?.full_name ? `, ${profile.full_name}` : '' });

  // Household setup is offered only once membership has been *successfully*
  // loaded from the database and is empty. While it's loading, or if the load
  // failed, householdId === null means "unknown", not "no household".
  const needsHouseholdSetup = !isAuthLoading && !sessionError && householdId === null;

  if (needsHouseholdSetup) {
    return (
      <Page title={t('dashboard.title')} subtitle={welcome}>
        <HouseholdSetupCard />
      </Page>
    );
  }

  if (householdId === null || !settingsSettled) return <AuthLoadingTransition />;

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    await queryClient.invalidateQueries();
    setRefreshing(false);
  }

  // Desktop widths lose 360 px to the side menu. Half of what is left keeps the title from breaking inside its word.
  const actionsMaxWidth = (responsive.width - (responsive.isDesktop ? 360 : 0) - 2 * responsive.pagePadding) / 2;

  const states = {
    spend: spending, // the card draws its own loading and error states
    wealth: sectionState([
      dashboard.accountsQuery,
      dashboard.savingPotAssignmentsQuery,
      dashboard.monthlyTransactionsQuery,
      // not requested when nothing is split
      ...(dashboard.monthlyAllocationsQuery.isEnabled ? [dashboard.monthlyAllocationsQuery] : []),
      dashboard.savingPotsQuery,
      dashboard.savingPotBalancesQuery,
    ]),
    needs: sectionState([capturesQuery]),
    latest: sectionState([latestQuery]),
  };

  // The oldest data on screen, so the time is never newer than a number shown.
  // Left out until every visible section has loaded.
  const times = visible.map((section) => states[section].updatedAt);
  const updatedAt = times.length > 0 && !times.includes(null) ? new Date(Math.min(...(times as number[]))) : null;
  const updated =
    updatedAt &&
    t('dashboard.home.updated', {
      time: updatedAt.toLocaleString(i18n.language?.startsWith('pt') ? 'pt-PT' : 'en-GB', {
        ...(getLocalCalendarDate(updatedAt) === getLocalCalendarDate() ? null : { day: 'numeric', month: 'short' }),
        hour: '2-digit',
        minute: '2-digit',
      }),
    });

  const drawSection = (section: (typeof AVAILABLE)[number]) => {
    if (section === 'spend') {
      return (
        <SpendingCard
          key={section}
          data={spending.data}
          isError={spending.isError}
          onRetry={spending.retry}
          config={config}
          onCustomize={() => setCustomizeOpen(true)}
          // shortcut: Transactions takes no dates in its link, so it opens unfiltered; pass this month once it does.
          onOpenTransactions={() => router.push('/(protected)/(tabs)/transactions')}
        />
      );
    }
    if (states[section].isError) {
      return (
        <EmptyState
          key={section}
          icon="cloud-offline-outline"
          title={t(`dashboard.home.customize.section.${section}`)}
          description={t('dashboard.home.sectionLoadFailed')}
          actionLabel={t('dashboard.home.retry')}
          onAction={() => void refresh()}
        />
      );
    }
    if (states[section].isPending) {
      const [count, rowHeight] = { wealth: [2, 160], needs: [1, 52], latest: [5, 56] }[section];
      return <SkeletonRows key={section} count={count} rowHeight={rowHeight} />;
    }
    if (section === 'wealth') return <WealthSection key={section} dashboard={dashboard} />;
    if (section === 'needs') return <NeedsSection key={section} count={capturesQuery.data?.length ?? 0} />;
    return <LatestSection key={section} movements={latestQuery.data?.pages[0] ?? []} />;
  };

  return (
    <Page
      title={t('dashboard.title')}
      subtitle={updated ? `${welcome} ${updated}` : welcome}
      scrollViewProps={{
        // web has no pull gesture
        refreshControl:
          Platform.OS === 'web' ? undefined : (
            <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.textSecondary} />
          ),
      }}
      actions={
        <View style={[styles.actions, !responsive.isPhone && { maxWidth: actionsMaxWidth, justifyContent: 'flex-end' }]}>
          {households.length <= 1 ? null : (
            <View style={responsive.isPhone && styles.fullWidth}>
              <SelectionTrigger
                label={t('dashboard.household')}
                valueLabel={currentHouseholdName}
                placeholder={t('dashboard.selectHousehold')}
                iconName="home-outline"
                disabled={setDefaultHousehold.isPending}
                onPress={() => setHouseholdPickerOpen(true)}
              />
            </View>
          )}
          <Button
            icon="refresh-outline"
            label={t('dashboard.home.refresh')}
            onPress={() => void refresh()}
            disabled={refreshing}
            variant="secondary"
          />
          <Button
            icon="options-outline"
            label={t('dashboard.home.openCustomize')}
            onPress={() => setCustomizeOpen(true)}
            disabled={settings.isPending}
            variant="secondary"
          />
          <Button
            icon="add"
            label={t('transactions.addTransaction')}
            onPress={() => router.push({ pathname: '/transactions', params: { new: '1' } } as any)}
          />
        </View>
      }
    >
      {hasNoAccounts ? <FirstRunCard /> : null}

      {visible.map(drawSection)}

      <CustomizeHomePanel
        visible={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        config={config}
        canEdit={settings.canEdit}
        available={AVAILABLE}
        accounts={spending.data?.everydayAccounts ?? []}
        onChange={settings.save}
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

function WealthSection({ dashboard }: { dashboard: ReturnType<typeof useDashboardData> }) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const {
    investmentAccounts,
    investmentMonthlyChange,
    investmentTotal,
    savingPots,
    savingPotsTotal,
    savingsAccountTotal,
    savingsAccounts,
    savingsMonthlyChange,
  } = dashboard;

  const netWorthTotal = investmentTotal + savingsAccountTotal;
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

  return (
    <>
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
            <Button icon="wallet-outline" label={t('dashboard.viewAllAccounts')} onPress={() => router.push('/accounts' as any)} variant="secondary" />
            <Button icon="flag-outline" label={t('dashboard.savingPotsTitle')} onPress={() => router.push('/savings' as any)} variant="ghost" />
          </View>
        </View>
        <View style={[styles.allocationPanel, { flexDirection: responsive.isPhone ? 'column' : 'row' }]}>
          <AllocationDonut segments={allocationSegments} total={netWorthTotal} />
          <AllocationLegend segments={allocationSegments} total={netWorthTotal} />
        </View>
      </View>

      <View style={[styles.metricGrid, responsive.isPhone && styles.metricGridPhone]}>
        <MetricCard label={t('dashboard.savingsAccounts')} value={displayCurrency(formatCurrency(savingsAccountTotal), hideValues)} icon="wallet-outline" hint={`${totalSavingsAccounts} ${t('dashboard.account').toLowerCase()}`} onPress={() => router.push('/accounts')} />
        <MetricCard label={t('dashboard.invested')} value={displayCurrency(formatCurrency(investmentTotal), hideValues)} icon="trending-up-outline" hint={`${totalInvestmentAccounts} ${t('dashboard.account').toLowerCase()}`} onPress={() => router.push('/accounts')} />
        <MetricCard label={t('dashboard.pots')} value={displayCurrency(formatCurrency(savingPotsTotal), hideValues)} icon="flag-outline" hint={`${totalPots} ${t('dashboard.savingPotsTitle').toLowerCase()}`} onPress={() => router.push('/savings')} />
        <MetricCard
          label={t('dashboard.investedThisMonth')}
          value={displayCurrency(formatSignedCurrency(investmentMonthlyChange), hideValues)}
          icon="trending-up-outline"
          hint={`${totalInvestmentAccounts} ${t('dashboard.account').toLowerCase()}`}
          onPress={() => router.push('/accounts')}
        />
        <MetricCard
          label={t('dashboard.addedToSavingsThisMonth')}
          value={displayCurrency(formatSignedCurrency(savingsMonthlyChange), hideValues)}
          icon="add-circle-outline"
          hint={`${totalSavingsAccounts} ${t('dashboard.account').toLowerCase()}`}
          onPress={() => router.push('/accounts')}
        />
      </View>
    </>
  );
}

function NeedsSection({ count }: { count: number }) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  if (count === 0) return null;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push('/(protected)/notification-inbox')}
      style={({ pressed }) => [styles.reviewBanner, { backgroundColor: colors.warningSoft }, pressed && { opacity: 0.85 }]}
    >
      <Ionicons name="notifications-outline" size={18} color={colors.warning} />
      <Text style={[styles.reviewBannerText, { color: colors.warning }]}>{t('transactions.toReview', { count })}</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.warning} />
    </Pressable>
  );
}

function LatestSection({ movements }: { movements: any[] }) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  if (movements.length === 0) return null;

  return (
    <Card>
      <Section title={t('transactions.latestTitle')}>
        {movements.map((item) => {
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
                <Text style={[styles.latestDate, { color: colors.textSecondary }]}>{formatDate(item.transaction_date)}</Text>
              </View>
              <Amount value={item.amount} tone={kind} />
            </Pressable>
          );
        })}
      </Section>
    </Card>
  );
}

const styles = StyleSheet.create({
  // react-native-web never shrinks a View by itself, so without this the buttons run off the page instead of wrapping
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing(2), flexShrink: 1 },
  fullWidth: { width: '100%' },
  reviewBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing(3), minHeight: 52, paddingHorizontal: spacing(4), borderRadius: 16 },
  reviewBannerText: { flex: 1, fontSize: 14, fontWeight: '600' },
  latestDate: { fontSize: 13 },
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
