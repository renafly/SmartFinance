import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/config/i18n';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { usePrivacyStore } from '@/stores/privacyStore';
import { ThemeProvider } from '@/theme/ThemeProvider';

import type { NetWorthData } from '../hooks/useNetWorth';
import type { NetWorth } from '../net-worth';
import { NetWorthCard } from './net-worth-card';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) } }));

jest.setTimeout(60000);

const NET: NetWorth = {
  total: 12000,
  change: 1140,
  added: 900,
  returns: 240,
  parts: [
    { key: 'invested', amount: 9000 },
    { key: 'cash', amount: 3500 },
    { key: 'cards', amount: -500 },
  ],
  months: Array.from({ length: 12 }, (_, index) => ({
    month: `2026-${String(index + 1).padStart(2, '0')}`,
    total: index === 0 ? -5 : 1000 * (index + 1),
  })),
};

const OWNERS = [
  { id: 'u1', label: 'You' },
  { id: null, label: 'Shared' },
];

async function renderCard(net: Partial<NetWorth> = {}, owners: NetWorthData['owners'] = OWNERS) {
  const of = jest.fn((owner?: string | null) => ({ ...NET, ...net, total: owner === null ? 42 : (net.total ?? NET.total) }));
  await render(
    <ThemeProvider>
      <NetWorthCard data={{ owners, of }} />
    </ThemeProvider>,
  );
  return of;
}

const hidden = { includeHiddenElements: true };

describe('NetWorthCard', () => {
  beforeEach(() => {
    mockPush.mockClear();
    usePreferencesStore.setState({ currency: 'EUR' });
    usePrivacyStore.setState({ hideValues: false });
  });

  it('shows the total, the change, the months and the parts', async () => {
    await renderCard();
    expect(screen.getByText('€12,000.00')).toBeTruthy();
    expect(screen.getByText('Up €1,140.00 in December: €900.00 added, €240.00 returns')).toBeTruthy();
    // the negative month has no bar
    expect(screen.getAllByTestId('net-bar', hidden)).toHaveLength(11);
    expect(screen.getByTestId('net-split', hidden).children).toHaveLength(2);
    expect(screen.getByText('Owed on cards', hidden)).toBeTruthy();
    expect(screen.getByText('Jan', hidden)).toBeTruthy();
    expect(screen.getByText('Dec', hidden)).toBeTruthy();
  });

  it('words a loss and leaves a zero part out', async () => {
    await renderCard({ change: -60, added: 0, returns: -60 });
    expect(screen.getByText('Down €60.00 in December: €60.00 lost in value')).toBeTruthy();
  });

  it('filters by owner', async () => {
    const of = await renderCard();
    await fireEvent.press(screen.getByRole('button', { name: 'Shared' }));
    expect(of).toHaveBeenLastCalledWith(null);
    expect(screen.getByText('€42.00')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Everyone' }));
    expect(of).toHaveBeenLastCalledWith(undefined);
  });

  it('has no person buttons with one owner', async () => {
    await renderCard({}, [OWNERS[0]]);
    expect(screen.queryByRole('button', { name: 'Everyone' })).toBeNull();
  });

  it('opens accounts', async () => {
    await renderCard();
    await fireEvent.press(screen.getByRole('link', { name: 'See breakdown' }));
    expect(mockPush).toHaveBeenCalledWith('/(protected)/(tabs)/accounts');
  });

  it('draws no bars and gives no direction when values are hidden', async () => {
    usePrivacyStore.setState({ hideValues: true });
    await renderCard({ total: -12000 });
    expect(screen.queryAllByTestId('net-bar', hidden)).toHaveLength(0);
    expect(screen.queryByTestId('net-split', hidden)).toBeNull();
    expect(screen.queryByText(/Up |Down |added|returns/)).toBeNull();
    for (const amount of screen.getAllByText(/€/)) expect(amount).not.toHaveTextContent(/\d|[-+−]/);
  });
});
