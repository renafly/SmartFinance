import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useTransactionCategorySuggestion } from "@/features/transactions/category-suggestions/useTransactionCategorySuggestion";
import { matchTransactionRule } from "@/features/transactions/automation/rules";
import { transactionAutomationRepository } from "@/repositories/transaction-automation.repository";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";

import { AiSuggestionCard } from "./AiSuggestionCard";
import { useAiEnrichment } from "../hooks/useAiEnrichment";
import { isGenericTransactionTitle, type AiCategory, type AiSuggestion } from "../service";

export type EditableTransactionForAi = {
  id: string;
  title: string;
  amount: string;
  date: string;
  type: "income" | "expense";
  accountId: string;
  categoryId: string | null;
};

export function TransactionEditAiSuggestions({
  transaction,
  householdId,
  userId,
  accountType,
  categories,
  onApply,
}: {
  transaction: EditableTransactionForAi;
  householdId: string | null;
  userId: string | null;
  accountType: string;
  categories: { id: string; name: string }[];
  onApply: (suggestion: AiSuggestion) => void;
}) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());

  const rulesQuery = useQuery({
    queryKey: ["transaction-intelligence", "edit-rules", householdId],
    enabled: !!householdId,
    queryFn: async () => {
      const { data, error } = await transactionAutomationRepository.listActiveRules(householdId!);
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });
  const matchingRule = matchTransactionRule(
    { title: transaction.title, accountId: transaction.accountId, type: transaction.type },
    rulesQuery.data ?? [],
  );
  const ruleCategoryId = categories.some((category) => category.id === matchingRule?.categoryId)
    ? matchingRule?.categoryId
    : null;
  const historySuggestion = useTransactionCategorySuggestion({
    title: transaction.title,
    transactionType: transaction.type,
    accountId: transaction.accountId,
    enabled: !transaction.categoryId && !ruleCategoryId && !rulesQuery.isLoading,
  });
  const historyCategoryId = historySuggestion.data?.confidence === "high"
    && categories.some((category) => category.id === historySuggestion.data?.categoryId)
    ? historySuggestion.data.categoryId
    : null;
  const deterministicReady = !rulesQuery.isLoading && !historySuggestion.isFetching;
  const categoryResolved = !!transaction.categoryId || !!ruleCategoryId || !!historyCategoryId;
  const aiCategories = useMemo<AiCategory[]>(
    () => categories.map((category) => ({
      id: category.id,
      name: category.name,
      type: transaction.type,
    })),
    [categories, transaction.type],
  );
  const aiItems = useMemo(
    () => [{
      id: transaction.id,
      title: transaction.title,
      direction: transaction.type,
      amount: Number(transaction.amount) || 0,
      date: transaction.date,
      accountType,
      categoryId: transaction.categoryId ?? ruleCategoryId ?? historyCategoryId,
      categoryResolved,
      genericTitle: isGenericTransactionTitle(transaction.title),
    }],
    [
      accountType,
      categoryResolved,
      historyCategoryId,
      ruleCategoryId,
      transaction.amount,
      transaction.date,
      transaction.id,
      transaction.title,
      transaction.type,
    ],
  );
  const ai = useAiEnrichment({
    householdId,
    userId,
    items: aiItems,
    categories: aiCategories,
    enabled: deterministicReady,
  });
  const visibleSuggestions = ai.suggestions.filter((suggestion) => !dismissed.has(suggestion.kind));

  if (!ai.isEnabled && !ai.isLoading && !ai.isError) return null;
  if (ai.suggestions.length === 0 && !ai.isLoading && !ai.isError) return null;

  return (
    <View style={{ gap: spacing(1) }}>
      {ai.isLoading ? (
        <Text style={{ color: colors.textSecondary }}>{t("transactionIntelligence.suggestions.loading")}</Text>
      ) : null}
      {ai.isError ? (
        <Text accessibilityRole="alert" style={{ color: colors.textSecondary }}>
          {t("transactionIntelligence.suggestions.unavailable")}
        </Text>
      ) : null}
      {visibleSuggestions.map((suggestion) => (
        <AiSuggestionCard
          key={`${suggestion.transactionId}:${suggestion.kind}`}
          suggestion={suggestion}
          categoryName={
            typeof suggestion.payload.category_id === "string"
              ? categories.find((category) => category.id === suggestion.payload.category_id)?.name
              : null
          }
          onAccept={() => onApply(suggestion)}
          onReject={() => setDismissed((current) => new Set(current).add(suggestion.kind))}
        />
      ))}
    </View>
  );
}
