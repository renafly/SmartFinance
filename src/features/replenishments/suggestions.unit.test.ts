import { suggestReplenishment, type SuggestionExpense } from "./suggestions";

const leg = (over: Partial<Parameters<typeof suggestReplenishment>[0]["leg"]> = {}) => ({
  unallocated: 500, title: "Transfer", transactionDate: "2026-12-20", sourceAccountId: "savings", ...over,
});
const expense = (id: string, outstanding: number, over: Partial<SuggestionExpense> = {}): SuggestionExpense => ({
  id, title: `Expense ${id}`, transactionDate: "2026-12-10", outstanding, ...over,
});
const run = (input: Partial<Parameters<typeof suggestReplenishment>[0]>) =>
  suggestReplenishment({ leg: leg(), expenses: [], usualSourceAccountIds: new Set(), rejectedKeys: new Set(), ...input });

describe("suggestReplenishment", () => {
  it("is high for one exact amount from the usual savings account (scenario A)", () => {
    const result = run({ expenses: [expense("holiday", 500), expense("other", 80)], usualSourceAccountIds: new Set(["savings"]) });
    expect(result).toMatchObject({ confidence: "high", score: 4, key: "holiday", allocations: [{ expenseId: "holiday", amount: 500 }] });
    expect(result!.reasons).toEqual(["exact_amount", "usual_source"]);
  });

  it("is only possible for an exact amount without any other evidence", () => {
    expect(run({ expenses: [expense("holiday", 500)] })).toMatchObject({ confidence: "possible", score: 3 });
  });

  it("finds expenses that add up exactly (scenario F: 200 + 150 + 150)", () => {
    const result = run({ expenses: [expense("holiday", 200), expense("gifts", 150), expense("house", 150), expense("noise", 999)] });
    expect(result).toMatchObject({ confidence: "possible", key: "gifts,holiday,house" });
    expect(result!.allocations.reduce((sum, a) => sum + a.amount, 0)).toBe(500);
  });

  it("lowers confidence when two options fit equally (similar amounts)", () => {
    const result = run({ expenses: [expense("a", 500), expense("b", 500)], usualSourceAccountIds: new Set(["savings"]) });
    expect(result).toMatchObject({ confidence: "possible", score: 2 });
    expect(result!.reasons).toContain("ambiguous");
  });

  it("falls back to oldest first, capped by what each still needs (partial, scenario E)", () => {
    const result = run({
      leg: leg({ unallocated: 300 }),
      expenses: [expense("new", 400, { transactionDate: "2026-12-15" }), expense("old", 250, { transactionDate: "2026-12-01" })],
    });
    expect(result!.allocations).toEqual([{ expenseId: "old", amount: 250 }, { expenseId: "new", amount: 50 }]);
    expect(result!.confidence).toBe("unrelated");
  });

  it("never offers a rejected suggestion again", () => {
    const result = run({ expenses: [expense("holiday", 500), expense("other", 500, { transactionDate: "2026-12-11" })], rejectedKeys: new Set(["holiday"]) });
    expect(result!.key).not.toBe("holiday");
  });

  it("counts a shared word in the descriptions", () => {
    const result = run({ leg: leg({ title: "Reposicao ferias Algarve" }), expenses: [expense("trip", 500, { title: "Hotel Algarve" })] });
    expect(result!.reasons).toContain("similar_title");
    expect(result!.score).toBe(4);
  });

  it("ignores expenses outside the window and returns nothing when there is nothing to repay", () => {
    expect(run({ expenses: [expense("ancient", 500, { transactionDate: "2026-09-01" })] })).toBeNull();
    expect(run({ leg: leg({ unallocated: 0 }), expenses: [expense("x", 10)] })).toBeNull();
  });

  it("adds cents exactly (0.10 + 0.20 = 0.30)", () => {
    const result = run({ leg: leg({ unallocated: 0.3 }), expenses: [expense("a", 0.1), expense("b", 0.2)] });
    expect(result).toMatchObject({ key: "a,b" });
  });
});
