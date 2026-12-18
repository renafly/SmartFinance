import { render, screen } from '@testing-library/react-native';

import TransactionLink from '@/app/(protected)/transactions/[id]';

let mockId: string | undefined = 'tx1';
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: mockId }),
  Redirect: ({ href }: { href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText testID="redirect">{href}</MockText>;
  },
}));

describe('/transactions/[id]', () => {
  it("opens the Transactions screen with that transaction's edit dialog", async () => {
    mockId = 'tx1';
    await render(<TransactionLink />);
    expect(screen.getByTestId('redirect').props.children).toBe('/(protected)/(tabs)/transactions?edit=tx1');
  });

  it('encodes the id so it cannot inject other parameters', async () => {
    mockId = 'a&view=scheduled';
    await render(<TransactionLink />);
    expect(screen.getByTestId('redirect').props.children).toBe(
      '/(protected)/(tabs)/transactions?edit=a%26view%3Dscheduled',
    );
  });
});
