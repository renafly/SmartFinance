import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import '@/config/i18n';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { usePrivacyStore } from '@/stores/privacyStore';
import { ThemeProvider } from '@/theme/ThemeProvider';

import type { HomeTransfersData } from '../hooks/useHomeTransfers';
import { TransfersCard } from './transfers-card';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.setTimeout(60000);

const DATA: HomeTransfersData = {
  today: '2026-12-23',
  moved: 900,
  repayment: {
    expenseId: 'tv',
    title: 'TV',
    steps: ['Savings', 'Joint', 'Card'].map((account) => ({ accountId: account, account, amount: 60, date: '2026-12-03' })),
    paid: 60,
    total: 100,
    outstanding: 40,
    transfers: 1,
  },
  suggestion: { amount: 25, title: 'Sofa', account: 'Card', date: '2026-12-20' },
  latest: [{ groupId: 'g', from: 'Joint', to: 'another account', amount: 12, date: '2026-12-22' }],
  isEmpty: false,
};

const renderCard = (data: HomeTransfersData = DATA) =>
  render(
    <ThemeProvider>
      <TransfersCard data={data} />
    </ThemeProvider>,
  );

describe('TransfersCard', () => {
  beforeEach(() => {
    jest.mocked(router.push).mockClear();
    usePreferencesStore.setState({ currency: 'EUR' });
    usePrivacyStore.setState({ hideValues: false });
  });

  it('shows the amount, the chain, the suggestion and the latest transfers', async () => {
    await renderCard();
    expect(screen.getByText('€900.00')).toBeTruthy();
    expect(screen.getByText('moved between your own accounts in December. Never counted as income or spending.')).toBeTruthy();
    for (const label of ['From', 'Through', 'To']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText('€60.00 of €100.00 paid back')).toBeTruthy();
    expect(screen.getByText('1 transfer so far, €40.00 still to come')).toBeTruthy();
    expect(screen.getByTestId('repayment-progress', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('€25.00 may pay back Sofa')).toBeTruthy();
    expect(screen.getByText('Joint to another account')).toBeTruthy();
  });

  it('opens transfers and replenishments', async () => {
    await renderCard();
    await fireEvent.press(screen.getByRole('link', { name: 'See all transfers' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Link: Sofa' }));
    expect(jest.mocked(router.push).mock.calls).toEqual([['/(protected)/transfers'], ['/(protected)/replenishments']]);
  });

  it('draws no progress and no amount when values are hidden', async () => {
    usePrivacyStore.setState({ hideValues: true });
    await renderCard();
    expect(screen.queryByTestId('repayment-progress', { includeHiddenElements: true })).toBeNull();
    for (const amount of screen.getAllByText(/€/)) expect(amount).not.toHaveTextContent(/€\s?\d/);
  });

  it('says when there are no transfers', async () => {
    await renderCard({ ...DATA, moved: 0, repayment: null, suggestion: null, latest: [], isEmpty: true });
    expect(screen.getByText('No transfers yet.')).toBeTruthy();
    expect(screen.queryByText(/€/)).toBeNull();
  });
});
