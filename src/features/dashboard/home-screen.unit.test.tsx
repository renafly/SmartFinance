import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import HomeScreen from '@/app/(protected)/(tabs)/index';
import '@/config/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { DEFAULT_HOME_CONFIG, HOME_SECTIONS, type HomeConfig } from './home-config';

jest.setTimeout(60000);

const at = (hour: number, minute: number) => new Date(2026, 11, 23, hour, minute).getTime();
const loaded = (data: unknown, dataUpdatedAt = at(9, 45)) => ({
  data,
  dataUpdatedAt,
  isPending: false,
  isError: false,
  isLoadingError: false,
  isPlaceholderData: false,
});
const pending = { ...loaded(undefined, 0), isPending: true };
const failed = { ...loaded(undefined, 0), isError: true, isLoadingError: true };

const invalidate = jest.spyOn(QueryClient.prototype, 'invalidateQueries');
const mockSave = jest.fn();
let mockHouseholdId: string | null;
let mockSettings: { config: HomeConfig; canEdit: boolean; isPending: boolean; isPaused: boolean };
let mockSpending: { data: null; isError: boolean; updatedAt: number | null; retry: jest.Mock };
let mockAccountsQuery: ReturnType<typeof loaded>;
let mockLatest: ReturnType<typeof loaded>;
let mockOther: ReturnType<typeof loaded>;
let mockFine: ReturnType<typeof loaded>;
const mockMovements = jest.fn((..._args: unknown[]) => mockLatest);

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: () => '/' }));
jest.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({ householdId: mockHouseholdId, profile: { id: 'p1', full_name: 'Ana' }, isLoading: false, sessionError: false }),
}));
jest.mock('@/features/households/hooks', () => ({
  useMyHouseholds: () => ({ data: [{ id: 'h1', name: 'Home' }] }),
  useDefaultHousehold: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('@/features/households/components/household-setup-card', () => {
  const { Text } = jest.requireActual('react-native');
  return { HouseholdSetupCard: () => <Text>Household setup</Text> };
});
jest.mock('@/features/dashboard/hooks/useDashboardHomeConfig', () => ({
  useDashboardHomeConfig: () => ({ ...mockSettings, save: mockSave }),
}));
jest.mock('@/features/dashboard/hooks/useHomeSpending', () => ({ useHomeSpending: () => mockSpending }));
const mockSection = (query: { data: unknown }, data: unknown) => ({ data: query.data === undefined ? null : data, queries: [query] });
const mockNetWorth = { total: 150, change: 0, added: 0, returns: 0, parts: [{ key: 'savings', amount: 150 }], months: [{ month: '2026-12', total: 150 }] };
jest.mock('@/features/accounts/hooks', () => ({ useAccountsWithBalances: () => mockAccountsQuery }));
jest.mock('@/features/dashboard/hooks/useNetWorth', () => ({
  useNetWorth: () => mockSection(mockOther, { owners: [], of: () => mockNetWorth }),
}));
jest.mock('@/features/dashboard/hooks/useHomeNeeds', () => ({ useHomeNeeds: () => mockSection(mockFine, []) }));
jest.mock('@/features/dashboard/hooks/useHomeBudgets', () => ({ useHomeBudgets: () => mockSection(mockFine, []) }));
jest.mock('@/features/dashboard/hooks/useHomeTransfers', () => ({
  useHomeTransfers: () => mockSection(mockFine, { today: '2026-12-23', moved: 0, repayment: null, suggestion: null, latest: [], isEmpty: true }),
}));
jest.mock('@/features/transactions/hooks/useTransactions', () => ({
  useTransactionMovementsInfinite: (...args: unknown[]) => mockMovements(...args),
}));

const tree = () => (
  <QueryClientProvider client={new QueryClient()}>
    <ThemeProvider>
      <HomeScreen />
    </ThemeProvider>
  </QueryClientProvider>
);
const button = (name: string) => screen.getByRole('button', { name });
/** What each section shows, in the order drawn. */
const sections = () =>
  screen.queryAllByText(/^(Could not load your spending\.|Net worth|Needs you|Budgets|Transfers|Latest transactions)$/).map((node) => node.props.children);
const withConfig = (config: Partial<HomeConfig>) => {
  mockSettings = { ...mockSettings, config: { ...DEFAULT_HOME_CONFIG, ...config } };
};

describe('Home', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: at(10, 0), doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick'] });
    invalidate.mockResolvedValue(undefined);
    mockHouseholdId = 'h1';
    mockSettings = { config: DEFAULT_HOME_CONFIG, canEdit: true, isPending: false, isPaused: false };
    mockSpending = { data: null, isError: true, updatedAt: null, retry: jest.fn() };
    mockAccountsQuery = loaded([{ id: 'a1' }]);
    mockOther = loaded([]);
    mockFine = loaded([]);
    mockLatest = loaded({
      pages: [[{ movement_id: 'm1', transaction_id: 't1', title: 'Shop', amount: 5, movement_kind: 'expense', transaction_date: '2026-12-22' }]],
    });
  });

  afterEach(() => jest.useRealTimers());

  it('draws sections in the saved order and leaves out hidden ones', async () => {
    withConfig({ sectionOrder: ['latest', 'goals', 'needs', 'spend', 'wealth', 'budgets', 'transfers', 'invest'], hiddenSections: ['needs'] });
    await render(tree());
    expect(sections()).toEqual(['Latest transactions', 'Could not load your spending.', 'Net worth', 'Budgets', 'Transfers']);
  });

  it('still offers Customize when every section is hidden', async () => {
    withConfig({ hiddenSections: [...HOME_SECTIONS] });
    await render(tree());
    expect(sections()).toEqual([]);
    expect(screen.queryByText(/Updated/)).toBeNull();
    expect(mockMovements).toHaveBeenCalledWith({}, 5, { enabled: false });

    await fireEvent.press(button('Customize'));
    await fireEvent.press(screen.getByRole('switch', { name: 'Show Latest' }));
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ hiddenSections: HOME_SECTIONS.filter((name) => name !== 'latest') }));
  });

  it('refreshes everything and says when it was updated', async () => {
    let finish!: () => void;
    invalidate.mockImplementation(() => new Promise<void>((done) => (finish = done)));
    mockSpending = { ...mockSpending, isError: false, updatedAt: at(9, 41) };
    await render(tree());
    expect(screen.getByText(/Updated 09:41$/)).toBeTruthy();

    await fireEvent.press(button('Refresh'));
    expect(button('Refresh')).toBeDisabled();
    await fireEvent.press(button('Refresh'));
    expect(invalidate).toHaveBeenCalledTimes(1);

    await act(async () => finish());
    expect(button('Refresh')).toBeEnabled();

    const [pull] = screen.container.queryAll((node) => node.type === 'RCTRefreshControl');
    await fireEvent(pull, 'refresh');
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(button('Refresh')).toBeDisabled();
  });

  it('says the time of the oldest section shown, with its day when that is not today', async () => {
    mockSpending = { ...mockSpending, isError: false, updatedAt: at(9, 41) };
    mockLatest = { ...mockLatest, dataUpdatedAt: at(9, 30) };
    const { rerender } = await render(tree());
    expect(screen.getByText(/Updated 09:30$/)).toBeTruthy();

    withConfig({ hiddenSections: ['spend', 'latest'] });
    await rerender(tree());
    expect(screen.getByText(/Updated 09:45$/)).toBeTruthy();

    mockOther = loaded([], at(9, 45) - 24 * 60 * 60 * 1000);
    await rerender(tree());
    expect(screen.getByText(/Updated 22 Dec, 09:45$/)).toBeTruthy();
  });

  it('leaves a spending card with nothing to show out of the time', async () => {
    withConfig({ showMainNumber: false, showDailyAmount: false, showTimeline: false });
    await render(tree());
    expect(screen.getByText(/Updated 09:45$/)).toBeTruthy();
  });

  it('shows the defaults when the settings cannot be asked for offline', async () => {
    mockSettings = { ...mockSettings, canEdit: false, isPending: true, isPaused: true };
    await render(tree());
    expect(sections()).toHaveLength(6);
    expect(button('Customize')).toBeDisabled();
  });

  it('leaves the time out when a section shown did not load', async () => {
    await render(tree());
    expect(screen.queryByText(/Updated/)).toBeNull();
  });

  it('keeps household setup and first-run cards', async () => {
    mockHouseholdId = null;
    const { rerender } = await render(tree());
    expect(screen.getByText('Household setup')).toBeTruthy();

    mockHouseholdId = 'h1';
    mockAccountsQuery = loaded([]);
    await rerender(tree());
    expect(screen.queryByText('Household setup')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add account' })).toBeTruthy();
  });

  it('gives each section its own loading and error state', async () => {
    mockOther = pending;
    mockLatest = failed;
    await render(tree());
    expect(sections()).toEqual(['Could not load your spending.', 'Needs you', 'Budgets', 'Transfers']);
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
    expect(screen.getByText('Could not load this section.')).toBeTruthy();

    await fireEvent.press(screen.getAllByRole('button', { name: 'Try again' })[1]);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('keeps a section and its time when a later refresh fails', async () => {
    withConfig({ hiddenSections: ['spend'] });
    mockOther = { ...loaded([], at(9, 20)), isError: true };
    mockLatest = { ...mockLatest, isError: true };
    await render(tree());
    expect(sections()).toEqual(['Net worth', 'Needs you', 'Budgets', 'Transfers', 'Latest transactions']);
    expect(screen.getByText(/Updated 09:20$/)).toBeTruthy();
  });

  it('leaves the spending card out while the household has no accounts', async () => {
    mockAccountsQuery = loaded([]);
    await render(tree());
    expect(sections()).toEqual(['Net worth', 'Needs you', 'Budgets', 'Transfers', 'Latest transactions']);
    expect(screen.getByText(/Updated 09:45$/)).toBeTruthy();
  });

  it('waits for the settings once, then stays while they are loaded again', async () => {
    mockSettings = { ...mockSettings, canEdit: false, isPending: true };
    const { rerender } = await render(tree());
    expect(sections()).toEqual([]);

    mockSettings = { ...mockSettings, isPending: false };
    await rerender(tree());
    expect(sections()).toHaveLength(6);
    expect(button('Customize')).toBeEnabled();

    mockSettings = { ...mockSettings, isPending: true };
    await rerender(tree());
    expect(sections()).toHaveLength(6);
    expect(button('Customize')).toBeDisabled();
  });

  it('opens the matching screens', async () => {
    await render(tree());
    await fireEvent.press(screen.getByRole('link', { name: 'See breakdown' }));
    expect(router.push).toHaveBeenLastCalledWith('/(protected)/(tabs)/accounts');
    await fireEvent.press(screen.getByRole('link', { name: 'See all budgets' }));
    expect(router.push).toHaveBeenLastCalledWith('/(protected)/category-budgets');
    await fireEvent.press(screen.getByRole('link', { name: 'See all transfers' }));
    expect(router.push).toHaveBeenLastCalledWith('/(protected)/transfers');
  });
});
