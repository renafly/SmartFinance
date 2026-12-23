// Runs the real transaction-intelligence Edge Function against a fake Groq and a small in-memory database.
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const household = uuid(1);
const groceries = uuid(10);
const casa = uuid(12);

type Row = Record<string, any>;
let mockTables: Record<string, Row[]>;
let mockRpcCalls: { name: string; args: any }[];

const mockQuery = (table: string) => {
  let rows = mockTables[table] ?? [];
  const query: any = {
    select: () => query,
    update: () => query,
    eq: (column: string, value: unknown) => { rows = rows.filter((row) => row[column] === value); return query; },
    in: (column: string, values: unknown[]) => { rows = rows.filter((row) => values.includes(row[column])); return query; },
    gt: (column: string, value: string) => { rows = rows.filter((row) => row[column] > value); return query; },
    gte: (column: string, value: string) => { rows = rows.filter((row) => row[column] >= value); return query; },
    is: (column: string, value: unknown) => { rows = rows.filter((row) => (row[column] ?? null) === value); return query; },
    not: (column: string, _: string, value: unknown) => { rows = rows.filter((row) => (row[column] ?? null) !== value); return query; },
    order: () => query,
    limit: (count: number) => { rows = rows.slice(0, count); return query; },
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    upsert: async (added: Row[]) => { mockTables[table] = [...(mockTables[table] ?? []), ...added]; return { error: null }; },
    then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
  };
  return query;
};

jest.mock("npm:zod@4.4.3", () => jest.requireActual("zod"), { virtual: true });
jest.mock("npm:@supabase/supabase-js@2.108.2", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) },
    from: (table: string) => mockQuery(table),
    rpc: async (name: string, args: any) => {
      mockRpcCalls.push({ name, args });
      return { data: name !== "ai_provider_circuit_open", error: null };
    },
  }),
}), { virtual: true });

let handler: (req: unknown) => Promise<Response>;
const fetchMock = jest.fn();
const realFetch = global.fetch;
const env: Record<string, string> = {
  SUPABASE_URL: "http://x", SUPABASE_ANON_KEY: "a", SUPABASE_SERVICE_ROLE_KEY: "s", GROQ_API_KEY: "test-key",
};

beforeAll(() => {
  (global as any).Deno = { env: { get: (name: string) => env[name] }, serve: (fn: typeof handler) => { handler = fn; } };
  global.fetch = fetchMock as any;
  require("../../../supabase/functions/transaction-intelligence/index.ts");
});
afterAll(() => {
  delete (global as any).Deno;
  global.fetch = realFetch;
});
beforeEach(() => {
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  mockRpcCalls = [];
  mockTables = {
    user_ai_settings: [{ user_id: "user", ai_enabled: true, consent_at: "2026-12-01", mode: "shared" }],
    transactions: [{ id: uuid(100), household_id: household }],
    transaction_candidates: [{ id: uuid(200), household_id: household }],
    categories: [
      { id: groceries, household_id: household, name: "Groceries", type: "expense", parent_id: null, is_archived: false },
      { id: casa, household_id: household, name: "Casa", type: "expense", parent_id: null, is_archived: false },
      { id: uuid(13), household_id: household, name: "Wages", type: "income", parent_id: null, is_archived: true },
    ],
  };
});
afterEach(() => jest.restoreAllMocks());

const groqReply = (results: unknown[]) => fetchMock.mockResolvedValueOnce({
  ok: true, status: 200, headers: new Headers(),
  json: async () => ({ choices: [{ message: { content: JSON.stringify({ results }) } }], usage: { prompt_tokens: 700, completion_tokens: 60 } }),
});
const groqFailure = (status: number, headers = {}) => fetchMock.mockResolvedValueOnce({
  ok: false, status, headers: new Headers(headers), json: async () => ({ error: { code: "some_code", message: "secret prompt" } }),
});
const call = async (items: Row[], body: Row = {}) => {
  const response = await handler({
    method: "POST",
    headers: new Headers({ Authorization: "Bearer t" }),
    json: async () => ({ householdId: household, items, ...body }),
  });
  return { status: response.status, body: await response.json() };
};
const row = (id: number, description: string, over: Row = {}) => ({
  id: uuid(id), description, direction: "expense", tasks: ["category"], ephemeral: true, ...over,
});
const sentToGroq = (index = 0) => JSON.parse(fetchMock.mock.calls[index][1].body);

it("sends a compact prompt without ids, amounts or dates, and maps the answer back", async () => {
  groqReply([{ n: 1, category: 2, confidence: "high" }]);
  const result = await call([row(1, "LIDL 1", { amount: 12.34, date: "2026-12-01", accountType: "bank" })]);

  const request = sentToGroq();
  expect(request.messages[1].content).toBe(
    "expense categories:\n1|Casa\n2|Groceries\n\ntransactions:\n1|expense|category|LIDL 1",
  );
  expect(request).toMatchObject({ reasoning_effort: "low", include_reasoning: false });
  expect(result.body.suggestions).toEqual([
    { transaction_id: uuid(1), candidate_id: null, kind: "category", payload: { category_id: groceries }, confidence: "high" },
  ]);
});

