import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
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
    listRepositionRuns: jest.fn(async () => ({ data: [], error: null })),
  },
}));
jest.mock('@/repositories/transaction-automation.repository', () => ({
  transactionAutomationRepository: { listActiveRules: jest.fn(async () => ({ data: [], error: null })) },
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
jest.mock('@/repositories/notification-capture.repository', () => ({
  notificationCaptureRepository: {
    listMappings: jest.fn(async () => ({ data: [...mockMappings], error: null })),
    get upsertMapping() {
      return mockUpsertMapping;
    },
  },
}));

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockStorage.clear();
  mockMappings.length = 0;
  jest.clearAllMocks();
});

describe('useNotificationInbox', () => {
  it('does not drain the native log before the household and user are known', async () => {
    await renderHook(() => useNotificationInbox({ householdId: '', userId: 'u1', accounts: [] }), { wrapper });
    expect(mockCapture.removeCaptured).not.toHaveBeenCalled();
    expect([...mockStorage.values()]).toEqual([]);
  });

  it('moves parsed notifications into the pending list, then removes them from the native log', async () => {
    const { result } = await renderHook(() => useNotificationInbox({ householdId: 'h1', userId: 'u1', accounts: [] }), { wrapper });
    expect(result.current.state.pending).toHaveLength(1);
    expect(JSON.parse(mockStorage.get('kintally.notificationCapture.u1:h1')!).pending).toHaveLength(1);
    expect(mockCapture.removeCaptured).toHaveBeenCalledWith([`k1|${result.current.state.pending[0].postedAt}`]);
  });

  it('pre-fills the category from a previous matching transaction', async () => {
    mockMappings.push({ package_name: 'pt.bank', account_ref: '', account_id: 'acc' });
    mockStorage.set('kintally.notificationCapture.u1:h1', JSON.stringify({ consentAt: 1, accounts: {}, pending: [] }));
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
});
