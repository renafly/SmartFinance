import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { AI_CONSENT_VERSION, useAiSettings } from "../ai-settings";
import {
  aiRequestSignature,
  prepareTransactionIntelligenceRequest,
  requestTransactionIntelligence,
  type AiCategory,
  type AiEnrichmentItem,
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

  const query = useQuery({
    queryKey: ["ai", "transaction-intelligence", input.householdId, input.userId, signature],
    enabled:
      (input.enabled ?? true) &&
      !!input.householdId &&
      !!input.userId &&
      consentCurrent &&
      prepared.items.length > 0,
    queryFn: () =>
      requestTransactionIntelligence({
        householdId: input.householdId!,
        items: input.items,
        categories: input.categories,
      }),
    retry: false,
    staleTime: Infinity,
  });

  return {
    suggestions: query.data ?? [],
    isLoading: query.isFetching,
    isError: query.isError,
    isEnabled: consentCurrent,
    isSettingsLoading: settings.isLoading,
  };
}
