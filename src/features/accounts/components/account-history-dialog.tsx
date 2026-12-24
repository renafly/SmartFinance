import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import { Amount } from "@/components/amount";
import { Badge, EmptyState, Table, TableCell, TableRow } from "@/components/data-surface";
import { DialogBackdrop } from "@/components/dialog-backdrop";
import { Button, formatDate } from "@/components/migrated-page";
import { BalanceForecastPanel, type ForecastViewMode } from "@/features/forecast/components";
import type { BalanceForecast } from "@/features/forecast/services/balance-forecast.service";
import { DEFAULT_FORECAST_PERIOD_MONTHS, type ForecastPeriodMonths } from "@/features/forecast/ui-utils";
import { useTags, useTransactionTagMap } from "@/features/tags/hooks/useTags";
import { useAccountLedgerInfinite } from "@/features/transactions/hooks/useTransactions";
import type { ThemeColors } from "@/theme/colors";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { typography } from "@/theme/typography";

import type { AccountWithBalance } from "../types";
import { createDialogStyles } from "./account-dialog-styles";

export const LEDGER_PAGE_SIZE = 20;

type AccountHistoryDialogProps = {
  account: AccountWithBalance | null;
  forecast: BalanceForecast | null;
  onClose: () => void;
};

/** One account's transactions with their running balance, and its forecast. */
export function AccountHistoryDialog({ account, forecast, onClose }: AccountHistoryDialogProps) {
  // Kept here, not in the content below, so the choice carries over to the next account.
  const [periodMonths, setPeriodMonths] = useState<ForecastPeriodMonths>(DEFAULT_FORECAST_PERIOD_MONTHS);
  const [viewMode, setViewMode] = useState<ForecastViewMode>("monthly");

  return (
    <DialogBackdrop visible={account !== null} onClose={onClose}>
      {account ? (
        <AccountHistory key={account.id} account={account} onClose={onClose}>
          <BalanceForecastPanel
            forecast={forecast}
            periodMonths={periodMonths}
            onChangePeriod={setPeriodMonths}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
          />
        </AccountHistory>
      ) : null}
    </DialogBackdrop>
  );
}

type AccountHistoryProps = {
  account: AccountWithBalance;
  onClose: () => void;
  /** The forecast tab. */
  children: ReactNode;
};

