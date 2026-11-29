import {
  assignmentsFromManual,
  manualRowIssues,
  manualRowsFromAssignments,
  type ManualRow,
} from "./manual-allocation";

const PRENDA = { unitKey: "t1", accountId: "saude", amountCents: 6415 };
const ECO = { unitKey: "t2", accountId: "saude", amountCents: 3000 };
const EXCLUDED = ["saude"];

let n = 0;
const newKey = () => `k${++n}`;
const row = (accountId: string, amount: string): ManualRow => ({ key: newKey(), accountId, amount });

describe("manualRowsFromAssignments", () => {
  it("groups the automatic result per unit, formatting cents as amounts", () => {
    const rows = manualRowsFromAssignments(
      [
        { unitKey: "t1", accountId: "saude", sourceAccountId: "activo", amountCents: 4000 },
        { unitKey: "t1", accountId: "saude", sourceAccountId: "bebe", amountCents: 2415 },
        { unitKey: "t2", accountId: "saude", sourceAccountId: "activo", amountCents: 3000 },
      ],
      newKey,
    );
    expect(rows.get("t1")?.map(({ accountId, amount }) => [accountId, amount])).toEqual([
      ["activo", "40.00"],
      ["bebe", "24.15"],
    ]);
    expect(rows.get("t2")?.map(({ accountId, amount }) => [accountId, amount])).toEqual([["activo", "30.00"]]);
  });
});

describe("manualRowIssues", () => {
  it("accepts rows that add up to the unit, with a decimal comma", () => {
    expect(manualRowIssues([row("activo", "40"), row("bebe", "24,15")], PRENDA, EXCLUDED)).toEqual([]);
  });

  it("flags a missing account and a non-positive or malformed amount", () => {
    expect(manualRowIssues([row("", "64.15")], PRENDA, EXCLUDED)).toEqual(["missing_account"]);
    expect(manualRowIssues([row("activo", "0")], PRENDA, EXCLUDED)).toEqual(["invalid_amount", "sum_mismatch"]);
    expect(manualRowIssues([row("activo", "12abc")], PRENDA, EXCLUDED)).toEqual(["invalid_amount", "sum_mismatch"]);
  });

  it("flags the same account twice", () => {
    expect(manualRowIssues([row("activo", "40"), row("activo", "24.15")], PRENDA, EXCLUDED)).toEqual([
      "duplicate_account",
    ]);
  });

  it("flags the unit's own account or any account being replenished", () => {
    expect(manualRowIssues([row("saude", "64.15")], PRENDA, EXCLUDED)).toEqual(["same_account"]);
    expect(manualRowIssues([row("other-target", "64.15")], PRENDA, ["saude", "other-target"])).toEqual([
      "same_account",
    ]);
  });

  it("flags a total that differs from the unit by even one cent", () => {
    expect(manualRowIssues([row("activo", "64.14")], PRENDA, EXCLUDED)).toEqual(["sum_mismatch"]);
  });

  it("flags a unit with no rows", () => {
    expect(manualRowIssues([], PRENDA, EXCLUDED)).toEqual(["sum_mismatch"]);
  });
});

describe("assignmentsFromManual", () => {
  it("turns valid rows into per-unit assignments, splitting a unit across accounts", () => {
    const manual = new Map([
      ["t1", [row("activo", "40"), row("bebe", "24,15")]],
      ["t2", [row("activo", "30")]],
    ]);
    expect(assignmentsFromManual(manual, [PRENDA, ECO], EXCLUDED)).toEqual([
      { unitKey: "t1", accountId: "saude", sourceAccountId: "activo", amountCents: 4000 },
      { unitKey: "t1", accountId: "saude", sourceAccountId: "bebe", amountCents: 2415 },
      { unitKey: "t2", accountId: "saude", sourceAccountId: "activo", amountCents: 3000 },
    ]);
  });

  it("returns null while any unit is invalid or has no rows", () => {
    expect(assignmentsFromManual(new Map([["t1", [row("activo", "64.15")]]]), [PRENDA, ECO], EXCLUDED)).toBeNull();
    expect(
      assignmentsFromManual(
        new Map([
          ["t1", [row("activo", "64.15")]],
          ["t2", [row("activo", "29.99")]],
        ]),
        [PRENDA, ECO],
        EXCLUDED,
      ),
    ).toBeNull();
  });
});
