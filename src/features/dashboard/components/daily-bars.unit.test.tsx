import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import '@/config/i18n';

import { DailyBars, type Bar } from './daily-bars';

jest.setTimeout(60000);

const toBars = (values: number[]): Bar[] =>
  values.map((value, index) => ({ key: String(index), value, tone: 'past' }));

async function renderBars(values: number[], selected = 0, average?: number) {
  const onSelect = jest.fn();
  await render(
    <DailyBars bars={toBars(values)} selected={selected} onSelect={onSelect} average={average} describe={(index) => `Day ${index + 1}`} />,
  );
  return onSelect;
}

// Called directly: fireEvent skips a view that refuses the touch responder, as this one does on touch start.
const slider = () => screen.getByRole('adjustable').props;
const hidden = { includeHiddenElements: true };
const barStyles = () => screen.getAllByTestId('daily-bar', hidden).map((bar) => StyleSheet.flatten(bar.props.style));

describe('DailyBars', () => {
  it('draws negative values below the zero line', async () => {
    await renderBars([100, -50]);
    const [positive, negative] = barStyles();
    const zero = StyleSheet.flatten(screen.getByTestId('zero-line', hidden).props.style).top;
    expect(positive.top + positive.height).toBeCloseTo(zero);
    expect(negative.top).toBeCloseTo(zero);
    expect(positive.height / negative.height).toBeCloseTo(2);
  });

  it('keeps a tiny negative value inside the chart', async () => {
    await renderBars([3000, -1]);
    const [, negative] = barStyles();
    expect(negative.height).toBe(4);
    expect(negative.top + negative.height).toBeLessThanOrEqual(120);
  });

  it('survives a month with no spending', async () => {
    await renderBars([0, 0, 0], 2, 0);
    expect(JSON.stringify(screen.toJSON(), (_key, value) => (Number.isNaN(value) ? 'NaN' : value))).not.toContain('NaN');
    for (const { top, height } of barStyles()) expect(top + height).toBe(120);
  });

  it('moves with increment and decrement', async () => {
    const act = (actionName: string) => slider().onAccessibilityAction({ nativeEvent: { actionName } });

    let onSelect = await renderBars([1, 2, 3], 1);
    expect(screen.getByRole('adjustable')).toHaveAccessibilityValue({ text: 'Day 2' });
    act('increment');
    act('decrement');
    expect(onSelect.mock.calls).toEqual([[2], [0]]);
    await screen.unmount();

    onSelect = await renderBars([1, 2, 3], 2);
    act('increment');
    expect(onSelect).not.toHaveBeenCalled();
    await screen.unmount();

    onSelect = await renderBars([1, 2, 3], 0);
    act('decrement');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('moves with the arrow keys', async () => {
    const onSelect = await renderBars([1, 2, 3], 1);
    const preventDefault = jest.fn();
    for (const key of ['ArrowRight', 'ArrowLeft', 'Tab']) {
      slider().onKeyDown({ key, preventDefault });
    }
    expect(onSelect.mock.calls).toEqual([[2], [0]]);
    expect(preventDefault).toHaveBeenCalledTimes(2);
  });

  it('selects the pressed day', async () => {
    const onSelect = await renderBars([1, 2, 3]);
    const area = screen.getByTestId('daily-bars-press', hidden);
    await fireEvent(area, 'layout', { nativeEvent: { layout: { width: 300 } } });
    await fireEvent.press(area, { nativeEvent: { locationX: 150 } });
    await fireEvent.press(area, { nativeEvent: { locationX: 300 } });
    expect(onSelect.mock.calls).toEqual([[1], [2]]);
  });

  it('takes over a sideways drag and leaves a vertical one to the page', async () => {
    await renderBars([1, 2, 3]);
    const { onStartShouldSetResponderCapture, onMoveShouldSetResponderCapture, onMoveShouldSetResponder } = slider();
    const drag = (dx: number, dy: number) => {
      const event = {
        nativeEvent: { touches: [{}] },
        touchHistory: {
          numberActiveTouches: 1,
          indexOfSingleActiveTouch: 0,
          mostRecentTimeStamp: 2,
          touchBank: [
            {
              touchActive: true,
              currentTimeStamp: 2,
              currentPageX: dx,
              currentPageY: dy,
              previousTimeStamp: 1,
              previousPageX: 0,
              previousPageY: 0,
            },
          ],
        },
      };
      onStartShouldSetResponderCapture(event);
      onMoveShouldSetResponderCapture(event);
      return onMoveShouldSetResponder(event);
    };
    expect(drag(20, 5)).toBe(true);
    expect(drag(5, 20)).toBe(false);
  });
});
