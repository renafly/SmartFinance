import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, Section } from '@/components/migrated-page';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';

/** First-run setup on Home: shown while the household has no accounts yet. */
export function FirstRunCard() {
  const { t } = useTranslation('common');
  const { colors } = useTheme();

  return (
    <Card>
      <Section title={t('firstRun.title')} subtitle={t('firstRun.subtitle')}>
        <View style={styles.step}>
          <Ionicons name="checkmark-circle" size={22} color={colors.financialPositive} accessibilityLabel={t('firstRun.done')} />
          <Text style={[styles.stepText, { color: colors.textSecondary }]}>{t('firstRun.householdDone')}</Text>
        </View>
        <View style={styles.step}>
          <Ionicons name="ellipse-outline" size={22} color={colors.textSecondary} />
          <View style={styles.stepBody}>
            <Text style={[styles.stepText, { color: colors.text }]}>{t('firstRun.addAccount')}</Text>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('firstRun.addAccountHint')}</Text>
            <Button label={t('firstRun.addAccountAction')} icon="add-outline" onPress={() => router.push('/(protected)/(tabs)/accounts?create=1')} />
          </View>
        </View>
      </Section>
    </Card>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing(3), paddingVertical: spacing(2) },
  stepBody: { flex: 1, gap: spacing(2), alignItems: 'flex-start' },
  stepText: { fontSize: 15, fontWeight: '600', paddingTop: 2 },
  hint: { fontSize: 13, lineHeight: 18 },
});
