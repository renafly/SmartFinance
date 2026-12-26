import * as Application from 'expo-application';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { DialogBackdrop } from '@/components/dialog-backdrop';
import { Button, Card, Section } from '@/components/migrated-page';
import { useAuth } from '@/providers/AuthProvider';
import { useFeatureFlag } from '@/providers/FeatureFlagProvider';
import { getPersistentString, setPersistentString } from '@/shared/lib/persistent-storage';
import { spacing } from '@/theme/spacing';
import { useTheme } from '@/theme/ThemeProvider';

import { NotificationCapture } from '../../../../modules/kintally-notification-capture/src';
import { loadCaptureState, saveCaptureState } from '../store';

export const PROMPT_KEY = 'kintally.notificationCapture.accessPromptedFor';

/**
 * This install + version. A reinstall changes the install time (even when Auto Backup restores the stored
 * answer) and an update changes the version/build, so both ask again.
 */
async function installMarker() {
  const installedAt = (await Application.getInstallationTimeAsync()).getTime();
  return `${installedAt}|${Application.nativeApplicationVersion}|${Application.nativeBuildVersion}`;
}

/** First run on a phone without notification access: shows the disclosure once per install and version. */
export function CaptureAccessPrompt() {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const { profile, householdId, isDemo } = useAuth();
  // Never in the shared demo: a visitor's bank alerts are private.
  const enabled = useFeatureFlag('notificationCapture') && !isDemo && Platform.OS === 'android' && !!NotificationCapture;
  const [marker, setMarker] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || NotificationCapture?.isAccessGranted()) return;
    let live = true;
    void installMarker().then((next) => {
      if (live && getPersistentString(PROMPT_KEY) !== next) setMarker(next);
    }).catch(() => {});
    return () => {
      live = false;
    };
  }, [enabled]);

  if (!marker || !NotificationCapture) return null;
  const capture = NotificationCapture;

  const close = () => {
    setPersistentString(PROMPT_KEY, marker);
    setMarker(null);
  };
  const allow = () => {
    // Same consent the inbox's setup card records, so it moves straight to bank selection.
    if (profile?.id && householdId) {
      const scope = `${profile.id}:${householdId}`;
      saveCaptureState(scope, { ...loadCaptureState(scope), consentAt: Date.now() });
    }
    close();
    capture.openAccessSettings();
    router.push('/notification-inbox' as Href);
  };

  return (
    <DialogBackdrop visible onClose={close}>
      <Card>
        <Section title={t('notificationInbox.promptTitle')}>
          {(['read', 'kept', 'sent', 'stop'] as const).map((point) => (
            <Text key={point} style={[styles.body, { color: colors.text }]}>{t(`notificationInbox.disclosure.${point}`)}</Text>
          ))}
          <View style={styles.row}>
            <Button label={t('notificationInbox.notNow')} variant="secondary" onPress={close} />
            <Button label={t('notificationInbox.allow')} icon="checkmark-outline" onPress={allow} />
          </View>
        </Section>
      </Card>
    </DialogBackdrop>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing(2), flexWrap: 'wrap' },
});
