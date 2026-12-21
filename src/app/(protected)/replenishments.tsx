import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";

import { EmptyState } from "@/components/data-surface";
import { Button, Card, Page, formatCurrency, formatDate } from "@/components/migrated-page";
import { SkeletonRows } from "@/components/skeleton";
import { useAccounts } from "@/features/accounts/hooks/useAccounts";
import { RoutingSuggestionCard } from "@/features/replenishments/components/RoutingSuggestionCard";
import { SuggestionCard } from "@/features/replenishments/components/SuggestionCard";
import { useHouseholdLinks } from "@/features/replenishments/hooks/useReplenishmentLinks";
import { useHouseholdSuggestions, useRoutingSuggestions } from "@/features/replenishments/hooks/useReplenishmentSuggestions";
import { summarizeLeg } from "@/features/replenishments/links";
import { useTransactions } from "@/features/transactions/hooks/useTransactions";
import { useAuth } from "@/providers/AuthProvider";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { useTheme } from "@/theme/ThemeProvider";
import { spacing } from "@/theme/spacing";

/**
 * Replenishments: every incoming transfer that repays expenses or passes money on,
 * with what is left of it. Links are made from a transfer's or an expense's edit dialog.
 */
export default function ReplenishmentsScreen() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { householdId } = useAuth();
  const hideValues = usePrivacyStore((s) => s.hideValues);
  const money = (value: number) => displayCurrency(formatCurrency(value), hideValues);
  const query = useHouseholdLinks(householdId);
  const suggestionsQuery = useHouseholdSuggestions(householdId);
  const suggestions = suggestionsQuery.data ?? [];
  const routingSuggestionsQuery = useRoutingSuggestions(householdId);
  const routingSuggestions = routingSuggestionsQuery.data ?? [];
  const incomeQuery = useTransactions({ type: "income", limit: 100, sortBy: "newest" });
  const [selectedIncomeId, setSelectedIncomeId] = useState<string | null>(null);
  const accountsQuery = useAccounts();
  const accountName = useMemo(
    () => new Map(((accountsQuery.data as any[]) ?? []).map((a) => [a.id as string, a.name as string])),
    [accountsQuery.data],
  );
  const recentIncomes = useMemo(
    () => (incomeQuery.data ?? [])
      .filter((transaction) => !transaction.transfer_group_id && !transaction.reimbursement_id)
      .slice(0, 10),
    [incomeQuery.data],
  );
  const defaultIncome = useMemo(
    () => recentIncomes.find((transaction) => /salary|sal[aá]rio|payroll|vencimento|ordenado/i.test(transaction.title))
      ?? recentIncomes[0]
      ?? null,
    [recentIncomes],
  );
  const selectedIncome = recentIncomes.find((transaction) => transaction.id === selectedIncomeId) ?? defaultIncome;

  const groups = useMemo(() => {
    const data = query.data;
    if (!data) return [];
    const legIds = [...new Set([...data.links.allocations.map((a) => a.inboundLegId), ...data.links.routings.map((r) => r.inboundLegId)])];
    return legIds
      .map((legId) => {
        const leg = data.transactions.get(legId);
        const allocations = data.links.allocations.filter((a) => a.inboundLegId === legId);
        const routings = data.links.routings.filter((r) => r.inboundLegId === legId);
        return { legId, leg, allocations, routings, summary: summarizeLeg(leg?.amount ?? 0, allocations, routings) };
      })
      .sort((a, b) => (b.leg?.transactionDate ?? "").localeCompare(a.leg?.transactionDate ?? ""));
  }, [query.data]);

  const styles = StyleSheet.create({
    header: { flexDirection: "row", justifyContent: "space-between", gap: spacing(1) },
    title: { fontSize: 15, fontWeight: "600", color: colors.text, flexShrink: 1 },
    muted: { fontSize: 13, color: colors.textSecondary },
    row: { flexDirection: "row", alignItems: "center", gap: spacing(1), paddingVertical: spacing(0.75) },
    rowText: { flex: 1, fontSize: 14, color: colors.text },
    incomeTitle: { fontSize: 14, fontWeight: "600", color: colors.text },
  });

  const openTransaction = (id: string) => router.push({ pathname: "/(protected)/transactions/[id]", params: { id } });

  return (
    <Page title={t("replenishments.title")} subtitle={t("replenishments.subtitle")}>
      <Card>
        <Text style={styles.title}>{t("replenishments.monthView.title")}</Text>
        <Text style={styles.muted}>{t("replenishments.monthView.subtitle")}</Text>
        {incomeQuery.isLoading ? <SkeletonRows count={2} rowHeight={48} /> : null}
        {!incomeQuery.isLoading && recentIncomes.length === 0 ? (
          <Text style={styles.muted}>{t("replenishments.monthView.noIncome")}</Text>
        ) : null}
        {recentIncomes.slice(0, 5).map((income) => {
          const selected = income.id === (selectedIncome?.id ?? null);
          return (
            <Pressable
              key={income.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => setSelectedIncomeId(income.id)}
              style={styles.row}
            >
              <Ionicons
                name={selected ? "radio-button-on" : "radio-button-off"}
                size={18}
                color={selected ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.rowText, styles.incomeTitle]} numberOfLines={1}>{income.title}</Text>
              <Text style={styles.rowText}>{formatDate(income.transaction_date)}</Text>
              <Text style={styles.rowText}>{money(Number(income.amount))}</Text>
            </Pressable>
          );
        })}
        <Button
          label={t("replenishments.monthView.open")}
          icon="git-network-outline"
          disabled={!selectedIncome}
          onPress={() => selectedIncome && router.push({
            pathname: "/(protected)/replenishment-flow",
            params: { income: selectedIncome.id },
          })}
        />
      </Card>
      {suggestions.length > 0 ? (
        <View style={{ gap: spacing(1) }}>
          <Text style={styles.title}>{t("replenishments.suggestions.sectionTitle")}</Text>
          {suggestions.map((item) => (
            <SuggestionCard key={item.leg.id} item={item} showTransfer />
          ))}
        </View>
      ) : null}
      {routingSuggestions.length > 0 ? (
        <View style={{ gap: spacing(1) }}>
          <Text style={styles.title}>{t("replenishments.routingSuggestions.sectionTitle")}</Text>
          {routingSuggestions.map((item) => (
            <RoutingSuggestionCard key={`${item.transactionId}:${item.key}`} item={item} accountNames={accountName} />
          ))}
        </View>
      ) : null}
      {query.isLoading || suggestionsQuery.isLoading || routingSuggestionsQuery.isLoading ? <SkeletonRows count={4} rowHeight={72} /> : null}
      {!query.isLoading && !suggestionsQuery.isLoading && !routingSuggestionsQuery.isLoading && groups.length === 0 && suggestions.length === 0 && routingSuggestions.length === 0 ? (
        <EmptyState icon="link-outline" title={t("replenishments.emptyTitle")} description={t("replenishments.emptyDescription")} />
      ) : null}
      {groups.map(({ legId, leg, allocations, routings, summary }) => (
        <Card key={legId}>
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {leg?.title ?? t("replenishments.links.unknownTransfer")}
            </Text>
            <Text style={styles.title}>{money(summary.amount)}</Text>
          </View>
          <Text style={styles.muted}>
            {[formatDate(leg?.transactionDate), leg ? t("replenishments.into", { account: accountName.get(leg.accountId) ?? "?" }) : null]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {allocations.map((allocation) => {
            const expense = query.data?.transactions.get(allocation.expenseId);
            return (
              <Pressable
                key={allocation.id}
                accessibilityRole="link"
                onPress={() => openTransaction(allocation.expenseId)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="receipt-outline" size={16} color={colors.textSecondary} />
                <Text style={styles.rowText} numberOfLines={1}>
                  {expense?.title ?? "?"}
                </Text>
                <Text style={styles.rowText}>{money(allocation.amount)}</Text>
              </Pressable>
            );
          })}
          {routings.map((routing) => {
            const onward = query.data?.transactions.get(routing.outboundLegId);
            return (
              <View key={routing.id} style={styles.row}>
                <Ionicons name="arrow-forward-outline" size={16} color={colors.textSecondary} />
                <Text style={styles.rowText} numberOfLines={1}>
                  {t("replenishments.links.passedOn", { title: onward?.title ?? "?" })}
                </Text>
                <Text style={styles.rowText}>{money(routing.amount)}</Text>
              </View>
            );
          })}
          {summary.unallocated > 0 ? (
            <Text style={styles.muted}>{t("replenishments.links.unallocated", { amount: money(summary.unallocated) })}</Text>
          ) : null}
          {leg?.transferGroupId ? (
            <Button
              label={t("replenishments.flow.view")}
              icon="git-network-outline"
              variant="ghost"
              onPress={() => router.push({ pathname: "/(protected)/replenishment-flow", params: { transfer: leg.transferGroupId! } })}
            />
          ) : null}
        </Card>
      ))}
    </Page>
  );
}
