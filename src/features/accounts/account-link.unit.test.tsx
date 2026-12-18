import { render, screen } from '@testing-library/react-native';

import AccountLink from '@/app/(protected)/accounts/[id]';

let mockId: string | undefined = 'acc1';
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: mockId }),
  Redirect: ({ href }: { href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText testID="redirect">{href}</MockText>;
  },
}));

describe('/accounts/[id]', () => {
  it("opens the Accounts screen on that account's history", async () => {
    mockId = 'acc1';
    await render(<AccountLink />);
    expect(screen.getByTestId('redirect').props.children).toBe('/(protected)/(tabs)/accounts?account=acc1');
  });

  it('encodes the id', async () => {
    mockId = 'a&b';
    await render(<AccountLink />);
    expect(screen.getByTestId('redirect').props.children).toBe('/(protected)/(tabs)/accounts?account=a%26b');
  });
});
