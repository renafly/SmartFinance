import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { EmptyState } from "@/components/data-surface";
import { Button, Page, Section, formatCurrency } from "@/components/migrated-page";
import { SegmentedControl } from "@/components/segmented-control";
import {
  ACCOUNT_TYPE_ORDER,
  SHARED_ACCOUNT_OWNER_KEY,
  getAccountOwnerToneIndex,
  groupAccountsByOwner,
} from "@/features/accounts/account-ordering";
import { accountOwnerTones } from "@/features/accounts/account-shades";
import { buildBalanceSlices } from "@/features/accounts/balance-slices";
import { AccountBalanceChart } from "@/features/accounts/components/account-balance-chart";
import { AccountFormDialog } from "@/features/accounts/components/account-form-dialog";
import { AccountGroupCard } from "@/features/accounts/components/account-group-card";
import { AccountHistoryDialog } from "@/features/accounts/components/account-history-dialog";
import { AccountMenuDialog } from "@/features/accounts/components/account-menu-dialog";
import { InvestmentsCard } from "@/features/accounts/components/investments-card";
import { useAccountsWithBalances } from "@/features/accounts/hooks";
import type { AccountWithBalance } from "@/features/accounts/types";
import { DashboardNetworkCard } from "@/features/dashboard/components/dashboard-network-card";
import { WageFlowCard } from "@/features/financial-insights/components/wage-flow-card";
import { CombinedForecastPanel, type CombinedForecastEntity } from "@/features/forecast/components";
import { useAccountBalanceForecasts, usePotBalanceForecasts } from "@/features/forecast/hooks";
import type { BalanceForecast } from "@/features/forecast/services/balance-forecast.service";
import { useHouseholdMemberDetails } from "@/features/households/hooks";
import { useSavingPotAccountAssignments, useSavingPotBalances } from "@/features/saving-pots/hooks";
import { useAuth } from "@/providers/AuthProvider";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { radius } from "@/theme/radius";
import { useResponsiveMetrics } from "@/theme/responsive";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { textStyles, typography } from "@/theme/typography";

const EMPTY_FORECAST: BalanceForecast = { currentBalance: 0, monthlyMovement: 0, sources: [], timeline: [] };
/** Window width from which two owner cards, with eight-digit amounts, fit side by side next to the 360 px sidebar. */
const TWO_COLUMN_WIDTH = 1400;

