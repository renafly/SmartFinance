import { TransactionImportRepository } from './transaction-import.repository';
import type { ImportTransactionCandidate } from '@/features/transaction-import';

function createQuery(result: { data?: unknown; error?: unknown }) {
  const query: Record<string, jest.Mock> = {};
  ['select', 'eq', 'gte', 'lte', 'lt', 'order', 'limit', 'or', 'is', 'in', 'insert', 'update', 'delete', 'single'].forEach((method) => {
    query[method] = jest.fn(() => query);
  });
  query.then = jest.fn((resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: result.data ?? null, error: result.error ?? null })));
  return query;
}

function createClient(options: { rpcResult?: { data?: unknown; error?: unknown }; tableResult?: { data?: unknown; error?: unknown } } = {}) {
  const query = createQuery(options.tableResult ?? {});
  const client = {
    from: jest.fn(() => query),
    rpc: jest.fn(async () => ({ data: options.rpcResult?.data ?? null, error: options.rpcResult?.error ?? null })),
  };
  return { client, query, repo: new TransactionImportRepository(client as never) };
}

const TR = '3f2b8c1e-5d4a-4e7b-9c6d-2a1f0e9b8c7d';

const candidate: ImportTransactionCandidate = {
  sourceRow: 2, title: 'LIDL AGRADECE', amount: 5.07, type: 'expense', transactionDate: '2026-12-06', notes: null,
  categoryName: 'Groceries', categoryId: 'cat-1', investment: false, sourceFingerprint: 'tr|2026-12-06|5.07|expense|lidl agradece|18331.16',
};

describe('TransactionImportRepository', () => {
  it('imports through the import_statement_batch RPC', async () => {
    const { client, repo } = createClient({ rpcResult: { data: 1 } });
    await expect(repo.importRows('batch-1', [candidate], 'inv-1')).resolves.toEqual({ data: 1, error: null });
    expect(client.rpc).toHaveBeenCalledWith('import_statement_batch', {
      p_batch_id: 'batch-1',
      p_rows: [{ source_row: 2, fingerprint: candidate.sourceFingerprint, title: 'LIDL AGRADECE', notes: null, amount: 5.07, type: 'expense', transaction_date: '2026-12-06', category_id: 'cat-1', investment: false, pair_transaction_id: null, counterpart_account_id: null }],
      p_investment_account_id: 'inv-1',
    });
    expect(client.from).not.toHaveBeenCalled();
  });

  it('returns the RPC error when the import fails', async () => {
    const error = { message: 'already_imported' };
    const { repo } = createClient({ rpcResult: { error } });
    await expect(repo.importRows('batch-1', [candidate], null)).resolves.toEqual({ data: null, error });
  });

  it('undoes an import through the rollback_import_batch RPC', async () => {
    const { client, repo } = createClient({ rpcResult: { data: 3 } });
    await expect(repo.rollbackBatch('batch-1')).resolves.toEqual({ data: 3, error: null });
    expect(client.rpc).toHaveBeenCalledWith('rollback_import_batch', { p_batch_id: 'batch-1' });
  });

  it('includes transfer legs and replenished expenses in duplicate candidates', async () => {
    const { query, repo } = createClient({ tableResult: { data: [
      { id: 't1', account_id: 'cgd', original_account_id: TR, title: 'Pet food', amount: '112.47', type: 'expense', transaction_date: '2026-12-08T00:00:00+00:00', import_fingerprint: null },
    ] } });
    const result = await repo.listDuplicateCandidates('hh-1', TR, '2026-11-28', '2026-12-16');
    expect(query.or).toHaveBeenCalledWith(`account_id.eq.${TR},original_account_id.eq.${TR}`);
    expect(query.is).not.toHaveBeenCalled();
    // `to` is an inclusive calendar day: a manual entry late on that day must still be found.
    expect(query.gte).toHaveBeenCalledWith('transaction_date', '2026-11-28');
    expect(query.lt).toHaveBeenCalledWith('transaction_date', '2026-12-17');
    expect(query.lte).not.toHaveBeenCalled();
    expect(query.eq).not.toHaveBeenCalledWith('account_id', TR);
    expect(result.data).toEqual([{ id: 't1', accountId: 'cgd', originalAccountId: TR, title: 'Pet food', amount: 112.47, type: 'expense', transactionDate: '2026-12-08T00:00:00+00:00', importFingerprint: null }]);
  });

  it('refuses an account id that is not a UUID before building the filter', async () => {
    const { client, repo } = createClient({ tableResult: { data: [] } });
    const result = await repo.listDuplicateCandidates('hh-1', 'tr,household_id.neq.x', '2026-11-28', '2026-12-16');
    expect(result.error).toEqual(expect.objectContaining({ message: 'invalid_account_id' }));
    expect(client.from).not.toHaveBeenCalled();
  });

  it('lists confirmed replenishment runs that covered the account', async () => {
    const { client, query, repo } = createClient({ tableResult: { data: [
      { id: 'run-1', title: 'Dezembro', confirmed_at: '2026-12-10T10:00:00Z',
        sources: [{ pot_id: null, resolved_account_id: 'cgd', amount: '284.98' }],
        transactions: [{ account_id: 'tr', amount: '284.98', new_sources: [{ source_type: 'account', account_id: 'cgd', pot_id: null, amount: 284.98 }] }] },
      { id: 'run-2', title: null, confirmed_at: '2026-12-11T10:00:00Z', sources: [], transactions: [] },
    ] } });
    const result = await repo.listRepositionRuns('hh-1', 'tr', '2026-11-24', '2026-12-20');
    expect(client.from).toHaveBeenCalledWith('replenishment_runs');
    expect(query.eq).toHaveBeenCalledWith('household_id', 'hh-1');
    expect(query.eq).toHaveBeenCalledWith('status', 'confirmed');
    expect(query.eq).toHaveBeenCalledWith('transactions.account_id', 'tr');
    expect(query.gte).toHaveBeenCalledWith('confirmed_at', '2026-11-24');
    expect(query.lt).toHaveBeenCalledWith('confirmed_at', '2026-12-21');
    expect(query.lte).not.toHaveBeenCalled();
    expect(result.data).toEqual([{ runId: 'run-1', runTitle: 'Dezembro', confirmedAt: '2026-12-10T10:00:00Z',
      sources: [{ pot_id: null, resolved_account_id: 'cgd', amount: 284.98 }],
      transactions: [{ account_id: 'tr', amount: 284.98, new_sources: [{ source_type: 'account', account_id: 'cgd', pot_id: null, amount: 284.98 }] }] }]);
  });
});
