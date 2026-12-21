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
      <FlowChart flow={flow} label={(n) => n.expense?.title ?? `acct ${n.accountId}`} money={(v) => `€${v}`} onOpenTransaction={jest.fn()} />
    </ThemeProvider>,
  );

  // SVG text lands in TSpan `content` props, which getByText does not read.
  const tree = JSON.stringify(view.toJSON());
  for (const text of ["acct savings", "holiday", "€300", "€500"]) expect(tree).toContain(`"${text}"`);
});
