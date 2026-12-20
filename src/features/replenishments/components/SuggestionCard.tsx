import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button, formatCurrency, formatDate } from "@/components/migrated-page";
import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/providers/ToastProvider";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";

import { useDecideSuggestion, type LegSuggestion } from "../hooks/useReplenishmentSuggestions";
import { replenishmentErrorKey } from "../links";

/**
 * "Looks like this transfer repays: …" with Link / Not this. Linking saves the suggested
 * amounts as replenishment links; "Not this" is remembered so it isn't suggested again.
 */
export function SuggestionCard({ item, showTransfer = false }: { item: LegSuggestion; showTransfer?: boolean }) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { show } = useToast();
  const { householdId, profile } = useAuth();
  const hideValues = usePrivacyStore((s) => s.hideValues);
  const money = (value: number) => displayCurrency(formatCurrency(value), hideValues);
  const decide = useDecideSuggestion();
  const high = item.suggestion.confidence === "high";

  const act = async (accept: boolean) => {
    if (!householdId || !profile?.id) return;
    try {
      await decide.mutateAsync({ householdId, userId: profile.id, item, accept });
      show(t(accept ? "replenishments.suggestions.linked" : "replenishments.suggestions.dismissed"));
    } catch (error) {
      const key = replenishmentErrorKey(error);
      show(key ? t(`replenishments.errors.${key}`) : t("replenishments.errors.generic", { detail: (error as any)?.message ?? t("unknownError") }));
    }
  };

  return (
    <View style={[styles.card, { borderColor: high ? colors.primary : colors.border, backgroundColor: colors.surface }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>
          {showTransfer
            ? t("replenishments.suggestions.forTransfer", { title: item.leg.title, amount: money(item.unallocated) })
            : t("replenishments.suggestions.title")}
        </Text>
        <Text
          style={[
            styles.badge,
            high ? { backgroundColor: colors.successSoft, color: colors.success } : { backgroundColor: colors.warningSoft, color: colors.warning },
          ]}
        >
          {t(`replenishments.suggestions.confidence.${item.suggestion.confidence}`)}
        </Text>
      </View>
      {showTransfer ? <Text style={[styles.muted, { color: colors.textSecondary }]}>{formatDate(item.leg.transactionDate)}</Text> : null}
      {item.suggestion.allocations.map((allocation) => {
        const expense = item.expenses.get(allocation.expenseId);
        return (
          <View key={allocation.expenseId} style={styles.row}>
            <Text style={[styles.rowText, { color: colors.text }]} numberOfLines={1}>
              {expense?.title ?? "?"} · {formatDate(expense?.transactionDate)}
            </Text>
            <Text style={[styles.rowText, { color: colors.text, flex: 0 }]}>{money(allocation.amount)}</Text>
          </View>
        );
      })}
      <Text style={[styles.muted, { color: colors.textSecondary }]}>
        {item.suggestion.reasons.map((reason) => t(`replenishments.suggestions.reasons.${reason}`)).join(" · ")}
      </Text>
      <View style={styles.actions}>
        <Button label={t("replenishments.suggestions.accept")} icon="link-outline" disabled={decide.isPending} onPress={() => act(true)} />
        <Button label={t("replenishments.suggestions.reject")} variant="ghost" disabled={decide.isPending} onPress={() => act(false)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing(1), padding: spacing(1.5), borderRadius: radius.md, borderWidth: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing(1) },
  title: { flex: 1, fontSize: 14, fontWeight: "600" },
  badge: { fontSize: 12, fontWeight: "600", paddingHorizontal: spacing(1), paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  muted: { fontSize: 13 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: spacing(1) },
  rowText: { flex: 1, fontSize: 14 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing(1) },
});
