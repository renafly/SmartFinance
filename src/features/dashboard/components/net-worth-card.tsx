import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { darkColors } from '@/theme/colors';
import { typography } from '@/theme/typography';

import type { NetWorthData } from '../hooks/useNetWorth';
import type { NetWorthPart } from '../net-worth';
import { HomeBlock, pressedState, TOUCH, useHomeMoney } from './home-block';

const BARS_HEIGHT = 64;
const MUTED_BAR = '#3A3F4B';
const PART_COLORS: Record<NetWorthPart, string> = {
  invested: darkColors.financialInvested,
  goals: darkColors.financialGoal,
  savings: '#FFE3AE',
  cash: darkColors.financialNeutral,
  cards: darkColors.financialNegative,
};

export function NetWorthCard({ data }: { data: NetWorthData }) {
  const { t, i18n } = useTranslation('common');
  const { hideValues, money } = useHomeMoney();
  const [chosen, setOwner] = useState<string | null | undefined>(undefined);
  const owner = data.owners.length >= 2 && data.owners.some(({ id }) => id === chosen) ? chosen : undefined;
  const net = useMemo(() => data.of(owner), [data, owner]);

  const monthName = (month: string, length: 'long' | 'short') =>
    parseLocalCalendarDate(`${month}-01`)!.toLocaleDateString(i18n.language?.startsWith('pt') ? 'pt-PT' : 'en-GB', {
      month: length,
    });
  const amount = (value: number) => ({ amount: money(Math.abs(value)) });

  const changeLine = () => {
    const direction = net.change > 0 ? 'up' : net.change < 0 ? 'down' : 'flat';
    const head = t(`dashboard.home.net.${direction}`, {
      ...amount(net.change),
      month: monthName(net.months[net.months.length - 1].month, 'long'),
    });
    const details = [
      net.added !== 0 && t(`dashboard.home.net.${net.added > 0 ? 'added' : 'takenOut'}`, amount(net.added)),
      net.returns !== 0 && t(`dashboard.home.net.${net.returns > 0 ? 'returns' : 'losses'}`, amount(net.returns)),
    ].filter(Boolean);
    return details.length ? `${head}: ${details.join(', ')}` : head;
  };

  const highest = Math.max(0, ...net.months.map((month) => month.total));
  const positive = net.parts.filter((part) => part.amount > 0);

  return (
    <HomeBlock
      title={t('dashboard.home.net.title')}
      link={{ label: t('dashboard.home.net.seeBreakdown'), onPress: () => router.push('/(protected)/(tabs)/accounts') }}
    >
      {data.owners.length >= 2 ? (
        <View style={styles.row}>
          {[{ id: undefined, label: t('dashboard.home.net.everyone') }, ...data.owners].map(({ id, label }) => {
            const selected = id === owner;
            return (
              <Pressable
                key={id === undefined ? 'everyone' : (id ?? 'shared')}
                accessibilityRole="button"
                {...pressedState(selected)}
                onPress={() => setOwner(id)}
                hitSlop={TOUCH}
                style={[styles.choice, { backgroundColor: selected ? darkColors.foreground : MUTED_BAR }]}
              >
                <Text style={[styles.text, selected && { color: darkColors.background }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.total}>
        {money(net.total)}
      </Text>

      {hideValues ? null : (
        <>
          <Text style={styles.text}>{changeLine()}</Text>
          <View aria-hidden>
            <View style={styles.bars}>
              {net.months.map(({ month, total }, index) => (
                <View key={month} style={styles.barSlot}>
                  {total > 0 ? (
                    <View
                      testID="net-bar"
                      style={[
                        styles.bar,
                        {
                          height: (total / highest) * BARS_HEIGHT,
                          backgroundColor: index === net.months.length - 1 ? darkColors.foreground : MUTED_BAR,
                        },
                      ]}
                    />
                  ) : null}
                </View>
              ))}
            </View>
            <View style={styles.axis}>
              <Text style={styles.axisText}>{monthName(net.months[0].month, 'short')}</Text>
              <Text style={styles.axisText}>{monthName(net.months[net.months.length - 1].month, 'short')}</Text>
            </View>
          </View>
          {positive.length ? (
            <View aria-hidden testID="net-split" style={styles.split}>
              {positive.map((part) => (
                <View key={part.key} style={{ flex: part.amount, backgroundColor: PART_COLORS[part.key] }} />
              ))}
            </View>
          ) : null}
        </>
      )}

      <View style={styles.legend}>
        {net.parts.map((part) => (
          <View key={part.key} style={styles.entry}>
            <View aria-hidden style={[styles.dot, { backgroundColor: PART_COLORS[part.key] }]} />
            <Text style={styles.text}>{t(`dashboard.home.net.${part.key}`)}</Text>
            <Text style={styles.text}>{money(part.amount)}</Text>
          </View>
        ))}
      </View>
    </HomeBlock>
  );
}

const semibold = { fontFamily: typography.fontFamily.semibold, color: darkColors.foreground } as const;

const styles = StyleSheet.create({
  // react-native-web never shrinks a View by itself, so without this the buttons run past the card
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, flexShrink: 1 },
  choice: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center' },
  text: { ...semibold, fontSize: 14, lineHeight: 20 },
  total: { ...semibold, fontSize: 44, lineHeight: 48, letterSpacing: -1.76, fontVariant: ['tabular-nums'] },
  bars: { height: BARS_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  barSlot: { flex: 1 },
  bar: { borderRadius: 4 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { ...semibold, fontSize: 12, lineHeight: 16 },
  split: { height: 28, flexDirection: 'row', gap: 2, borderRadius: 8, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
