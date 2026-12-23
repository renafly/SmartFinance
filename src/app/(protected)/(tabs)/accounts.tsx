import { useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle } from "react-native-svg";
import { useTheme } from "@/theme/ThemeProvider";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useResponsiveMetrics } from "@/theme/responsive";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";

import { Amount } from "@/components/amount";
import { InvestmentsCard } from "@/features/accounts/components/investments-card";
import { DashboardNetworkCard } from "@/features/dashboard/components/dashboard-network-card";
import { WageFlowCard } from "@/features/financial-insights/components/wage-flow-card";
import { Page, Section, Field, Button, formatCurrency } from "@/components/migrated-page";
import { Chevron } from "@/components/chevron";
import { Collapse } from "@/components/collapse";
import { DialogBackdrop } from "@/components/dialog-backdrop";
import { Badge, EmptyState, Table, TableCell, TableRow } from "@/components/data-surface";
import { HouseholdMemberSelect } from "@/components/household-member-select";
import { CategoryPicker } from "@/components/category-picker";
import { useCategories } from "../../../features/categories/hooks";
import { useToast } from "@/providers/ToastProvider";
import { useAuth } from "../../../providers/AuthProvider";
import { useAccountsWithBalances, useCreateAccount, useArchiveAccount, useUnarchiveAccount, useDeleteAccount, useUpdateAccount } from "../../../features/accounts/hooks";
import { useHouseholdMemberDetails, useMyHouseholds } from "../../../features/households/hooks";
import { useSavingPotAccountAssignments, useSavingPotBalances } from "../../../features/saving-pots/hooks";
import { usePreferencesStore, type AppCurrency } from "@/stores/preferencesStore";
import { textStyles, typography } from "@/theme/typography";
import { SegmentedControl } from "@/components/segmented-control";
import { useAccountLedgerInfinite } from "../../../features/transactions/hooks/useTransactions";
import { ACCOUNT_TYPE_ORDER, SHARED_ACCOUNT_OWNER_KEY, compareAccountsByOwnerThenType, getAccountOwnerKey } from "../../../features/accounts/account-ordering";
import { useAccountBalanceForecasts, usePotBalanceForecasts } from "../../../features/forecast/hooks";
import { BalanceForecastPanel, CombinedForecastPanel, type CombinedForecastEntity, type ForecastViewMode } from "../../../features/forecast/components";
import { DEFAULT_FORECAST_PERIOD_MONTHS, type ForecastPeriodMonths } from "../../../features/forecast/ui-utils";
import type { BalanceForecast } from "../../../features/forecast/services/balance-forecast.service";
import { useTags, useTransactionTagMap } from "../../../features/tags/hooks/useTags";

const accountTypes = ACCOUNT_TYPE_ORDER;
const currencyOptions: AppCurrency[] = ["EUR", "USD", "GBP"];
const ACCOUNT_HISTORY_PAGE_SIZE = 20;

type EditMode = {
  id: string;
  name: string;
};

type AccountHistoryMode = {
  id: string;
  name: string;
};

