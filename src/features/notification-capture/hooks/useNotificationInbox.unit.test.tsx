import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useNotificationInbox } from './useNotificationInbox';

const mockStorage = new Map<string, string>();
jest.mock('@/shared/lib/persistent-storage', () => ({
  getPersistentString: (key: string) => mockStorage.get(key) ?? null,
  setPersistentString: (key: string, value: string) => mockStorage.set(key, value),
}));

const mockCapture = {
  readCaptured: jest.fn(() => [{ packageName: 'pt.bank', title: 'Bank', text: 'out 5.07 EUR LIDL', postedAt: Date.now(), key: 'k1' }]),
  removeCaptured: jest.fn(),
  getStatus: jest.fn(() => ({ accessGranted: true, connectedAt: 1, lastEventAt: 1, captured: 1 })),
};
jest.mock('../../../../modules/kintally-notification-capture/src', () => ({
  get NotificationCapture() {
    return mockCapture;
  },
}));
jest.mock('../registry', () => ({
  notificationParsers: [{
    id: 'fake', version: 1, label: 'Fake', packages: ['pt.bank'],
    parse: (n: { text: string }) => {
      const m = /^(in|out) ([\d.]+) (\w+) (.+)$/.exec(n.text);
      return m ? { direction: m[1], amount: Number(m[2]), currency: m[3], title: m[4] } : null;
    },
  }],
}));
jest.mock('@/repositories/transaction-import.repository', () => ({
  transactionImportRepository: {
    listDuplicateCandidates: jest.fn(async () => ({ data: [], error: null })),
    listTransferCounterparts: jest.fn(async () => ({ data: [], error: null })),
    createBatch: jest.fn(async () => ({ data: { id: 'batch-1' }, error: null })),
    importRows: jest.fn(async () => ({ data: { imported: 1 }, error: null })),
    rollbackBatch: jest.fn(async () => ({ data: null, error: null })),
  },
}));
const mockAutomation = {
  listActiveRules: jest.fn(async () => ({ data: [], error: null })),
  replaceTags: jest.fn(async () => ({ data: 1, error: null as unknown })),
};
jest.mock('@/repositories/transaction-automation.repository', () => ({
  get transactionAutomationRepository() {
    return mockAutomation;
  },
}));
jest.mock('@/repositories', () => ({
  repositories: {
    transactions: {
      listCategorySuggestionHistory: jest.fn(async (_h: string, type: string) => ({
        data: type === 'expense'
          ? [1, 2].map((n) => ({ title: 'LIDL', account_id: 'acc', category_id: 'groceries', category: { name: 'Groceries' }, transaction_date: `2026-12-0${n}`, created_at: `2026-12-0${n}`, type: 'expense' }))
          : [],
        error: null,
      })),
    },
    categories: { listForHousehold: jest.fn(async () => ({ data: [{ id: 'groceries', name: 'Groceries' }], error: null })) },
  },
}));
jest.mock('@/lib/query-invalidation', () => ({ invalidateHouseholdData: jest.fn() }));
const mockMappings: { package_name: string; account_ref: string; account_id: string }[] = [];
const mockUpsertMapping = jest.fn(async (_h: string, key: string, accountId: string) => {
  const [package_name, account_ref = ''] = key.split('#');
  mockMappings.push({ package_name, account_ref, account_id: accountId });
  return { data: null, error: null };
});
type MockRow = Record<string, unknown> & { id: string; status: string; capture_id: string };
const mockRows: MockRow[] = [];
const mockRepo = {
  listMappings: jest.fn(async () => ({ data: [...mockMappings], error: null })),
  upsertMapping: mockUpsertMapping,
  uploadCandidates: jest.fn(async (rows: Record<string, unknown>[]) => {
    for (const row of rows) {
      if (!mockRows.some((r) => r.capture_id === row.capture_id)) {
        mockRows.push({ ...row, id: `row-${mockRows.length + 1}`, status: 'pending', created_by: 'u1', category_id: null, category_cleared: false, tag_ids: [], import_batch_id: null } as unknown as MockRow);
      }
    }
    return { data: null, error: null };
  }),
  listPendingCandidates: jest.fn(async () => ({ data: mockRows.filter((r) => r.status === 'pending'), error: null })),
  setCandidateStatus: jest.fn(async (ids: string[], status: string, batchId: string | null = null) => {
    for (const r of mockRows) if (ids.includes(r.id)) Object.assign(r, { status, import_batch_id: batchId });
    return { data: null, error: null };
  }),
  assignAccount: jest.fn(async () => ({ data: null, error: null })),
  updateCandidate: jest.fn(async (id: string, patch: Record<string, unknown>) => {
    Object.assign(mockRows.find((r) => r.id === id)!, patch);
    return { data: null, error: null };
  }),
  listBatchTransactions: jest.fn(async () => ({ data: [{ id: 'tx-a', import_source_row: 2 }, { id: 'tx-b', import_source_row: 3 }], error: null })),
};
jest.mock('@/repositories/notification-capture.repository', () => ({
  get notificationCaptureRepository() {
    return mockRepo;
  },
}));

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockStorage.clear();
  mockMappings.length = 0;
  mockRows.length = 0;
  jest.clearAllMocks();
});

