import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import fixture from '../statements/__fixtures__/trade-republic-2026-12.json';
import { useStatementImport } from './useStatementImport';

jest.mock('../services/extract-pdf-text', () => ({ extractPdfText: jest.fn() }));
jest.mock('@/lib/query-invalidation', () => ({ invalidateHouseholdData: jest.fn() }));
jest.mock('@/repositories/transaction-import.repository', () => ({
  transactionImportRepository: {
    listDuplicateCandidates: jest.fn(async () => ({ data: [], error: null })),
    listRepositionRuns: jest.fn(async () => ({ data: [], error: null })),
    listTransferCounterparts: jest.fn(async () => ({ data: [], error: null })),
    createBatch: jest.fn(),
    importRows: jest.fn(),
    rollbackBatch: jest.fn(),
  },
}));
jest.mock('@/repositories/transaction-automation.repository', () => ({
  transactionAutomationRepository: { listActiveRules: jest.fn(async () => ({ data: [], error: null })) },
}));
jest.mock('@/repositories', () => ({
  repositories: {
    transactions: { listCategorySuggestionHistory: jest.fn(async () => ({ data: [], error: null })) },
    categories: { listForHousehold: jest.fn(async () => ({ data: [], error: null })) },
  },
}));

const { extractPdfText } = jest.requireMock('../services/extract-pdf-text');
const { transactionImportRepository: repo } = jest.requireMock('@/repositories/transaction-import.repository');

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false, gcTime: 0 }, queries: { gcTime: 0 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('useStatementImport confirm retries', () => {
  beforeEach(() => {
    extractPdfText.mockResolvedValue(fixture.items);
    let batchCounter = 0;
    repo.createBatch.mockImplementation(async () => ({ data: { id: `batch-${++batchCounter}` }, error: null }));
  });

  async function analyzed() {
    const hook = await renderHook(() => useStatementImport({ householdId: 'hh', userId: 'user' }), { wrapper });
    await act(async () => {
      await hook.result.current.analyze({ file: {} as Blob, fileName: 'Extrato.pdf', accountId: 'tr' });
    });
    return hook;
  }

  it('reuses the batch only when retrying the same selection', async () => {
    const { result } = await analyzed();
    const ready = new Set(result.current.preview!.rows.filter((row) => row.status === 'ready' && !row.candidate!.investment).map((row) => row.sourceRow));
    repo.importRows.mockResolvedValueOnce({ data: null, error: { message: 'network_error' } });
    await act(async () => {
      await expect(result.current.confirm({ selectedRows: ready, investmentAccountId: null })).rejects.toBeTruthy();
    });

    // Same selection again: same batch (a lost response is answered idempotently by the RPC).
    repo.importRows.mockResolvedValueOnce({ data: null, error: { message: 'network_error' } });
    await act(async () => {
      await expect(result.current.confirm({ selectedRows: ready, investmentAccountId: null })).rejects.toBeTruthy();
    });
    expect(repo.createBatch).toHaveBeenCalledTimes(1);

    // A changed selection must not reuse the batch, or newly ticked rows could be silently dropped.
    const fewer = new Set([...ready].slice(1));
    repo.importRows.mockResolvedValueOnce({ data: fewer.size, error: null });
    await act(async () => {
      await result.current.confirm({ selectedRows: fewer, investmentAccountId: null });
    });
    expect(repo.createBatch).toHaveBeenCalledTimes(2);
    expect(repo.importRows.mock.calls[2][0]).toBe('batch-2');
  });
});

describe('useStatementImport unknown CSV', () => {
  it('asks for a column mapping, then previews readable rows and lists the rest as invalid', async () => {
    const csv = 'Date;Description;Amount\n01/12/2026;Coffee;-3,50\n;Total;-3,50';
    const { result } = await renderHook(() => useStatementImport({ householdId: 'hh', userId: 'user' }), { wrapper });
    await act(async () => {
      await result.current.analyze({ csv, fileName: 'bank.csv', accountId: 'acc' });
    });
    expect(result.current.preview).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.csvMappingRequest).toEqual({
      headers: ['Date', 'Description', 'Amount'],
      sample: { Date: '01/12/2026', Description: 'Coffee', Amount: '-3,50' },
      suggestion: { date: 'Date', title: 'Description', amount: 'Amount' },
    });

    await act(async () => {
      await result.current.analyze({ csv, fileName: 'bank.csv', accountId: 'acc', mapping: { columns: { date: 'Date', title: 'Description', amount: 'Amount' }, locale: { locale: 'pt-PT', dateOrder: 'dmy' } } });
    });
    expect(result.current.preview!.rows.map((row) => [row.sourceRow, row.status, row.candidate?.amount])).toEqual([[2, 'ready', 3.5], [3, 'invalid', undefined]]);
    expect(result.current.csvMappingRequest).not.toBeNull(); // still there to adjust the columns
  });
});
