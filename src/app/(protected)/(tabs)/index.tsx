import { useState } from 'react';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Amount } from '@/components/amount';
import { Card, Page, Section, formatDate, Button } from '@/components/migrated-page';
import { EmptyState } from '@/components/data-surface';
import { SelectionOptionRow, SelectionShell, SelectionTrigger } from '@/components/selection-shell';
import { SkeletonRows } from '@/components/skeleton';
import { useAccountsWithBalances } from '@/features/accounts/hooks';
import { AuthLoadingTransition } from '@/features/auth/components/auth-loading-transition';
import { BudgetsCard } from '@/features/dashboard/components/budgets-card';
import { CustomizeHomePanel } from '@/features/dashboard/components/customize-home-panel';
import { NeedsCard } from '@/features/dashboard/components/needs-card';
import { NetWorthCard } from '@/features/dashboard/components/net-worth-card';
import { SpendingCard } from '@/features/dashboard/components/spending-card';
import { TransfersCard } from '@/features/dashboard/components/transfers-card';
import type { HomeSection } from '@/features/dashboard/home-config';
import { useDashboardHomeConfig } from '@/features/dashboard/hooks/useDashboardHomeConfig';
import { useHomeBudgets } from '@/features/dashboard/hooks/useHomeBudgets';
import { useHomeNeeds } from '@/features/dashboard/hooks/useHomeNeeds';
import { useHomeSpending } from '@/features/dashboard/hooks/useHomeSpending';
import { useHomeTransfers } from '@/features/dashboard/hooks/useHomeTransfers';
import { useNetWorth } from '@/features/dashboard/hooks/useNetWorth';
import { HouseholdSetupCard } from '@/features/households/components/household-setup-card';
import { useDefaultHousehold, useMyHouseholds } from '@/features/households/hooks';
import { FirstRunCard } from '@/features/onboarding/first-run-card';
import { useTransactionMovementsInfinite } from '@/features/transactions/hooks/useTransactions';
import { resolveMovementKind } from '@/features/transactions/utils/transaction-amount';
import { getLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/spacing';
import { useResponsiveMetrics } from '@/theme/responsive';

/** The sections that exist so far; the settings know more. */
const AVAILABLE = ['spend', 'wealth', 'needs', 'budgets', 'transfers', 'latest'] as const satisfies readonly HomeSection[];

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
  // shortcut: these load while their section is hidden too, mostly sharing requests; give the hooks an `enabled` if that gets slow.
  const netWorth = useNetWorth();
  const budgets = useHomeBudgets();
  const transfers = useHomeTransfers();
  const needs = useHomeNeeds(spending.data, budgets);
  const hasNoAccounts = useAccountsWithBalances().data?.length === 0;
  // The spending card draws nothing with all its parts off, and has nothing to count without accounts.
  const spendingIsEmpty = hasNoAccounts || (!config.showMainNumber && !config.showDailyAmount && !config.showTimeline);
  const visible = config.sectionOrder.filter(
    (section): section is (typeof AVAILABLE)[number] =>
      (AVAILABLE as readonly HomeSection[]).includes(section) &&
      !config.hiddenSections.includes(section) &&
      !(section === 'spend' && spendingIsEmpty),
  );
  const latestQuery = useTransactionMovementsInfinite({}, 5, { enabled: visible.includes('latest') });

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
    wealth: sectionState(netWorth.queries),
    needs: sectionState(needs.queries),
    budgets: sectionState(budgets.queries),
    transfers: sectionState(transfers.queries),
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

  // Net worth and Needs you share a row on wide screens, when they follow each other in the chosen order.
  const drawSections = () => {
    const pair = visible.findIndex((section, index) => index > 0 && [visible[index - 1], section].sort().join() === 'needs,wealth');
    if (!responsive.isDesktop || pair < 0) return visible.map(drawSection);
    return [
      ...visible.slice(0, pair - 1).map(drawSection),
      <View key="pair" style={styles.pair}>
        {visible.slice(pair - 1, pair + 1).map((section) => (
          <View key={section} style={styles.half}>
            {drawSection(section)}
          </View>
        ))}
      </View>,
      ...visible.slice(pair + 1).map(drawSection),
    ];
  };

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
    if (section === 'wealth' && netWorth.data) return <NetWorthCard key={section} data={netWorth.data} />;
    if (section === 'needs' && needs.data) return <NeedsCard key={section} needs={needs.data} />;
    if (section === 'budgets' && budgets.data) return <BudgetsCard key={section} budgets={budgets.data} />;
    if (section === 'transfers' && transfers.data) return <TransfersCard key={section} data={transfers.data} />;
    if (section !== 'latest' || states.latest.isPending) {
      const [count, rowHeight] = { wealth: [2, 160], needs: [5, 56], budgets: [1, 220], transfers: [2, 160], latest: [5, 56] }[section];
      return <SkeletonRows key={section} count={count} rowHeight={rowHeight} />;
    }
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

      {drawSections()}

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
  pair: { flexDirection: 'row', gap: spacing(4) },
  half: { flex: 1, minWidth: 0 },
  latestDate: { fontSize: 13 },
  latestRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(3), minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  latestCopy: { flex: 1, minWidth: 0, gap: 2 },
  latestTitle: { fontSize: 15, fontWeight: '500' },
});
