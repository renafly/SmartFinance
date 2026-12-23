import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import '@/config/i18n';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { usePrivacyStore } from '@/stores/privacyStore';
import { ThemeProvider } from '@/theme/ThemeProvider';

import type { HomeBudget } from '../home-budgets';
import { BudgetsCard } from './budgets-card';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: unknown) => mockPush(href) } }));

jest.setTimeout(60000);

const budget = (name: string, state: HomeBudget['state'], extra: Partial<HomeBudget> = {}): HomeBudget => ({
  categoryId: `id-${name}`,
  name,
  limit: 200,
  spent: 50,
  percent: 25,
  left: 150,
  onCourse: 180,
  lastMonth: 90,
  state,
  ...extra,
});

const BUDGETS = [budget('Travel', 'over', { spent: 230, percent: 115, left: -30 }), budget('Food', 'ok')];

const renderCard = (budgets: HomeBudget[]) =>
  render(
    <ThemeProvider>
      <BudgetsCard budgets={budgets} />
    </ThemeProvider>,
  );

const names = () => screen.getAllByText(/^(Travel|Food)$/).map((node) => node.props.children);
const tileColours = () =>
  screen
    .getAllByRole('button', { name: /^Adjust / })
    .map((button) => StyleSheet.flatten(button.parent!.parent!.props.style).backgroundColor);

describe('BudgetsCard', () => {
  beforeEach(() => {
    mockPush.mockClear();
    usePreferencesStore.setState({ currency: 'EUR' });
    usePrivacyStore.setState({ hideValues: false });
  });

  it('shows each budget and opens its limit', async () => {
    await renderCard(BUDGETS);
    expect(names()).toEqual(['Travel', 'Food']);
    expect(screen.getByText('€30.00')).toBeTruthy();
    expect(screen.getByText('over €200.00')).toBeTruthy();
    expect(screen.getByText('left of €200.00')).toBeTruthy();
    expect(screen.getByText('115% used')).toBeTruthy();
    expect(screen.getAllByText('On course for €180.00')).toHaveLength(2);
    expect(screen.getAllByText('Last month €90.00')).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Adjust Travel' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(protected)/category-budgets',
      params: { adjust: 'id-Travel', amount: '200' },
    });
    await fireEvent.press(screen.getByRole('link', { name: 'See all budgets' }));
    expect(mockPush).toHaveBeenLastCalledWith('/(protected)/category-budgets');
  });

  it('offers to set a limit when there is none', async () => {
    await renderCard([]);
    expect(screen.getByText('No budgets yet. Set a limit to see it here.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Set a limit' }));
    expect(mockPush).toHaveBeenCalledWith('/(protected)/category-budgets');
  });

  it('gives no state away when values are hidden', async () => {
    usePrivacyStore.setState({ hideValues: true });
    await renderCard(BUDGETS);
    expect(names()).toEqual(['Food', 'Travel']);
    expect(new Set(tileColours())).toEqual(new Set(['#23262E']));
    expect(screen.queryByText(/% used|^over|On course/)).toBeNull();
    expect(screen.queryAllByTestId('budget-bar', { includeHiddenElements: true })).toHaveLength(0);
    for (const amount of screen.getAllByText(/€/)) expect(amount).not.toHaveTextContent(/\d|[-+−]/);
  });
});
