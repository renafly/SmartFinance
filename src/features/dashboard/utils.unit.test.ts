import { excludePotAssignedAccounts } from "./utils";

describe("excludePotAssignedAccounts", () => {
  it("drops an account backing a pot, matching the Dashboard double-counting fix", () => {
    // e.g. a "savings"-type account assigned to an "Emergency Fund" pot --
    // its balance must only show up once (under the pot), not again under
    // the Savings Accounts total/bucket.
    const accounts = [
      { id: "s1", type: "savings" }, // backs a pot
      { id: "s2", type: "savings" }, // does not back a pot
      { id: "i1", type: "investment" },
    ];

    expect(
      excludePotAssignedAccounts(accounts, new Set(["s1"])).map((a) => a.id),
    ).toEqual(["s2", "i1"]);
  });

  it("accepts a plain iterable, not just a Set", () => {
    const accounts = [{ id: "a1", type: "bank" }, { id: "a2", type: "bank" }];
    expect(excludePotAssignedAccounts(accounts, ["a1"]).map((a) => a.id)).toEqual(["a2"]);
  });

  it("is a no-op when nothing is pot-assigned", () => {
    const accounts = [{ id: "a1", type: "bank" }, { id: "s1", type: "savings" }];
    expect(excludePotAssignedAccounts(accounts, new Set()).map((a) => a.id)).toEqual([
      "a1",
      "s1",
    ]);
  });
});
