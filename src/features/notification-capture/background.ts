import * as Notifications from 'expo-notifications';

import i18n from '@/config/i18n';
import { repositories } from '@/repositories';
import { notificationCaptureRepository } from '@/repositories/notification-capture.repository';
import { supabase } from '@/shared/lib/supabase/client';
import { sessionService } from '@/shared/session/session.service';

import { NotificationCapture } from '../../../modules/kintally-notification-capture/src';
import { notificationParsers } from './registry';
import { accountByKeyFrom, syncCaptures } from './sync';

/** Name of the Headless JS task the Android background job starts (registered in index.js). */
export const CAPTURE_SYNC_TASK = 'KintallyCaptureSync';

/**
 * Runs in the background, app closed: uploads what the listener captured and posts one review alert.
 * No session, household or network → does nothing; the native log keeps the entries for the next run or app open.
 * Returns how many movements were uploaded.
 */
export async function runCaptureSync(): Promise<number> {
  if (!NotificationCapture) return 0;
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return 0;
  const { householdId } = await sessionService.loadProfileAndHousehold(userId);
  if (!householdId) return 0;
  const [mappings, accounts] = await Promise.all([
    notificationCaptureRepository.listMappings(householdId),
    repositories.accounts.listForHousehold(householdId),
  ]);
  if (mappings.error || accounts.error) return 0;
  // Same accounts the inbox offers: active, and shared or mine.
  const usableAccountIds = new Set(
    (accounts.data ?? []).filter((account) => !account.owner_profile_id || account.owner_profile_id === userId).map((account) => account.id),
  );
  const { uploaded, error } = await syncCaptures({
    householdId,
    capture: NotificationCapture,
    parsers: notificationParsers,
    upload: (rows) => notificationCaptureRepository.uploadCandidates(rows),
    accountByKey: accountByKeyFrom(mappings.data ?? []),
    usableAccountIds,
  });
  if (error || uploaded === 0) return 0;
  await Notifications.scheduleNotificationAsync({
    content: { title: i18n.t('common:notificationInbox.reviewAlert', { count: uploaded }), data: { url: '/notification-inbox' } },
    trigger: { channelId: 'default' },
  });
  return uploaded;
}
