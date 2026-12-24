import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { EmptyState } from "@/components/data-surface";
import { DialogBackdrop } from "@/components/dialog-backdrop";
import { Button, Page } from "@/components/migrated-page";
import { SegmentedControl } from "@/components/segmented-control";
import { SHARED_ACCOUNT_OWNER_KEY, getAccountOwnerKey, groupAccountsByOwner } from "@/features/accounts/account-ordering";
import { householdForecast } from "@/features/accounts/account-overview";
import { AccountDetails, HouseholdDetails } from "@/features/accounts/components/account-details";
import { createDialogStyles } from "@/features/accounts/components/account-dialog-styles";
import { AccountFormDialog } from "@/features/accounts/components/account-form-dialog";
import { AccountHistoryDialog } from "@/features/accounts/components/account-history-dialog";
import { AccountList } from "@/features/accounts/components/account-list";
import { AccountMenuDialog } from "@/features/accounts/components/account-menu-dialog";
import { AccountsSummary } from "@/features/accounts/components/accounts-summary";
import { useAccountsWithBalances } from "@/features/accounts/hooks";
import { useAccountValuations } from "@/features/accounts/hooks/useAccountValuations";
import { INVESTMENT_ACCOUNT_TYPES, investmentPerformance } from "@/features/accounts/investment-performance";
import type { AccountWithBalance } from "@/features/accounts/types";
import { WageFlowCard } from "@/features/financial-insights/components/wage-flow-card";
import { useAccountBalanceForecasts } from "@/features/forecast/hooks";
import { useHouseholdMemberDetails } from "@/features/households/hooks";
import { useAuth } from "@/providers/AuthProvider";
import { radius } from "@/theme/radius";
import { useResponsiveMetrics } from "@/theme/responsive";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";

/** Window width from which the details fit beside the list, next to the 360 px sidebar. */
const SIDE_PANEL_WIDTH = 1280;

