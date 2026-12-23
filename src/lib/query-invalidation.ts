import type { QueryClient } from "@tanstack/react-query";

const HOUSEHOLD_QUERY_KEYS = [
  ["session"],
  ["my-households"],
  ["accounts"],
  ["accounts-with-balances"],
  ["transactions"],
  ["transaction-movements"],
  ["categories"],
  ["category-budgets"],
  ["attachments"],
  ["recurring-transactions"],
  ["recurring-expenses"],
  ["recurring-expense-matches"],
  ["income-sources"],
  ["saving-pots"],
  ["saving-pot-balances"],
  ["saving-pot-accounts"],
  ["household-members"],
  ["household-member-details"],
  ["household-invitations"],
  ["my-household-invitations"],
  ["monthly-budget"],
  ["monthly-budget-runs"],
  ["monthly-budget-income-inputs"],
  ["planned-items"],
  ["planned-items-preview"],
  ["planned-items-resolved"],
  ["planned-item-matches"],
  ["planned-items-occurrences-all"],
  ["monthly-budget-periods"],
  ["notifications"],
  ["replenishments"],
  ["transaction-effective-amounts"],
  ["transaction-tags"],
  ["transaction-tag-summaries"],
  ["transaction-tag-transactions"],
  ["transaction-tag-ids"],
  ["transaction-reimbursements"],
  ["reimbursement-income-link"],
  ["dashboard"],
  ["transaction-movements-summary"],
  ["transaction-allocations-bulk"],
  ["notification-capture", "pending"],
  ["dashboard-home-config"],
] as const;

/** Resolves when the queries on screen have refetched, also when some fail. */
export async function refetchHouseholdData(queryClient: QueryClient): Promise<void> {
  await Promise.all(
    HOUSEHOLD_QUERY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey: [...queryKey] })),
  );
}

/** For mutations: returns nothing, so none of them waits for the refetches. */
export function invalidateHouseholdData(queryClient: QueryClient): void {
  void refetchHouseholdData(queryClient);
}
