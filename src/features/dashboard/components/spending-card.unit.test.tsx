import { fireEvent, render, screen } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';

import '@/config/i18n';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { usePrivacyStore } from '@/stores/privacyStore';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { DEFAULT_HOME_CONFIG, type HomeConfig } from '../home-config';
import type { HomeSpending, SpendingDay } from '../spending';
import { SpendingCard } from './spending-card';

jest.setTimeout(60000);

const date = (day: number) => `2026-12-${String(day).padStart(2, '0')}`;
const spendingDays = (from: number, to: number): SpendingDay[] =>
  Array.from({ length: to - from + 1 }, (_, index) => ({ date: date(from + index), amount: 10, unusual: false }));

const DATA: HomeSpending = {
  free: {
    balanceToday: 2310.4,
    freeToSpend: 1284.6,
    perDay: 142,
    days: Array.from({ length: 31 }, (_, index) => ({
      date: date(index + 1),
      balance: index + 1 >= 26 ? 2248.4 : 2310.4,
      expected: index + 1 > 23,
    })),
    items: [
      { key: 'rule:1:0', title: 'Electricity', date: date(26), amount: -62, kind: 'bill', anyDay: false },
      { key: 'planned:2', title: 'To savings', date: date(31), amount: -400, kind: 'move', anyDay: true },
    ],
  },
  spending: {
    days: spendingDays(1, 23),
    monthTotal: 1173,
    monthAverage: 51,
    weekDays: spendingDays(17, 23),
    weekTotal: 305.5,
    weekAverage: 43.64,
    lastMonthToDate: 1291,
  },
  pace: { left: 287, ahead: 81 },
  everydayAccounts: [],
  hasCountedAccounts: true,
};

const withFree = (free: Partial<HomeSpending['free']>): HomeSpending => ({ ...DATA, free: { ...DATA.free, ...free } });

async function renderCard(
  { data = DATA, isError = false, config }: { data?: HomeSpending | null; isError?: boolean; config?: Partial<HomeConfig> } = {},
) {
  const handlers = { onRetry: jest.fn(), onCustomize: jest.fn(), onOpenTransactions: jest.fn() };
  await render(
    <ThemeProvider>
      <SpendingCard data={data} isError={isError} config={{ ...DEFAULT_HOME_CONFIG, ...config }} {...handlers} />
    </ThemeProvider>,
  );
  return handlers;
}

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const chart = () => screen.queryByRole('adjustable');

