import { normalizeMerchantText } from "./normalization";
import type { TransactionRule } from "./types";

export type LearnedRuleInput = {
  title: string;
  type: "income" | "expense";
  categoryId: string;
};

export type LearnedRuleDraft = {
  name: string;
  match_type: "prefix";
  pattern: string;
  normalized_pattern: string;
  transaction_type: "income" | "expense";
  category_id: string;
  priority: number;
};

// Below manual rules (default priority 100), so a hand-made rule always wins.
export const LEARNED_RULE_PRIORITY = 500;
const MIN_PATTERN_LENGTH = 4;

// Keeps the leading words of a bank description and stops at the first token with
// a digit (card refs, order numbers), so "AMAZON* VE8ES7345" learns as "amazon".
export function learnedRulePattern(title: string): string | null {
  const tokens: string[] = [];
  for (const token of normalizeMerchantText(title).split(" ")) {
    if (!token || /\d/.test(token)) break;
    tokens.push(token);
  }
  const pattern = tokens.join(" ");
  return pattern.length >= MIN_PATTERN_LENGTH ? pattern : null;
}

export function buildLearnedRules(
  inputs: readonly LearnedRuleInput[],
  existingRules: readonly Pick<TransactionRule, "normalized_pattern" | "transaction_type" | "is_active">[],
): LearnedRuleDraft[] {
  const taken = new Set(
    existingRules
      .filter((rule) => rule.is_active)
      .map((rule) => `${rule.transaction_type ?? ""}:${rule.normalized_pattern}`),
  );
  const drafts: LearnedRuleDraft[] = [];
  for (const input of inputs) {
    const pattern = learnedRulePattern(input.title);
    if (!pattern) continue;
    const key = `${input.type}:${pattern}`;
    if (taken.has(key) || taken.has(`:${pattern}`)) continue;
    taken.add(key);
    drafts.push({
      name: pattern.slice(0, 120),
      match_type: "prefix",
      pattern,
      normalized_pattern: pattern,
      transaction_type: input.type,
      category_id: input.categoryId,
      priority: LEARNED_RULE_PRIORITY,
    });
  }
  return drafts;
}
