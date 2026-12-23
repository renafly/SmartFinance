import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { PressableScale } from './pressable-scale';

const styleOf = () => StyleSheet.flatten(screen.getByRole('button').props.style);

describe('PressableScale', () => {
  it('shrinks while held, returns when let go, and still presses', async () => {
    const onPress = jest.fn();
    await render(<PressableScale accessibilityRole="button" onPress={onPress}><Text>Save</Text></PressableScale>);
    const button = screen.getByRole('button');

    await fireEvent(button, 'pressIn');
    expect(styleOf()).toMatchObject({ opacity: 0.85, transform: [{ scale: 0.97 }] });
    await fireEvent(button, 'pressOut');
    expect(styleOf()).toMatchObject({ opacity: 1, transform: [{ scale: 1 }] });

    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('dims and ignores presses while disabled', async () => {
    const onPress = jest.fn();
    await render(<PressableScale accessibilityRole="button" disabled onPress={onPress}><Text>Save</Text></PressableScale>);
    await fireEvent.press(screen.getByRole('button'));
    expect(onPress).not.toHaveBeenCalled();
    expect(styleOf()).toMatchObject({ opacity: 0.5, transform: [{ scale: 1 }] });
  });
});
