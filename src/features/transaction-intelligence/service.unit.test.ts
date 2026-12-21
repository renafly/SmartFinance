import {
  isGenericTransactionTitle,
  maskTransactionDescription,
  prepareTransactionIntelligenceRequest,
  stableAiItemId,
} from "./service";

describe("transaction intelligence client policy", () => {
  it("masks long digit runs and IBAN-like values before sending descriptions", () => {
    expect(maskTransactionDescription("MB WAY PAG* 48392 PT50 0002 0123 1234 5678 9015 4")).toBe(
      "MB WAY PAG* ••• •••",
    );
  });

  it("requests only unresolved categories and generic descriptions", () => {
    const prepared = prepareTransactionIntelligenceRequest([
      {
        id: "c1",
        title: "Coffee",
        direction: "expense",
        amount: 2.345,
        date: "2026-12-01T10:00:00Z",
        accountType: "bank",
      },
      {
        id: "c2",
        title: "Pagamento",
        direction: "expense",
        amount: 12,
        date: "2026-12-02",
        accountType: "bank",
        categoryResolved: true,
      },
      {
        id: "c3",
        title: "Groceries",
        direction: "expense",
        amount: 20,
        date: "2026-12-03",
        accountType: "bank",
        manualCategoryOverride: true,
      },
    ]);

    expect(prepared.items.map((item) => item.id)).toEqual(["c1", "c2"]);
    expect(prepared.tasks).toEqual(["category", "description"]);
    expect(prepared.allowedKindsById.get("c1")).toEqual(new Set(["category"]));
    expect(prepared.allowedKindsById.get("c2")).toEqual(new Set(["description"]));
    expect(prepared.items[0].amount).toBe(2.35);
  });

  it("recognizes generic transaction labels and derives stable UUID-shaped statement ids", () => {
    expect(isGenericTransactionTitle("Pagamento")).toBe(true);
    expect(isGenericTransactionTitle("Restaurant Lisboa")).toBe(false);
    expect(stableAiItemId("household:account:row:4")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(stableAiItemId("household:account:row:4")).toBe(stableAiItemId("household:account:row:4"));
  });
});
