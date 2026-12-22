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
// Bank wording that says how money moved, not who was paid (normalized: no accents, lower case).
// shortcut: a fixed Portuguese/English list, extend it when a new bank's wording gets learned.
const GENERIC_WORDS = new Set([
  "compra", "compras", "pagamento", "pagamentos", "pag", "pagto", "servicos", "serv", "transferencia", "transf", "trf",
  "enviada", "recebida", "enviado", "recebido", "imediata", "levantamento", "deposito", "debito", "direto", "credito",
  "cartao", "conta", "banco", "multibanco", "way", "ordem", "para", "com", "por", "dos", "das",
  "purchase", "payment", "transfer", "incoming", "outgoing", "sent", "received", "withdrawal", "deposit", "direct",
  "debit", "credit", "card", "account", "bank", "order", "from", "for", "the", "atm", "pos", "sepa", "visa",
  "mastercard", "paypal", "www",
]);

// Keeps the leading words of a bank description and stops at the first token with
// a digit (card refs, order numbers), so "AMAZON* VE8ES7345" learns as "amazon".
// Null when only bank wording is left: "COMPRA 4521 LIDL" must not learn "compra" for every purchase.
export function learnedRulePattern(title: string): string | null {
  const tokens: string[] = [];
  for (const token of normalizeMerchantText(title).split(" ")) {
    if (!token || /\d/.test(token)) break;
    tokens.push(token);
  }
  if (!tokens.some((token) => token.length > 2 && !GENERIC_WORDS.has(token))) return null;
  const pattern = tokens.join(" ");
  return pattern.length >= MIN_PATTERN_LENGTH ? pattern : null;
}

type ExistingRule = Pick<
  TransactionRule,
  "id" | "normalized_pattern" | "transaction_type" | "category_id" | "priority" | "is_active"
>;

export function buildLearnedRules(
  inputs: readonly LearnedRuleInput[],
  existingRules: readonly ExistingRule[],
): { drafts: LearnedRuleDraft[]; corrections: { id: string; categoryId: string }[] } {
  const existing = new Map(
    existingRules
      .filter((rule) => rule.is_active)
      .map((rule) => [`${rule.transaction_type ?? ""}:${rule.normalized_pattern}`, rule]),
  );
  const seen = new Set<string>();
  const drafts: LearnedRuleDraft[] = [];
  const corrections: { id: string; categoryId: string }[] = [];
  for (const input of inputs) {
    const pattern = learnedRulePattern(input.title);
    if (!pattern) continue;
    const key = `${input.type}:${pattern}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rule = existing.get(key) ?? existing.get(`:${pattern}`);
    if (rule) {
      // The latest choice replaces a learned category; hand-made rules are left alone.
      if (rule.priority === LEARNED_RULE_PRIORITY && rule.category_id !== input.categoryId) {
        corrections.push({ id: rule.id, categoryId: input.categoryId });
      }
      continue;
    }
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
  return { drafts, corrections };
}
