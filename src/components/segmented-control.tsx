import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { motion } from '@/theme/motion';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { textStyles, typography } from '@/theme/typography';
import { useTheme } from '@/theme/ThemeProvider';

type SegmentedControlProps<T extends string> = {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
};

type SegmentLayout = { x: number; width: number };

/**
 * DS v2 control for mutually exclusive choices (view, period, sort):
 * one muted track, and a raised thumb that slides to the selected segment.
 * Scrolls sideways instead of wrapping when the options don't fit.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const { colors } = useTheme();
  const [segments, setSegments] = useState<Partial<Record<T, SegmentLayout>>>({});
  const selectedSegment = segments[value];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={accessibilityLabel}
        style={[styles.track, { backgroundColor: colors.surfaceMuted, borderColor: colors.surfaceMuted }]}
      >
        {selectedSegment ? <Thumb {...selectedSegment} /> : null}
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => {
                // Tick only on a real change; web has no meaningful haptics.
                if (!selected && Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
                onChange(option.value);
              }}
              onLayout={({ nativeEvent: { layout } }) =>
                setSegments((current) => ({ ...current, [option.value]: { x: layout.x, width: layout.width } }))
              }
              hitSlop={{ top: 6, bottom: 6 }}
              style={[
                styles.segment,
                // Until the segment is measured there is no thumb to show the selection.
                selected && !selectedSegment && { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  selected
                    ? { color: colors.text, fontFamily: typography.fontFamily.semibold }
                    : { color: colors.textSecondary },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

/** Mounted once the selected segment is measured, so it slides between segments but never into the first one. */
function Thumb({ x, width }: SegmentLayout) {
  const { colors } = useTheme();
  const slide = useAnimatedStyle(() => ({
    width: withTiming(width, motion.state),
    transform: [{ translateX: withTiming(x, motion.state) }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.thumb, { backgroundColor: colors.surface, borderColor: colors.border }, slide]}
    />
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    // Never wider than the parent (even inside a row), so long option
    // lists scroll instead of overflowing off-screen.
    flexShrink: 1,
    maxWidth: '100%',
  },
  track: {
    flexDirection: 'row',
    padding: 3,
    gap: 2,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  thumb: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    // Measured positions include the track's border, absolute ones start inside it.
    left: -1,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  segment: {
    minHeight: 32,
    paddingHorizontal: spacing(3),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    ...textStyles.label,
  },
});