export default function AccountsScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation("common");
  const responsive = useResponsiveMetrics();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const { profile } = useAuth();
  const accountsQuery = useAccountsWithBalances();
  const { data: allMembers } = useHouseholdMemberDetails();
  const { data: potBalances } = useSavingPotBalances();
  const { data: potAssignments } = useSavingPotAccountAssignments();
  const { forecasts: accountForecasts } = useAccountBalanceForecasts();
  const { forecasts: potForecasts } = usePotBalanceForecasts();

  // `?account=<id>` (from /accounts/[id]) opens that account's history and
  // `?create=1` (from the first-run card on Home) the create form. Closing the
  // dialog clears the parameter, so following the same link again works.
  const { account: linkedAccountId, create: linkedCreate } = useLocalSearchParams<{ account?: string; create?: string }>();
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [formTarget, setFormTarget] = useState<AccountWithBalance | "new" | null>(null);
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [expandedOwners, setExpandedOwners] = useState<string[]>([]);

  const accounts = useMemo(() => (accountsQuery.data ?? []) as AccountWithBalance[], [accountsQuery.data]);
  const members = (allMembers ?? []).filter((member) => member.status === "accepted");
  // Every member, not only accepted ones: an owner who left still owns their accounts.
  const memberLabels = new Map((allMembers ?? []).map((member) => [member.userId, member.fullName?.trim() || member.email || member.userId]));
  const ownerLabel = (ownerId: string | null) =>
    ownerId && ownerId === profile?.id
      ? profile.full_name?.trim() || profile.email?.trim() || t("settings.you")
      : (memberLabels.get(ownerId ?? "") ?? t("dashboard.shared"));

  const filteredAccounts = accounts.filter(
    (account) =>
      (ownerFilter === "all" || (account.owner_profile_id ?? SHARED_ACCOUNT_OWNER_KEY) === ownerFilter) &&
      (typeFilter === "all" || account.type === typeFilter),
  );
  const ownerOrder = [...members.map((member) => member.userId), SHARED_ACCOUNT_OWNER_KEY];
  const ownerTones = accountOwnerTones(colors);
  const accountGroups = groupAccountsByOwner(filteredAccounts, ownerOrder);
  const groupsPerRow = responsive.width >= TWO_COLUMN_WIDTH ? 2 : 1;

  const totalBalance = filteredAccounts.reduce((sum, account) => sum + Number(account.current_balance ?? 0), 0);
  const countText = t("accounts.currentSubtitle", {
    count: filteredAccounts.length,
    archived: filteredAccounts.filter((account) => account.is_archived).length,
  });
  const slices = buildBalanceSlices({
    accounts: accountGroups.flatMap((group) => group.accounts),
    pots: (potBalances ?? []) as { id: string; name: string }[],
    assignments: potAssignments ?? [],
    typeLabel: (type) => t(`accounts.types.${type}`),
    potLabel: (name) => t("accounts.savingPotSlice", { name }),
  });

  const forecastEntities = useMemo<CombinedForecastEntity[]>(
    () => [
      ...accounts
        .filter((account) => !account.is_archived)
        .map((account) => ({
          id: account.id,
          kind: "account" as const,
          name: account.name,
          type: account.type,
          ownerProfileId: account.owner_profile_id,
          // Accounts don't have a savings goal — only pots do (see below).
          targetAmount: null,
          forecast: accountForecasts.get(account.id) ?? EMPTY_FORECAST,
        })),
      ...((potBalances ?? []) as { id: string; name: string; target_amount: number | null }[]).map((pot) => ({
        id: pot.id,
        kind: "pot" as const,
        name: pot.name,
        type: null,
        ownerProfileId: null,
        targetAmount: pot.target_amount ?? null,
        forecast: potForecasts.get(pot.id) ?? EMPTY_FORECAST,
      })),
    ],
    [accounts, accountForecasts, potBalances, potForecasts],
  );

  const findAccount = (id: string | null | undefined) => accounts.find((account) => account.id === id) ?? null;
  const historyAccount = findAccount(historyId ?? linkedAccountId);

  function closeHistory() {
    setHistoryId(null);
    if (linkedAccountId) router.setParams({ account: undefined });
  }

  function closeForm() {
    setFormTarget(null);
    if (linkedCreate) router.setParams({ create: undefined });
  }

  function resetFilters() {
    setOwnerFilter("all");
    setTypeFilter("all");
  }

  /** Cards on one row open and close together, so the row stays even. */
  function toggleRow(groupIndex: number, expanded: boolean) {
    const start = groupIndex - (groupIndex % groupsPerRow);
    const row = accountGroups.slice(start, start + groupsPerRow).map((group) => group.key);
    setExpandedOwners((current) => [...current.filter((key) => !row.includes(key)), ...(expanded ? [] : row)]);
  }

  const hasFilters = ownerFilter !== "all" || typeFilter !== "all";
  const createButton = <Button label={t("accounts.create")} onPress={() => setFormTarget("new")} />;

  return (
    <Page title={t("accounts.title")} subtitle={t("accounts.subtitle")} actions={createButton}>
      {accountsQuery.isLoading ? (
        <Text style={{ color: colors.textSecondary }}>{t("accounts.loading")}</Text>
      ) : accountsQuery.isLoadingError ? (
        <EmptyState
          icon="alert-circle-outline"
          title={t("accounts.loadError")}
          actionLabel={t("accounts.retry")}
          onAction={() => void accountsQuery.refetch()}
        />
      ) : (
        <>
          <View
            style={[
              styles.hero,
              { backgroundColor: colors.surface, borderColor: colors.border, padding: responsive.isPhone ? spacing(4) : spacing(5) },
            ]}
          >
            <Text style={[styles.heroLabel, { color: colors.textSecondary }]}>{t("accounts.currentTitle")}</Text>
            <Text style={[responsive.isPhone ? textStyles.displayCompact : textStyles.display, styles.heroValue, { color: colors.text }]}>
              {displayCurrency(formatCurrency(totalBalance), hideValues)}
            </Text>
            <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>{countText}</Text>
          </View>

          {slices.length ? (
            <Section title={t("accounts.balanceChartTitle")} subtitle={t("accounts.balanceChartSubtitle")}>
              <AccountBalanceChart slices={slices} ownerLabel={ownerLabel} />
            </Section>
          ) : null}

          <Section title={t("accounts.currentTitle")} subtitle={countText}>
            <View style={styles.filters}>
              <View style={styles.filter}>
                <View style={styles.filterLabelRow}>
                  <Ionicons name="people-outline" size={18} color={colors.textSecondary} />
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>{t("accounts.filtersByUser")}</Text>
                </View>
                <SegmentedControl
                  accessibilityLabel={t("accounts.filtersByUser")}
                  value={ownerFilter}
                  onChange={setOwnerFilter}
                  options={[
                    { value: "all", label: t("accounts.allUsers") },
                    ...members.map((member) => ({ value: member.userId, label: memberLabels.get(member.userId) ?? member.userId })),
                    { value: SHARED_ACCOUNT_OWNER_KEY, label: t("dashboard.shared") },
                  ]}
                />
              </View>
              <View style={styles.filter}>
                <View style={styles.filterLabelRow}>
                  <Ionicons name="funnel-outline" size={18} color={colors.textSecondary} />
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>{t("accounts.filtersByType")}</Text>
                </View>
                <SegmentedControl
                  accessibilityLabel={t("accounts.filtersByType")}
                  value={typeFilter}
                  onChange={setTypeFilter}
                  options={[
                    { value: "all", label: t("accounts.allTypes") },
                    ...ACCOUNT_TYPE_ORDER.map((type) => ({ value: type as string, label: t(`accounts.types.${type}`) })),
                  ]}
                />
              </View>
              {hasFilters ? <Button label={t("accounts.clearFilters")} variant="secondary" onPress={resetFilters} /> : null}
            </View>

            {accountGroups.length ? (
              <View style={styles.groups}>
                {accountGroups.map((group, index) => {
                  const ownerId = group.accounts[0].owner_profile_id;
                  const expanded = expandedOwners.includes(group.key);
                  return (
                    <AccountGroupCard
                      key={group.key}
                      title={ownerLabel(ownerId)}
                      accounts={group.accounts}
                      tone={ownerTones[getAccountOwnerToneIndex(ownerId, ownerOrder, ownerTones.length)]}
                      expanded={expanded}
                      onToggle={() => toggleRow(index, expanded)}
                      onOpenHistory={(account) => setHistoryId(account.id)}
                      onOpenMenu={(account) => setMenuId(account.id)}
                      style={groupsPerRow === 2 ? styles.groupHalf : styles.groupFull}
                    />
                  );
                })}
              </View>
            ) : hasFilters && accounts.length ? (
              <EmptyState icon="funnel-outline" title={t("accounts.noMatchTitle")} />
            ) : (
              <EmptyState
                icon="wallet-outline"
                title={t("accounts.emptyTitle")}
                description={t("accounts.emptySubtitle")}
                actionLabel={t("accounts.create")}
                onAction={() => setFormTarget("new")}
              />
            )}
          </Section>

          <Section title={t("forecast.combinedTitle")} subtitle={t("forecast.combinedSubtitle")}>
            <CombinedForecastPanel
              entities={forecastEntities}
              members={members.map((member) => ({ id: member.userId, label: memberLabels.get(member.userId) ?? member.userId }))}
              getAccountTypeLabel={(type) => t(`accounts.types.${type}`)}
              sharedLabel={t("dashboard.shared")}
            />
          </Section>

          <InvestmentsCard accounts={accounts} />
        </>
      )}

      <DashboardNetworkCard />

      <WageFlowCard />

      <AccountFormDialog target={formTarget ?? (linkedCreate === "1" ? "new" : null)} members={members} onClose={closeForm} />
      <AccountMenuDialog
        account={findAccount(menuId)}
        onClose={() => setMenuId(null)}
        onEdit={(account) => {
          setMenuId(null);
          setFormTarget(account);
        }}
      />
      <AccountHistoryDialog
        account={historyAccount}
        forecast={historyAccount ? (accountForecasts.get(historyAccount.id) ?? null) : null}
        onClose={closeHistory}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  hero: { width: "100%", borderWidth: 1, borderRadius: radius.xl, gap: spacing(2), marginBottom: spacing(3) },
  heroLabel: { fontSize: typography.fontSize[13], fontWeight: typography.fontWeight.medium },
  heroValue: { fontWeight: typography.fontWeight.bold, ...textStyles.tabular },
  heroSubtitle: { fontSize: typography.fontSize[14], lineHeight: typography.lineHeight[20] },
  filters: { gap: spacing(3), marginBottom: spacing(3) },
  filter: { gap: spacing(2) },
  filterLabelRow: { flexDirection: "row", alignItems: "center", gap: spacing(1.5) },
  filterLabel: { fontWeight: typography.fontWeight.semibold },
  groups: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: spacing(3) },
  groupHalf: { flexBasis: "48%", flexGrow: 1 },
  groupFull: { width: "100%" },
});
