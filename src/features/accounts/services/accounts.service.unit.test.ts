import { accountsRepository } from "@/repositories/accounts.repository";

import { accountsService } from "./accounts.service";

jest.mock("@/repositories/accounts.repository", () => ({
  accountsRepository: { listWithBalances: jest.fn(), listForHousehold: jest.fn() },
}));

const repository = jest.mocked(accountsRepository);

it("adds the columns the balances view lacks, archived state included", async () => {
  repository.listWithBalances.mockResolvedValue({ data: [{ id: "a", current_balance: 5 }, { id: "b", current_balance: 7 }] as any, error: null });
  repository.listForHousehold.mockResolvedValue({
    data: [{ id: "b", owner_profile_id: "u", category_id: "c", created_at: "2026-01-01", is_archived: true }] as any,
    error: null,
  });

  expect(await accountsService.getAccountsWithBalances("h")).toEqual([
    { id: "a", current_balance: 5, owner_profile_id: null, category_id: null, created_at: null, is_archived: false },
    { id: "b", current_balance: 7, owner_profile_id: "u", category_id: "c", created_at: "2026-01-01", is_archived: true },
  ]);
  // Archived accounts have to be asked for, or they would all look active.
  expect(repository.listForHousehold).toHaveBeenCalledWith("h", true);
});
