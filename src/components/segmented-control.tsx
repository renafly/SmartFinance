import * as Haptics from 'expo-haptics';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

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

/**
 * DS v2 control for mutually exclusive choices (view, period, sort):
 * one muted track, the selected segment raised on the surface color.
 * Scrolls sideways instead of wrapping when the options don't fit.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const { colors } = useTheme();

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={accessibilityLabel}
        style={[styles.track, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
      >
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
              hitSlop={{ top: 6, bottom: 6 }}
              style={[
                styles.segment,
                selected && { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  selected
                    ? { color: colors.text, fontWeight: typography.fontWeight.semibold }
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
    borderRadius: radius.md,
    borderWidth: 1,
  },
  segment: {
    minHeight: 32,
    paddingHorizontal: spacing(3),
    borderRadius: radius.sm + 1,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    ...textStyles.label,
  },
});
