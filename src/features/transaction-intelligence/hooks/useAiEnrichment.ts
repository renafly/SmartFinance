import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { aiSuggestionsRepository } from "@/repositories/ai-suggestions.repository";

import { AI_CONSENT_VERSION, useAiSettings } from "../ai-settings";
import {
  aiRequestSignature,
  prepareTransactionIntelligenceRequest,
  requestTransactionIntelligence,
  type AiCategory,
  type AiEnrichmentItem,
  type AiSuggestion,
} from "../service";

export function useAiEnrichment(input: {
  householdId: string | null | undefined;
  userId: string | null | undefined;
  items: AiEnrichmentItem[];
  categories: AiCategory[];
  enabled?: boolean;
}) {
  const settings = useAiSettings(input.userId);
  const prepared = useMemo(
    () => prepareTransactionIntelligenceRequest(input.items),
    [input.items],
  );
  const signature = useMemo(
    () => aiRequestSignature({ items: input.items, categories: input.categories }),
    [input.items, input.categories],
  );
  const consentCurrent =
    !!settings.data?.aiEnabled &&
    !!settings.data.consentAt &&
    settings.data.consentVersion === AI_CONSENT_VERSION;

  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["ai", "transaction-intelligence", input.householdId, input.userId, signature],
    enabled:
      (input.enabled ?? true) &&
      !!input.householdId &&
      !!input.userId &&
      consentCurrent &&
      prepared.items.length > 0,
    queryFn: ({ signal }) =>
      requestTransactionIntelligence({
        householdId: input.householdId!,
        items: input.items,
        categories: input.categories,
        signal,
      }),
    retry: false,
    staleTime: Infinity,
  });

  /** Saves the user's answer. A rejected suggestion also leaves the loaded lists, and is not asked again. */
  const { items, userId } = input;
  const decide = useCallback(
    (suggestion: AiSuggestion, status: "accepted" | "rejected") => {
      if (status === "rejected") {
        queryClient.setQueriesData<Awaited<ReturnType<typeof requestTransactionIntelligence>>>(
          { queryKey: ["ai", "transaction-intelligence"] },
          (current) => current && {
            ...current,
            suggestions: current.suggestions.filter(
              (other) => other.transactionId !== suggestion.transactionId || other.kind !== suggestion.kind,
            ),
          },
        );
      }
      const source = items.find((item) => item.id === suggestion.transactionId)?.source ?? "transaction";
      if (!userId || source === "ephemeral") return;
      // Best effort: failing to save the answer must not get in the way of the edit itself.
      void aiSuggestionsRepository
        .decide({ source, sourceId: suggestion.transactionId, kind: suggestion.kind, status, userId })
        .catch(() => undefined);
    },
    [items, queryClient, userId],
  );

  return {
    suggestions: query.data?.suggestions ?? [],
    decide,
    isLoading: query.isFetching,
    isError: query.isError || !!query.data?.incomplete,
    isEnabled: consentCurrent,
    isSettingsLoading: settings.isLoading,
  };
}
