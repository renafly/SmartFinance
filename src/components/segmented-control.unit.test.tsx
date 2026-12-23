import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import '@/config/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { SegmentedControl } from './segmented-control';

jest.setTimeout(60000);

describe('SegmentedControl', () => {
  beforeEach(() => jest.mocked(Haptics.selectionAsync).mockClear());

  async function renderControl(onChange: jest.Mock) {
    await render(
      <ThemeProvider>
        <SegmentedControl
          value="month"
          onChange={onChange}
          options={[
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
          ]}
        />
      </ThemeProvider>,
    );
  }

  it('reports the new choice and ticks once', async () => {
    const onChange = jest.fn();
    await renderControl(onChange);
    fireEvent.press(screen.getByText('Year'));
    expect(onChange).toHaveBeenCalledWith('year');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('does not tick when the selected option is pressed again', async () => {
    const onChange = jest.fn();
    await renderControl(onChange);
    fireEvent.press(screen.getByText('Month'));
    expect(onChange).toHaveBeenCalledWith('month');
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });

  it('keeps announcing and reporting choices once the segments are measured', async () => {
    const onChange = jest.fn();
    await renderControl(onChange);
    const [month, year] = screen.getAllByRole('radio');
    await fireEvent(month, 'layout', { nativeEvent: { layout: { x: 4, y: 4, width: 70, height: 32 } } });
    await fireEvent(year, 'layout', { nativeEvent: { layout: { x: 76, y: 4, width: 60, height: 32 } } });

    expect(screen.getByRole('radio', { checked: true })).toHaveTextContent('Month');
    fireEvent.press(screen.getByText('Year'));
    expect(onChange).toHaveBeenCalledWith('year');
  });
});
