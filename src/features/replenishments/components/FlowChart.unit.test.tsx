import { render } from "@testing-library/react-native";

import { ThemeProvider } from "@/theme/ThemeProvider";

import { buildExpenseFlow } from "../flow";
import { FlowChart } from "./FlowChart";

jest.setTimeout(60000);

const leg = (id: string, accountId: string, type: "income" | "expense", amount: number, group: string | null) => ({
  id,
  title: id,
  amount,
  type,
  transactionDate: "2026-12-01",
  accountId,
  transferGroupId: group,
});

it("draws every node label and amount of a flow with an outstanding stub", async () => {
  const transactions = new Map(
    [leg("out", "savings", "expense", 300, "g"), leg("in", "current", "income", 300, "g"), leg("holiday", "current", "expense", 500, null)].map((t) => [
      t.id,
      t,
    ]),
  );
  const flow = buildExpenseFlow("holiday", 500, {
    transactions,
    allocations: [{ id: "a", inboundLegId: "in", expenseId: "holiday", expenseAccountId: "current", amount: 300 }],
    routings: [],
  });

  const view = await render(
    <ThemeProvider>
      <FlowChart flow={flow} label={(n) => n.expense?.title ?? `acct ${n.accountId} · Ana · Savings`} money={(v) => `€${v}`} onOpenTransaction={jest.fn()} />
    </ThemeProvider>,
  );

  // SVG text lands in TSpan `content` props, which getByText does not read.
  const tree = JSON.stringify(view.toJSON());
  for (const text of ["acct savings", "Ana · Savings", "holiday", "€300", "€500"]) expect(tree).toContain(`"${text}"`);
});

it("keeps many thin ribbons inside a tiny node's bar", async () => {
  // A €10,000 source dwarfs one that sends four cents, so its bar is clamped to 3px.
  const flow = {
    nodes: [
      { key: "big", column: 0, accountId: "big", amount: 10000 },
      { key: "small", column: 0, accountId: "small", amount: 0.04 },
      { key: "target", column: 1, accountId: "target", amount: 10000.04 },
    ],
    edges: [
      { from: "big", to: "target", amount: 10000, transactionId: "b" },
      ...[0, 1, 2, 3].map((i) => ({ from: "small", to: "target", amount: 0.01, transactionId: `s${i}` })),
    ],
  };
  const view = await render(
    <ThemeProvider>
      <FlowChart flow={flow} label={(n) => n.key} money={String} onOpenTransaction={jest.fn()} />
    </ThemeProvider>,
  );
  const all: any[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== "object") return;
    all.push(n);
    (n.children ?? []).forEach(walk);
  };
  walk(view.toJSON());
  const bars = all.filter((n) => n.type === "RNSVGRect" && n.props.width === 12);
  const bottom = Math.max(...bars.map((n) => n.props.y + n.props.height));
  const ys = all
    .filter((n) => n.type === "RNSVGPath")
    .flatMap((n) => (n.props.d as string).match(/-?\d+(\.\d+)?/g)!.map(Number).filter((_, i) => i % 2 === 1));
  expect(Math.max(...ys)).toBeLessThanOrEqual(bottom + 1e-6);
});
