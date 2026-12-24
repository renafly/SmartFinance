import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { darkColors } from '@/theme/colors';
import { typography } from '@/theme/typography';

import type { HomeTransfersData } from '../hooks/useHomeTransfers';
import { BlockButton, HomeBlock, useHomeMoney } from './home-block';

// Same colours in both themes, like the spending card.
export const BLOCK = '#1A2340';
export const TILE = '#26325A';
export const MUTED = '#C6CBD4';
const ROW_WIDTH = 700;

export function TransfersCard({ data }: { data: HomeTransfersData }) {
  const { t, i18n } = useTranslation('common');
  const { hideValues, money } = useHomeMoney();
  const [width, setWidth] = useState(0);
  const isRow = width >= ROW_WIDTH;
  const { repayment, suggestion, latest } = data;

  const locale = i18n.language?.startsWith('pt') ? 'pt-PT' : 'en-GB';
  const dayOf = (date: string) =>
    parseLocalCalendarDate(date)!.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const month = parseLocalCalendarDate(data.today)!.toLocaleDateString(locale, { month: 'long' });

  return (
    <View onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      <HomeBlock
        title={t('dashboard.home.transfers.title')}
        link={{ label: t('dashboard.home.transfers.seeAll'), onPress: () => router.push('/(protected)/transfers') }}
        background={BLOCK}
        muted={MUTED}
      >
        {data.isEmpty ? (
          <Text style={styles.muted}>{t('dashboard.home.transfers.none')}</Text>
        ) : (
          <>
            <View>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.number}>
                {money(data.moved)}
              </Text>
              <Text style={styles.muted}>{t('dashboard.home.transfers.moved', { month })}</Text>
            </View>

            {repayment ? (
              <View style={styles.section}>
                <View>
                  <Text style={styles.strong}>{t('dashboard.home.transfers.payingBack', { title: repayment.title })}</Text>
                  <Text style={styles.muted}>
                    {t('dashboard.home.transfers.paidOf', { paid: money(repayment.paid), total: money(repayment.total) })}
                  </Text>
                </View>
                <View style={[styles.chain, isRow && styles.chainRow]}>
                  {repayment.steps.map((step, index) => (
                    <View key={index} style={[styles.hop, isRow && styles.hopRow]}>
                      {index > 0 ? (
                        <Text aria-hidden style={styles.arrow}>
                          {isRow ? '→' : '↓'}
                        </Text>
                      ) : null}
                      <View style={[styles.tile, isRow && styles.tileRow]}>
                        <Text style={[styles.small, styles.darkInk]}>
                          {t(
                            `dashboard.home.transfers.${index === 0 ? 'from' : index === repayment.steps.length - 1 ? 'to' : 'through'}`,
                          )}
                        </Text>
                        <Text style={styles.account}>{step.account}</Text>
                        <Text style={[styles.strong, styles.darkInk]}>{`${money(step.amount)} · ${dayOf(step.date)}`}</Text>
                      </View>
                    </View>
                  ))}
                </View>
                {hideValues ? null : (
                  <View aria-hidden testID="repayment-progress" style={styles.track}>
                    <View style={[styles.fill, { width: `${Math.min(100, (repayment.paid / repayment.total) * 100)}%` }]} />
                  </View>
                )}
                <Text style={styles.muted}>
                  {t('dashboard.home.transfers.soFar', { count: repayment.transfers, amount: money(repayment.outstanding) })}
                </Text>
              </View>
            ) : null}

            <View style={styles.items}>
            {suggestion ? (
              <View style={[styles.item, styles.light]}>
                <View style={styles.text}>
                  <Text style={[styles.strong, styles.darkInk]}>
                    {t('dashboard.home.transfers.mayPayBack', { amount: money(suggestion.amount), title: suggestion.title })}
                  </Text>
                  <Text style={[styles.small, styles.darkInk]}>
                    {t('dashboard.home.transfers.arrived', { account: suggestion.account, date: dayOf(suggestion.date) })}
                  </Text>
                </View>
                <BlockButton
                  label={t('dashboard.home.transfers.link')}
                  accessibilityLabel={`${t('dashboard.home.transfers.link')}: ${suggestion.title}`}
                  onPress={() => router.push('/(protected)/replenishments')}
                />
              </View>
            ) : null}

            {latest.map((transfer) => (
              <View key={transfer.groupId} style={styles.item}>
                <View style={styles.text}>
                  <Text style={styles.strong}>
                    {t('dashboard.home.transfers.between', { from: transfer.from, to: transfer.to })}
                  </Text>
                  <Text style={styles.small}>{dayOf(transfer.date)}</Text>
                </View>
                <Text style={[styles.strong, styles.amount]}>{money(transfer.amount)}</Text>
              </View>
            ))}
            </View>
          </>
        )}
      </HomeBlock>
    </View>
  );
}

const semibold = { fontFamily: typography.fontFamily.semibold, color: darkColors.foreground } as const;
const medium = { fontFamily: typography.fontFamily.medium, color: MUTED } as const;

const styles = StyleSheet.create({
  number: { ...semibold, fontSize: 52, lineHeight: 56, letterSpacing: -2.6, fontVariant: ['tabular-nums'] },
  muted: { ...medium, fontSize: 14, lineHeight: 20 },
  small: { ...medium, fontSize: 12, lineHeight: 16 },
  strong: { ...semibold, fontSize: 14, lineHeight: 20 },
  section: { gap: 10 },
  chain: { gap: 4 },
  chainRow: { flexDirection: 'row', alignItems: 'stretch' },
  hop: { gap: 4 },
  hopRow: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  arrow: { ...semibold, color: darkColors.financialNeutral, fontSize: 22, lineHeight: 26, textAlign: 'center', paddingHorizontal: 4 },
  tile: { backgroundColor: darkColors.financialNeutral, borderRadius: 18, padding: 14, gap: 2 },
  account: { ...semibold, color: darkColors.background, fontSize: 20, lineHeight: 26, letterSpacing: -0.5 },
  tileRow: { flex: 1, minWidth: 0, alignSelf: 'stretch' },
  track: { height: 10, borderRadius: 5, backgroundColor: TILE, overflow: 'hidden' },
  fill: { height: 10, backgroundColor: darkColors.financialNeutral },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  item: {
    flexGrow: 1,
    flexBasis: 260,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: TILE,
    borderRadius: 18,
    padding: 14,
  },
  light: { backgroundColor: darkColors.foreground },
  darkInk: { color: darkColors.background },
  text: { flexShrink: 1, minWidth: 0 },
  amount: { flexShrink: 0, fontVariant: ['tabular-nums'] },
});
