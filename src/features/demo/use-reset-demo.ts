import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useAuth } from '@/providers/AuthProvider';
import { useDialog } from '@/providers/ModalProvider';
import { useToast } from '@/providers/ToastProvider';
import { supabase } from '@/shared/lib/supabase/client';

/** Puts the shared demo account back to its sample data, after asking. */
export function useResetDemo(): { resetDemo: () => Promise<void>; isResetting: boolean } {
  const { t } = useTranslation('common');
  const { refreshSession } = useAuth();
  const dialog = useDialog();
  const { show } = useToast();
  // The app-wide mutation handler refreshes every query once this succeeds.
  const reset = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('reset_demo_account');
      if (error) throw error;
    },
  });

  async function resetDemo() {
    const confirmed = await dialog.confirm({
      title: t('demo.resetTitle'),
      message: t('demo.resetMessage'),
      confirmLabel: t('demo.reset'),
      destructive: true,
    });
    if (!confirmed) return;

    try {
      await reset.mutateAsync();
      await refreshSession();
      // Whatever was open may no longer exist, so go back to Home.
      if (router.canDismiss()) router.dismissAll();
      router.navigate('/(protected)/(tabs)');
      show(t('demo.resetDone'));
    } catch {
      show(t('demo.resetError'));
    }
  }

  return { resetDemo, isResetting: reset.isPending };
}
