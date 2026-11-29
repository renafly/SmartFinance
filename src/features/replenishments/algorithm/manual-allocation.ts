// Manual ("per expense") distribution in the replenishment wizard: for each
// covered unit the user lists which account(s) fund it and how much of
// each. Pure and cents-based like the rest of the algorithm folder; the
// rows keep the amount as typed text so editing never fights the user.

import { parseAmountInput } from "@/features/transactions/utils/transaction-draft";

import { fromCents, toCents } from "./money";
import type { SettlementUnit, SettlementUnitSource } from "./settlement";

/** One "account + amount" line of a unit, as edited in the UI. */
export type ManualRow = { key: string; accountId: string; amount: string };

export type ManualIssue =
  | "missing_account"
  | "invalid_amount"
  | "duplicate_account"
  | "same_account"
  | "sum_mismatch";

/** Starting point for manual mode: the automatic result, grouped per unit. */
export function manualRowsFromAssignments(
  assignments: SettlementUnitSource[],
  newKey: () => string,
): Map<string, ManualRow[]> {
  const rows = new Map<string, ManualRow[]>();
  for (const assignment of assignments) {
    const list = rows.get(assignment.unitKey) ?? [];
    list.push({
      key: newKey(),
      accountId: assignment.sourceAccountId,
      amount: fromCents(assignment.amountCents).toFixed(2),
    });
    rows.set(assignment.unitKey, list);
  }
  return rows;
}

function rowCents(row: ManualRow): number | null {
  const amount = parseAmountInput(row.amount);
  return Number.isFinite(amount) && amount > 0 ? toCents(amount) : null;
}

/** What still blocks this unit's rows, in a stable order (empty = valid). */
export function manualRowIssues(
  rows: ManualRow[],
  unit: Pick<SettlementUnit, "accountId" | "amountCents">,
  excludedAccountIds: readonly string[],
): ManualIssue[] {
  const issues = new Set<ManualIssue>();
  const seen = new Set<string>();
  let totalCents = 0;

  for (const row of rows) {
    if (!row.accountId) issues.add("missing_account");
    else {
      if (seen.has(row.accountId)) issues.add("duplicate_account");
      seen.add(row.accountId);
      if (row.accountId === unit.accountId || excludedAccountIds.includes(row.accountId)) {
        issues.add("same_account");
      }
    }
    const cents = rowCents(row);
    if (cents === null) issues.add("invalid_amount");
    else totalCents += cents;
  }
  if (totalCents !== unit.amountCents) issues.add("sum_mismatch");

  const order: ManualIssue[] = ["missing_account", "invalid_amount", "duplicate_account", "same_account", "sum_mismatch"];
  return order.filter((issue) => issues.has(issue));
}

/**
 * The per-unit assignments the wizard confirms, or null while any unit is
 * missing rows or still has an issue.
 */
export function assignmentsFromManual(
  manual: Map<string, ManualRow[]>,
  units: SettlementUnit[],
  excludedAccountIds: readonly string[],
): SettlementUnitSource[] | null {
  const result: SettlementUnitSource[] = [];
  for (const unit of units) {
    const rows = manual.get(unit.unitKey) ?? [];
    if (manualRowIssues(rows, unit, excludedAccountIds).length > 0) return null;
    for (const row of rows) {
      result.push({
        unitKey: unit.unitKey,
        accountId: unit.accountId,
        sourceAccountId: row.accountId,
        amountCents: rowCents(row) as number,
      });
    }
  }
  return result;
}
