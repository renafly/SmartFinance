import { useCallback, useEffect, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Pill, Section, formatDateTime } from '@/components/migrated-page';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';

import type { CaptureStatus, CapturedNotification, NotificationCaptureModule, SeenApp } from '../../../../modules/kintally-notification-capture/src';
import { captureId } from '../candidates';
import { notificationParsers } from '../registry';
import { classifySample } from '../samples';

type Snapshot = { status: CaptureStatus; allowed: string[]; seen: SeenApp[]; captured: CapturedNotification[] };

const toIso = (ms: number | null) => (ms ? new Date(ms).toISOString() : null);

/** Admin-only tool for collecting real bank notification samples (parsers are built from these). */
export function CaptureDebugSection({ capture }: { capture: NotificationCaptureModule | null }) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [showAll, setShowAll] = useState(false);

  const refresh = useCallback(() => {
    if (!capture) return;
    // Keep months of samples within the log's cap: drop what can never be a movement (marketing, market alerts).
    const all = capture.readCaptured();
    const noise = all.filter((entry) => classifySample(entry, notificationParsers) === 'noise');
    if (noise.length > 0) capture.removeCaptured(noise.map(captureId));
    const kept = all.filter((entry) => !noise.includes(entry));
    setSnapshot({
      status: capture.getStatus(),
      allowed: capture.getAllowedPackages(),
      seen: capture.getSeenPackages(),
      captured: kept.reverse(),
    });
  }, [capture]);

  // Reads the native capture module, an outside system: an effect is the right place.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(refresh, [refresh]);

  if (!capture || !snapshot) return null;

  const { status, allowed, seen } = snapshot;
  // By default only what no parser understands: the samples worth sharing to build or fix one.
  const captured = showAll ? snapshot.captured : snapshot.captured.filter((entry) => classifySample(entry, notificationParsers) === 'unknown');
  const packages = [...new Set([...allowed, ...seen.map((app) => app.packageName)])];
  const labels = new Map(seen.map((app) => [app.packageName, app.label]));
  const labelFor = (pkg: string) => (labels.get(pkg) && labels.get(pkg) !== pkg ? `${labels.get(pkg)} (${pkg})` : pkg);

  const toggle = (pkg: string) => {
    capture.setAllowedPackages(allowed.includes(pkg) ? allowed.filter((p) => p !== pkg) : [...allowed, pkg]);
    refresh();
  };

  return (
    <Card>
      <Section title={t('diagnostics.capture.title')} subtitle={t('diagnostics.capture.subtitle')}>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {status.accessGranted ? t('diagnostics.capture.accessGranted') : t('diagnostics.capture.accessMissing')}
          {' · '}
          {t('diagnostics.capture.lastEvent', { value: status.lastEventAt ? formatDateTime(toIso(status.lastEventAt)) : t('diagnostics.capture.never') })}
        </Text>
        <View style={styles.row}>
          <Button label={t('diagnostics.capture.openSettings')} icon="notifications-outline" onPress={() => capture.openAccessSettings()} />
          <Button label={t('diagnostics.capture.refresh')} variant="secondary" icon="refresh-outline" onPress={refresh} />
        </View>

        <Text style={[styles.label, { color: colors.text }]}>{t('diagnostics.capture.apps')}</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{t('diagnostics.capture.appsHint')}</Text>
        <View style={styles.row}>
          {packages.map((pkg) => (
            <Pill key={pkg} label={labelFor(pkg)} active={allowed.includes(pkg)} onPress={() => toggle(pkg)} />
          ))}
        </View>

        <Text style={[styles.label, { color: colors.text }]}>
          {showAll ? t('diagnostics.capture.captured', { count: captured.length }) : t('diagnostics.capture.unknown', { count: captured.length })}
        </Text>
        <View style={styles.row}>
          <Button
            variant="ghost"
            label={showAll ? t('diagnostics.capture.showUnknown') : t('diagnostics.capture.showAll', { count: snapshot.captured.length })}
            onPress={() => setShowAll(!showAll)}
          />
        </View>
        {captured.length === 0 ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{t('diagnostics.capture.empty')}</Text>
        ) : (
          captured.slice(0, 50).map((item) => (
            <View key={`${item.key}-${item.postedAt}`} style={styles.item}>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {item.packageName} · {formatDateTime(toIso(item.postedAt))}
              </Text>
              <Text selectable style={[styles.value, { color: colors.text }]}>{item.title}</Text>
              <Text selectable style={[styles.value, { color: colors.text }]}>{item.text}</Text>
            </View>
          ))
        )}
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{t('diagnostics.capture.shareHint')}</Text>
        <View style={styles.row}>
          <Button
            label={t('diagnostics.capture.share')}
            variant="secondary"
            icon="share-outline"
            disabled={captured.length === 0}
            onPress={() => void Share.share({ message: JSON.stringify(captured, null, 2) })}
          />
          <Button
            label={t('diagnostics.capture.clear')}
            variant="danger"
            icon="trash-outline"
            disabled={captured.length === 0}
            onPress={() => {
              capture.clearCaptured();
              refresh();
            }}
          />
        </View>
      </Section>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  label: { fontSize: typography.fontSize[14], fontWeight: typography.fontWeight.bold },
  meta: { fontSize: typography.fontSize[12] },
  item: { gap: spacing(1) },
  value: { fontSize: typography.fontSize[13] },
});
