import { QueryObserver } from "@tanstack/react-query";

import { createTestQueryClient } from "../../test/utils/query-client";
import { invalidateHouseholdData, refetchHouseholdData } from "./query-invalidation";

describe("invalidateHouseholdData", () => {
  it("invalidates every household and money query key", () => {
    const invalidateQueries = jest.fn();
    const queryClient = { invalidateQueries };

    // a mutation that awaits or returns it must not wait for the refetches
    expect(invalidateHouseholdData(queryClient as any)).toBeUndefined();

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

describe("refetchHouseholdData", () => {
  it("waits for the refetches, and still resolves when one fails", async () => {
    const client = createTestQueryClient();
    let answer!: (value: string) => void;
    const accounts = jest.fn().mockResolvedValueOnce("old").mockReturnValueOnce(new Promise((done) => (answer = done)));
    const categories = jest.fn().mockResolvedValueOnce("old").mockRejectedValueOnce(new Error("offline"));
    const stops = [
      new QueryObserver(client, { queryKey: ["accounts", "h1"], queryFn: accounts }).subscribe(() => {}),
      new QueryObserver(client, { queryKey: ["categories", "h1"], queryFn: categories }).subscribe(() => {}),
    ];
    const settle = () => new Promise((done) => setTimeout(done, 20));
    await settle();

    const finished = jest.fn();
    const refresh = refetchHouseholdData(client).then(finished);
    await settle();
    expect(client.getQueryState(["categories", "h1"])?.status).toBe("error");
    expect(finished).not.toHaveBeenCalled();

    answer("new");
    await refresh;
    expect(client.getQueryData(["accounts", "h1"])).toBe("new");
    stops.forEach((stop) => stop());
    client.clear();
  });
});
