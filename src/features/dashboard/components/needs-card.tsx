import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { parseLocalCalendarDate } from '@/features/transactions/utils/transaction-create-form';
import { darkColors, lightColors } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeProvider';
import { typography } from '@/theme/typography';

import type { Need } from '../needs';
import { BlockButton, HomeBlock, TOUCH, useHomeMoney } from './home-block';

const SHOWN = 5;
const MUTED = '#545964';

const DOTS: Record<Need['kind'], string> = {
  duplicate: lightColors.financialNegative,
  overBudget: lightColors.financialNegative,
  confirm: lightColors.financialNeutral,
  category: lightColors.financialNeutral,
  link: lightColors.financialNeutral,
  spare: lightColors.financialPositive,
};

export function NeedsCard({ needs }: { needs: Need[] }) {
  const { t, i18n } = useTranslation('common');
  const { isDark } = useTheme();
  const { hideValues, money } = useHomeMoney();
  const [showAll, setShowAll] = useState(false);
  const ink = darkColors.background;

  const describe = (need: Need): { title: string; detail: string; href: Href } => {
    const text = (part: 'title' | 'detail', values?: Record<string, string | number>) =>
      t(`dashboard.home.needs.${need.kind}.${part}`, values);
    switch (need.kind) {
      case 'duplicate': {
        const date = parseLocalCalendarDate(need.date)!.toLocaleDateString(
          i18n.language?.startsWith('pt') ? 'pt-PT' : 'en-GB',
          { day: 'numeric', month: 'long' },
        );
        return {
          title: text('title', { title: need.title }),
          detail: text('detail', { amount: money(need.amount), date }),
          href: { pathname: '/(protected)/transactions/[id]', params: { id: need.transactionId } },
        };
      }
      case 'overBudget':
        return {
          title: text('title', { name: need.name }),
          detail: hideValues
            ? t('dashboard.home.needs.overBudget.detailHidden')
            : text('detail', { amount: money(need.over), limit: money(need.limit) }),
          href: { pathname: '/(protected)/category-budgets', params: { adjust: need.categoryId, amount: String(need.limit) } },
        };
      case 'confirm':
        return { title: text('title', { count: need.count }), detail: text('detail'), href: '/(protected)/notification-inbox' };
      case 'category':
        return {
          title: text('title', { count: need.count }),
          detail: text('detail'),
          href: { pathname: '/(protected)/(tabs)/transactions', params: { category: 'uncategorized' } },
        };
      case 'link':
        return { title: text('title', { count: need.count }), detail: text('detail'), href: '/(protected)/replenishments' };
      case 'spare':
        return { title: text('title', { amount: money(need.amount) }), detail: text('detail'), href: '/(protected)/savings' };
    }
  };

  return (
    <HomeBlock
      title={t('dashboard.home.needs.title')}
      // a white block would vanish on the light page
      background={isDark ? darkColors.foreground : lightColors.surfaceSelected}
      ink={ink}
      muted={MUTED}
    >
      {needs.length === 0 ? <Text style={styles.detail}>{t('dashboard.home.needs.none')}</Text> : null}
      {(showAll ? needs : needs.slice(0, SHOWN)).map((need) => {
        const { title, detail, href } = describe(need);
        const action = t(`dashboard.home.needs.${need.kind}.action`);
        return (
          <View key={need.key} style={styles.row}>
            <View style={[styles.dot, { backgroundColor: DOTS[need.kind] }]} />
            <View style={styles.text}>
              <Text style={[styles.title, { color: ink }]}>{title}</Text>
              <Text style={styles.detail}>{detail}</Text>
            </View>
            <BlockButton label={action} accessibilityLabel={`${action}: ${title}`} onPress={() => router.push(href)} />
          </View>
        );
      })}
      {needs.length > SHOWN ? (
        <Pressable accessibilityRole="button" onPress={() => setShowAll((current) => !current)} hitSlop={TOUCH} style={styles.more}>
          <Text style={[styles.title, { color: ink }]}>
            {showAll ? t('dashboard.home.needs.seeLess') : t('dashboard.home.needs.seeAll', { count: needs.length })}
          </Text>
        </Pressable>
      ) : null}
    </HomeBlock>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1, minWidth: 0 },
  title: { fontFamily: typography.fontFamily.semibold, fontSize: 14, lineHeight: 20 },
  detail: { fontFamily: typography.fontFamily.medium, fontSize: 13, lineHeight: 18, color: MUTED },
  more: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
});