export default function AccountsScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation("common");
  const { width } = useResponsiveMetrics();
  const { profile } = useAuth();
  const accountsQuery = useAccountsWithBalances();
  const { data: allMembers } = useHouseholdMemberDetails();
  const { data: valuations } = useAccountValuations();
  const { forecasts, isLoading: forecastLoading } = useAccountBalanceForecasts();
  const dialogStyles = useMemo(() => createDialogStyles(colors), [colors]);

  // `?account=<id>` (from /accounts/[id]) selects that account and `?create=1`
  // (from the first-run card on Home) opens the create form. Closing either
  // clears the parameter, so following the same link again works.
  const { account: linkedAccountId, create: linkedCreate } = useLocalSearchParams<{ account?: string; create?: string }>();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [formTarget, setFormTarget] = useState<AccountWithBalance | "new" | null>(null);
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<string | null>(null);

  const accounts = useMemo(() => (accountsQuery.data ?? []) as AccountWithBalance[], [accountsQuery.data]);
  const allForecast = useMemo(() => householdForecast(accounts, forecasts), [accounts, forecasts]);
  const members = (allMembers ?? []).filter((member) => member.status === "accepted");
  // Every member, not only accepted ones: an owner who left still owns their accounts.
  const memberLabels = new Map((allMembers ?? []).map((member) => [member.userId, member.fullName?.trim() || member.email || member.userId]));
  const ownerLabel = (ownerId: string | null) =>
    ownerId && ownerId === profile?.id
      ? profile.full_name?.trim() || profile.email?.trim() || t("settings.you")
      : (memberLabels.get(ownerId ?? "") ?? t("dashboard.shared"));

  const visible = accounts.filter(
    (account) =>
      (ownerFilter === "all" || getAccountOwnerKey(account) === ownerFilter) && (typeFilter === null || account.type === typeFilter),
  );
  const archived = visible.filter((account) => account.is_archived);
  const groups = groupAccountsByOwner(
    visible.filter((account) => !account.is_archived),
    [...members.map((member) => member.userId), SHARED_ACCOUNT_OWNER_KEY],
  ).map((group) => ({ ...group, title: ownerLabel(group.accounts[0].owner_profile_id) }));

  const worthById = new Map(
    accounts.flatMap((account) => {
      if (!INVESTMENT_ACCOUNT_TYPES.includes(account.type)) return [];
      const rows = (valuations ?? []).filter((row) => row.account_id === account.id);
      const { value } = investmentPerformance(Number(account.current_balance ?? 0), rows);
      return value === null ? [] : [[account.id, value] as const];
    }),
  );

  const findAccount = (id: string | null | undefined) => accounts.find((account) => account.id === id) ?? null;
  const selected = findAccount(pickedId ?? linkedAccountId);
  const sidePanel = width >= SIDE_PANEL_WIDTH;

  function closeDetails() {
    setPickedId(null);
    if (linkedAccountId) router.setParams({ account: undefined });
  }

  function closeForm() {
    setFormTarget(null);
    if (linkedCreate) router.setParams({ create: undefined });
  }

  function resetFilters() {
    setOwnerFilter("all");
    setTypeFilter(null);
  }

  const details = selected ? (
    <AccountDetails
      key={selected.id}
      account={selected}
      owner={ownerLabel(selected.owner_profile_id)}
      forecast={forecasts.get(selected.id)}
      loading={Boolean(forecastLoading)}
      onClose={closeDetails}
      onOpenHistory={() => setHistoryOpen(true)}
      onEdit={() => setFormTarget(selected)}
    />
  ) : null;
  const hasFilters = ownerFilter !== "all" || typeFilter !== null;
  const card = [styles.card, { borderColor: colors.border, backgroundColor: colors.surface }];

  return (
    <Page title={t("accounts.title")} actions={<Button label={t("accounts.create")} onPress={() => setFormTarget("new")} />}>
      {accountsQuery.isLoading ? (
        <Text style={{ color: colors.textSecondary }}>{t("accounts.loading")}</Text>
      ) : accountsQuery.isLoadingError ? (
        <EmptyState
          icon="alert-circle-outline"
          title={t("accounts.loadError")}
          actionLabel={t("accounts.retry")}
          onAction={() => void accountsQuery.refetch()}
        />
      ) : accounts.length === 0 ? (
        <EmptyState
          icon="wallet-outline"
          title={t("accounts.emptyTitle")}
          description={t("accounts.emptySubtitle")}
          actionLabel={t("accounts.create")}
          onAction={() => setFormTarget("new")}
        />
      ) : (
        <>
          <AccountsSummary accounts={accounts} selectedType={typeFilter} onSelectType={setTypeFilter} />

          <View style={sidePanel ? styles.columns : styles.stack}>
            <View style={[styles.list, sidePanel && styles.listColumn]}>
              <View style={styles.filters}>
                <SegmentedControl
                  accessibilityLabel={t("accounts.filtersByUser")}
                  value={ownerFilter}
                  onChange={setOwnerFilter}
                  options={[
                    { value: "all", label: t("accounts.allUsers") },
                    ...members.map((member) => ({ value: member.userId, label: ownerLabel(member.userId) })),
                    { value: SHARED_ACCOUNT_OWNER_KEY, label: t("dashboard.shared") },
                  ]}
                />
                {hasFilters ? <Button label={t("accounts.clearFilters")} variant="secondary" onPress={resetFilters} /> : null}
              </View>
              {visible.length ? (
                <AccountList
                  groups={groups}
                  archived={archived}
                  forecasts={forecasts}
                  worthById={worthById}
                  selectedId={selected?.id ?? null}
                  onSelect={(account) => (account.id === selected?.id ? closeDetails() : setPickedId(account.id))}
                  onOpenMenu={(account) => setMenuId(account.id)}
                />
              ) : (
                <EmptyState icon="funnel-outline" title={t("accounts.noMatchTitle")} />
              )}
            </View>
            <View style={[card, sidePanel && styles.sideColumn]}>
              {sidePanel && details ? (
                details
              ) : (
                <HouseholdDetails
                  accounts={accounts}
                  forecasts={forecasts}
                  forecast={allForecast}
                  loading={Boolean(forecastLoading)}
                  ownerLabel={ownerLabel}
                />
              )}
            </View>
          </View>
        </>
      )}

      <WageFlowCard />

      {/* Without room for the side panel the details open over the page; the history and the form take their place. */}
      <DialogBackdrop visible={!sidePanel && selected !== null && !historyOpen && formTarget === null} onClose={closeDetails}>
        <View style={[dialogStyles.card, styles.sheet]} accessibilityViewIsModal>
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
            {details}
          </ScrollView>
        </View>
      </DialogBackdrop>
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
        account={historyOpen ? selected : null}
        forecast={selected ? (forecasts.get(selected.id) ?? null) : null}
        onClose={() => setHistoryOpen(false)}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: "row", alignItems: "flex-start", gap: spacing(6) },
  stack: { gap: spacing(6) },
  list: { gap: spacing(3), minWidth: 0 },
  listColumn: { flex: 1.5 },
  sideColumn: { flex: 1, minWidth: 0 },
  filters: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing(2) },
  card: { padding: spacing(5), borderWidth: 1, borderRadius: radius.xl },
  sheet: { maxWidth: spacing(140) },
  sheetScroll: { flexShrink: 1 },
  sheetContent: { paddingBottom: spacing(1) },
});
