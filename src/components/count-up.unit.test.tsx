import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { CountUp } from './count-up';

const total = (value: number | null) => (
  <Text testID="total">
    <CountUp value={value} format={(amount) => amount.toFixed(2)} />
  </Text>
);
const shown = (text: string) => expect(screen.getByTestId('total')).toHaveTextContent(text);
const advance = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

describe('CountUp', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(useReducedMotion).mockReturnValue(false);
  });
  afterEach(() => jest.useRealTimers());

  it('shows the first loaded value at once', async () => {
    await render(total(null));
    shown('0.00');
    await screen.rerender(total(100));
    shown('100.00');
  });

  it('counts between the two values and ends on the exact one', async () => {
    await render(total(100));
    await screen.rerender(total(200.37));
    await advance(200);
    const midway = Number(screen.getByTestId('total').children.join(''));
    expect(midway).toBeGreaterThan(100);
    expect(midway).toBeLessThan(200.37);
    await advance(1000);
    shown('200.37');
  });

  it('goes on from where it is when the value changes mid-count', async () => {
    await render(total(0));
    await screen.rerender(total(100));
    await advance(200);
    await screen.rerender(total(50));
    await advance(1000);
    shown('50.00');
  });

  it('jumps to the new value with Reduce Motion', async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);
    await render(total(100));
    await screen.rerender(total(200));
    shown('200.00');
  });
});