export default function AccountsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]) as any;
  const { t } = useTranslation("common");
  const responsive = useResponsiveMetrics();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const { householdId, profile } = useAuth();
  const preferredCurrency = usePreferencesStore((state) => state.currency) as AppCurrency;
  const accountsQuery = useAccountsWithBalances();
  const membersQuery = useHouseholdMemberDetails();
  const householdsQuery = useMyHouseholds();
  const savingPotBalancesQuery = useSavingPotBalances();
  const savingPotAssignmentsQuery = useSavingPotAccountAssignments();
  const { forecasts: accountForecasts } = useAccountBalanceForecasts();
  const { forecasts: potForecasts } = usePotBalanceForecasts();
  const createAccount = useCreateAccount();
  const archiveAccount = useArchiveAccount();
  const unarchiveAccount = useUnarchiveAccount();
  const deleteAccount = useDeleteAccount();
  const updateAccount = useUpdateAccount();
  // Expense categories only: an account's category is what money moved into
  // it counts as (see destination_category_for_account).
  const categoriesQuery = useCategories();
  const expenseCategories = useMemo(
    () => ((categoriesQuery.data ?? []) as any[]).filter((category) => category.type === "expense" && !category.is_archived),
    [categoriesQuery.data],
  );
  const { show } = useToast();

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [menuAccount, setMenuAccount] = useState<EditMode | null>(null);
  const [accountHistory, setAccountHistory] = useState<AccountHistoryMode | null>(null);
  const [accountHistoryTab, setAccountHistoryTab] = useState<"history" | "forecast">("history");
  // `?account=<id>` (from /accounts/[id]) opens that account's history once
  // the accounts have loaded. Adjusted during render, once per id.
  const { account: requestedAccountId, create: requestedCreate } = useLocalSearchParams<{ account?: string; create?: string }>();
  const [handledCreate, setHandledCreate] = useState(false);
  const [handledAccountId, setHandledAccountId] = useState<string | undefined>(undefined);
  const [accountForecastPeriod, setAccountForecastPeriod] = useState<ForecastPeriodMonths>(DEFAULT_FORECAST_PERIOD_MONTHS);
  const [accountForecastViewMode, setAccountForecastViewMode] = useState<ForecastViewMode>("monthly");
  const [editAccount, setEditAccount] = useState<{
    id: string;
    name: string;
    type: (typeof accountTypes)[number];
    currency: AppCurrency;
    initialBalance: string;
    ownerProfileId: string;
    categoryId: string | null;
  } | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<(typeof accountTypes)[number]>("bank");
  const [currency, setCurrency] = useState<AppCurrency>(preferredCurrency);
  const [initialBalance, setInitialBalance] = useState("0");
  const [ownerProfileId, setOwnerProfileId] = useState("");
  const [ownerFilter, setOwnerFilter] = useState<"all" | "shared" | string>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | (typeof accountTypes)[number]>("all");
  const [formError, setFormError] = useState<string | null>(null);
  const [expandedAccountGroupKeys, setExpandedAccountGroupKeys] = useState<string[]>([]);
  const [selectedBalanceSliceKey, setSelectedBalanceSliceKey] = useState<string | null>(null);

  const accounts = useMemo(
    () => (accountsQuery.data ?? []) as any[],
    [accountsQuery.data],
  );
  if (requestedAccountId && handledAccountId !== requestedAccountId && accountsQuery.data) {
    setHandledAccountId(requestedAccountId);
    const linked = accounts.find((account) => account.id === requestedAccountId);
    if (linked) {
      setAccountHistory({ id: linked.id, name: linked.name });
      setAccountHistoryTab("history");
    }
  }
  const members = (membersQuery.data ?? []).filter((member) => member.status === "accepted");
  const currentUserLabel = profile?.full_name?.trim() || profile?.email?.trim() || t("settings.you");
  // Every member, not only accepted ones: an owner who left still owns their accounts.
  const memberLabelMap = new Map((membersQuery.data ?? []).map((member) => [member.userId, member.fullName?.trim() || member.email || member.userId]));
  const householdName = (householdsQuery.data ?? []).find((item: any) => item.id === householdId)?.name?.trim() || t("settings.currentHouseholdLabel");
  const getOwnerLabel = (ownerProfileId?: string | null) => (ownerProfileId === profile?.id ? currentUserLabel : (memberLabelMap.get(ownerProfileId ?? "") ?? t("dashboard.shared", { defaultValue: householdName })));
  const getAccountTypeIcon = (accountType: (typeof accountTypes)[number]) => {
    switch (accountType) {
      case "bank":
        return "business-outline";
      case "cash":
        return "cash-outline";
      case "savings":
        return "file-tray-full-outline";
      case "credit_card":
        return "card-outline";
      case "investment":
        return "trending-up-outline";
      case "ppr":
        return "shield-checkmark-outline";
      default:
        return "layers-outline";
    }
  };
  const getAccountTypeTone = (accountType: (typeof accountTypes)[number]) => {
    switch (accountType) {
      case "savings":
        return "success";
      case "credit_card":
        return "warning";
      case "investment":
      case "ppr":
        return "primary";
      default:
        return "neutral";
    }
  };
  const filteredAccounts = useMemo(() => {
    return accounts.filter((account: any) => {
      const matchesOwner = ownerFilter === "all" ? true : ownerFilter === "shared" ? !account.owner_profile_id : account.owner_profile_id === ownerFilter;
      const matchesType = typeFilter === "all" ? true : account.type === typeFilter;
      return matchesOwner && matchesType;
    });
  }, [accounts, ownerFilter, typeFilter]);
  const ownerOrder = [...members.map((member) => member.userId), SHARED_ACCOUNT_OWNER_KEY];
  const orderedFilteredAccounts = [...filteredAccounts].sort((left, right) => compareAccountsByOwnerThenType(left, right, ownerOrder));
  const accountGroups = orderedFilteredAccounts.reduce<{ key: string; title: string; accounts: any[] }[]>((groups, account) => {
    const key = getAccountOwnerKey(account);
    const lastGroup = groups.at(-1);

    if (lastGroup?.key === key) {
      lastGroup.accounts.push(account);
    } else {
      groups.push({
        key,
        title: getOwnerLabel(account.owner_profile_id),
        accounts: [account],
      });
    }

    return groups;
  }, []);
  // Groups render 3-per-row on desktop (accountGroupsGrid/accountGroupWrap
  // below) and stacked full-width everywhere else, so collapse/expand state
  // is keyed per row rather than per group: on desktop that syncs every
  // card sharing a row, and on smaller screens each row only holds one
  // card, so it naturally behaves as independent per-card toggling.
  const groupsPerRow = responsive.isDesktop ? 3 : 1;
  const accountGroupTones = [
    { accent: colors.financialInvested, surface: colors.financialInvestedSoft },
    { accent: colors.financialPositive, surface: colors.financialPositiveSoft },
    { accent: colors.financialNeutral, surface: colors.financialNeutralSoft },
    {
      accent: colors.financialAttention,
      surface: colors.financialAttentionSoft,
    },
    { accent: colors.financialGoal, surface: colors.financialGoalSoft },
  ];
  const accountChartColors = [
    colors.primary,
    colors.financialPositive,
    colors.financialNeutral,
    colors.financialGoal,
    colors.financialAttention,
    colors.info,
    colors.warning,
    colors.destructive,
  ];
  const archivedCount = accounts.filter((item: any) => item.is_archived).length;
  const totalBalance = filteredAccounts.reduce(
    (sum: number, account: any) => sum + Number(account.current_balance ?? account.balance ?? 0),
    0,
  );
  const activeFilterCount = Number(ownerFilter !== "all") + Number(typeFilter !== "all");
  const visibleAccountsById = new Map(orderedFilteredAccounts.map((account: any) => [account.id, account]));
  const savingPotAssignments = (savingPotAssignmentsQuery.data ?? []) as any[];
  const visibleSavingPots = ((savingPotBalancesQuery.data ?? []) as any[]).filter((pot) =>
    savingPotAssignments.some((assignment) => assignment.pot_id === pot.id && visibleAccountsById.has(assignment.account_id)),
  );
  const visibleSavingPotIds = new Set(visibleSavingPots.map((pot) => pot.id));
  const savingPotAccountIds = new Set(
    savingPotAssignments
      .filter((assignment) => visibleSavingPotIds.has(assignment.pot_id))
      .map((assignment) => assignment.account_id),
  );
  const unassignedVisibleAccounts = orderedFilteredAccounts.filter(
    (account: any) => !savingPotAccountIds.has(account.id),
  );
  const accountTypeTotals = new Map<string, number>();
  unassignedVisibleAccounts.forEach((account: any) => {
    const balance = Math.max(0, Number(account.current_balance ?? account.balance ?? 0));
    accountTypeTotals.set(account.type, (accountTypeTotals.get(account.type) ?? 0) + balance);
  });

  const accountBalanceSlices = [
    ...accountTypes.flatMap((accountType) => {
      const value = accountTypeTotals.get(accountType) ?? 0;
      return value > 0
        ? [{
            key: `type-${accountType}`,
            label: t(`accounts.types.${accountType}`),
            value,
            details: unassignedVisibleAccounts
              .filter((account: any) => account.type === accountType)
              .map((account: any) => ({
                key: account.id,
                name: account.name,
                owner: getOwnerLabel(account.owner_profile_id),
                value: Number(account.current_balance ?? account.balance ?? 0),
              })),
          }]
        : [];
    }),
    ...visibleSavingPots.flatMap((pot) => {
      const visibleAssignedAccounts = savingPotAssignments
        .filter((assignment) => assignment.pot_id === pot.id)
        .flatMap((assignment) => {
          const account: any = visibleAccountsById.get(assignment.account_id);
          return account ? [account] : [];
        });
      const value = visibleAssignedAccounts.reduce(
        (sum, account) => sum + Math.max(0, Number(account.current_balance ?? account.balance ?? 0)),
        0,
      );
      return value > 0
        ? [{
            key: `pot-${pot.id}`,
            label: t("accounts.savingPotSlice", { defaultValue: "Pot · {{name}}", name: pot.name }),
            value,
            details: visibleAssignedAccounts.map((account) => ({
              key: account.id,
              name: account.name,
              owner: getOwnerLabel(account.owner_profile_id),
              value: Number(account.current_balance ?? account.balance ?? 0),
            })),
          }]
        : [];
    }),
  ];
  const accountBalanceSliceTotal = accountBalanceSlices.reduce((sum, slice) => sum + slice.value, 0);
  const selectedBalanceSlice = accountBalanceSlices.find((slice) => slice.key === selectedBalanceSliceKey) ?? null;
  const zeroForecast: BalanceForecast = { currentBalance: 0, monthlyMovement: 0, sources: [], timeline: [] };
  const combinedForecastEntities: CombinedForecastEntity[] = useMemo(() => {
    const accountEntities: CombinedForecastEntity[] = accounts
      .filter((account: any) => !account.is_archived)
      .map((account: any) => ({
        id: account.id,
        kind: "account",
        name: account.name,
        type: account.type,
        ownerProfileId: account.owner_profile_id ?? null,
        // Accounts don't have a savings goal — only pots do (see below).
        targetAmount: null,
        forecast: accountForecasts.get(account.id) ?? zeroForecast,
      }));
    const potEntities: CombinedForecastEntity[] = ((savingPotBalancesQuery.data ?? []) as any[]).map((pot: any) => ({
      id: pot.id,
      kind: "pot",
      name: pot.name,
      type: null,
      ownerProfileId: null,
      // saving_pot_balances (the view useSavingPotBalances reads) carries
      // target_amount straight from saving_pots, so this is the pot's own
      // configured goal, or null when none is set.
      targetAmount: pot.target_amount ?? null,
      forecast: potForecasts.get(pot.id) ?? zeroForecast,
    }));
    return [...accountEntities, ...potEntities];
  }, [accounts, accountForecasts, savingPotBalancesQuery.data, potForecasts]);
  const combinedForecastMembers = members.map((member) => ({
    id: member.userId,
    label: memberLabelMap.get(member.userId) ?? member.userId,
  }));
  const parsedInitialBalance = Number(initialBalance);
  // list_account_ledger already returns rows fully ordered (newest first,
  // with ties broken consistently) and with a real per-account running
  // balance computed server-side -- no client-side re-sort or "type"
  // resolution needed the way the old useTransactionsInfinite/
  // useTransactionMovementsInfinite-backed version required.
  const accountTransfersQuery = useAccountLedgerInfinite(
    accountHistory?.id,
    ACCOUNT_HISTORY_PAGE_SIZE,
    { enabled: Boolean(accountHistory?.id) },
  );
  const accountTransfers = useMemo(
    () => accountTransfersQuery.data?.pages.flat() ?? [],
    [accountTransfersQuery.data],
  );
  // Custom tags on the ledger rows -- one batched lookup for every loaded
  // page, resolved to names via the household tag list.
  const ledgerTransactionIds = useMemo(
    () => accountTransfers.map((item: any) => item.transaction_id).filter(Boolean) as string[],
    [accountTransfers],
  );
  const ledgerTagMapQuery = useTransactionTagMap(ledgerTransactionIds);
  const tagsQuery = useTags();
  const tagNameById = useMemo(
    () => new Map((tagsQuery.data ?? []).map((tag) => [tag.id, tag.name])),
    [tagsQuery.data],
  );
  const getLedgerTagNames = (item: any): string[] =>
    (ledgerTagMapQuery.data?.[item.transaction_id] ?? [])
      .map((id) => tagNameById.get(id))
      .filter((name): name is string => !!name)
      .sort((a, b) => a.localeCompare(b));
  // Set only when a replenishment has reassigned this ledger row's real
  // source (account_id/pot_id, or the underlying transaction_allocations
  // row for a split leg) -- see
  // 20260901002900_account_ledger_original_source.sql /
  // confirm_replenishment_run. Unlike list_transaction_movements,
  // list_account_ledger returns the joined name as a flat
  // original_account_name/original_pot_name column rather than a nested
  // object. Null on a row that has never been replenished, and always
  // null on a transfer leg (replenishment never touches those).
  const getLedgerOriginalSourceLabel = (item: any): string | null => {
    if (!item.original_source_type) return null;
    return item.original_source_type === "pot"
      ? (item.original_pot_name ?? null)
      : (item.original_account_name ?? null);
  };
  const canCreateAccount = !createAccount.isPending && name.trim().length > 0 && Number.isFinite(parsedInitialBalance);

  function toggleAccountGroup(groupKey: string) {
    setExpandedAccountGroupKeys((current) =>
      current.includes(groupKey)
        ? current.filter((key) => key !== groupKey)
        : [...current, groupKey],
    );
  }

  async function handleCreate() {
    if (!householdId || !profile?.id) {
      setFormError(t("accounts.noHouseholdError"));
      return;
    }

    if (!name.trim()) {
      setFormError(t("accounts.nameRequiredError"));
      return;
    }

    if (!Number.isFinite(parsedInitialBalance) || parsedInitialBalance < 0) {
      setFormError(t("accounts.invalidBalanceError"));
      return;
    }

    setFormError(null);
    await createAccount.mutateAsync({
      household_id: householdId,
      owner_profile_id: ownerProfileId === "" ? null : ownerProfileId || profile.id,
      name: name.trim(),
      type,
      currency: currency,
      initial_balance: parsedInitialBalance,
    });
    show(t("accounts.createSuccess"));

    setName("");
    setType("bank");
    setCurrency(preferredCurrency);
    setInitialBalance("0");
    setOwnerProfileId(profile?.id ?? "");
    setCreateDialogOpen(false);
  }

  function openCreateDialog() {
    setFormError(null);
    setName("");
    setType("bank");
    setCurrency(preferredCurrency);
    setInitialBalance("0");
    setOwnerProfileId(profile?.id ?? "");
    setCreateDialogOpen(true);
  }
  // `?create=1` (from the first-run card on Home) opens the create dialog once.
  if (requestedCreate === "1" && !handledCreate) {
    setHandledCreate(true);
    openCreateDialog();
  }

  function resetFilters() {
    setOwnerFilter("all");
    setTypeFilter("all");
  }

  function openEditAccount(account: any) {
    setEditAccount({
      id: account.id,
      name: account.name ?? "",
      type: account.type ?? "bank",
      currency: (account.currency ?? preferredCurrency) as AppCurrency,
      initialBalance: String(account.initial_balance ?? 0),
      ownerProfileId: account.owner_profile_id ?? "",
      categoryId: account.category_id ?? null,
    });
    setMenuAccount(null);
  }

  async function handleSaveAccount() {
    if (!editAccount) return;

    const nextInitialBalance = Number(editAccount.initialBalance);
    if (!editAccount.name.trim()) {
      setFormError(t("accounts.nameRequiredError"));
      return;
    }

    if (!Number.isFinite(nextInitialBalance) || nextInitialBalance < 0) {
      setFormError(t("accounts.invalidBalanceError"));
      return;
    }

    setFormError(null);
    await updateAccount.mutateAsync({
      id: editAccount.id,
      data: {
        name: editAccount.name.trim(),
        type: editAccount.type,
        currency: editAccount.currency,
        initial_balance: nextInitialBalance,
        owner_profile_id: editAccount.ownerProfileId || null,
        category_id: editAccount.categoryId,
      } as any,
    });
    show(t("accounts.updateSuccess"));

    setEditAccount(null);
  }

  const loadMoreAccountTransfers = useCallback(
    (event: any) => {
      if (!accountTransfersQuery.hasNextPage || accountTransfersQuery.isFetchingNextPage) return;

      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const distanceFromBottom = contentSize.height - (layoutMeasurement.height + contentOffset.y);
      const preloadDistance = layoutMeasurement.height * 0.25;

      if (distanceFromBottom <= preloadDistance) {
        void accountTransfersQuery.fetchNextPage();
      }
    },
    [accountTransfersQuery],
  );

  return (
    <Page
      title={t("accounts.title")}
      subtitle={t("accounts.subtitle")}
      actions={<Button label={t("accounts.create")} onPress={openCreateDialog} />}
    >
      <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: responsive.isPhone ? "column" : "row", padding: responsive.isPhone ? spacing(4) : spacing(5) }]}>
        <View style={styles.heroCopy}>
          <Text style={[styles.heroLabel, { color: colors.textSecondary, fontSize: responsive.isPhone ? typography.fontSize[12] : typography.fontSize[13] }]}>
            {t("accounts.currentTitle")}
          </Text>
          <Text
            style={[
              styles.heroValue,
              {
                color: colors.text,
                fontSize: responsive.isPhone ? textStyles.displayCompact.fontSize : textStyles.display.fontSize,
                lineHeight: responsive.isPhone ? textStyles.displayCompact.lineHeight : textStyles.display.lineHeight,
              },
            ]}
          >
            {displayCurrency(formatCurrency(totalBalance), hideValues)}
          </Text>
          <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
            {t("accounts.currentSubtitle", { count: filteredAccounts.length, archived: archivedCount })}
          </Text>
        </View>
      </View>

      {accountBalanceSlices.length ? (
        <Section
          title={t("accounts.balanceChartTitle", { defaultValue: "Account balance overview" })}
          subtitle={t("accounts.balanceChartSubtitle", {
            defaultValue: "Current balances grouped by account type, with each saving pot kept separate.",
          })}
        >
          <View style={styles.balanceChartLayout}>
            <View accessibilityRole="image" accessibilityLabel={t("accounts.balancePieChart", { defaultValue: "Account balance distribution pie chart" })}>
              <Svg width={200} height={200} viewBox="0 0 200 200">
                <Circle cx="100" cy="100" r="70" fill="none" stroke={colors.surfaceMuted} strokeWidth="36" />
                {accountBalanceSlices.map((slice, index) => {
                  const circumference = 2 * Math.PI * 70;
                  const previousValue = accountBalanceSlices.slice(0, index).reduce((sum, item) => sum + item.value, 0);
                  const sliceLength = accountBalanceSliceTotal > 0 ? (slice.value / accountBalanceSliceTotal) * circumference : 0;
                  const offset = accountBalanceSliceTotal > 0 ? (previousValue / accountBalanceSliceTotal) * circumference : 0;
                  const sliceColor = accountChartColors[index % accountChartColors.length];

                  return (
                    <Circle
                      key={slice.key}
                      cx="100"
                      cy="100"
                      r="70"
                      fill="none"
                      stroke={sliceColor}
                      strokeWidth="36"
                      strokeDasharray={`${sliceLength} ${circumference - sliceLength}`}
                      strokeDashoffset={-offset}
                      transform="rotate(-90 100 100)"
                      {...(Platform.OS === "web"
                        ? { onClick: () => setSelectedBalanceSliceKey(slice.key) }
                        : { onPress: () => setSelectedBalanceSliceKey(slice.key) })}
                    />
                  );
                })}
              </Svg>
              <View pointerEvents="none" style={styles.balanceChartCenter}>
                <Text style={styles.balanceChartCenterLabel}>{t("dashboard.total")}</Text>
                <Text style={styles.balanceChartCenterValue}>{displayCurrency(formatCurrency(accountBalanceSliceTotal), hideValues)}</Text>
              </View>
            </View>
            <View style={styles.balanceChartLegend}>
              {accountBalanceSlices.map((slice, index) => {
                const sliceColor = accountChartColors[index % accountChartColors.length];
                const percentage = accountBalanceSliceTotal > 0 ? (slice.value / accountBalanceSliceTotal) * 100 : 0;

                return (
                  <Pressable
                    key={slice.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: selectedBalanceSliceKey === slice.key }}
                    accessibilityLabel={`${slice.label}: ${displayCurrency(formatCurrency(slice.value), hideValues)}`}
                    onPress={() => setSelectedBalanceSliceKey(slice.key)}
                    style={({ pressed }) => [
                      styles.balanceChartLegendRow,
                      selectedBalanceSliceKey === slice.key && { backgroundColor: colors.surfaceSelected },
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={[styles.balanceChartSwatch, { backgroundColor: sliceColor }]} />
                    <View style={styles.balanceChartLegendCopy}>
                      <Text style={styles.balanceChartName} numberOfLines={1}>{slice.label}</Text>
                      <Text style={styles.balanceChartPercentage}>{percentage.toFixed(1)}%</Text>
                    </View>
                    <Text style={[styles.balanceChartValue, { color: sliceColor }]}>{displayCurrency(formatCurrency(slice.value), hideValues)}</Text>
                  </Pressable>
                );
              })}
            </View>
            {selectedBalanceSlice ? (
              <View style={[styles.balanceChartTooltip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={styles.balanceChartTooltipHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.balanceChartTooltipTitle}>{selectedBalanceSlice.label}</Text>
                    <Text style={styles.balanceChartTooltipTotal}>{displayCurrency(formatCurrency(selectedBalanceSlice.value), hideValues)}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("close", { defaultValue: "Close" })}
                    onPress={() => setSelectedBalanceSliceKey(null)}
                    style={({ pressed }) => [styles.balanceChartTooltipClose, pressed && styles.pressed]}
                  >
                    <Ionicons name="close" size={18} color={colors.textSecondary} />
                  </Pressable>
                </View>
                {selectedBalanceSlice.details.map((detail) => (
                  <View key={detail.key} style={styles.balanceChartTooltipRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.balanceChartTooltipAccount} numberOfLines={1}>{detail.name}</Text>
                      <Text style={styles.balanceChartTooltipOwner} numberOfLines={1}>{detail.owner}</Text>
                    </View>
                    <Text style={styles.balanceChartTooltipValue}>{displayCurrency(formatCurrency(detail.value), hideValues)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </Section>
      ) : null}

      <Section
        title={t("accounts.currentTitle")}
        subtitle={t("accounts.currentSubtitle", {
          count: filteredAccounts.length,
          archived: archivedCount,
        })}
      >
        <View style={{ gap: spacing(3), marginBottom: spacing(3) }}>
          <View style={{ gap: spacing(2) }}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="people-outline" size={18} color={colors.textSecondary} />
              <Text style={styles.sectionLabel}>{t("accounts.filtersByUser")}</Text>
            </View>
            <View style={styles.pillWrap}>
              <SegmentedControl
                accessibilityLabel={t("accounts.filtersByUser")}
                value={ownerFilter}
                onChange={setOwnerFilter}
                options={[
                  { value: "all", label: t("accounts.allUsers") },
                  ...members.map((member) => ({ value: member.userId, label: memberLabelMap.get(member.userId) ?? member.userId })),
                  { value: "shared", label: t("dashboard.shared") },
                ]}
              />
            </View>
          </View>

          <View style={{ gap: spacing(2) }}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="funnel-outline" size={18} color={colors.textSecondary} />
              <Text style={styles.sectionLabel}>{t("accounts.filtersByType")}</Text>
            </View>
            <View style={styles.pillWrap}>
              <SegmentedControl
                accessibilityLabel={t("accounts.filtersByType")}
                value={typeFilter}
                onChange={setTypeFilter}
                options={[
                  { value: "all" as const, label: t("accounts.allTypes") },
                  ...accountTypes.map((item) => ({ value: item, label: t(`accounts.types.${item}`) })),
                ]}
              />
            </View>
          </View>

          {activeFilterCount > 0 ? <Button label={t("accounts.clearFilters")} variant="secondary" onPress={resetFilters} /> : null}
        </View>

        {accountGroups.length ? (
          <View style={responsive.isDesktop ? styles.accountGroupsGrid : styles.accountGroups}>
            {accountGroups.map((group, groupIndex) => {
              const tone = accountGroupTones[groupIndex % accountGroupTones.length];
              const rowKey = `row-${Math.floor(groupIndex / groupsPerRow)}`;
              const isCollapsed = !expandedAccountGroupKeys.includes(rowKey);

              return (
                <View key={group.key} style={[styles.accountGroup, responsive.isDesktop && styles.accountGroupWrap, { borderColor: tone.accent, backgroundColor: tone.surface }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: !isCollapsed }}
                    accessibilityLabel={`${group.title}: ${isCollapsed ? t("expand", { defaultValue: "Expand" }) : t("collapse", { defaultValue: "Collapse" })}`}
                    onPress={() => toggleAccountGroup(rowKey)}
                    style={({ pressed }) => [styles.accountGroupHeader, pressed && styles.pressed]}
                  >
                    <View style={[styles.accountGroupMarker, { backgroundColor: tone.accent }]} />
                    <Ionicons name="person-outline" size={18} color={tone.accent} />
                    <Text style={[styles.accountGroupTitle, { color: tone.accent }]}>{group.title}</Text>
                    <Badge label={String(group.accounts.length)} tone="neutral" />
                    <Chevron expanded={!isCollapsed} size={18} color={tone.accent} />
                  </Pressable>
                  <Collapse expanded={!isCollapsed} gap={spacing(2.5)}><Table
                    columns={[
                      { label: t("accounts.name"), flex: 1.6 },
                      { label: t("accounts.typeLabel"), flex: 1 },
                      { label: t("dashboard.total"), align: "right" },
                      { label: "", flex: 0.35, align: "right" },
                    ]}
                  >
                    {group.accounts.map((account: any) => {
                      const balance = account.current_balance ?? account.balance ?? 0;
                      const isArchived = Boolean(account.is_archived);

                      return (
                        <TableRow key={account.id}>
                          <TableCell flex={1.6}>
                            {/* The name opens the history; a pressable row would nest the menu button inside another button. */}
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => {
                                setAccountHistory({
                                  id: account.id,
                                  name: account.name,
                                });
                                setAccountHistoryTab("history");
                              }}
                              style={({ pressed }) => [styles.accountIdentity, pressed && styles.pressed]}
                            >
                              <View
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: spacing(1.5),
                                }}
                              >
                                <Ionicons name={getAccountTypeIcon(account.type)} size={18} color={tone.accent} />
                                <View style={{ flex: 1, gap: spacing(0.5) }}>
                                  <Text style={styles.accountName}>{account.name}</Text>
                                  <Text style={styles.accountMeta}>{account.currency}</Text>
                                </View>
                              </View>
                              {isArchived ? <Badge label={t("accounts.archived")} tone="neutral" /> : null}
                            </Pressable>
                          </TableCell>
                          <TableCell flex={1}>
                            <Badge
                              label={t(`accounts.types.${account.type}`, {
                                defaultValue: account.type,
                              })}
                              tone={getAccountTypeTone(account.type)}
                            />
                          </TableCell>
                          <TableCell align="right">
                            <Amount value={balance} style={styles.accountBalance} />
                          </TableCell>
                          <TableCell flex={0.35} align="right" mobilePinned>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={t("a11y.actionsFor", { name: account.name })}
                              hitSlop={6}
                              onPress={(event: any) => {
                                event.stopPropagation?.();
                                setMenuAccount({
                                  id: account.id,
                                  name: account.name,
                                });
                              }}
                              style={({ pressed }) => [styles.menuButton, pressed && styles.pressed]}
                            >
                              <Ionicons name="ellipsis-vertical" size={18} color={colors.text} />
                            </Pressable>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </Table></Collapse>
                </View>
              );
            })}
          </View>
        ) : (
          <EmptyState
            title={t("accounts.emptyTitle", {
              defaultValue: t("accounts.currentTitle"),
            })}
            description={t("accounts.emptySubtitle", {
              defaultValue: t("accounts.subtitle"),
            })}
            icon="wallet-outline"
            actionLabel={t("accounts.create")}
            onAction={openCreateDialog}
          />
        )}
      </Section>

      <Section title={t("forecast.combinedTitle")} subtitle={t("forecast.combinedSubtitle")}>
        <CombinedForecastPanel
          entities={combinedForecastEntities}
          members={combinedForecastMembers}
          getAccountTypeLabel={(type) => t(`accounts.types.${type}`)}
          sharedLabel={t("dashboard.shared")}
        />
      </Section>

      <InvestmentsCard accounts={accounts} />

      <DashboardNetworkCard />

      <WageFlowCard />

      <DialogBackdrop visible={createDialogOpen} onClose={() => setCreateDialogOpen(false)}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("accounts.createTitle")}</Text>
            <View style={styles.modalTitleRow}>
              <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
              <Text style={styles.modalSubtitle}>{t("accounts.createSubtitle")}</Text>
            </View>
            {formError ? (
              <Text
                style={
                  {
                    color: colors.destructive,
                    fontWeight: String(typography.fontWeight.semibold),
                  } as any
                }
              >
                {formError}
              </Text>
            ) : null}
            <Field label={t("accounts.name")} value={name} onChangeText={setName} placeholder={t("accounts.namePlaceholder")} />
            <Text style={styles.sectionLabel}>{t("accounts.typeLabel")}</Text>
            <SegmentedControl
              accessibilityLabel={t("accounts.typeLabel")}
              value={type}
              onChange={setType}
              options={accountTypes.map((item) => ({ value: item, label: t(`accounts.types.${item}`) }))}
            />
            <Text style={styles.sectionLabel}>{t("accounts.currency")}</Text>
            <SegmentedControl
              accessibilityLabel={t("accounts.currency")}
              value={currency}
              onChange={setCurrency}
              options={currencyOptions.map((item) => ({ value: item, label: item }))}
            />
            <HouseholdMemberSelect
              label={t("accounts.owner")}
              members={members}
              value={ownerProfileId}
              placeholder={t("accounts.ownerPlaceholder")}
              hint={t("accounts.ownerPlaceholder")}
              onChange={setOwnerProfileId}
              showSharedOption
              sharedLabel={t("dashboard.shared")}
              sharedDescription={t("accounts.sharedOwnerDescription", {
                defaultValue: t("dashboard.shared"),
              })}
            />
            <Field label={t("accounts.initialBalance")} value={initialBalance} onChangeText={setInitialBalance} placeholder="0" keyboardType="numeric" />
            <View style={styles.modalActions}>
              <Button label={t("cancel")} variant="secondary" onPress={() => setCreateDialogOpen(false)} />
              <Button label={createAccount.isPending ? t("creating") : t("accounts.create")} onPress={() => void handleCreate()} disabled={!canCreateAccount} />
            </View>
          </View>
      </DialogBackdrop>

      <DialogBackdrop visible={menuAccount !== null} onClose={() => setMenuAccount(null)}>
          <View style={styles.menuCard}>
            <View style={styles.modalTitleRow}>
              <Ionicons name="settings-outline" size={18} color={colors.primary} />
              <Text style={styles.modalTitle}>{menuAccount?.name ?? t("accounts.title")}</Text>
            </View>
            <Pressable
              onPress={() => {
                if (!menuAccount) return;
                const account = accounts.find((item: any) => item.id === menuAccount.id);
                if (account) openEditAccount(account);
              }}
              style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
            >
              <Ionicons name="create-outline" size={16} color={colors.text} />
              <Text style={styles.menuItemText}>{t("settings.editDetails")}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!menuAccount) return;
                const account = accounts.find((item: any) => item.id === menuAccount.id);
                if (!account) return;
                // Archive and unarchive are two distinct mutations server-side
                // -- this toggles between them based on the account's current
                // state instead of always archiving (which used to make the
                // "Unarchive" menu item silently re-archive the account).
                const mutation = account.is_archived ? unarchiveAccount : archiveAccount;
                void mutation.mutateAsync({ id: account.id }).then(
                  () => show(account.is_archived ? t("accounts.unarchiveSuccess") : t("accounts.archiveSuccess")),
                  (error) => show(error instanceof Error ? error.message : t("unknownError")),
                );
                setMenuAccount(null);
              }}
              style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
            >
              <Ionicons name={accounts.find((item: any) => item.id === menuAccount?.id)?.is_archived ? "refresh-outline" : "archive-outline"} size={16} color={colors.text} />
              <Text style={styles.menuItemText}>{accounts.find((item: any) => item.id === menuAccount?.id)?.is_archived ? t("accounts.unarchive") : t("accounts.archive")}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!menuAccount) return;
                void deleteAccount.mutateAsync(menuAccount.id).then(
                  () => show(t("accounts.deleteSuccess")),
                  (error) => show(error instanceof Error ? error.message : t("unknownError")),
                );
                setMenuAccount(null);
              }}
              style={({ pressed }) => [styles.menuItemDanger, pressed && styles.pressed]}
            >
              <Ionicons name="trash-outline" size={16} color={colors.destructive} />
              <Text style={styles.menuItemTextDanger}>{t("delete")}</Text>
            </Pressable>
            <Button label={t("cancel")} variant="secondary" onPress={() => setMenuAccount(null)} />
          </View>
      </DialogBackdrop>

      <DialogBackdrop visible={editAccount !== null} onClose={() => setEditAccount(null)}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("settings.editDetails")}</Text>
            <View style={styles.modalTitleRow}>
              <Ionicons name="pencil-outline" size={18} color={colors.primary} />
              <Text style={styles.modalSubtitle}>
                {t("settings.selectedAccountsHint", {
                  defaultValue: t("accounts.subtitle"),
                })}
              </Text>
            </View>
            {formError ? (
              <Text
                style={
                  {
                    color: colors.destructive,
                    fontWeight: String(typography.fontWeight.semibold),
                  } as any
                }
              >
                {formError}
              </Text>
            ) : null}
            {editAccount ? (
              <>
                <Field label={t("accounts.name")} value={editAccount.name} onChangeText={(value) => setEditAccount((current) => (current ? { ...current, name: value } : current))} />
                <Text style={styles.sectionLabel}>{t("accounts.typeLabel")}</Text>
                <SegmentedControl
                  accessibilityLabel={t("accounts.typeLabel")}
                  value={editAccount.type}
                  onChange={(item) => setEditAccount((current) => (current ? { ...current, type: item } : current))}
                  options={accountTypes.map((item) => ({ value: item, label: t(`accounts.types.${item}`) }))}
                />
                <Text style={styles.sectionLabel}>{t("accounts.currency")}</Text>
                <SegmentedControl
                  accessibilityLabel={t("accounts.currency")}
                  value={editAccount.currency}
                  onChange={(item) => setEditAccount((current) => (current ? { ...current, currency: item } : current))}
                  options={currencyOptions.map((item) => ({ value: item, label: item }))}
                />
                <HouseholdMemberSelect
                  label={t("accounts.owner")}
                  members={members}
                  value={editAccount.ownerProfileId}
                  placeholder={t("accounts.ownerPlaceholder")}
                  hint={t("accounts.ownerPlaceholder")}
                  onChange={(value) => setEditAccount((current) => (current ? { ...current, ownerProfileId: value } : current))}
                  showSharedOption
                  sharedLabel={t("dashboard.shared")}
                  sharedDescription={t("accounts.sharedOwnerDescription", {
                    defaultValue: t("dashboard.shared"),
                  })}
                />
                <Field label={t("accounts.initialBalance")} value={editAccount.initialBalance} onChangeText={(value) => setEditAccount((current) => (current ? { ...current, initialBalance: value } : current))} keyboardType="numeric" />
                <CategoryPicker
                  label={t("accounts.destinationCategory")}
                  placeholder={t("accounts.destinationCategoryPlaceholder")}
                  hint={t("accounts.destinationCategoryHint")}
                  categories={expenseCategories as any}
                  selectedId={editAccount.categoryId}
                  clearLabel={t("none")}
                  onChange={(value) => setEditAccount((current) => (current ? { ...current, categoryId: value ?? null } : current))}
                />
                <View style={styles.modalActions}>
                  <Button label={t("cancel")} variant="secondary" onPress={() => setEditAccount(null)} />
                  <Button
                    label={
                      updateAccount.isPending
                        ? t("saving")
                        : t("accounts.saveChanges", {
                            defaultValue: t("settings.saveChanges"),
                          })
                    }
                    onPress={() => void handleSaveAccount()}
                    disabled={updateAccount.isPending}
                  />
                </View>
              </>
            ) : null}
          </View>
      </DialogBackdrop>

      <DialogBackdrop visible={accountHistory !== null} onClose={() => setAccountHistory(null)}>
          <View style={styles.historyModalCard}>
            <Text style={styles.modalTitle}>{accountHistory?.name ?? t("accounts.title")}</Text>
            <View style={styles.modalTitleRow}>
              <Ionicons name="swap-horizontal-outline" size={18} color={colors.primary} />
              <Text style={styles.modalSubtitle}>
                {accountHistoryTab === "history"
                  ? t("accounts.accountTransfersSubtitle", {
                      defaultValue: "Transfers for this account, newest first.",
                    })
                  : t("forecast.subtitle")}
              </Text>
            </View>
            <View style={styles.viewToggle}>
              {(["history", "forecast"] as const).map((tab) => (
                <Pressable
                  key={tab}
                  onPress={() => setAccountHistoryTab(tab)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: accountHistoryTab === tab }}
                  style={({ pressed }) => [
                    styles.viewToggleButton,
                    accountHistoryTab === tab && styles.viewToggleButtonActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={accountHistoryTab === tab ? styles.viewToggleTextActive : styles.viewToggleText}>
                    {tab === "history" ? t("forecast.tabHistory") : t("forecast.tabForecast")}
                  </Text>
                </Pressable>
              ))}
            </View>
            {accountHistoryTab === "forecast" ? (
              <ScrollView style={styles.historyScroll} contentContainerStyle={{ gap: spacing(3) }}>
                <BalanceForecastPanel
                  forecast={accountHistory ? accountForecasts.get(accountHistory.id) ?? null : null}
                  periodMonths={accountForecastPeriod}
                  onChangePeriod={setAccountForecastPeriod}
                  viewMode={accountForecastViewMode}
                  onChangeViewMode={setAccountForecastViewMode}
                />
              </ScrollView>
            ) : (
              <>
            <View style={[styles.historyBalanceRow, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
              <Text style={styles.historyBalanceLabel}>
                {t("accounts.currentBalanceLabel", { defaultValue: "Current balance" })}
              </Text>
              <Text style={[styles.historyBalanceValue, { color: colors.primary }]}>
                {displayCurrency(
                  formatCurrency(
                    accounts.find((item: any) => item.id === accountHistory?.id)?.current_balance ??
                      accounts.find((item: any) => item.id === accountHistory?.id)?.balance ??
                      0,
                  ),
                  hideValues,
                )}
              </Text>
            </View>
            <ScrollView
              style={styles.historyScroll}
              contentContainerStyle={{ gap: spacing(3) }}
              onScroll={loadMoreAccountTransfers}
              scrollEventThrottle={16}
            >
              {accountTransfersQuery.isPending ? (
                <Text style={styles.accountMeta}>
                  {t("accounts.accountTransfersLoading", { defaultValue: "Loading transfers..." })}
                </Text>
              ) : accountTransfersQuery.error ? (
                <View style={{ gap: spacing(2) }}>
                  <Text style={styles.transferAmountExpense}>
                    {t("accounts.accountTransfersError", { defaultValue: "Could not load transfers for this account." })}
                  </Text>
                  <Button label={t("retry", { defaultValue: "Retry" })} variant="secondary" onPress={() => void accountTransfersQuery.refetch()} />
                </View>
              ) : accountTransfers.length ? (
                <Table
                  columns={[
                    { label: t("transactions.dateLabel"), flex: 1 },
                    { label: t("transactions.titleLabel"), flex: 2 },
                    {
                      label: t("transactions.typeLabel", {
                        defaultValue: "Type",
                      }),
                      flex: 1,
                    },
                    { label: t("transactions.amountLabel"), align: "right" },
                    {
                      label: t("accounts.balanceAfterLabel", {
                        defaultValue: "Balance after",
                      }),
                      align: "right",
                    },
                  ]}
                >
                  {accountTransfers.map((item: any) => (
                    <TableRow key={item.movement_id}>
                      <TableCell flex={1}><Text style={styles.accountMeta}>{new Date(item.transaction_date).toLocaleDateString()}</Text></TableCell>
                      <TableCell flex={2}>
                        <Text style={styles.accountName}>{item.title}</Text>
                        {item.is_split ? (
                          <Text style={styles.accountMeta}>
                            {t("accounts.accountTransfersSplitLabel", {
                              defaultValue: "Split · this account's share",
                            })}
                          </Text>
                        ) : item.is_transfer ? (
                          <Text style={styles.accountMeta}>
                            {t("accounts.accountTransfersTransferLabel", {
                              defaultValue: "Transfer",
                            })}
                          </Text>
                        ) : null}
                        {!item.is_transfer && getLedgerOriginalSourceLabel(item) ? (
                          <Text style={styles.accountMeta}>
                            {t("transactions.originallyFrom", { source: getLedgerOriginalSourceLabel(item) })}
                          </Text>
                        ) : null}
                        {getLedgerTagNames(item).length > 0 ? (
                          <View style={styles.ledgerTagRow}>
                            <Ionicons name="pricetags-outline" size={12} color={colors.textSecondary} />
                            {getLedgerTagNames(item).map((tagName) => (
                              <Badge key={tagName} label={tagName} tone="primary" />
                            ))}
                          </View>
                        ) : null}
                      </TableCell>
                      <TableCell flex={1}><Badge label={t(`transactions.types.${item.movement_kind}`, { defaultValue: item.movement_kind })} tone={item.movement_kind === "expense" ? "destructive" : "success"} /></TableCell>
                      <TableCell align="right">
                        <Text style={item.movement_kind === "expense" ? styles.transferAmountExpense : styles.transferAmountIncome}>
                          {item.movement_kind === "expense" ? "-" : "+"}{displayCurrency(formatCurrency(item.amount), hideValues)}
                        </Text>
                      </TableCell>
                      <TableCell align="right">
                        {item.running_balance == null ? (
                          <Text style={[styles.accountBalance, { color: colors.text }]}>—</Text>
                        ) : (
                          <Amount value={item.running_balance} style={styles.accountBalance} />
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
              ) : (
                <EmptyState
                  title={t("accounts.accountTransfersEmptyTitle", {
                    defaultValue: "No transfers yet",
                  })}
                  description={t("accounts.accountTransfersEmptySubtitle", {
                    defaultValue: "This account does not have any transfer records yet.",
                  })}
                  icon="swap-horizontal-outline"
                />
              )}
              {accountTransfersQuery.isFetchingNextPage ? (
                <Text style={styles.accountMeta}>{t("accounts.accountTransfersLoadingMore")}</Text>
              ) : accountTransfersQuery.hasNextPage ? (
                <Button
                  label={t("transactions.loadMore", { defaultValue: "Load more" })}
                  variant="secondary"
                  onPress={() => void accountTransfersQuery.fetchNextPage()}
                />
              ) : null}
            </ScrollView>
              </>
            )}
            <Button label={t("close", { defaultValue: "Close" })} variant="secondary" onPress={() => setAccountHistory(null)} />
          </View>
      </DialogBackdrop>
    </Page>
  );
}

function createStyles(colors: any) {
  return StyleSheet.create({
    heroCard: {
      width: "100%",
      alignSelf: "stretch" as const,
      borderWidth: 1,
      borderRadius: radius.xl,
      gap: spacing(3),
      alignItems: "flex-start" as const,
      justifyContent: "space-between" as const,
      marginBottom: spacing(3),
    },
    heroCopy: {
      flex: 1,
      minWidth: 0,
      gap: spacing(2),
      alignItems: "flex-start" as const,
    },
    heroLabel: {
      fontWeight: String(typography.fontWeight.medium),
    },
    heroValue: {
      fontWeight: String(typography.fontWeight.bold),
      ...textStyles.tabular,
    },
    heroSubtitle: {
      fontSize: typography.fontSize[14],
      lineHeight: typography.lineHeight[20],
    },
    accountHeader: {
      flexDirection: "row" as const,
      alignItems: "flex-start" as const,
      justifyContent: "space-between" as const,
      gap: spacing(3),
    },
    accountName: {
      color: colors.text,
      fontWeight: String(typography.fontWeight.bold),
      fontSize: typography.fontSize[16],
    },
    accountMeta: {
      color: colors.textSecondary,
      fontSize: typography.fontSize[12],
    },
    ledgerTagRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: spacing(1),
      marginTop: spacing(1),
    },
    accountBalance: {
      fontSize: typography.fontSize[18],
    },
    accountIdentity: {
      gap: spacing(1),
    },
    accountGroups: {
      gap: spacing(4),
    },
    accountGroupsGrid: {
      flexDirection: "row" as const,
      flexWrap: "wrap" as const,
      alignItems: "flex-start" as const,
      gap: spacing(3),
    },
    accountGroupWrap: {
      flexBasis: "31%",
      flexGrow: 1,
      minWidth: spacing(80),
    },
    balanceChartLayout: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      flexWrap: "wrap" as const,
      gap: spacing(6),
    },
    balanceChartCenter: {
      ...StyleSheet.absoluteFill,
      alignItems: "center" as const,
      justifyContent: "center" as const,
      padding: spacing(8),
    },
    balanceChartCenterLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: String(typography.fontWeight.semibold),
    },
    balanceChartCenterValue: {
      color: colors.text,
      fontSize: typography.fontSize[14],
      fontWeight: String(typography.fontWeight.bold),
      textAlign: "center" as const,
    },
    balanceChartLegend: {
      flex: 1,
      minWidth: spacing(55),
      maxWidth: 420,
      gap: spacing(2.5),
    },
    balanceChartLegendRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: spacing(2),
      padding: spacing(2),
      borderRadius: radius.md,
    },
    balanceChartSwatch: {
      width: spacing(3),
      height: spacing(3),
      borderRadius: radius.full,
    },
    balanceChartLegendCopy: {
      flex: 1,
      minWidth: 0,
    },
    balanceChartName: {
      color: colors.text,
      fontSize: typography.fontSize[13],
      fontWeight: String(typography.fontWeight.semibold),
    },
    balanceChartPercentage: {
      color: colors.textSecondary,
      fontSize: 12,
    },
    balanceChartValue: {
      fontSize: typography.fontSize[13],
      fontWeight: String(typography.fontWeight.bold),
      fontVariant: ["tabular-nums"],
    },
    balanceChartTooltip: {
      flex: 1,
      minWidth: spacing(70),
      maxWidth: 420,
      padding: spacing(3),
      gap: spacing(2),
      borderWidth: 1,
      borderRadius: radius.lg,
    },
    balanceChartTooltipHeader: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: spacing(3),
    },
    balanceChartTooltipTitle: {
      color: colors.text,
      fontSize: typography.fontSize[15],
      fontWeight: String(typography.fontWeight.bold),
    },
    balanceChartTooltipTotal: {
      color: colors.textSecondary,
      fontSize: typography.fontSize[12],
    },
    balanceChartTooltipClose: {
      width: spacing(8),
      height: spacing(8),
      alignItems: "center" as const,
      justifyContent: "center" as const,
      borderRadius: radius.full,
    },
    balanceChartTooltipRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: spacing(3),
      paddingTop: spacing(2),
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    balanceChartTooltipAccount: {
      color: colors.text,
      fontSize: typography.fontSize[13],
      fontWeight: String(typography.fontWeight.bold),
    },
    balanceChartTooltipOwner: {
      color: colors.textSecondary,
      fontSize: 12,
    },
    balanceChartTooltipValue: {
      color: colors.text,
      fontSize: typography.fontSize[13],
      fontWeight: String(typography.fontWeight.bold),
      fontVariant: ["tabular-nums"],
    },
    accountGroup: {
      gap: spacing(2.5),
      padding: spacing(3),
      borderWidth: 1,
      borderLeftWidth: spacing(1),
      borderRadius: radius.lg,
    },
    accountGroupHeader: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: spacing(2),
      paddingHorizontal: spacing(1),
    },
    accountGroupMarker: {
      width: spacing(1.5),
      height: spacing(6),
      borderRadius: radius.full,
    },
    accountGroupTitle: {
      flex: 1,
      fontSize: typography.fontSize[15],
      fontWeight: String(typography.fontWeight.bold),
    },
    transferAmountIncome: {
      color: colors.success,
      fontWeight: String(typography.fontWeight.bold),
    },
    transferAmountExpense: {
      color: colors.destructive,
      fontWeight: String(typography.fontWeight.bold),
    },
    viewToggle: {
      flexDirection: "row" as const,
      alignSelf: "flex-start" as const,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden" as const,
    },
    viewToggleButton: {
      paddingHorizontal: spacing(3),
      paddingVertical: spacing(1.5),
    },
    viewToggleButtonActive: {
      backgroundColor: colors.primary,
    },
    viewToggleText: {
      color: colors.textSecondary,
      fontSize: typography.fontSize[13],
      fontWeight: String(typography.fontWeight.bold),
    },
    viewToggleTextActive: {
      color: colors.primaryForeground,
      fontSize: typography.fontSize[13],
      fontWeight: String(typography.fontWeight.bold),
    },
    menuButton: {
      width: spacing(10.5),
      height: spacing(10.5),
      borderRadius: radius.mdPlus,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      alignItems: "center" as const,
      justifyContent: "center" as const,
    },
    menuButtonText: {
      color: colors.text,
      fontSize: typography.fontSize[22],
      fontWeight: String(typography.fontWeight.bold),
      lineHeight: typography.lineHeight[22],
    },
    modalCard: {
      width: "100%",
      maxWidth: spacing(160),
      alignSelf: "center" as const,
      gap: spacing(3.5),
      padding: spacing(4.5),
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
    },
    historyModalCard: {
      width: "100%",
      maxWidth: spacing(180),
      height: "82%",
      alignSelf: "center" as const,
      gap: spacing(3.5),
      padding: spacing(4.5),
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
    },
    historyScroll: {
      flex: 1,
      minHeight: 0,
    },
    historyBalanceRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      justifyContent: "space-between" as const,
      borderWidth: 1,
      borderRadius: radius.lg,
      paddingVertical: spacing(2.5),
      paddingHorizontal: spacing(3.5),
    },
    historyBalanceLabel: {
      color: colors.text,
      fontSize: typography.fontSize[13],
      fontWeight: String(typography.fontWeight.semibold),
    },
    historyBalanceValue: {
      fontSize: typography.fontSize[18],
      fontWeight: String(typography.fontWeight.bold),
    },
    menuCard: {
      width: "100%",
      maxWidth: spacing(96),
      alignSelf: "center" as const,
      gap: spacing(3),
      padding: spacing(4.5),
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
    },
    modalTitle: {
      color: colors.text,
      fontSize: typography.fontSize[20],
      fontWeight: String(typography.fontWeight.bold),
    },
    modalTitleRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: spacing(2),
    },
    modalSubtitle: {
      color: colors.textSecondary,
      fontSize: typography.fontSize[13],
      lineHeight: typography.lineHeight[18],
    },
    sectionHeaderRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: spacing(1.5),
    },
    accountLeading: {
      flexDirection: "row" as const,
      alignItems: "flex-start" as const,
      gap: spacing(3),
      flex: 1,
    },
    accountIconBadge: {
      width: spacing(10.5),
      height: spacing(10.5),
      borderRadius: radius.lg,
      alignItems: "center" as const,
      justifyContent: "center" as const,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.border,
    },
    metaRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: spacing(1.25),
    },
    sectionLabel: {
      color: colors.textSecondary,
      fontWeight: String(typography.fontWeight.semibold),
    },
    pillWrap: {
      flexDirection: "row" as const,
      flexWrap: "wrap" as const,
      gap: spacing(2),
    },
    modalActions: {
      flexDirection: "row" as const,
      flexWrap: "wrap" as const,
      gap: spacing(2.5),
      justifyContent: "flex-end" as const,
    },
    menuItem: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: spacing(2),
      paddingVertical: spacing(3.5),
      paddingHorizontal: spacing(3.5),
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
    },
    menuItemDanger: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: spacing(2),
      paddingVertical: spacing(3.5),
      paddingHorizontal: spacing(3.5),
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.destructiveBorder,
      backgroundColor: colors.destructiveSoft,
    },
    menuItemText: {
      color: colors.text,
      fontSize: typography.fontSize[14],
      fontWeight: String(typography.fontWeight.bold),
    },
    menuItemTextDanger: {
      color: colors.destructive,
      fontSize: typography.fontSize[14],
      fontWeight: String(typography.fontWeight.bold),
    },
    pressed: {
      opacity: 0.85,
    },
  } as any);
}
