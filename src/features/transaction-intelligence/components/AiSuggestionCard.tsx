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
        padding: spacing(2),
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
        backgroundColor: colors.surface,
      }}
    >
      <Text style={{ color: colors.text, fontWeight: "600" }}>
        {t("transactionIntelligence.suggestions.label")}
      </Text>
      <Text style={{ color: colors.textSecondary }}>{suggestionText}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(1) }}>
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
