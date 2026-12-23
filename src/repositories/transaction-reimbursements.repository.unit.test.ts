import { TransactionReimbursementsRepository } from "./transaction-reimbursements.repository";

type Page = { data: { transaction_id: string }[] | null; error: Error | null };

function createRepository(answer: (from: number, to: number) => Page) {
  const query: Record<string, jest.Mock> = {};
  ["select", "eq", "neq", "order"].forEach((method) => {
    query[method] = jest.fn(() => query);
  });
  query.range = jest.fn((from: number, to: number) => Promise.resolve(answer(from, to)));
  // the API answers a request without a range with its first 1,000 rows
  query.then = jest.fn((resolve: (value: Page) => unknown) => Promise.resolve(resolve(answer(0, 999))));

  return { query, repository: new TransactionReimbursementsRepository({ from: jest.fn(() => query) } as any) };
}

describe("TransactionReimbursementsRepository.listEffectiveAmountsForHousehold", () => {
  it.each([0, 999, 1000, 2001])("loads all %i rows once, in a stable order", async (count) => {
    const rows = Array.from({ length: count }, (_, index) => ({ transaction_id: `t${index}` }));
    const { query, repository } = createRepository((from, to) => ({ data: rows.slice(from, to + 1), error: null }));

    await expect(repository.listEffectiveAmountsForHousehold("household-1")).resolves.toEqual({
      data: rows,
      error: null,
    });
    expect(query.eq).toHaveBeenCalledWith("household_id", "household-1");
    expect(query.neq).toHaveBeenCalledWith("reimbursed_total", 0);
    expect(query.order).toHaveBeenCalledWith("transaction_id");
  });

  it("returns the error, not a partial list, when a later page fails", async () => {
    const error = new Error("offline");
    const { repository } = createRepository((from) =>
      from === 0
        ? { data: Array.from({ length: 1000 }, (_, index) => ({ transaction_id: `t${index}` })), error: null }
        : { data: null, error },
    );

    await expect(repository.listEffectiveAmountsForHousehold("household-1")).resolves.toEqual({ data: null, error });
  });
});
