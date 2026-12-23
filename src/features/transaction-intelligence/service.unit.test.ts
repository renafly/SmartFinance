import {
  isGenericTransactionTitle,
  maskTransactionDescription,
  prepareTransactionIntelligenceRequest,
  requestTransactionIntelligence,
  stableAiItemId,
  type AiEnrichmentItem,
} from "./service";

const mockInvoke = jest.fn();
jest.mock("@/shared/lib/supabase/client", () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } },
}));

describe("transaction intelligence client policy", () => {
  it("masks long digit runs and IBAN-like values before sending descriptions", () => {
    expect(maskTransactionDescription("MB WAY PAG* 48392 PT50 0002 0123 1234 5678 9015 4")).toBe(
      "MB WAY PAG* ••• •••",
    );
  });

  it("requests only unresolved categories and generic descriptions", () => {
    const prepared = prepareTransactionIntelligenceRequest([
      {
        id: "c1",
        title: "Coffee",
        direction: "expense",
      },
      {
        id: "c2",
        title: "Pagamento",
        direction: "expense",
        categoryResolved: true,
      },
      {
        id: "c3",
        title: "Groceries",
        direction: "expense",
        manualCategoryOverride: true,
      },
    ]);

    expect(prepared.items.map((item) => item.id)).toEqual(["c1", "c2"]);
    expect(prepared.allowedKindsById.get("c1")).toEqual(new Set(["category"]));
    expect(prepared.allowedKindsById.get("c2")).toEqual(new Set(["description"]));
    expect(prepared.items[0]).toEqual({ id: "c1", description: "Coffee", direction: "expense", tasks: ["category"] });
  });

  it("recognizes generic transaction labels and derives stable UUID-shaped statement ids", () => {
    expect(isGenericTransactionTitle("Pagamento")).toBe(true);
    expect(isGenericTransactionTitle("Restaurant Lisboa")).toBe(false);
    expect(stableAiItemId("household:account:row:4")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(stableAiItemId("household:account:row:4")).toBe(stableAiItemId("household:account:row:4"));
  });

  it("sends no category question for generic titles and nothing for transfers to people", () => {
    const base = { direction: "expense" as const };
    const prepared = prepareTransactionIntelligenceRequest([
      { ...base, id: "g", title: "Pagamento" },
      { ...base, id: "t", title: "TRF P/ JOAO SILVA" },
      { ...base, id: "n", title: "LIDL", source: "candidate" },
    ]);
    expect(prepared.items).toEqual([
      { id: "g", description: "Pagamento", direction: "expense", tasks: ["description"] },
      { id: "n", description: "LIDL", direction: "expense", tasks: ["category"], candidateId: "n" },
    ]);
  });
});

describe("requestTransactionIntelligence", () => {
  const items = Array.from({ length: 45 }, (_, index): AiEnrichmentItem => ({
    id: `i${index}`, title: `Shop ${index}`, direction: "expense", source: "ephemeral",
  }));
  const request = (over: { signal?: AbortSignal } = {}) =>
    requestTransactionIntelligence({ householdId: "h", items, categories: [{ id: "c", name: "C", type: "expense" }], ...over });
  const answer = (_: string, { body }: any) => Promise.resolve({
    data: { suggestions: body.items.map((item: any) => ({ transaction_id: item.id, kind: "category", payload: { category_id: "c" }, confidence: "high" })) },
    error: null,
  });
  const failure = (detail: object) => Promise.resolve({
    data: null, error: Object.assign(new Error("http"), { context: { clone: () => ({ json: async () => detail }) } }),
  });

  afterEach(() => {
    mockInvoke.mockReset();
    jest.useRealTimers();
  });

  it("sends 20 rows at a time, one request after the other, without the category list", async () => {
    let running = 0;
    mockInvoke.mockImplementation(async (name, options) => {
      running += 1;
      expect(running).toBe(1);
      await Promise.resolve();
      running -= 1;
      return answer(name, options);
    });
    const result = await request();
    expect(mockInvoke.mock.calls.map(([, options]) => options.body.items.length)).toEqual([20, 20, 5]);
    expect(mockInvoke.mock.calls[0][1].body).not.toHaveProperty("categories");
    expect(result).toMatchObject({ incomplete: false });
    expect(result.suggestions).toHaveLength(45);
  });

  it("waits as long as Groq asks, then continues", async () => {
    jest.useFakeTimers();
    mockInvoke.mockImplementationOnce(() => failure({ error: "provider_rate_limited", retry_after: 7 })).mockImplementation(answer);
    const pending = request();
    await jest.advanceTimersByTimeAsync(6900);
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(200);
    expect((await pending).suggestions).toHaveLength(45);
  });

  it("keeps earlier suggestions when a later chunk fails, and fails when the first one does", async () => {
    mockInvoke.mockImplementationOnce(answer).mockImplementation(() => failure({ error: "daily_quota" }));
    const result = await request();
    expect(result.incomplete).toBe(true);
    expect(result.suggestions).toHaveLength(20);
    await expect(request()).rejects.toThrow("daily_quota");
  });
});
