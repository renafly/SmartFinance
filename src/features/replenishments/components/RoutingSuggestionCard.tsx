import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button, formatCurrency } from "@/components/migrated-page";
import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/providers/ToastProvider";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";

import { replenishmentErrorKey } from "../links";
import {
  useDecideRoutingSuggestion,
  type RoutingLegSuggestion,
} from "../hooks/useReplenishmentSuggestions";

export function RoutingSuggestionCard({
  item,
  accountNames,
}: {
  item: RoutingLegSuggestion;
  accountNames: Map<string, string>;
}) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { householdId, profile } = useAuth();
  const { show } = useToast();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const decide = useDecideRoutingSuggestion();
  const high = item.confidence === "high";
  const money = (amount: number) => displayCurrency(formatCurrency(amount), hideValues);

  async function act(accept: boolean) {
    if (!householdId || !profile?.id) return;
    try {
      await decide.mutateAsync({ householdId, userId: profile.id, item, accept });
      show(t(accept ? "replenishments.routingSuggestions.linked" : "replenishments.routingSuggestions.dismissed"));
    } catch (error) {
      const key = replenishmentErrorKey(error);
      show(key
        ? t(`replenishments.errors.${key}`)
        : t("replenishments.errors.generic", { detail: (error as any)?.message ?? t("unknownError") }));
    }
  }

  return (
    <View
      style={{
        gap: spacing(1),
        padding: spacing(1.5),
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: high ? colors.primary : colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <Text style={{ color: colors.text, fontSize: 14, fontWeight: "600" }}>
        {t("replenishments.routingSuggestions.title")}
      </Text>
      <Text style={{ color: colors.text }}>
        {t("replenishments.routingSuggestions.route", {
          from: accountNames.get(item.inboundLeg.accountId) ?? item.inboundLeg.accountId,
          to: accountNames.get(item.outboundLeg.accountId) ?? item.outboundLeg.accountId,
          amount: money(item.amount),
        })}
      </Text>
      <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
        {t("replenishments.routingSuggestions.fromTransfer", {
          title: item.inboundLeg.title,
          date: item.inboundLeg.transactionDate,
        })}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(1) }}>
        <Button
          label={t("replenishments.routingSuggestions.accept")}
          disabled={decide.isPending}
          onPress={() => void act(true)}
        />
        <Button
          label={t("replenishments.routingSuggestions.reject")}
          variant="ghost"
          disabled={decide.isPending}
          onPress={() => void act(false)}
        />
      </View>
    </View>
  );
}