it("marks the categories used often, without counting transfers, old rows or sending any past transaction", async () => {
  const today = new Date().toISOString();
  const past = (count: number, over: Row) => Array.from({ length: count }, () => ({
    household_id: household, title: "PAST SHOP", transfer_group_id: null, transaction_date: today, ...over,
  }));
  mockTables.transactions = [
    ...past(5, { category_id: groceries }),
    ...past(4, { category_id: casa }),
    ...past(9, { category_id: casa, transfer_group_id: uuid(300) }),
    ...past(9, { category_id: casa, transaction_date: "2020-01-01T00:00:00Z" }),
  ];
  groqReply([{ n: 1, category: 2, confidence: "high" }]);
  await call([row(1, "LIDL")]);
  const prompt = sentToGroq().messages[1].content;
  expect(prompt).toContain("1|Casa\n2|Groceries *\n");
  expect(prompt).not.toContain("PAST SHOP");
});

it("asks for a repeated merchant once, and not at all the next time", async () => {
  groqReply([{ n: 1, category: 2, confidence: "high" }]);
  const first = await call([row(1, "LIDL"), row(2, "Lidl")]);
  expect(first.body.suggestions).toHaveLength(2);
  const second = await call([row(3, "LIDL")]);
  expect(second.body.suggestions).toHaveLength(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("does not cache an item the model skipped, and caches an empty answer for a day", async () => {
  groqReply([{ n: 1, category: null, confidence: "possible" }]);
  await call([row(1, "ABC"), row(2, "DEF")]);
  const cache = mockTables.transaction_intelligence_cache;
  expect(cache).toHaveLength(1);
  expect(Date.parse(cache[0].expires_at) - Date.now()).toBeLessThanOrEqual(86400000);
});

it("accepts notification candidates and stores their suggestion", async () => {
  groqReply([{ n: 1, category: 2, confidence: "possible" }]);
  const result = await call([row(200, "LIDL", { candidateId: uuid(200), ephemeral: undefined })]);
  expect(result.status).toBe(200);
  const stored = mockRpcCalls.find((entry) => entry.name === "store_ai_transaction_suggestions")!.args.p_rows;
  expect(stored).toEqual([expect.objectContaining({ candidate_id: uuid(200), transaction_id: null })]);
});

it.each(["pending", "accepted"])("returns a stored %s suggestion again without asking", async (status) => {
  mockTables.transaction_suggestions = [{
    household_id: household, transaction_id: uuid(100), candidate_id: null, kind: "category", origin: "ai",
    status, payload: { category_id: casa }, confidence: "high",
  }];
  const result = await call([row(100, "LIDL", { ephemeral: undefined })]);
  expect(result.body.suggestions).toEqual([expect.objectContaining({ payload: { category_id: casa } })]);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("does not ask again after a rejection, nor for transfers to people", async () => {
  mockTables.transaction_suggestions = [{
    household_id: household, transaction_id: uuid(100), candidate_id: null, kind: "category", origin: "ai",
    status: "rejected", payload: { category_id: casa }, confidence: "high",
  }];
  const result = await call([row(100, "LIDL", { ephemeral: undefined }), row(1, "TRF P/ JOAO SILVA")]);
  expect(result).toEqual({ status: 200, body: { suggestions: [] } });
  expect(fetchMock).not.toHaveBeenCalled();
});

it("still understands the previous app version", async () => {
  groqReply([{ n: 1, category: 2, confidence: "high" }]);
  const result = await call([row(1, "LIDL", { tasks: undefined })], {
    tasks: ["category"], categories: [{ id: groceries, name: "Groceries", type: "expense" }],
  });
  expect(result.body.suggestions).toHaveLength(1);
});

it("passes on Groq's wait time, and a rate limit does not count as an outage", async () => {
  groqFailure(429, { "retry-after": "7" });
  expect(await call([row(1, "LIDL")])).toEqual({ status: 429, body: { error: "provider_rate_limited", retry_after: 7 } });
  expect(mockRpcCalls.some((entry) => entry.name === "record_ai_provider_outcome")).toBe(false);
});

it("logs failures without the prompt, and counts a timeout as an outage", async () => {
  fetchMock.mockRejectedValueOnce(Object.assign(new Error("timed out"), { name: "TimeoutError" }));
  expect((await call([row(1, "LIDL")])).body).toEqual({ error: "provider_unavailable" });
  expect(mockRpcCalls.find((entry) => entry.name === "record_ai_provider_outcome")!.args.p_success).toBe(false);

  groqFailure(400);
  expect((await call([row(1, "LIDL")])).status).toBe(422);
  const logged = JSON.stringify((console.error as jest.Mock).mock.calls);
  expect(logged).toContain("some_code");
  expect(logged).not.toMatch(/LIDL|secret/);
});

it("counts the tokens of a reply it cannot read", async () => {
  fetchMock.mockResolvedValueOnce({
    ok: true, status: 200, headers: new Headers(),
    json: async () => ({ choices: [{ message: { content: '{"results":[{' } }], usage: { prompt_tokens: 700, completion_tokens: 60 } }),
  });
  expect((await call([row(1, "LIDL")])).status).toBe(422);
  expect(mockRpcCalls.find((entry) => entry.name === "record_ai_usage")!.args).toMatchObject({ p_input_tokens: 700, p_output_tokens: 60 });
});

export {};
