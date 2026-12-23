import type { LinkTransaction } from "@/repositories/replenishments.repository";

import { buildExpenseFlow, buildTransferFlow, MAX_FLOW_DEPTH } from "./flow";

const tx = (id: string, accountId: string, type: "income" | "expense", amount: number, group: string | null = null): LinkTransaction => ({
  id,
  title: id,
  amount,
  type,
  transactionDate: "2026-12-01",
  accountId,
  transferGroupId: group,
});

// Plan §8: Savings A €300 + Savings B €200 → Current → Expense account → Holiday (€700, €500 repaid).
const transactions = new Map(
  [
    tx("t1-out", "savA", "expense", 300, "g1"),
    tx("t1-in", "cur", "income", 300, "g1"),
    tx("t2-out", "savB", "expense", 200, "g2"),
    tx("t2-in", "cur", "income", 200, "g2"),
    tx("t3-out", "cur", "expense", 500, "g3"),
    tx("t3-in", "exp", "income", 500, "g3"),
    tx("holiday", "exp", "expense", 700),
  ].map((t) => [t.id, t]),
);
const links = {
  allocations: [{ id: "a1", inboundLegId: "t3-in", expenseId: "holiday", expenseAccountId: "exp", amount: 500 }],
  routings: [
    { id: "r1", inboundLegId: "t1-in", outboundLegId: "t3-out", amount: 300 },
    { id: "r2", inboundLegId: "t2-in", outboundLegId: "t3-out", amount: 200 },
  ],
};

const byKey = (flow: ReturnType<typeof buildExpenseFlow>) => new Map(flow.nodes.map((n) => [n.key, n]));

describe("buildExpenseFlow", () => {
  it("walks back through the hub account to both sources (scenarios B and C)", () => {
    const flow = buildExpenseFlow("holiday", 700, { ...links, transactions });
    const nodes = byKey(flow);

    expect(nodes.get("a:savA:2")?.column).toBe(0);
    expect(nodes.get("a:savB:2")?.column).toBe(0);
    expect(nodes.get("a:cur:1")).toMatchObject({ column: 1, amount: 500 });
    expect(nodes.get("e:holiday")).toMatchObject({ column: 2, amount: 700, stub: { kind: "outstanding", amount: 200 } });
    expect(flow.edges).toEqual(
      expect.arrayContaining([
        { from: "a:cur:1", to: "e:holiday", amount: 500, transactionId: "t3-in" },
        { from: "a:savA:2", to: "a:cur:1", amount: 300, transactionId: "t1-in" },
        { from: "a:savB:2", to: "a:cur:1", amount: 200, transactionId: "t2-in" },
      ]),
    );
  });

  it("starts at the salary when an income paid for the first transfer", () => {
    const salary = tx("salary", "savA", "income", 2400);
    const flow = buildExpenseFlow("holiday", 700, {
      allocations: links.allocations,
      routings: [...links.routings, { id: "r3", inboundLegId: "salary", outboundLegId: "t1-out", amount: 300 }],
      transactions: new Map([...transactions, [salary.id, salary]]),
    });
    expect(byKey(flow).get("i:salary:3")).toMatchObject({ column: 0, amount: 300, income: salary });
    expect(flow.edges).toContainEqual({ from: "i:salary:3", to: "a:savA:2", amount: 300, transactionId: "salary" });
  });

  it("shows no stub when fully replenished and adds cents exactly", () => {
    const flow = buildExpenseFlow("e", 0.3, {
      transactions: new Map([tx("e", "exp", "expense", 0.3), tx("o", "s", "expense", 0.3, "g"), tx("i", "exp", "income", 0.3, "g")].map((t) => [t.id, t])),
      allocations: [
        { id: "a", inboundLegId: "i", expenseId: "e", expenseAccountId: "exp", amount: 0.1 },
        { id: "b", inboundLegId: "i", expenseId: "e", expenseAccountId: "exp", amount: 0.2 },
      ],
      routings: [],
    });
    expect(byKey(flow).get("e:e")).toMatchObject({ amount: 0.3, stub: undefined });
  });

  it("returns an empty flow for an unknown expense", () => {
    expect(buildExpenseFlow("missing", 10, { ...links, transactions })).toEqual({ nodes: [], edges: [] });
  });
});

describe("buildTransferFlow", () => {
  it("follows the money forward and marks what is left unallocated", () => {
    const flow = buildTransferFlow("t3-in", {
      transactions,
      allocations: [{ ...links.allocations[0], amount: 400 }],
      routings: links.routings,
    });
    const nodes = byKey(flow);
    expect(nodes.get("a:cur:0")?.column).toBe(0);
    expect(nodes.get("a:exp:1")).toMatchObject({ column: 1, amount: 500, stub: { kind: "unallocated", amount: 100 } });
    expect(nodes.get("e:holiday")).toMatchObject({ column: 2, amount: 400 });
  });

  it("shows all standalone income as unallocated when opened as its own flow", () => {
    const salary = tx("salary", "current", "income", 2400);
    const flow = buildTransferFlow("salary", {
      transactions: new Map([[salary.id, salary]]),
      allocations: [],
      routings: [],
    });

    expect(flow.nodes).toEqual([
      expect.objectContaining({
        key: "a:current:1",
        amount: 2400,
        stub: { kind: "unallocated", amount: 2400 },
      }),
    ]);
    expect(flow.edges).toEqual([]);
  });

  it("stops at the depth limit when transfers go round in a circle", () => {
    const circle = new Map(
      [tx("ab-out", "A", "expense", 10, "ab"), tx("ab-in", "B", "income", 10, "ab"), tx("ba-out", "B", "expense", 10, "ba"), tx("ba-in", "A", "income", 10, "ba")].map(
        (t) => [t.id, t],
      ),
    );
    const flow = buildTransferFlow("ab-in", {
      transactions: circle,
      allocations: [],
      routings: [
        { id: "r1", inboundLegId: "ab-in", outboundLegId: "ba-out", amount: 10 },
        { id: "r2", inboundLegId: "ba-in", outboundLegId: "ab-out", amount: 10 },
      ],
    });
    expect(Math.max(...flow.nodes.map((n) => n.column))).toBe(MAX_FLOW_DEPTH);
  });
});
