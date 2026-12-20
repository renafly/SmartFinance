// In-memory stand-in for the supabase client: every read of a table returns its
// seeded rows (filters ignored -- one household), every insert is recorded per request.
const mockTables: Record<string, any[]> = {};
const mockInserts: Record<string, any[][]> = {};

jest.mock('@/shared/lib/supabase/client', () => {
  function builder(table: string) {
    let result: any = { data: mockTables[table] ?? [], error: null };
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      order: () => chain,
      range: () => chain,
      delete: () => chain,
      update: () => chain,
      insert: (rows: any[]) => {
        (mockInserts[table] ??= []).push(rows);
        result = { data: rows, error: null };
        return chain;
      },
      single: () => Promise.resolve({ data: result.data[0] ?? null, error: null }),
      maybeSingle: () => Promise.resolve({ data: result.data[0] ?? null, error: null }),
      then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
    };
    return chain;
  }
  return { supabase: { from: (table: string) => builder(table) } };
});

jest.mock('@/features/households/services/households.service', () => ({
  householdsService: {
    createHousehold: jest.fn(async (name: string) => ({ id: 'new-household', name })),
    setDefaultHousehold: jest.fn(),
  },
}));

import { householdBackupService } from './household-backup.service';

const base = { household_id: 'h1', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };

beforeEach(() => {
  for (const key of Object.keys(mockTables)) delete mockTables[key];
  for (const key of Object.keys(mockInserts)) delete mockInserts[key];
  Object.assign(mockTables, {
    households: [{ id: 'h1', name: 'Home' }],
    household_members: [{ user_id: 'u1', role: 'owner', profile: { email: 'a@example.test', full_name: 'A' } }],
    accounts: [
      { ...base, id: 'acc-a', name: 'Checking', type: 'checking', currency: 'EUR', initial_balance: 100 },
      { ...base, id: 'acc-b', name: 'Savings', type: 'savings', currency: 'EUR', initial_balance: 50 },
    ],
    categories: [{ ...base, id: 'cat-1', name: 'Food', type: 'expense' }, { ...base, id: 'cat-2', name: 'Home', type: 'expense' }],
    transactions: [
      { ...base, id: 'tx-1', account_id: 'acc-a', amount: 30, type: 'expense', title: 'Groceries', is_split: true, transaction_date: '2026-12-01', created_by: 'u1' },
    ],
    transaction_allocations: [
      { ...base, id: 'al-1', transaction_id: 'tx-1', source_type: 'account', account_id: 'acc-a', pot_id: null, amount: 20, sort_order: 0 },
      { ...base, id: 'al-2', transaction_id: 'tx-1', source_type: 'account', account_id: 'acc-b', pot_id: null, amount: 10, sort_order: 1 },
    ],
    transaction_splits: [
      { ...base, id: 'sp-1', transaction_id: 'tx-1', category_id: 'cat-1', amount: 25, notes: null, sort_order: 0 },
      { ...base, id: 'sp-2', transaction_id: 'tx-1', category_id: 'cat-2', amount: 5, notes: 'soap', sort_order: 1 },
    ],
    profiles: [{ id: 'u1', email: 'a@example.test', full_name: 'A' }],
  });
});

test('split transactions keep their funding allocations and category splits through export and import', async () => {
  const backup = await householdBackupService.exportHouseholdBackup('h1');
  const [transaction] = backup.transactions;
  expect(transaction.allocations).toEqual([
    { sourceType: 'account', accountKey: 'account_1', potKey: null, amount: 20, sortOrder: 0 },
    { sourceType: 'account', accountKey: 'account_2', potKey: null, amount: 10, sortOrder: 1 },
  ]);
  expect(transaction.splits?.map((split) => [split.categoryKey, split.amount])).toEqual([['category_1', 25], ['category_2', 5]]);

  // Survives the JSON file round-trip and parsing.
  const parsed = householdBackupService.parseBackup(JSON.parse(JSON.stringify(backup)));
  await householdBackupService.importHouseholdBackup(parsed, 'u1');

  const newTransactionId = mockInserts.transactions[0][0].id;
  const newAccountIds = mockInserts.accounts[0].map((row) => row.id);
  const newCategoryIds = mockInserts.categories[0].map((row) => row.id);

  // Both allocations go in one request so the deferred sum check sees them together.
  expect(mockInserts.transaction_allocations).toHaveLength(1);
  expect(mockInserts.transaction_allocations[0]).toEqual([
    expect.objectContaining({ household_id: 'new-household', transaction_id: newTransactionId, account_id: newAccountIds[0], amount: 20 }),
    expect.objectContaining({ household_id: 'new-household', transaction_id: newTransactionId, account_id: newAccountIds[1], amount: 10 }),
  ]);
  expect(mockInserts.transaction_splits[0]).toEqual([
    expect.objectContaining({ transaction_id: newTransactionId, category_id: newCategoryIds[0], amount: 25 }),
    expect.objectContaining({ transaction_id: newTransactionId, category_id: newCategoryIds[1], amount: 5, notes: 'soap' }),
  ]);
});

test('older backups without allocations or splits still import', async () => {
  const backup = await householdBackupService.exportHouseholdBackup('h1');
  const legacy = JSON.parse(JSON.stringify(backup));
  for (const transaction of legacy.transactions) {
    delete transaction.allocations;
    delete transaction.splits;
  }
  await householdBackupService.importHouseholdBackup(householdBackupService.parseBackup(legacy), 'u1');
  expect(mockInserts.transactions[0]).toHaveLength(1);
  expect(mockInserts.transaction_allocations).toBeUndefined();
  expect(mockInserts.transaction_splits).toBeUndefined();
});
