import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { LinkTransaction } from "@/repositories/replenishments.repository";
import { transactionSuggestionsRepository } from "@/repositories/transaction-suggestions.repository";

import { fromCents, toCents } from "../algorithm/money";
import { summarizeLeg } from "../links";
import { replenishmentService } from "../services/replenishment.service";
import { SUGGESTION_WINDOW_DAYS, suggestReplenishment, type ReplenishmentSuggestion } from "../suggestions";
import { loadOpenExpenses } from "./useReplenishmentLinks";

// Keys start with "replenishments" so link saves and invalidateHouseholdData refresh them.

export type LegSuggestion = {
  leg: LinkTransaction;
  unallocated: number;
  sourceAccountId: string | null;
  suggestion: ReplenishmentSuggestion;
  /** Titles and dates of the suggested expenses, by id. */
  expenses: Map<string, LinkTransaction>;
};

function daysBefore(date: string, days: number): string {
  const value = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() - days);
  return value.toISOString().slice(0, 10);
}

/** Accounts that funded earlier replenishments: the source side of every linked incoming transfer. */
async function loadUsualSources(householdId: string): Promise<Set<string>> {
  const links = await replenishmentService.listHouseholdLinks(householdId);
  const legIds = [...new Set(links.allocations.map((a) => a.inboundLegId))];
  const legs = await replenishmentService.listTransactions(legIds);
  const groups = [...new Set(legs.map((leg) => leg.transferGroupId).filter((id): id is string => !!id))];
  const all = await replenishmentService.listTransferLegs(groups);
  return new Set(all.filter((leg) => leg.type === "expense").map((leg) => leg.accountId));
}

/** Suggestions for these incoming legs; legs with nothing left, or no confident-enough match, are left out. */
async function suggestForLegs(householdId: string, legs: LinkTransaction[]): Promise<LegSuggestion[]> {
  if (legs.length === 0) return [];
  const legIds = legs.map((leg) => leg.id);
  const [links, transferLegs, decisions, usualSourceAccountIds] = await Promise.all([
    replenishmentService.listLinks({ legIds, expenseIds: [] }),
    replenishmentService.listTransferLegs([...new Set(legs.map((leg) => leg.transferGroupId!))]),
    transactionSuggestionsRepository.listDecisions(legIds, "replenishment"),
    loadUsualSources(householdId),
  ]);
  if (decisions.error) throw decisions.error;
  const openByAccount = new Map<string, Awaited<ReturnType<typeof loadOpenExpenses>>>();
  for (const accountId of new Set(legs.map((leg) => leg.accountId))) {
    openByAccount.set(accountId, await loadOpenExpenses(householdId, accountId));
  }

  const result: LegSuggestion[] = [];
  for (const leg of legs) {
    const unallocated = summarizeLeg(
      leg.amount,
      links.allocations.filter((a) => a.inboundLegId === leg.id),
      links.routings.filter((r) => r.inboundLegId === leg.id),
    ).unallocated;
    const sourceAccountId = transferLegs.find((l) => l.transferGroupId === leg.transferGroupId && l.type === "expense")?.accountId ?? null;
    const open = openByAccount.get(leg.accountId) ?? [];
    const suggestion = suggestReplenishment({
      leg: { unallocated, title: leg.title, transactionDate: leg.transactionDate, sourceAccountId },
      expenses: open.map((e) => ({ id: e.id, title: e.title, transactionDate: e.transactionDate, outstanding: e.available })),
      usualSourceAccountIds,
      rejectedKeys: new Set((decisions.data ?? []).filter((d) => d.transactionId === leg.id && d.status === "rejected").map((d) => d.key)),
    });
    if (!suggestion || suggestion.confidence === "unrelated") continue;
    result.push({ leg, unallocated, sourceAccountId, suggestion, expenses: new Map(open.map((e) => [e.id, e])) });
  }
  return result;
}

/** The suggestion for one transfer (its edit dialog). */
export function useTransferSuggestion(householdId: string | null | undefined, leg: LinkTransaction | null | undefined) {
  return useQuery({
    queryKey: ["replenishments", "suggestion", householdId, leg?.id],
    enabled: !!householdId && !!leg,
    queryFn: async () => (await suggestForLegs(householdId!, [leg!]))[0] ?? null,
  });
}

/** Suggestions for the household's recent incoming transfers (Replenishments screen). */
export function useHouseholdSuggestions(householdId: string | null | undefined) {
  return useQuery({
    queryKey: ["replenishments", "suggestions", householdId],
    enabled: !!householdId,
    queryFn: async () => {
      const since = daysBefore(new Date().toISOString(), SUGGESTION_WINDOW_DAYS);
      return suggestForLegs(householdId!, await replenishmentService.listRecentInboundLegs(householdId!, since));
    },
  });
}

/**
 * Accept: the suggested amounts are added to the leg's existing links (save_replenishment_links
 * validates them) and the decision is recorded. Reject: only the decision is recorded, so the
 * same suggestion is not offered again.
 */
export function useDecideSuggestion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ householdId, userId, item, accept }: { householdId: string; userId: string; item: LegSuggestion; accept: boolean }) => {
      if (accept) {
        const current = await replenishmentService.listLinks({ legIds: [item.leg.id], expenseIds: [] });
        const allocations = new Map(
          current.allocations.filter((a) => a.inboundLegId === item.leg.id).map((a) => [a.expenseId, toCents(a.amount)]),
        );
        for (const a of item.suggestion.allocations) allocations.set(a.expenseId, (allocations.get(a.expenseId) ?? 0) + toCents(a.amount));
        await replenishmentService.saveLinks({
          inboundLegId: item.leg.id,
          allocations: [...allocations].map(([expenseId, cents]) => ({ expenseId, amount: fromCents(cents) })),
          routings: current.routings
            .filter((r) => r.inboundLegId === item.leg.id)
            .map((r) => ({ outboundLegId: r.outboundLegId, amount: r.amount })),
        });
      }
      const { error } = await transactionSuggestionsRepository.recordDecision({
        householdId,
        transactionId: item.leg.id,
        kind: "replenishment",
        key: item.suggestion.key,
        payload: { allocations: item.suggestion.allocations, reasons: item.suggestion.reasons, score: item.suggestion.score },
        confidence: item.suggestion.confidence,
        origin: "deterministic",
        status: accept ? "accepted" : "rejected",
        userId,
      });
      // The links are what matter; a failed record only means the suggestion could come back.
      if (error && !accept) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["replenishments"] }),
  });
}
