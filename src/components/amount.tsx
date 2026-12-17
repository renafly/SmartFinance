import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { formatCurrency } from '@/components/migrated-page';
import { displayCurrency } from '@/shared/lib/mask-currency';
import { usePrivacyStore } from '@/stores/privacyStore';
import { useTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/typography';

export type AmountTone = 'income' | 'expense' | 'transfer' | 'invested' | 'saved' | 'neutral';
export type AmountSize = 'hero' | 'title' | 'row' | 'meta';

type AmountProps = {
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
  const formatted = formatCurrency(signed ? Math.abs(num) : num);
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
    <Text style={[styles.base, SIZES[size], { color }, style]}>
      {sign}
      {displayCurrency(formatted, hideValues)}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: { fontVariant: ['tabular-nums'] },
});
