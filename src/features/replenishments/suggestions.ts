// Deterministic replenishment suggestions (plan §7.3): which open expenses an incoming
// transfer probably repays. Integer cents throughout. The result is only a suggestion: the
// user accepts it, and save_replenishment_links validates it like any other link.

import { normalizeImportText } from "@/features/transaction-import/preview";

import { fromCents, toCents } from "./algorithm/money";

export type SuggestionLeg = {
  /** What is left of the incoming transfer after its existing links. */
  unallocated: number;
  title: string;
  transactionDate: string;
  /** The account the money came from (the transfer's other leg). */
  sourceAccountId: string | null;
};

export type SuggestionExpense = {
  id: string;
  title: string;
  transactionDate: string;
  /** Still to replenish on the transfer's account. */
  outstanding: number;
};

export type SuggestionReason = "exact_amount" | "sum_of_expenses" | "oldest_first" | "usual_source" | "similar_title" | "ambiguous";

export type ReplenishmentSuggestion = {
  confidence: "high" | "possible" | "unrelated";
  score: number;
  allocations: { expenseId: string; amount: number }[];
  reasons: SuggestionReason[];
  /** Identity of the suggestion (sorted expense ids): a rejected key is not offered again. */
  key: string;
};

/** Expenses older than this before the transfer (or later than GRACE after it) are not considered. */
export const SUGGESTION_WINDOW_DAYS = 60;
const GRACE_DAYS = 3;
/** Bounds the subset search: at most this many candidates, combinations of up to MAX_PARTS. */
const MAX_CANDIDATES = 30;
const MAX_PARTS = 4;

const day = (date: string) => Date.parse(date.slice(0, 10)) / 86_400_000;
const words = (text: string) => new Set(normalizeImportText(text).split(" ").filter((word) => word.length >= 4));

export function suggestReplenishment(input: {
  leg: SuggestionLeg;
  expenses: SuggestionExpense[];
  /** Accounts that funded earlier replenishments. */
  usualSourceAccountIds: Set<string>;
  rejectedKeys: Set<string>;
}): ReplenishmentSuggestion | null {
  const target = toCents(input.leg.unallocated);
  if (target <= 0) return null;
  const legDay = day(input.leg.transactionDate);
  const candidates = input.expenses
    .filter((e) => toCents(e.outstanding) > 0 && day(e.transactionDate) >= legDay - SUGGESTION_WINDOW_DAYS && day(e.transactionDate) <= legDay + GRACE_DAYS)
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate) || a.id.localeCompare(b.id))
    .slice(0, MAX_CANDIDATES);
  if (candidates.length === 0) return null;

  type Option = { parts: SuggestionExpense[]; amounts: number[]; base: number; reason: SuggestionReason };
  const options: Option[] = [];
  for (const e of candidates) {
    if (toCents(e.outstanding) === target) options.push({ parts: [e], amounts: [target], base: 3, reason: "exact_amount" });
  }
  // Combinations of 2..MAX_PARTS whose outstanding amounts add up exactly.
  const search = (start: number, chosen: SuggestionExpense[], sum: number) => {
    if (chosen.length >= 2 && sum === target) {
      options.push({ parts: [...chosen], amounts: chosen.map((e) => toCents(e.outstanding)), base: 2, reason: "sum_of_expenses" });
      return;
    }
    if (chosen.length === MAX_PARTS || sum >= target) return;
    for (let i = start; i < candidates.length; i += 1) {
      search(i + 1, [...chosen, candidates[i]], sum + toCents(candidates[i].outstanding));
    }
  };
  search(0, [], 0);
  // Fallback: repay the oldest expenses first, each up to what it still needs.
  const oldestFirst = [...candidates].sort((a, b) => a.transactionDate.localeCompare(b.transactionDate) || a.id.localeCompare(b.id));
  let left = target;
  const greedy: Option = { parts: [], amounts: [], base: 0, reason: "oldest_first" };
  for (const e of oldestFirst) {
    if (left === 0) break;
    const take = Math.min(left, toCents(e.outstanding));
    greedy.parts.push(e);
    greedy.amounts.push(take);
    left -= take;
  }
  options.push(greedy);

  const legWords = words(input.leg.title);
  const usual = !!input.leg.sourceAccountId && input.usualSourceAccountIds.has(input.leg.sourceAccountId);
  const scored = options
    .map((option) => {
      const key = option.parts.map((e) => e.id).sort().join(",");
      const similar = option.parts.some((e) => [...words(e.title)].some((w) => legWords.has(w)));
      const reasons: SuggestionReason[] = [option.reason];
      if (usual) reasons.push("usual_source");
      if (similar) reasons.push("similar_title");
      return { option, key, reasons, score: option.base + (usual ? 1 : 0) + (similar ? 1 : 0) };
    })
    .filter((s) => !input.rejectedKeys.has(s.key))
    // Best score; then fewer expenses; then the oldest expense first.
    .sort((a, b) =>
      b.score - a.score
      || a.option.parts.length - b.option.parts.length
      || a.option.parts[0].transactionDate.localeCompare(b.option.parts[0].transactionDate)
      || a.key.localeCompare(b.key));
  const best = scored[0];
  if (!best) return null;

  const tied = scored.filter((s) => s.score === best.score && s.key !== best.key).length > 0;
  const score = tied ? best.score - 2 : best.score;
  const reasons = tied ? [...best.reasons, "ambiguous" as const] : best.reasons;
  const confidence = !tied && score >= 4 ? "high" : score >= 2 ? "possible" : "unrelated";
  return {
    confidence,
    score,
    reasons,
    key: best.key,
    allocations: best.option.parts.map((e, i) => ({ expenseId: e.id, amount: fromCents(best.option.amounts[i]) })),
  };
}
