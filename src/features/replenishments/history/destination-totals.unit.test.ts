import { destinationTotals } from "./destination-totals";

const label = (source: { source_type: string; account_id: string | null; pot_id: string | null }) =>
  source.source_type === "pot" ? `pot ${source.pot_id}` : (source.account_id ?? "");

const tx = (
  accountId: string,
  accountName: string,
  amount: number,
  sources: { source_type: string; account_id: string | null; pot_id: string | null; amount: number }[] | null,
) => ({ account_id: accountId, account: { id: accountId, name: accountName }, amount, new_sources: sources });

describe("destinationTotals", () => {
  it("adds up what each replenished account received, split by source", () => {
    const result = destinationTotals(
      [
        tx("tr", "Trade Republic", 66.08, [{ source_type: "account", account_id: "natak", pot_id: null, amount: 66.08 }]),
        tx("t212", "Trading 212", 57.94, [{ source_type: "account", account_id: "bebe", pot_id: null, amount: 57.94 }]),
        tx("t212", "Trading 212", 9, [{ source_type: "account", account_id: "activo", pot_id: null, amount: 9 }]),
        tx("t212", "Trading 212", 30, [
          { source_type: "account", account_id: "bebe", pot_id: null, amount: 20 },
          { source_type: "pot", account_id: null, pot_id: "casa", amount: 10 },
        ]),
      ],
      label,
    );

    expect(result).toEqual([
      {
        accountId: "t212",
        accountName: "Trading 212",
        amount: 96.94,
        bySource: [
          { label: "bebe", amount: 77.94 },
          { label: "pot casa", amount: 10 },
          { label: "activo", amount: 9 },
        ],
      },
      {
        accountId: "tr",
        accountName: "Trade Republic",
        amount: 66.08,
        bySource: [{ label: "natak", amount: 66.08 }],
      },
    ]);
  });

  it("keeps cent-exact totals", () => {
    const [only] = destinationTotals(
      [tx("a", "A", 0.1, null), tx("a", "A", 0.2, null)],
      label,
    );
    expect(only.amount).toBe(0.3);
    expect(only.bySource).toEqual([]);
  });
});
