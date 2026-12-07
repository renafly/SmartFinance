// Per-source totals derived from per-unit assignments -- used when the
// replenishment is distributed per expense (manual-allocation.ts), where
// the amounts typed per source no longer apply.

import type { SettlementUnitSource } from "./settlement";

/** Cents per source account across all assignments. */
export function deriveSourceAmounts(assignments: SettlementUnitSource[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const assignment of assignments) {
    totals.set(assignment.sourceAccountId, (totals.get(assignment.sourceAccountId) ?? 0) + assignment.amountCents);
  }
  return totals;
}
