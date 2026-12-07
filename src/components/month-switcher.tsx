import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { MonthPickerField } from '@/components/date-picker-field';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';

/** Moves a "YYYY-MM" month by `delta` months; anything unparseable is returned as-is. */
export function shiftMonth(month: string, delta: number) {
  const match = /^(\d{4})-(\d{2})/.exec(month);
  if (!match) return month;
  const index = Number(match[1]) * 12 + (Number(match[2]) - 1) + delta;
  const year = Math.floor(index / 12);
  return `${year}-${String(index - year * 12 + 1).padStart(2, '0')}`;
}

type MonthSwitcherProps = {
  label: string;
  value: string;
  onChange: (month: string) => void;
};

/** ‹ month › control for month-scoped screens (Monthly Budget, Category Budgets). */
export function MonthSwitcher({ label, value, onChange }: MonthSwitcherProps) {
  const { colors } = useTheme();
  const { t } = useTranslation('common');

  const arrow = (delta: -1 | 1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={delta < 0 ? t('monthSwitcher.previous') : t('monthSwitcher.next')}
      onPress={() => onChange(shiftMonth(value, delta))}
      hitSlop={4}
      style={({ pressed }) => [
        styles.arrow,
        { borderColor: colors.border, backgroundColor: colors.surface },
        pressed && { backgroundColor: colors.surfaceMuted },
      ]}
    >
      <Ionicons name={delta < 0 ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.text} />
    </Pressable>
  );

  return (
    <View style={styles.row}>
      {arrow(-1)}
      <View style={styles.picker}>
        <MonthPickerField label={label} value={value} onChange={onChange} placeholder="MM-YYYY" />
      </View>
      {arrow(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing(2),
  },
  picker: {
    flex: 1,
    minWidth: 180,
  },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
