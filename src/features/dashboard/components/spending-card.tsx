import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CountUp } from '@/components/count-up';
import { SkeletonRows } from '@/components/skeleton';
import { fromCents, toCents } from '@/features/transactions/utils/transaction-allocations';
import { parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { darkColors } from '@/theme/colors';
import { useResponsiveMetrics } from '@/theme/responsive';
import { typography } from '@/theme/typography';

import type { HomeConfig } from '../home-config';
import type { HomeSpending } from '../spending';
import { DailyBars, type Bar } from './daily-bars';
import { pressedState, TOUCH, useHomeMoney } from './home-block';

// The card looks the same in both themes, so it reads the dark palette directly.
const { financialNeutral: block, background: ink, foreground: onInk, financialAttention: attention } = darkColors;

const PADDING = 20;
const CENTS_SCALE = 0.42;

type SpendingCardProps = {
  data: HomeSpending | null;
  isError: boolean;
  onRetry: () => void;
  config: HomeConfig;
  onCustomize: () => void;
  onOpenTransactions: () => void;
};

export function SpendingCard({ data, isError, onRetry, config, onCustomize, onOpenTransactions }: SpendingCardProps) {
  const { t } = useTranslation('common');

  if (!config.showMainNumber && !config.showDailyAmount && !config.showTimeline) return null;

  if (isError) return <Message text={t('dashboard.home.loadFailed')} action={t('dashboard.home.retry')} onPress={onRetry} />;
  if (!data) {
    return (
      <View style={styles.card}>
        <SkeletonRows count={4} rowHeight={100} />
      </View>
    );
  }
  if (!data.hasCountedAccounts) {
    return <Message text={t('dashboard.home.noAccounts')} action={t('dashboard.home.openCustomize')} onPress={onCustomize} />;
  }
  return <Content data={data} config={config} onOpenTransactions={onOpenTransactions} />;
}

function Message({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  return (
    <View style={styles.card}>
      <Text style={styles.message}>{text}</Text>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" onPress={onPress} hitSlop={TOUCH} style={[styles.choice, { backgroundColor: ink }]}>
          <Text style={[styles.choiceText, { color: onInk }]}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Content({
  data,
  config,
  onOpenTransactions,
}: {
  data: HomeSpending;
  config: HomeConfig;
  onOpenTransactions: () => void;
}) {
  const { t, i18n } = useTranslation('common');
  const { hideValues, money } = useHomeMoney();
  const [chosenMetric, setMetric] = useState<'free' | 'left' | 'spent' | 'average'>('free');
  const [span, setSpan] = useState<'month' | 'week'>('month');
  const [chart, setChart] = useState<'spending' | 'balance'>('spending');
  const [chosenDate, setDate] = useState<string | null>(null);
  const [showsItems, setShowsItems] = useState(false);

  // The facts are left out while hidden, so nothing remains to show.
  if (hideValues && !config.showMainNumber && !config.showTimeline) return null;

  const { free, spending, pace } = data;
  const isWeek = span === 'week';
  const metric = chosenMetric === 'left' && !pace ? 'free' : chosenMetric;
  const average = isWeek ? spending.weekAverage : spending.monthAverage;
  const number = {
    free: free.freeToSpend,
    left: pace?.left ?? 0,
    spent: isWeek ? spending.weekTotal : spending.monthTotal,
    average,
  }[metric];

  const formatDay = (date: Date, month: 'long' | 'short') =>
    date.toLocaleDateString(i18n.language?.startsWith('pt') ? 'pt-PT' : 'en-GB', { day: 'numeric', month });
  const dayOf = (date: string, month: 'long' | 'short') => formatDay(parseLocalCalendarDate(date)!, month);

  const today = spending.days[spending.days.length - 1].date;
  const now = parseLocalCalendarDate(today)!;
  const lastMonthLength = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const lastMonthDay = new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), lastMonthLength));
  const difference = spending.monthTotal - spending.lastMonthToDate;

  const points: Bar[] =
    chart === 'balance'
      ? free.days.map(({ date, balance, expected }) => ({
          key: date,
          value: balance,
          tone: expected ? 'expected' : 'past',
        }))
      : (isWeek ? spending.weekDays : spending.days).map(({ date, amount, unusual }) => ({
          key: date,
          value: amount,
          tone: unusual ? 'unusual' : 'past',
        }));
  const indexOf = (date: string | null) => points.findIndex((point) => point.key === date);
  const selected = indexOf(chosenDate) >= 0 ? indexOf(chosenDate) : indexOf(today);
  const describeDay = ({ key, tone }: Bar) =>
    [
      key === today ? t('dashboard.home.today') : t('dashboard.home.onDate', { date: dayOf(key, 'long') }),
      tone === 'expected' && t('dashboard.home.expected'),
      tone === 'unusual' && !hideValues && t('dashboard.home.unusual'),
    ]
      .filter(Boolean)
      .join(', ');

  const metrics = [
    ['free', 'freeToSpend'],
    ['left', 'leftInBudgets'],
    ['spent', 'spent'],
    ['average', 'dailyAverage'],
  ] as const;
  const metricLabel = t(`dashboard.home.${metrics.find(([value]) => value === metric)![1]}`);

  return (
    <View style={styles.card}>
      {config.showMainNumber || config.showTimeline ? (
        <View style={styles.spread}>
          {config.showMainNumber ? (
            <View style={styles.row}>
              {metrics.map(([value, label]) =>
                value === 'left' && !pace ? null : (
                  <Choice key={value} selected={metric === value} onPress={() => setMetric(value)}>
                    {t(`dashboard.home.${label}`)}
                  </Choice>
                ),
              )}
            </View>
          ) : null}
          <View style={styles.row}>
            {(['month', 'week'] as const).map((value) => (
              <Choice key={value} selected={span === value} onPress={() => setSpan(value)}>
                {t(`dashboard.home.${value}`)}
              </Choice>
            ))}
          </View>
        </View>
      ) : null}

      {config.showMainNumber ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('dashboard.home.openTransactions', { label: metricLabel, amount: money(number) })}
          onPress={onOpenTransactions}
          style={styles.numberButton}
        >
          <BigNumber value={number} format={money} counts={!hideValues} />
        </Pressable>
      ) : null}

      {/* Which of these show, and their words, say whether the money is short, ahead or behind. */}
      {hideValues ? null : (
        <View style={styles.facts}>
          {config.showDailyAmount && free.freeToSpend < 0 ? (
            <Text style={[styles.pill, styles.attention]}>
              {t('dashboard.home.overBy', { amount: money(-free.freeToSpend) })}
            </Text>
          ) : null}
          {config.showDailyAmount && free.freeToSpend >= 0 && free.perDay !== null ? (
            <Text style={[styles.pill, styles.dark]}>
              {t('dashboard.home.safePerDay', { amount: money(free.perDay).replace(/\.00$/, '') })}
            </Text>
          ) : null}
          {pace && pace.ahead !== 0 ? (
            <Text style={pace.ahead > 0 ? [styles.pill, styles.attention] : styles.fact}>
              {t(`dashboard.home.${pace.ahead > 0 ? 'aheadOfPace' : 'behindPace'}`, { amount: money(Math.abs(pace.ahead)) })}
            </Text>
          ) : null}
          {difference !== 0 ? (
            <Text style={styles.fact}>
              {t(`dashboard.home.${difference < 0 ? 'lessThanLastMonth' : 'moreThanLastMonth'}`, {
                amount: money(Math.abs(difference)),
                date: formatDay(lastMonthDay, 'long'),
              })}
            </Text>
          ) : null}
        </View>
      )}

      {config.showTimeline ? (
        <>
          <View style={styles.spread}>
            <View aria-live="polite" style={styles.readout}>
              <Text style={styles.readAmount}>{money(points[selected].value)}</Text>
              <Text style={styles.readDay}>{describeDay(points[selected])}</Text>
            </View>
            <View style={styles.row}>
              {(['spending', 'balance'] as const).map((value) => (
                <Choice key={value} selected={chart === value} onPress={() => setChart(value)}>
                  {t(`dashboard.home.${value}`)}
                </Choice>
              ))}
            </View>
          </View>

          {hideValues ? null : (
            <View>
              <DailyBars
                bars={points}
                selected={selected}
                onSelect={(index) => setDate(points[index].key)}
                average={chart === 'spending' ? average : undefined}
                describe={(index) => `${money(points[index].value)}, ${describeDay(points[index])}`}
              />
              <View aria-hidden style={styles.axis}>
                <Text style={styles.axisText}>{dayOf(points[0].key, 'short')}</Text>
                {chart === 'spending' ? (
                  <Text style={styles.axisText}>{`${t('dashboard.home.dailyAverage')} ${money(average)}`}</Text>
                ) : null}
                <Text style={styles.axisText}>{dayOf(points[points.length - 1].key, 'short')}</Text>
              </View>
            </View>
          )}

          {free.items.length === 0 ? (
            <Text style={styles.readDay}>{t('dashboard.home.nothingUpcoming')}</Text>
          ) : (
            <View style={styles.items}>
              <Pressable
                accessibilityRole="button"
                aria-expanded={showsItems}
                onPress={() => setShowsItems(!showsItems)}
                hitSlop={TOUCH}
                style={[styles.choice, { backgroundColor: 'rgba(255, 255, 255, 0.28)' }]}
              >
                <Text style={[styles.choiceText, styles.itemTitle]}>
                  {t('dashboard.home.stillDue', {
                    count: free.items.length,
                    amount: money(fromCents(free.items.reduce((sum, item) => sum + toCents(item.amount), 0))),
                  })}
                </Text>
                <Ionicons name={showsItems ? 'chevron-up' : 'chevron-down'} size={16} color={ink} />
              </Pressable>
              {(showsItems ? free.items : []).map((item) => {
                const isShown = chart === 'balance' && points[selected].key === item.date;
                const text = [styles.choiceText, { color: isShown ? ink : onInk }];
                return (
                  <Pressable
                    key={item.key}
                    accessibilityRole="button"
                    {...pressedState(isShown)}
                    onPress={() => {
                      setChart('balance');
                      setDate(item.date);
                    }}
                    hitSlop={TOUCH}
                    style={[styles.choice, { backgroundColor: isShown ? '#FFFFFF' : ink }]}
                  >
                    <Text style={[text, styles.itemFixed]}>
                      {item.anyDay ? t('dashboard.home.anyDay') : dayOf(item.date, 'short')}
                    </Text>
                    <Text style={[text, styles.itemTitle]}>{item.title}</Text>
                    <Text
                      style={[text, styles.itemFixed]}
                    >{`${item.amount > 0 && !hideValues ? '+' : ''}${money(item.amount)}`}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      ) : null}
    </View>
  );
}

export function BigNumber({
  value,
  format,
  counts,
  color = ink,
}: {
  value: number;
  format: (value: number) => string;
  counts: boolean;
  color?: string;
}) {
  const responsive = useResponsiveMetrics();
  const [measured, setMeasured] = useState<number | null>(null);
  const width = measured ?? responsive.width - 2 * (responsive.pagePadding + PADDING);

  const split = (amount: number) => {
    const text = format(amount);
    const cents = text.lastIndexOf('.');
    return cents < 0 ? [text, ''] : [text.slice(0, cents), text.slice(cents)];
  };
  const [whole, cents] = split(value);
  // A digit is about 0.56 of the font size wide. adjustsFontSizeToFit does nothing on web, so long amounts shrink here.
  const fitting = width / ((whole.length + cents.length * CENTS_SCALE) * 0.56);
  const size = Math.floor(Math.min(84, Math.max(52, width * 0.1), fitting));
  const part = (index: 0 | 1) =>
    counts ? <CountUp value={value} format={(amount) => split(amount)[index]} /> : [whole, cents][index];

  return (
    <View onLayout={({ nativeEvent }) => setMeasured(nativeEvent.layout.width)}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.number, { color, fontSize: size, lineHeight: size, letterSpacing: size * -0.07 }]}
      >
        {part(0)}
        <Text style={{ fontSize: size * CENTS_SCALE, letterSpacing: size * CENTS_SCALE * -0.05 }}>{part(1)}</Text>
      </Text>
    </View>
  );
}

function Choice({ selected, onPress, children }: { selected: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      {...pressedState(selected)}
      onPress={onPress}
      hitSlop={TOUCH}
      style={[styles.choice, { backgroundColor: selected ? ink : 'rgba(255, 255, 255, 0.28)' }]}
    >
      <Text style={[styles.choiceText, { color: selected ? onInk : ink }]}>{children}</Text>
    </Pressable>
  );
}

const semibold = { fontFamily: typography.fontFamily.semibold, color: ink } as const;

const styles = StyleSheet.create({
  card: { backgroundColor: block, borderRadius: 24, padding: PADDING, gap: 12 },
  message: { ...semibold, fontSize: 18, lineHeight: 24 },
  spread: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  // react-native-web never shrinks a View by itself, so without this the buttons run past the card instead of wrapping
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, flexShrink: 1 },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  numberButton: { minHeight: 44 },
  number: { ...semibold, fontVariant: ['tabular-nums'] },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 0 },
  fact: { ...semibold, fontSize: 14, lineHeight: 20, paddingVertical: 6, paddingHorizontal: 4 },
  pill: {
    ...semibold,
    fontSize: 14,
    lineHeight: 20,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 16,
    overflow: 'hidden',
  },
  dark: { backgroundColor: ink, color: onInk },
  attention: { backgroundColor: attention },
  readout: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 6, flexShrink: 1 },
  readAmount: { ...semibold, fontSize: 18, lineHeight: 26, letterSpacing: -0.36, fontVariant: ['tabular-nums'] },
  readDay: { fontFamily: typography.fontFamily.medium, fontSize: 14, lineHeight: 20, color: ink },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { ...semibold, fontSize: 12, lineHeight: 16 },
  choice: {
    maxWidth: '100%',
    minHeight: 36,
    paddingVertical: 4,
    paddingHorizontal: 14,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  choiceText: { ...semibold, fontSize: 14, lineHeight: 20 },
  // minWidth: a long code without spaces would otherwise push the amount out on web
  itemTitle: { flexShrink: 1, minWidth: 0 },
  // only the title wraps; an amount could otherwise break after its minus sign
  itemFixed: { flexShrink: 0 },
});
