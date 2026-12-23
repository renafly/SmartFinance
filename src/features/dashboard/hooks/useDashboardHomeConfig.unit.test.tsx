import { MutationCache, notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { createTestQueryClient } from '../../../../test/utils/query-client';
import { DEFAULT_HOME_CONFIG, type HomeConfig } from '../home-config';
import { dashboardHomeConfigService } from '../services/dashboard-home-config.service';
import { useDashboardHomeConfig } from './useDashboardHomeConfig';

const mockShow = jest.fn();

jest.mock('@/providers/AuthProvider', () => ({ useAuth: () => ({ profile: { id: 'p1' } }) }));
jest.mock('@/providers/ToastProvider', () => ({ useToast: () => ({ show: mockShow }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../services/dashboard-home-config.service', () => ({
  dashboardHomeConfigService: { get: jest.fn(), save: jest.fn() },
}));

const get = jest.mocked(dashboardHomeConfigService.get);
const save = jest.mocked(dashboardHomeConfigService.save);

const a: HomeConfig = { ...DEFAULT_HOME_CONFIG, showTimeline: false };
const b: HomeConfig = { ...a, showDailyAmount: false };

function deferred() {
  let resolve!: (value: HomeConfig) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<HomeConfig>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Notify inside the same act() that caused the change, not on a later timer.
notifyManager.setScheduler(queueMicrotask);

// Every config the hook rendered, to catch a value that only flashes by.
const rendered: HomeConfig[] = [];

// Like src/config/queryClient.ts: every successful mutation refetches everything.
function createAppLikeClient() {
  const client: QueryClient = new QueryClient({
    mutationCache: new MutationCache({
      onSuccess: () => {
        void client.invalidateQueries();
      },
    }),
  });
  return client;
}

async function setup(client = createTestQueryClient()) {
  client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = await renderHook(() => {
    const value = useDashboardHomeConfig();
    rendered.push(value.config);
    return value;
  }, { wrapper });
  return result;
}

async function setupLoaded(client?: QueryClient) {
  const result = await setup(client);
  await waitFor(() => expect(result.current.canEdit).toBe(true));
  return result;
}

describe('useDashboardHomeConfig', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    rendered.length = 0;
    get.mockResolvedValue(null);
  });

  it('cannot be edited while loading', async () => {
    get.mockReturnValue(new Promise(() => {}));
    const result = await setup();
    expect(result.current).toMatchObject({ config: DEFAULT_HOME_CONFIG, isPending: true, canEdit: false });
  });

  it('uses defaults when no row is saved', async () => {
    const result = await setupLoaded();
    expect(result.current.config).toEqual(DEFAULT_HOME_CONFIG);
    expect(result.current.isPending).toBe(false);
  });

  it('cannot be edited when loading failed', async () => {
    get.mockRejectedValue(new Error('offline'));
    const result = await setup();
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.config).toEqual(DEFAULT_HOME_CONFIG);
    expect(result.current.canEdit).toBe(false);
    await act(async () => result.current.save(a));
    expect(save).not.toHaveBeenCalled();
  });

  it('shows a change at once and keeps the last of two quick changes', async () => {
    const first = deferred();
    const second = deferred();
    save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const result = await setupLoaded();

    await act(async () => {
      result.current.save(a);
      result.current.save(b);
    });
    await waitFor(() => expect(result.current.config).toEqual(b));
    expect(save).toHaveBeenCalledTimes(1);

    await act(async () => first.resolve(a));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(result.current.config).toEqual(b);

    await act(async () => second.resolve(b));
    expect(result.current.config).toEqual(b);
    expect(save.mock.calls).toEqual([['p1', a], ['p1', b]]);
  });

  it.each(['while the newer save is waiting', 'after the newer save finished'])(
    'keeps the newer choice when a refetch of the older one answers %s',
    async (when) => {
      const first = deferred();
      const second = deferred();
      const refetch = deferred();
      save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      get.mockResolvedValueOnce(null).mockReturnValueOnce(refetch.promise).mockResolvedValue(b);
      const result = await setupLoaded(createAppLikeClient());

      await act(async () => result.current.save(a));
      await act(async () => result.current.save(b));
      await waitFor(() => expect(result.current.config).toEqual(b));
      const chosen = rendered.length;

      await act(async () => first.resolve(a));
      await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
      const answerRefetch = () => act(async () => refetch.resolve(a));
      if (when === 'while the newer save is waiting') await answerRefetch();
      await act(async () => second.resolve(b));
      if (when === 'after the newer save finished') await answerRefetch();

      await waitFor(() => expect(result.current.config).toEqual(b));
      expect(rendered.slice(chosen)).not.toContainEqual(a);
    },
  );

  it('says nothing about an older failed save while a newer one is waiting', async () => {
    const first = deferred();
    const second = deferred();
    save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const result = await setupLoaded();

    await act(async () => {
      result.current.save(a);
      result.current.save(b);
    });
    await act(async () => first.reject(new Error('offline')));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(mockShow).not.toHaveBeenCalled();

    await act(async () => second.resolve(b));
    await waitFor(() => expect(result.current.config).toEqual(b));
    expect(mockShow).not.toHaveBeenCalled();
  });

  it('restores the saved choice when saving fails', async () => {
    const answer = deferred();
    save.mockReturnValue(answer.promise);
    const result = await setupLoaded();

    await act(async () => result.current.save(a));
    await waitFor(() => expect(result.current.config).toEqual(a));
    await act(async () => answer.reject(new Error('offline')));

    await waitFor(() => expect(result.current.config).toEqual(DEFAULT_HOME_CONFIG));
    expect(mockShow).toHaveBeenCalledWith('dashboard.home.saveFailed');
  });

  it.each([
    ['both quick saves fail', false, DEFAULT_HOME_CONFIG],
    ['only the newer quick save fails', true, a],
  ])('goes back to what is really saved when %s', async (_name, firstSaves, expected) => {
    const first = deferred();
    const second = deferred();
    save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const result = await setupLoaded();

    await act(async () => {
      result.current.save(a);
      result.current.save(b);
    });
    await act(async () => (firstSaves ? first.resolve(a) : first.reject(new Error('offline'))));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(result.current.config).toEqual(b);
    await act(async () => second.reject(new Error('offline')));

    await waitFor(() => expect(result.current.config).toEqual(expected));
  });
});
