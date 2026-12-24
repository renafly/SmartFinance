import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { useActiveAccountsWithBalances } from './useAccounts';

jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ householdId: 'h1', isLoading: false }) }));
jest.mock('../services/accounts.service', () => ({
  accountsService: {
    getAccounts: async () => [{ id: 'open' }],
    getAccountsWithBalances: async () => [{ id: 'archived' }, { id: 'open', current_balance: 5 }],
  },
}));

jest.setTimeout(60000);

it('leaves archived accounts out', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = await renderHook(() => useActiveAccountsWithBalances(), { wrapper });

  await waitFor(() => expect(result.current).toEqual([{ id: 'open', current_balance: 5 }]));
});