describe('useNotificationInbox', () => {
  it('does not drain the native log before the household and user are known', async () => {
    await renderHook(() => useNotificationInbox({ householdId: '', userId: 'u1', accounts: [] }), { wrapper });
    expect(mockCapture.removeCaptured).not.toHaveBeenCalled();
    expect(mockRepo.uploadCandidates).not.toHaveBeenCalled();
  });

  it('uploads parsed notifications to the review table, then removes them from the native log', async () => {
    const { result } = await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts: [] }), { wrapper });
    await waitFor(() => expect(result.current.pending).toHaveLength(1));
    expect(mockRows[0]).toMatchObject({ household_id: 'h1', title: 'LIDL', amount: 5.07, type: 'expense' });
    expect(mockCapture.removeCaptured).toHaveBeenCalledWith([`k1|${result.current.pending[0].postedAt}`]);
  });

  it('keeps notifications in the native log when the upload fails', async () => {
    mockRepo.uploadCandidates.mockResolvedValueOnce({ data: null, error: new Error('offline') } as never);
    await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts: [] }), { wrapper });
    await waitFor(() => expect(mockRepo.uploadCandidates).toHaveBeenCalled());
    expect(mockCapture.removeCaptured).not.toHaveBeenCalled();
  });

  it('moves pending items saved on the phone (before the table) to the table once', async () => {
    mockCapture.readCaptured.mockReturnValueOnce([]);
    mockStorage.set('kintally.notificationCapture.u1:h1', JSON.stringify({ consentAt: 1, accounts: {}, pending: [{
      id: 'old|1', packageName: 'pt.bank', parserId: 'fake', date: '2026-12-10', postedAt: Date.now(), direction: 'out', amount: 3, currency: 'EUR', title: 'CAFE',
    }] }));
    const { result } = await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts: [] }), { wrapper });
    await waitFor(() => expect(result.current.pending.map((item) => item.title)).toEqual(['CAFE']));
    expect(JSON.parse(mockStorage.get('kintally.notificationCapture.u1:h1')!).pending).toEqual([]);
  });

  it('reviews payments on another member\'s account but never uploads this phone\'s captures there', async () => {
    mockMappings.push({ package_name: 'pt.bank', account_ref: '', account_id: 'theirs' });
    mockRows.push({
      id: 'row-u2', capture_id: 'u2|1', status: 'pending', created_by: 'u2', account_id: 'theirs', package_name: 'pt.bank', account_ref: '', parser_id: 'fake',
      type: 'expense', amount: 9, currency: 'EUR', title: 'CAFE', occurred_on: '2026-12-16', posted_at: '2026-12-16T10:00:00Z', category_id: null, category_cleared: false, tag_ids: [],
    });
    const accounts = [{ id: 'theirs', currency: 'EUR', owner_profile_id: 'u2' }];
    const { result } = await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts }), { wrapper });
    await waitFor(() => expect(result.current.inbox.groups[0]?.items.map((item) => item.createdBy)).toContain('u2'));
    await waitFor(() => expect(mockRepo.uploadCandidates).toHaveBeenCalled());
    expect(mockRepo.uploadCandidates.mock.calls[0][0][0]).toMatchObject({ title: 'LIDL', account_id: null });
  });

  it('marks confirmed items imported, restores them on undo, and dismisses others', async () => {
    mockMappings.push({ package_name: 'pt.bank', account_ref: '', account_id: 'acc' });
    const { result } = await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts: [{ id: 'acc', currency: 'EUR' }] }), { wrapper });
    await waitFor(() => expect(result.current.inbox.groups).toHaveLength(1));
    const id = result.current.pending[0].id;
    let done: { batchId: string; ids: string[] } | undefined;
    await act(async () => { done = await result.current.confirm({ accountId: 'acc', ids: [id] }); });
    expect(mockRepo.setCandidateStatus).toHaveBeenCalledWith([id], 'imported', 'batch-1');
    await waitFor(() => expect(result.current.pending).toHaveLength(0));
    await act(async () => { await result.current.undo(done!); });
    expect(mockRepo.setCandidateStatus).toHaveBeenLastCalledWith([id], 'pending', null);
    await waitFor(() => expect(result.current.pending).toHaveLength(1));
    await act(async () => { await result.current.dismiss([id]); });
    expect(mockRepo.setCandidateStatus).toHaveBeenLastCalledWith([id], 'dismissed');
    await waitFor(() => expect(result.current.pending).toHaveLength(0));
  });

  it('imports a payment under the name typed on it and keeps the bank wording', async () => {
    mockMappings.push({ package_name: 'pt.bank', account_ref: '', account_id: 'acc' });
    const { transactionImportRepository } = jest.requireMock('@/repositories/transaction-import.repository');
    transactionImportRepository.preserveBankDescription = jest.fn(async () => ({ data: null, error: null }));
    const { result } = await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts: [{ id: 'acc', currency: 'EUR' }] }), { wrapper });
    await waitFor(() => expect(result.current.inbox.groups).toHaveLength(1));
    const id = result.current.pending[0].id;
    await act(async () => { await result.current.confirm({ accountId: 'acc', ids: [id], descriptions: { [id]: ' Weekly shop ' } }); });
    expect(transactionImportRepository.importRows.mock.calls[0][1][0]).toMatchObject({ title: 'Weekly shop' });
    expect(transactionImportRepository.preserveBankDescription).toHaveBeenCalledWith('tx-a', 'LIDL');
  });

  it('pre-fills the category from a previous matching transaction', async () => {
    mockMappings.push({ package_name: 'pt.bank', account_ref: '', account_id: 'acc' });
    const { result } = await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts: [{ id: 'acc', currency: 'EUR' }] }), { wrapper });
    await waitFor(() => expect(result.current.inbox.groups).toHaveLength(1));
    expect(result.current.inbox.groups[0].rows[0].candidate).toMatchObject({ title: 'LIDL', categoryId: 'groceries', categoryName: 'Groceries' });
  });

  it('uploads account mappings saved on the phone once, then keeps them only in the table', async () => {
    mockStorage.set('kintally.notificationCapture.u1:h1', JSON.stringify({ consentAt: 1, accounts: { 'pt.bank#9161': 'acc' }, pending: [] }));
    const { result } = await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts: [{ id: 'acc', currency: 'EUR' }] }), { wrapper });
    await waitFor(() => expect(mockUpsertMapping).toHaveBeenCalledWith('h1', 'pt.bank#9161', 'acc'));
    await waitFor(() => expect(JSON.parse(mockStorage.get('kintally.notificationCapture.u1:h1')!).accounts).toEqual({}));
    await waitFor(() => expect(result.current.accounts).toEqual({ 'pt.bank#9161': 'acc' }));
  });

  describe('category and tags on a row', () => {
    const now = Date.now();
    const twoCaptures = () => mockCapture.readCaptured.mockReturnValueOnce([
      { packageName: 'pt.bank', title: 'Bank', text: 'out 5.07 EUR LIDL', postedAt: now - 1000, key: 'a' },
      { packageName: 'pt.bank', title: 'Bank', text: 'out 2.00 EUR CAFE', postedAt: now, key: 'b' },
    ]);
    const render = async () => {
      mockMappings.push({ package_name: 'pt.bank', account_ref: '', account_id: 'acc' });
      const hook = await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts: [{ id: 'acc', currency: 'EUR' }] }), { wrapper });
      await waitFor(() => expect(hook.result.current.inbox.groups[0]?.rows).toHaveLength(2));
      return hook;
    };
    const idOf = (current: ReturnType<typeof useNotificationInbox>, title: string) => current.pending.find((item) => item.title === title)!.id;

    it('saves the chosen category on the row, and "no category" as an explicit choice', async () => {
      twoCaptures();
      const { result } = await render();
      await act(async () => { await result.current.setCategory(idOf(result.current, 'CAFE'), 'groceries'); });
      expect(mockRepo.updateCandidate).toHaveBeenCalledWith(idOf(result.current, 'CAFE'), { category_id: 'groceries', category_cleared: false });
      await waitFor(() => expect(result.current.inbox.groups[0].rows[1].candidate?.categoryId).toBe('groceries'));
      await act(async () => { await result.current.setCategory(idOf(result.current, 'LIDL'), null); });
      expect(mockRepo.updateCandidate).toHaveBeenLastCalledWith(idOf(result.current, 'LIDL'), { category_id: null, category_cleared: true });
      await waitFor(() => expect(result.current.inbox.groups[0].rows[0].candidate?.categoryId).toBeNull());
    });

    it('tags the imported transactions after the import, then removes the tags before undoing', async () => {
      twoCaptures();
      const { result } = await render();
      await act(async () => { await result.current.setTags(idOf(result.current, 'LIDL'), ['t1']); });
      expect(mockRepo.updateCandidate).toHaveBeenCalledWith(idOf(result.current, 'LIDL'), { tag_ids: ['t1'] });
      await waitFor(() => expect(result.current.pending.find((item) => item.title === 'LIDL')?.tagIds).toEqual(['t1']));
      let done!: Awaited<ReturnType<typeof result.current.confirm>>;
      await act(async () => { done = await result.current.confirm({ accountId: 'acc', ids: result.current.pending.map((item) => item.id) }); });
      // LIDL was posted first, so it is source row 2 → tx-a. CAFE has no tags: no call for it.
      expect(mockAutomation.replaceTags).toHaveBeenCalledTimes(1);
      expect(mockAutomation.replaceTags).toHaveBeenCalledWith('h1', ['tx-a'], ['t1']);
      expect(done.tagsFailed).toBe(false);
      await act(async () => { await result.current.undo(done); });
      expect(mockAutomation.replaceTags).toHaveBeenLastCalledWith('h1', ['tx-a'], []);
      const rollback = jest.requireMock('@/repositories/transaction-import.repository').transactionImportRepository.rollbackBatch as jest.Mock;
      expect(mockAutomation.replaceTags.mock.invocationCallOrder[1]).toBeLessThan(rollback.mock.invocationCallOrder[0]);
    });

    it('keeps the import when tagging fails, and says so', async () => {
      twoCaptures();
      const { result } = await render();
      await act(async () => { await result.current.setTags(idOf(result.current, 'LIDL'), ['t1']); });
      await waitFor(() => expect(result.current.pending.some((item) => item.tagIds)).toBe(true));
      mockAutomation.replaceTags.mockResolvedValueOnce({ data: null as unknown as number, error: new Error('rls') });
      let done!: Awaited<ReturnType<typeof result.current.confirm>>;
      await act(async () => { done = await result.current.confirm({ accountId: 'acc', ids: result.current.pending.map((item) => item.id) }); });
      expect(done).toMatchObject({ batchId: 'batch-1', tagsFailed: true });
      expect(mockRepo.setCandidateStatus).toHaveBeenCalledWith(expect.any(Array), 'imported', 'batch-1');
    });
  });
});
