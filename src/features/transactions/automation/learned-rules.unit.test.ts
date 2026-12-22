import { buildLearnedRules, LEARNED_RULE_PRIORITY, learnedRulePattern } from "./learned-rules";
import { matchTransactionRule } from "./rules";
import type { TransactionRule } from "./types";

describe("learned category rules", () => {
  it("keeps leading words and stops at reference numbers", () => {
    expect(learnedRulePattern("SP POLO CLUB")).toBe("sp polo club");
    expect(learnedRulePattern("WWW.AMAZON* VE8ES7345")).toBe("www amazon");
    expect(learnedRulePattern("SP 12345")).toBeNull();
    expect(learnedRulePattern("123 SHOP")).toBeNull();
  });

  it.each(["COMPRA 4521 CONTINENTE", "Pagamento 21123 EDP", "Transferência enviada", "MB WAY 912345678", "TRF P/ 123"])(
    "does not learn bank wording alone: %s",
    (title) => expect(learnedRulePattern(title)).toBeNull(),
  );

  it("still learns a merchant after bank wording", () => {
    expect(learnedRulePattern("COMPRA CONTINENTE 4521")).toBe("compra continente");
  });

  it("skips patterns already covered by an active rule and duplicates", () => {
    const { drafts, corrections } = buildLearnedRules(
      [
        { title: "SP POLO CLUB", type: "expense", categoryId: "clothing" },
        { title: "sp polo club", type: "expense", categoryId: "sports" },
        { title: "CHICCO", type: "expense", categoryId: "kids" },
      ],
      [{ id: "manual", normalized_pattern: "chicco", transaction_type: "expense", category_id: "toys", priority: 100, is_active: true }],
    );
    expect(corrections).toEqual([]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      pattern: "sp polo club",
      category_id: "clothing",
      match_type: "prefix",
      transaction_type: "expense",
    });
  });

  it("moves a learned rule to the category the user picked later", () => {
    const rule = { id: "r1", normalized_pattern: "chicco", transaction_type: "expense" as const, category_id: "toys", priority: LEARNED_RULE_PRIORITY, is_active: true };
    const choose = (categoryId: string) => buildLearnedRules([{ title: "CHICCO", type: "expense", categoryId }], [rule]);
    expect(choose("kids")).toEqual({ drafts: [], corrections: [{ id: "r1", categoryId: "kids" }] });
    expect(choose("toys")).toEqual({ drafts: [], corrections: [] });
  });

  it("prefers the more specific of two learned rules", () => {
    const base = { match_type: "prefix", priority: LEARNED_RULE_PRIORITY, is_active: true, account_id: null, transaction_type: "expense", merchant_name: null };
    const rules = [
      { ...base, id: "short", normalized_pattern: "amazon", category_id: "shopping", created_at: "2026-01-01" },
      { ...base, id: "long", normalized_pattern: "amazon prime", category_id: "subscriptions", created_at: "2026-02-01" },
    ] as TransactionRule[];
    expect(matchTransactionRule({ title: "AMAZON PRIME 123", accountId: "a", type: "expense" }, rules)?.ruleId).toBe("long");
  });
});
