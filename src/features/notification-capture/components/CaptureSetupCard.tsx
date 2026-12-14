import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Pill, Section } from '@/components/migrated-page';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';

import type { NotificationCaptureModule } from '../../../../modules/kintally-notification-capture/src';
import type { NotificationParser } from '../types';

type Props = {
  capture: NotificationCaptureModule;
  consented: boolean;
  onConsent: () => void;
  onTurnOff: () => void;
  parsers: NotificationParser[];
};

/**
 * Prominent disclosure (Google Play User Data policy) and bank selection. Notification access is only
 * requested after the user taps "Allow" here.
 */
export function CaptureSetupCard({ capture, consented, onConsent, onTurnOff, parsers }: Props) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const [allowed, setAllowed] = useState(() => capture.getAllowedPackages());
  const muted = { color: colors.textSecondary };

  if (!consented) {
    return (
      <Card>
        <Section title={t('notificationInbox.disclosureTitle')}>
          {(['read', 'kept', 'sent', 'stop'] as const).map((point) => (
            <Text key={point} style={[styles.body, { color: colors.text }]}>
              {t(`notificationInbox.disclosure.${point}`)}
            </Text>
          ))}
          <View style={styles.row}>
            <Button
              label={t('notificationInbox.allow')}
              icon="checkmark-outline"
              onPress={() => {
                onConsent();
                capture.openAccessSettings();
              }}
            />
          </View>
        </Section>
      </Card>
    );
  }

  const setPackages = (next: string[]) => {
    capture.setAllowedPackages(next);
    setAllowed(next);
  };
  const toggle = (parser: NotificationParser) => {
    const on = parser.packages.some((pkg) => allowed.includes(pkg));
    setPackages(on ? allowed.filter((pkg) => !parser.packages.includes(pkg)) : [...new Set([...allowed, ...parser.packages])]);
  };
  const granted = capture.isAccessGranted();

  return (
    <Card>
      <Section title={t('notificationInbox.setupTitle')}>
        <Text style={[styles.small, muted]}>
          {granted ? t('notificationInbox.accessGranted') : t('notificationInbox.accessMissing')}
        </Text>
        {!granted ? (
          <View style={styles.row}>
            <Button label={t('notificationInbox.openAccess')} icon="notifications-outline" onPress={() => capture.openAccessSettings()} />
          </View>
        ) : null}
        <Text style={[styles.label, { color: colors.text }]}>{t('notificationInbox.banks')}</Text>
        {parsers.length === 0 ? (
          <Text style={[styles.small, muted]}>{t('notificationInbox.noBanks')}</Text>
        ) : (
          <View style={styles.row}>
            {parsers.map((parser) => (
              <Pill key={parser.id} label={parser.label} active={parser.packages.some((pkg) => allowed.includes(pkg))} onPress={() => toggle(parser)} />
            ))}
          </View>
        )}
        <View style={styles.row}>
          <Button
            label={t('notificationInbox.turnOff')}
            variant="danger"
            icon="power-outline"
            onPress={() => {
              setPackages([]);
              capture.clearCaptured();
              onTurnOff();
            }}
          />
        </View>
      </Section>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2), marginTop: spacing(2) },
  body: { fontSize: typography.fontSize[14], lineHeight: 20 },
  label: { fontSize: typography.fontSize[14], fontWeight: typography.fontWeight.bold, marginTop: spacing(2) },
  small: { fontSize: typography.fontSize[13] },
});
