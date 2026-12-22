import { buildLearnedRules, learnedRulePattern } from "./learned-rules";

describe("learned category rules", () => {
  it("keeps leading words and stops at reference numbers", () => {
    expect(learnedRulePattern("SP POLO CLUB")).toBe("sp polo club");
    expect(learnedRulePattern("WWW.AMAZON* VE8ES7345")).toBe("www amazon");
    expect(learnedRulePattern("SP 12345")).toBeNull();
    expect(learnedRulePattern("123 SHOP")).toBeNull();
  });

  it("skips patterns already covered by an active rule and duplicates", () => {
    const drafts = buildLearnedRules(
      [
        { title: "SP POLO CLUB", type: "expense", categoryId: "clothing" },
        { title: "sp polo club", type: "expense", categoryId: "sports" },
        { title: "CHICCO", type: "expense", categoryId: "kids" },
      ],
      [{ normalized_pattern: "chicco", transaction_type: "expense", is_active: true }],
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      pattern: "sp polo club",
      category_id: "clothing",
      match_type: "prefix",
      transaction_type: "expense",
    });
  });
});