/** Mounted per account, so one account never shows another's transactions while its own load. */
function AccountHistory({ account, onClose, children }: AccountHistoryProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const dialogStyles = useMemo(() => createDialogStyles(colors), [colors]);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [tab, setTab] = useState<"history" | "forecast">("history");

  // Rows arrive newest first, each with a running balance computed by the database.
  const ledgerQuery = useAccountLedgerInfinite(account.id, LEDGER_PAGE_SIZE);
  const rows = useMemo(() => ledgerQuery.data?.pages.flat() ?? [], [ledgerQuery.data]);
  const transactionIds = useMemo(() => rows.map((row) => row.transaction_id).filter(Boolean), [rows]);
  const tagIdsByTransaction = useTransactionTagMap(transactionIds).data;
  const { data: tags } = useTags();
  const tagNameById = useMemo(() => new Map((tags ?? []).map((tag) => [tag.id, tag.name])), [tags]);
  const tagNames = (transactionId: string) =>
    (tagIdsByTransaction?.[transactionId] ?? [])
      .flatMap((id) => tagNameById.get(id) ?? [])
      .sort((a, b) => a.localeCompare(b));

  function loadMoreNearEnd({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!ledgerQuery.hasNextPage || ledgerQuery.isFetchingNextPage) return;
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    const distanceFromBottom = contentSize.height - (layoutMeasurement.height + contentOffset.y);
    if (distanceFromBottom <= layoutMeasurement.height * 0.25) void ledgerQuery.fetchNextPage();
  }

  return (
    <View style={[dialogStyles.card, styles.card]} accessibilityViewIsModal>
      <Text style={dialogStyles.title}>{account.name}</Text>
      <View style={dialogStyles.titleRow}>
        <Ionicons name="swap-horizontal-outline" size={18} color={colors.primary} />
        <Text style={dialogStyles.subtitle}>
          {tab === "history" ? t("accounts.accountTransfersSubtitle") : t("forecast.subtitle")}
        </Text>
      </View>
      <View style={styles.tabs}>
        {(["history", "forecast"] as const).map((item) => (
          <Pressable
            key={item}
            onPress={() => setTab(item)}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === item }}
            style={({ pressed }) => [
              styles.tab,
              tab === item && { backgroundColor: colors.primary },
              pressed && dialogStyles.pressed,
            ]}
          >
            <Text style={[styles.tabText, tab === item && { color: colors.primaryForeground }]}>
              {item === "history" ? t("forecast.tabHistory") : t("forecast.tabForecast")}
            </Text>
          </Pressable>
        ))}
      </View>
      {tab === "forecast" ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {children}
        </ScrollView>
      ) : (
        <>
          <View style={styles.balanceRow}>
            <Text style={styles.balanceLabel}>{t("accounts.currentBalanceLabel")}</Text>
            <Amount value={account.current_balance} style={styles.balanceValue} />
          </View>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            onScroll={loadMoreNearEnd}
            scrollEventThrottle={16}
          >
            {ledgerQuery.isPending ? (
              <Text style={styles.meta}>{t("accounts.accountTransfersLoading")}</Text>
            ) : ledgerQuery.isLoadingError ? (
              <EmptyState
                icon="alert-circle-outline"
                title={t("accounts.accountTransfersError")}
                actionLabel={t("accounts.retry")}
                onAction={() => void ledgerQuery.refetch()}
              />
            ) : rows.length ? (
              <Table
                columns={[
                  { label: t("transactions.dateLabel"), flex: 0.9 },
                  { label: t("transactions.titleLabel"), flex: 1.8 },
                  { label: t("transactions.typeLabel"), flex: 0.9 },
                  { label: t("transactions.amountLabel"), flex: 1.4, align: "right" },
                  { label: t("accounts.balanceAfterLabel"), flex: 1.4, align: "right" },
                ]}
              >
                {rows.map((row) => {
                  const isExpense = row.movement_kind === "expense";
                  // Set only when a replenishment moved this row to another account or pot.
                  const originalSource = row.original_source_type === "pot" ? row.original_pot_name : row.original_account_name;
                  const names = tagNames(row.transaction_id);
                  return (
                    <TableRow key={row.movement_id}>
                      <TableCell flex={0.9}>
                        <Text style={styles.meta}>{formatDate(row.transaction_date)}</Text>
                      </TableCell>
                      <TableCell flex={1.8}>
                        <Text style={styles.rowTitle}>{row.title}</Text>
                        {row.is_split || row.is_transfer ? (
                          <Text style={styles.meta}>
                            {row.is_split ? t("accounts.accountTransfersSplitLabel") : t("accounts.accountTransfersTransferLabel")}
                          </Text>
                        ) : null}
                        {!row.is_transfer && row.original_source_type && originalSource ? (
                          <Text style={styles.meta}>{t("transactions.originallyFrom", { source: originalSource })}</Text>
                        ) : null}
                        {names.length > 0 ? (
                          <View style={styles.tagRow}>
                            <Ionicons name="pricetags-outline" size={12} color={colors.textSecondary} />
                            {names.map((name) => (
                              <Badge key={name} label={name} tone="primary" />
                            ))}
                          </View>
                        ) : null}
                      </TableCell>
                      <TableCell flex={0.9}>
                        <Badge
                          label={t(`transactions.types.${row.movement_kind}`, { defaultValue: row.movement_kind })}
                          tone={isExpense ? "destructive" : "success"}
                        />
                      </TableCell>
                      <TableCell flex={1.4} align="right">
                        <Amount value={row.amount} tone={isExpense ? "expense" : "income"} style={styles.amount} />
                      </TableCell>
                      <TableCell flex={1.4} align="right">
                        {row.running_balance == null ? (
                          <Text style={{ color: colors.text }}>—</Text>
                        ) : (
                          <Amount value={row.running_balance} style={styles.amount} />
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </Table>
            ) : (
              <EmptyState
                icon="swap-horizontal-outline"
                title={t("accounts.accountTransfersEmptyTitle")}
                description={t("accounts.accountTransfersEmptySubtitle")}
              />
            )}
            {ledgerQuery.isFetchingNextPage ? (
              <Text style={styles.meta}>{t("accounts.accountTransfersLoadingMore")}</Text>
            ) : ledgerQuery.hasNextPage ? (
              <Button label={t("transactions.loadMore")} variant="secondary" onPress={() => void ledgerQuery.fetchNextPage()} />
            ) : null}
          </ScrollView>
        </>
      )}
      <Button label={t("close")} variant="secondary" onPress={onClose} />
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { maxWidth: spacing(180), height: "82%" },
    scroll: { flex: 1, minHeight: 0 },
    scrollContent: { gap: spacing(3) },
    tabs: {
      flexDirection: "row",
      alignSelf: "flex-start",
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
    },
    tab: { paddingHorizontal: spacing(3), paddingVertical: spacing(1.5) },
    tabText: { color: colors.textSecondary, fontSize: typography.fontSize[13], fontWeight: typography.fontWeight.bold },
    balanceRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing(1),
      borderWidth: 1,
      borderRadius: radius.lg,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      paddingVertical: spacing(2.5),
      paddingHorizontal: spacing(3.5),
    },
    balanceLabel: { color: colors.text, fontSize: typography.fontSize[13], fontWeight: typography.fontWeight.semibold },
    balanceValue: { color: colors.primary, fontSize: typography.fontSize[18] },
    meta: { color: colors.textSecondary, fontSize: typography.fontSize[12] },
    rowTitle: { color: colors.text, fontWeight: typography.fontWeight.bold, fontSize: typography.fontSize[16] },
    // Without a limit a right-aligned amount grows over the column before it.
    amount: { maxWidth: "100%" },
    tagRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing(1), marginTop: spacing(1) },
  });
