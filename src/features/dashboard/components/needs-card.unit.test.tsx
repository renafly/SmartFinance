import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import '@/config/i18n';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { usePrivacyStore } from '@/stores/privacyStore';
import { ThemeProvider } from '@/theme/ThemeProvider';

import type { Need } from '../needs';
import { NeedsCard } from './needs-card';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.setTimeout(60000);

const NEEDS: Need[] = [
  { key: 'duplicate:t1', kind: 'duplicate', transactionId: 't1', title: 'Gym', amount: 30, date: '2026-12-20' },
  { key: 'overBudget:c1', kind: 'overBudget', categoryId: 'c1', name: 'Food', over: 25.5, limit: 200 },
  { key: 'confirm', kind: 'confirm', count: 1 },
  { key: 'category', kind: 'category', count: 3 },
  { key: 'link', kind: 'link', count: 2 },
  { key: 'spare', kind: 'spare', amount: 400 },
];

async function renderCard(needs: Need[] = NEEDS) {
  await render(
    <ThemeProvider>
      <NeedsCard needs={needs} />
    </ThemeProvider>,
  );
}

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

describe('NeedsCard', () => {
  beforeEach(() => {
    jest.mocked(router.push).mockClear();
    usePreferencesStore.setState({ currency: 'EUR' });
    usePrivacyStore.setState({ hideValues: false });
  });

  it('shows five, then all, then five again', async () => {
    await renderCard();
    expect(screen.getByText('Possible duplicate: Gym')).toBeTruthy();
    expect(screen.getByText('€30.00 twice, last on 20 December')).toBeTruthy();
    expect(screen.getByText('€25.50 over €200.00')).toBeTruthy();
    expect(screen.getByText('1 payment to confirm')).toBeTruthy();
    expect(screen.getByText('3 transactions without a category')).toBeTruthy();
    expect(screen.queryByText('€400.00 could go to savings')).toBeNull();
    await press('See all 6');
    expect(screen.getByText('€400.00 could go to savings')).toBeTruthy();
    await press('Show fewer');
    expect(screen.queryByText('€400.00 could go to savings')).toBeNull();
  });

  it('offers no fold for five or fewer', async () => {
    await renderCard(NEEDS.slice(0, 5));
    expect(screen.queryByRole('button', { name: /See all|Show fewer/ })).toBeNull();
  });

  it('opens each place', async () => {
    await renderCard();
    await press('See all 6');
    const cases: [string, unknown][] = [
      ['Review: Possible duplicate: Gym', { pathname: '/(protected)/transactions/[id]', params: { id: 't1' } }],
      ['Adjust: Food is over its limit', { pathname: '/(protected)/category-budgets', params: { adjust: 'c1', amount: '200' } }],
      ['Confirm: 1 payment to confirm', '/(protected)/notification-inbox'],
      ['Sort: 3 transactions without a category', { pathname: '/(protected)/(tabs)/transactions', params: { category: 'uncategorized' } }],
      ['Link: 2 transfers to link', '/(protected)/replenishments'],
      ['Plan: €400.00 could go to savings', '/(protected)/savings'],
    ];
    for (const [name, target] of cases) {
      await press(name);
      expect(router.push).toHaveBeenLastCalledWith(target);
    }
  });

  it('masks amounts when values are hidden', async () => {
    usePrivacyStore.setState({ hideValues: true });
    await renderCard();
    await press('See all 6');
    expect(screen.getByText('Limit passed')).toBeTruthy();
    const amounts = screen.getAllByText(/€/);
    expect(amounts).toHaveLength(2);
    for (const amount of amounts) expect(amount).not.toHaveTextContent(/€[^ ]*\d/);
    expect(screen.queryByText(/25\.50|200|30\.00|400/)).toBeNull();
    for (const button of screen.getAllByRole('button')) {
      expect(button.props.accessibilityLabel ?? '').not.toMatch(/400/);
    }
  });

  it('says when nothing needs you', async () => {
    await renderCard([]);
    expect(screen.getByText('Nothing needs you right now.')).toBeTruthy();
  });
});
