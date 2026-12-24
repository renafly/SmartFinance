import { buildBalanceSlices } from "./balance-slices";
import type { AccountWithBalance } from "./types";

const account = (id: string, type: string, current_balance: number | null) => ({ id, name: id, type, current_balance }) as AccountWithBalance;

const build = (accounts: AccountWithBalance[], potAccounts: string[] = []) =>
  buildBalanceSlices({
    accounts,
    pots: [{ id: "p1", name: "Trip" }],
    assignments: [...potAccounts, "not-visible"].map((account_id) => ({ pot_id: "p1", account_id })),
    typeLabel: (type) => type,
    potLabel: (name) => `Pot ${name}`,
  }).map(({ key, label, value, accounts: members }) => [key, label, value, members.map((item) => item.id)]);

describe("buildBalanceSlices", () => {
  it("adds up accounts by type, in the app's type order", () => {
    expect(build([account("s", "savings", 5), account("a", "bank", 10), account("b", "bank", 2.5)])).toEqual([
      ["type-bank", "bank", 12.5, ["a", "b"]],
      ["type-savings", "savings", 5, ["s"]],
    ]);
  });

  it("counts an account that backs a pot in the pot only", () => {
    expect(build([account("a", "bank", 10), account("s", "savings", 5)], ["s"])).toEqual([
      ["type-bank", "bank", 10, ["a"]],
      ["pot-p1", "Pot Trip", 5, ["s"]],
    ]);
  });

  it("counts debt as zero and leaves empty slices out", () => {
    expect(build([account("a", "bank", 10), account("b", "bank", -4), account("c", "credit_card", -50), account("d", "cash", null)])).toEqual([
      ["type-bank", "bank", 10, ["a", "b"]],
    ]);
  });
});
