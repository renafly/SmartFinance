import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PanResponder, Pressable, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';

import { darkColors } from '@/theme/colors';

const HEIGHT = 210;
/** So a day without money still shows where it is. */
const MIN_BAR = 4;

export type Bar = { key: string; value: number; tone: 'past' | 'expected' | 'unusual' };

type DailyBarsProps = {
  bars: Bar[];
  selected: number;
  onSelect: (index: number) => void;
  average?: number;
  describe: (index: number) => string;
};

/** One bar per day. Press, drag sideways, or use the arrow keys to select a day. */
export function DailyBars({ bars, selected, onSelect, average, describe }: DailyBarsProps) {
  const { t } = useTranslation('common');
  const [width, setWidth] = useState(0);

  const values = bars.map((bar) => bar.value);
  const low = Math.min(0, ...values);
  const high = Math.max(0, average ?? 0, ...values);
  // with nothing to draw, zero sits at the bottom
  const scale = HEIGHT / (high - low || 1);
  const zero = high === low ? HEIGHT : high * scale;

  const select = (index: number) => {
    const next = Math.max(0, Math.min(bars.length - 1, index));
    if (next !== selected) onSelect(next);
  };
  const selectAt = (x: number | undefined) => {
    if (width > 0 && x !== undefined) select(Math.floor((x / width) * bars.length));
  };

  const { panHandlers } = PanResponder.create({
    // sideways only, so the page still scrolls from here
    onMoveShouldSetPanResponder: (_event, { dx, dy }) => Math.abs(dx) > 4 && Math.abs(dx) > Math.abs(dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: ({ nativeEvent }) => selectAt(nativeEvent.locationX),
  });

  const webProps = {
    onKeyDown: (event: { key: string; preventDefault: () => void }) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      select(selected + step);
    },
  } as ViewProps;

  return (
    <View
      {...panHandlers}
      {...webProps}
      accessible
      tabIndex={0}
      accessibilityRole="adjustable"
      aria-label={t('dashboard.home.chartDay')}
      aria-valuemin={0}
      aria-valuemax={bars.length - 1}
      aria-valuenow={selected}
      aria-valuetext={describe(selected)}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => select(selected + (nativeEvent.actionName === 'increment' ? 1 : -1))}
      style={[styles.chart, webChart]}
    >
      <Pressable
        testID="daily-bars-press"
        accessible={false}
        tabIndex={-1}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        // a web click carries offsetX instead of locationX
        onPress={({ nativeEvent }) => selectAt(nativeEvent.locationX ?? (nativeEvent as unknown as MouseEvent).offsetX)}
        style={StyleSheet.absoluteFill}
      >
        <View aria-hidden style={styles.bars}>
          {bars.map(({ key, value, tone }, index) => {
            const height = Math.max(MIN_BAR, Math.abs(value) * scale);
            return (
              <View key={key} style={styles.column}>
                <View
                  testID="daily-bar"
                  style={[
                    styles.bar,
                    styles[tone],
                    index === selected && styles.selected,
                    { height, top: value < 0 ? Math.min(zero, HEIGHT - height) : Math.max(0, zero - height) },
                  ]}
                />
              </View>
            );
          })}
          {low < 0 ? <View testID="zero-line" style={[styles.zeroLine, { top: zero }]} /> : null}
          {average ? <View style={[styles.average, { top: zero - average * scale }]} /> : null}
        </View>
      </Pressable>
    </View>
  );
}

// Web only: a finger moving up or down scrolls the page, sideways selects.
const webChart = { touchAction: 'pan-y', userSelect: 'none', cursor: 'pointer' } as unknown as ViewStyle;

const styles = StyleSheet.create({
  chart: { height: HEIGHT, borderRadius: 8, outlineColor: darkColors.background, outlineOffset: 4 },
  bars: { flex: 1, flexDirection: 'row', gap: 3, pointerEvents: 'none' },
  column: { flex: 1 },
  bar: { position: 'absolute', left: 0, right: 0, borderRadius: 6 },
  past: { backgroundColor: darkColors.background },
  expected: { backgroundColor: darkColors.background, opacity: 0.3 },
  unusual: { backgroundColor: darkColors.financialAttention },
  selected: { backgroundColor: '#FFFFFF', opacity: 1 },
  zeroLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: darkColors.background },
  // iOS draws dashes only when all four sides have the same border
  average: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 0,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: darkColors.background,
  },
});
