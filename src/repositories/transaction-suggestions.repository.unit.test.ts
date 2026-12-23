import { TransactionSuggestionsRepository } from "./transaction-suggestions.repository";

jest.mock("@/shared/lib/supabase/client", () => ({ supabase: {} }));

const input = {
  householdId: "h1",
  transactionId: "t1",
  kind: "replenishment" as const,
  key: "e1",
  payload: { allocations: [] },
  confidence: "high" as const,
  origin: "deterministic" as const,
  status: "rejected" as const,
  userId: "u1",
};

function setup({ insertError = null, updated = [{ id: "s1" }] }: { insertError?: Error | null; updated?: { id: string }[] } = {}) {
  const upsert = jest.fn(async () => ({ error: insertError }));
  const select = jest.fn(async () => ({ data: updated, error: null }));
  const filters: any = { select };
  filters.eq = jest.fn(() => filters);
  const update = jest.fn(() => filters);
  const repository = new TransactionSuggestionsRepository({ from: () => ({ upsert, update }) } as any);
  return { repository, upsert, update, filters };
}

describe("recordDecision", () => {
  it("creates the suggestion without a decision, then decides the pending row", async () => {
    const { repository, upsert, update, filters } = setup();
    expect((await repository.recordDecision(input)).error).toBeNull();

    const [row, options] = upsert.mock.calls[0] as unknown as [Record<string, unknown>, Record<string, unknown>];
    expect(row).not.toHaveProperty("status");
    expect(row).not.toHaveProperty("decided_by");
    expect(options).toMatchObject({ ignoreDuplicates: true });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: "rejected", decided_by: "u1" }));
    expect(filters.eq).toHaveBeenCalledWith("status", "pending");
  });

  it("reports a decision that was not saved", async () => {
    expect((await setup({ updated: [] }).repository.recordDecision(input)).error).toBeTruthy();

    const failed = setup({ insertError: new Error("denied") });
    expect((await failed.repository.recordDecision(input)).error).toBeTruthy();
    expect(failed.update).not.toHaveBeenCalled();
  });
});
