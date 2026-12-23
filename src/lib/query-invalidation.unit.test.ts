import { invalidateHouseholdData } from "./query-invalidation";

describe("invalidateHouseholdData", () => {
  it("invalidates every household and money query key", () => {
    const invalidateQueries = jest.fn();
    const queryClient = { invalidateQueries };

    invalidateHouseholdData(queryClient as any);

    expect(invalidateQueries).toHaveBeenCalledTimes(43);
    expect(invalidateQueries.mock.calls.map(([arg]) => arg)).toEqual([
      { queryKey: ["session"] },
      { queryKey: ["my-households"] },
      { queryKey: ["accounts"] },
      { queryKey: ["accounts-with-balances"] },
      { queryKey: ["transactions"] },
      { queryKey: ["transaction-movements"] },
      { queryKey: ["categories"] },
      { queryKey: ["category-budgets"] },
      { queryKey: ["attachments"] },
      { queryKey: ["recurring-transactions"] },
      { queryKey: ["recurring-expenses"] },
      { queryKey: ["recurring-expense-matches"] },
      { queryKey: ["income-sources"] },
      { queryKey: ["saving-pots"] },
      { queryKey: ["saving-pot-balances"] },
      { queryKey: ["saving-pot-accounts"] },
      { queryKey: ["household-members"] },
      { queryKey: ["household-member-details"] },
      { queryKey: ["household-invitations"] },
      { queryKey: ["my-household-invitations"] },
      { queryKey: ["monthly-budget"] },
      { queryKey: ["monthly-budget-runs"] },
      { queryKey: ["monthly-budget-income-inputs"] },
      { queryKey: ["planned-items"] },
      { queryKey: ["planned-items-preview"] },
      { queryKey: ["planned-items-resolved"] },
      { queryKey: ["planned-item-matches"] },
      { queryKey: ["planned-items-occurrences-all"] },
      { queryKey: ["monthly-budget-periods"] },
      { queryKey: ["notifications"] },
      { queryKey: ["replenishments"] },
      { queryKey: ["transaction-effective-amounts"] },
      { queryKey: ["transaction-tags"] },
      { queryKey: ["transaction-tag-summaries"] },
      { queryKey: ["transaction-tag-transactions"] },
      { queryKey: ["transaction-tag-ids"] },
      { queryKey: ["transaction-reimbursements"] },
      { queryKey: ["reimbursement-income-link"] },
      { queryKey: ["dashboard"] },
      { queryKey: ["transaction-movements-summary"] },
      { queryKey: ["transaction-allocations-bulk"] },
      { queryKey: ["notification-capture", "pending"] },
      { queryKey: ["dashboard-home-config"] },
    ]);
  });
});
