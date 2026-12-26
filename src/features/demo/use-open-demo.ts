import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { queryClient } from '@/config/queryClient';
import { useAuth } from '@/providers/AuthProvider';
import { useDialog } from '@/providers/ModalProvider';
import { AuthService } from '@/services/AuthService';

/** Signs the visitor in to the shared demo account and opens the app. */
export function useOpenDemo(): { openDemo: () => Promise<void>; isOpening: boolean } {
  const { t } = useTranslation('common');
  const { session, isDemo } = useAuth();
  const dialog = useDialog();
  const [isOpening, setIsOpening] = useState(false);
  const busy = useRef(false);

  async function openDemo() {
    if (busy.current) return;
    busy.current = true;
    try {
      if (!isDemo) {
        if (session) {
          const leave = await dialog.confirm({
            title: t('demo.switchTitle'),
            message: t('demo.switchMessage'),
            confirmLabel: t('demo.try'),
          });
          if (!leave) return;
        }

        setIsOpening(true);
        await AuthService.signInAsDemo();
        // Not every cached query is keyed by user: drop what the previous account loaded.
        queryClient.clear();
      }
      router.replace('/(protected)/(tabs)');
    } catch {
      void dialog.alert({ title: t('demo.errorTitle'), message: t('demo.errorMessage') });
    } finally {
      busy.current = false;
      setIsOpening(false);
    }
  }

  return { openDemo, isOpening };
}
