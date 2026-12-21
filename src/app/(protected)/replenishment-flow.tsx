import { router, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";

import { EmptyState } from "@/components/data-surface";
import { Card, Page, formatCurrency } from "@/components/migrated-page";
import { SkeletonRows } from "@/components/skeleton";
import { useAccounts } from "@/features/accounts/hooks/useAccounts";
import { FlowChart } from "@/features/replenishments/components/FlowChart";
import type { FlowNode } from "@/features/replenishments/flow";
import { useReplenishmentFlow } from "@/features/replenishments/hooks/useReplenishmentLinks";
import { useAuth } from "@/providers/AuthProvider";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { useTheme } from "@/theme/ThemeProvider";
import { spacing } from "@/theme/spacing";

/**
 * Where an expense's replenishment came from (?expense=id) or where a transfer's money
 * went (?transfer=groupId). Plan §8. Links are edited from the Activity edit dialogs.
 */
export default function ReplenishmentFlowScreen() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { householdId } = useAuth();
  const params = useLocalSearchParams<{ expense?: string; transfer?: string; income?: string }>();
  const hideValues = usePrivacyStore((s) => s.hideValues);
  const money = (value: number) => displayCurrency(formatCurrency(value), hideValues);
  const query = useReplenishmentFlow(householdId, {
    expenseId: params.expense,
    transferGroupId: params.transfer,
    inboundLegId: params.income,
  });
  const accountsQuery = useAccounts();
  const accountName = useMemo(
    () => new Map(((accountsQuery.data as any[]) ?? []).map((a) => [a.id as string, a.name as string])),
    [accountsQuery.data],
  );

  const flow = query.data?.flow;
  const nodeByKey = new Map((flow?.nodes ?? []).map((n) => [n.key, n]));
  const label = (node: FlowNode | undefined) =>
    node?.expense ? node.expense.title : node?.accountId ? (accountName.get(node.accountId) ?? "?") : "?";
  const open = (id: string) => router.push({ pathname: "/(protected)/transactions/[id]", params: { id } });
  const stubs = (flow?.nodes ?? []).filter((n) => n.stub);

  const styles = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: spacing(1), paddingVertical: spacing(0.75) },
    rowText: { flex: 1, fontSize: 14, color: colors.text },
    muted: { fontSize: 13, color: colors.textSecondary },
  });

  return (
    <Page
      title={params.income ? t("replenishments.monthView.flowTitle") : t("replenishments.flow.title")}
      subtitle={query.data?.title ?? undefined}
    >
      {query.isLoading ? <SkeletonRows count={3} rowHeight={72} /> : null}
      {query.isError ? <Text style={styles.muted}>{t("replenishments.flow.loadFailed")}</Text> : null}
      {flow && flow.nodes.length === 0 ? (
        <EmptyState icon="git-network-outline" title={t("replenishments.flow.emptyTitle")} description={t("replenishments.flow.emptyDescription")} />
      ) : null}
      {flow && flow.nodes.length > 0 ? (
        <>
          {flow.edges.length > 0 ? (
            <Card>
              <FlowChart flow={flow} label={label} money={money} onOpenTransaction={open} />
            </Card>
          ) : null}
          <Card>
            {flow.edges.map((edge, index) => (
              <Pressable
                key={index}
                accessibilityRole="link"
                onPress={() => open(edge.transactionId)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="arrow-forward-outline" size={16} color={colors.textSecondary} />
                <Text style={styles.rowText} numberOfLines={2}>
                  {t("replenishments.flow.edge", { from: label(nodeByKey.get(edge.from)), to: label(nodeByKey.get(edge.to)) })}
                </Text>
                <Text style={styles.rowText}>{money(edge.amount)}</Text>
              </Pressable>
            ))}
            {stubs.map((node) => (
              <View key={node.key} style={styles.row}>
                <Ionicons name="ellipse-outline" size={16} color={colors.textSecondary} />
                <Text style={styles.muted}>
                  {t(`replenishments.flow.${node.stub!.kind}`, { name: label(node), amount: money(node.stub!.amount) })}
                </Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </Page>
  );
}
