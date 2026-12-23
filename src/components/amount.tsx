import { Platform, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { CountUp } from '@/components/count-up';
import { formatCurrency } from '@/components/migrated-page';
import { displayCurrency } from '@/shared/lib/mask-currency';
import { usePrivacyStore } from '@/stores/privacyStore';
import { useTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/typography';

export type AmountTone = 'income' | 'expense' | 'transfer' | 'invested' | 'saved' | 'neutral';
export type AmountSize = 'hero' | 'title' | 'row' | 'meta';

type AmountProps = {
  /** null or undefined means not loaded yet; it shows as zero. */
  value: number | string | null | undefined;
  /** Money type: picks the colour, and the ＋/− sign for income and expense. */
  tone?: AmountTone;
  size?: AmountSize;
  style?: StyleProp<TextStyle>;
};

const SIZES: Record<AmountSize, TextStyle> = {
  hero: { fontSize: 40, lineHeight: 46, letterSpacing: -1.2, fontFamily: typography.fontFamily.monoMedium },
  title: { fontSize: 24, lineHeight: 30, letterSpacing: -0.6, fontFamily: typography.fontFamily.monoMedium },
  row: { fontSize: 15, lineHeight: 20, fontFamily: typography.fontFamily.monoMedium },
  meta: { fontSize: 13, lineHeight: 18, fontFamily: typography.fontFamily.mono },
};

/**
 * Every money figure: monospaced tabular digits so columns line up, the
 * money type's colour plus a sign for income/expense (never colour alone),
 * and the app-wide "hide values" mask.
 */
export function Amount({ value, tone = 'neutral', size = 'row', style }: AmountProps) {
  const { colors } = useTheme();
  const hideValues = usePrivacyStore((s) => s.hideValues);

  const num = Number(value ?? 0);
  const signed = tone === 'income' || tone === 'expense';
  const format = (amount: number) => formatCurrency(signed ? Math.abs(amount) : amount);
  // Only the big totals count to a new value, and never while hidden: the digits would give it away.
  const counts = (size === 'hero' || size === 'title') && !hideValues;
  const sign = tone === 'income' ? '+' : tone === 'expense' ? '−' : '';
  const color = {
    income: colors.financialPositive,
    expense: colors.financialNegative,
    transfer: colors.financialNeutral,
    invested: colors.financialInvested,
    saved: colors.financialGoal,
    neutral: colors.text,
  }[tone];

  return (
    <Text
      // Native screen readers get the final value even mid-count; on web a plain text element can't carry a label.
      accessibilityLabel={counts && Platform.OS !== 'web' ? `${sign}${format(num)}` : undefined}
      style={[styles.base, SIZES[size], { color }, style]}
    >
      {sign}
      {counts ? <CountUp value={value == null ? null : num} format={format} /> : displayCurrency(format(num), hideValues)}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: { fontVariant: ['tabular-nums'] },
});
