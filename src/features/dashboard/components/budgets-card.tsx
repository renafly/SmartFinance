import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { darkColors } from '@/theme/colors';
import { typography } from '@/theme/typography';

import type { HomeBudget } from '../home-budgets';
import { BLOCK_PADDING, BlockButton, HomeBlock, useHomeMoney } from './home-block';

const SCREEN = '/(protected)/category-budgets';

// The same in both themes, as the spending card.
const TONES = {
  over: { background: darkColors.financialNegative, ink: darkColors.background, track: 'rgba(0, 0, 0, 0.2)' },
  near: { background: darkColors.financialAttention, ink: darkColors.background, track: 'rgba(0, 0, 0, 0.2)' },
  ok: { background: '#23262E', ink: darkColors.foreground, track: 'rgba(255, 255, 255, 0.16)' },
};

export function BudgetsCard({ budgets }: { budgets: HomeBudget[] }) {
  const { t } = useTranslation('common');
  const { hideValues } = useHomeMoney();
  const open = () => router.push(SCREEN);
  // by state or percent, the order itself would say which budgets are in trouble
  const shown = hideValues ? [...budgets].sort((a, b) => a.name.localeCompare(b.name)) : budgets;

  return (
    <HomeBlock title={t('dashboard.home.budgets.title')} link={{ label: t('dashboard.home.budgets.seeAll'), onPress: open }}>
      {shown.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>{t('dashboard.home.budgets.none')}</Text>
          <BlockButton label={t('dashboard.home.budgets.set')} onPress={open} />
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroller} contentContainerStyle={styles.tiles}>
          {shown.map((budget) => (
            <Tile key={budget.categoryId} budget={budget} />
          ))}
        </ScrollView>
      )}
    </HomeBlock>
  );
}

function Tile({ budget }: { budget: HomeBudget }) {
  const { t } = useTranslation('common');
  const { hideValues, money } = useHomeMoney();
  const tone = TONES[hideValues ? 'ok' : budget.state];
  const text = { color: tone.ink };
  const isOver = !hideValues && budget.left < 0;

  return (
    <View style={[styles.tile, { backgroundColor: tone.background }]}>
      <View style={styles.head}>
        <Text numberOfLines={1} style={[styles.name, text]}>
          {budget.name}
        </Text>
        {hideValues ? null : (
          <Text style={[styles.small, styles.percent, text]}>{t('dashboard.home.budgets.spentPercent', { percent: budget.percent })}</Text>
        )}
      </View>
      <View>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.amount, text]}>
          {money(Math.abs(budget.left))}
        </Text>
        <Text style={[styles.small, text]}>
          {t(`dashboard.home.budgets.${isOver ? 'overBy' : 'leftOf'}`, { limit: money(budget.limit) })}
        </Text>
      </View>
      {hideValues ? null : (
        <View aria-hidden testID="budget-bar" style={[styles.track, { backgroundColor: tone.track }]}>
          <View style={[styles.fill, { backgroundColor: tone.ink, width: `${Math.max(0, Math.min(100, budget.percent))}%` }]} />
        </View>
      )}
      <View style={styles.facts}>
        {hideValues || budget.onCourse === null ? null : (
          <Text style={[styles.small, text]}>{t('dashboard.home.budgets.onCourse', { amount: money(budget.onCourse) })}</Text>
        )}
        <Text style={[styles.small, text]}>{t('dashboard.home.budgets.lastMonth', { amount: money(budget.lastMonth) })}</Text>
      </View>
      <View style={styles.action}>
        <BlockButton
          label={t('dashboard.home.budgets.adjust')}
          accessibilityLabel={t('dashboard.home.budgets.adjustNamed', { name: budget.name })}
          onPress={() =>
            router.push({ pathname: SCREEN, params: { adjust: budget.categoryId, amount: String(budget.limit) } })
          }
        />
      </View>
    </View>
  );
}

const semibold = { fontFamily: typography.fontFamily.semibold } as const;

const styles = StyleSheet.create({
  // runs to the edges of the block, so a cut-off tile shows there is more
  scroller: { marginHorizontal: -BLOCK_PADDING },
  tiles: { gap: 8, paddingHorizontal: BLOCK_PADDING },
  tile: { width: 208, borderRadius: 18, padding: 14, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  name: { ...semibold, flexShrink: 1, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: typography.fontFamily.medium, fontSize: 12, lineHeight: 16 },
  percent: { flexShrink: 0 },
  amount: { ...semibold, fontSize: 28, lineHeight: 32, letterSpacing: -0.84, fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  facts: { gap: 2 },
  // keeps the buttons of all tiles on one line
  action: { marginTop: 'auto', alignItems: 'flex-start' },
  empty: { gap: 12, alignItems: 'flex-start' },
  emptyText: { fontFamily: typography.fontFamily.medium, fontSize: 14, lineHeight: 20, color: darkColors.foreground },
});
