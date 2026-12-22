import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/migrated-page";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";

import type { AiSuggestion } from "../service";

export function AiSuggestionCard({
  suggestion,
  categoryName,
  disabled = false,
  onAccept,
  onReject,
}: {
  suggestion: AiSuggestion;
  categoryName?: string | null;
  disabled?: boolean;
  onAccept: () => void;
  onReject: () => void;
}) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const suggestionText =
    suggestion.kind === "category"
      ? t("transactionIntelligence.suggestions.category", {
          category: categoryName ?? t("transactionIntelligence.suggestions.unknownCategory"),
        })
      : t("transactionIntelligence.suggestions.description", {
          description: String(suggestion.payload.description ?? ""),
        });

  return (
    <View
      accessibilityLabel={t("transactionIntelligence.suggestions.label")}
      style={{
        gap: spacing(1),
        marginTop: spacing(2),
        marginBottom: spacing(1),
        paddingVertical: spacing(2),
        paddingHorizontal: spacing(3),
        borderLeftWidth: 4,
        borderLeftColor: colors.info,
        borderRadius: 8,
        backgroundColor: colors.infoSoft,
      }}
    >
      <Text style={{ color: colors.info, fontWeight: "700", fontSize: 12, letterSpacing: 0.5 }}>
        {`✦ ${t("transactionIntelligence.suggestions.label")}`}
      </Text>
      <Text style={{ color: colors.text, fontWeight: "600", fontSize: 15 }}>{suggestionText}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing(1) }}>
        <Button
          label={t("transactionIntelligence.suggestions.accept")}
          disabled={disabled}
          onPress={onAccept}
        />
        <Button
          label={t("transactionIntelligence.suggestions.reject")}
          variant="ghost"
          disabled={disabled}
          onPress={onReject}
        />
      </View>
    </View>
  );
}
