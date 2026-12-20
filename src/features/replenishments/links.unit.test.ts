import { defaultLinkAmount, replenishmentErrorKey, summarizeExpense, summarizeLeg } from "./links";

describe("summarizeExpense", () => {
  it("tracks partial replenishment (scenario E: 200 now, 300 later)", () => {
    expect(summarizeExpense(500, [{ amount: 200 }])).toEqual({ replenishable: 500, replenished: 200, outstanding: 300, percent: 40 });
    expect(summarizeExpense(500, [{ amount: 200 }, { amount: 300 }])).toEqual({
      replenishable: 500,
      replenished: 500,
      outstanding: 0,
      percent: 100,
    });
  });

  it("adds cents exactly and only shows 100% when fully replenished", () => {
    const summary = summarizeExpense(0.3, [{ amount: 0.1 }, { amount: 0.1 }]);
    expect(summary.replenished).toBe(0.2);
    expect(summary.outstanding).toBe(0.1);
    expect(summarizeExpense(100, [{ amount: 99.99 }]).percent).toBe(99);
  });

  it("handles a fully reimbursed expense (nothing to replenish)", () => {
    expect(summarizeExpense(0, [])).toEqual({ replenishable: 0, replenished: 0, outstanding: 0, percent: 0 });
  });
});

describe("summarizeLeg", () => {
  it("counts allocations and routings against the transfer (scenario F)", () => {
    expect(summarizeLeg(500, [{ amount: 200 }, { amount: 150 }], [{ amount: 100 }])).toEqual({
      amount: 500,
      allocated: 450,
      unallocated: 50,
      linkCount: 3,
    });
  });
});

describe("defaultLinkAmount", () => {
  it("pre-fills the smaller of what is owed and what is left (scenario I: excess stays on the transfer)", () => {
    expect(defaultLinkAmount(500, 600)).toBe(500);
    expect(defaultLinkAmount(500, 120.5)).toBe(120.5);
    expect(defaultLinkAmount(0, 100)).toBe(0);
  });
});

describe("replenishmentErrorKey", () => {
  it("maps server error codes and ignores unknown errors", () => {
    expect(replenishmentErrorKey({ message: "inbound_over_allocated" })).toBe("inbound_over_allocated");
    expect(replenishmentErrorKey(new Error("replenishment_links_exist"))).toBe("replenishment_links_exist");
    expect(replenishmentErrorKey({ message: "network down" })).toBeNull();
    expect(replenishmentErrorKey(null)).toBeNull();
  });
});