describe('SpendingCard', () => {
  beforeEach(() => {
    // Amounts jump to their final value, so no test waits for the count.
    jest.mocked(useReducedMotion).mockReturnValue(true);
    usePreferencesStore.setState({ currency: 'EUR' });
    usePrivacyStore.setState({ hideValues: false });
  });

  it('opens on free to spend and spending by day', async () => {
    await renderCard();
    expect(screen.getByText('€1,284.60')).toBeTruthy();
    expect(screen.getByText('Safe to spend: €142 a day')).toBeTruthy();
    expect(screen.getByText('€81.00 ahead of budget pace')).toBeTruthy();
    expect(screen.getByText('€118.00 less than by 23 November')).toBeTruthy();
    expect(chart()).toHaveAccessibilityValue({ text: '€10.00, today', min: 0, max: 22, now: 22 });
  });

  it('switches the number', async () => {
    await renderCard({ data: { ...DATA, pace: null } });
    expect(screen.queryByText('Left in budgets')).toBeNull();
    expect(screen.queryByText(/budget pace/)).toBeNull();
    await press('Spent');
    expect(screen.getByText('€1,173.00')).toBeTruthy();
    await press('Week');
    expect(screen.getByText('€305.50')).toBeTruthy();
    expect(chart()).toHaveAccessibilityValue({ max: 6 });
    await press('Daily average');
    expect(screen.getByText('€43.64')).toBeTruthy();
  });

  it('shows what is left in budgets', async () => {
    await renderCard();
    await press('Left in budgets');
    expect(screen.getByText('€287.00')).toBeTruthy();
  });

  it('opens transactions from the number', async () => {
    const { onOpenTransactions } = await renderCard();
    await fireEvent.press(screen.getByText('€1,284.60'));
    expect(onOpenTransactions).toHaveBeenCalledTimes(1);
  });

  it('shows an upcoming item on its day', async () => {
    await renderCard();
    await press(/still due/);
    expect(screen.getByText('This month')).toBeTruthy();
    await press(/Electricity/);
    expect(screen.getByText('€2,248.40')).toBeTruthy();
    expect(screen.getByText('on 26 December, expected')).toBeTruthy();
    expect(chart()).toHaveAccessibilityValue({ text: '€2,248.40, on 26 December, expected' });
  });

  it('lists the upcoming items only when opened', async () => {
    await renderCard();
    expect(screen.getByText('2 still due this month · -€462.00')).toBeTruthy();
    expect(screen.queryByText('Electricity')).toBeNull();
    await press(/still due/);
    expect(screen.getByText('Electricity')).toBeTruthy();
    await press(/still due/);
    expect(screen.queryByText('Electricity')).toBeNull();
  });

  it('goes back to today when the chosen day has no spending yet', async () => {
    await renderCard();
    await press(/still due/);
    await press(/Electricity/);
    await press('Spending');
    expect(screen.getByText('today')).toBeTruthy();
    expect(chart()).toHaveAccessibilityValue({ text: '€10.00, today', now: 22 });
  });

  it('says how much it is over', async () => {
    await renderCard({ data: withFree({ freeToSpend: -240, perDay: null }) });
    expect(screen.getByText('Over by €240.00')).toBeTruthy();
    expect(screen.queryByText(/Safe to spend/)).toBeNull();
  });

  it('shows a zero daily amount, and neither text at exactly zero', async () => {
    await renderCard({ data: withFree({ freeToSpend: 5, perDay: 0 }) });
    expect(screen.getByText('Safe to spend: €0 a day')).toBeTruthy();
    await screen.unmount();
    await renderCard({ data: withFree({ freeToSpend: 0, perDay: null }) });
    expect(screen.queryByText(/Safe to spend|Over by/)).toBeNull();
  });

  it('shows no comparison when there is no difference', async () => {
    await renderCard({
      data: { ...DATA, pace: { left: 0, ahead: 0 }, spending: { ...DATA.spending, lastMonthToDate: 1173 } },
    });
    expect(screen.queryByText(/budget pace|than by/)).toBeNull();
  });

  it('follows the settings', async () => {
    const parts = () => [
      screen.queryByText('€1,284.60') !== null,
      screen.queryByText(/Safe to spend/) !== null,
      chart() !== null,
      screen.queryByText(/still due/) !== null,
    ];
    await renderCard({ config: { showMainNumber: false } });
    expect(parts()).toEqual([false, true, true, true]);
    await screen.unmount();
    await renderCard({ config: { showDailyAmount: false } });
    expect(parts()).toEqual([true, false, true, true]);
    await screen.unmount();
    await renderCard({ config: { showTimeline: false } });
    expect(parts()).toEqual([true, true, false, false]);
    await screen.unmount();
    await renderCard({ config: { showMainNumber: false, showDailyAmount: false, showTimeline: false } });
    expect(screen.toJSON()).toBeNull();
  });

  it('reveals nothing when values are hidden', async () => {
    usePrivacyStore.setState({ hideValues: true });
    await renderCard({ data: withFree({ freeToSpend: -240, perDay: null }) });
    await press(/still due/);
    await press(/Electricity/);
    const amounts = screen.getAllByText(/€/);
    expect(amounts.length).toBeGreaterThan(0);
    for (const amount of amounts) expect(amount).not.toHaveTextContent(/€.*\d|[-+−]/);
    for (const button of screen.getAllByRole('button')) {
      expect(button.props.accessibilityLabel ?? '').not.toMatch(/€.*\d|-/);
    }
    expect(chart()).toBeNull();
    expect(screen.queryAllByTestId('daily-bar', { includeHiddenElements: true })).toHaveLength(0);
    expect(screen.queryByText(/ahead|under|more than|less than|Over by|unusually/)).toBeNull();
  });

  it('leaves no empty card when only the daily amount is on and values are hidden', async () => {
    usePrivacyStore.setState({ hideValues: true });
    await renderCard({ config: { showMainNumber: false, showTimeline: false } });
    expect(screen.toJSON()).toBeNull();
  });

  it('offers retry instead of a partial number', async () => {
    const { onRetry } = await renderCard({ isError: true });
    expect(screen.getByText('Could not load your spending.')).toBeTruthy();
    expect(screen.queryByText(/€/)).toBeNull();
    await press('Try again');
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps its shape while loading', async () => {
    await renderCard({ data: null });
    expect(screen.getAllByTestId('skeleton-row').length).toBeGreaterThan(0);
    expect(screen.queryByText(/€/)).toBeNull();
  });

  it('explains when no account counts', async () => {
    const { onCustomize } = await renderCard({ data: { ...DATA, hasCountedAccounts: false } });
    expect(screen.getByText('No accounts are counted. Choose which ones count.')).toBeTruthy();
    expect(screen.queryByText(/€/)).toBeNull();
    await press('Customize');
    expect(onCustomize).toHaveBeenCalledTimes(1);
  });

  it('says when nothing is upcoming', async () => {
    await renderCard({ data: withFree({ items: [] }) });
    expect(screen.getByText('Nothing else counted this month')).toBeTruthy();
  });

  it('names an unusually high day', async () => {
    const days = DATA.spending.days.map((day, index) => (index === 22 ? { ...day, amount: 140, unusual: true } : day));
    await renderCard({ data: { ...DATA, spending: { ...DATA.spending, days } } });
    expect(screen.getByText('today, unusually high')).toBeTruthy();
  });
});
