import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BugReportFab } from '@/components/bug-report-fab';
import { PrivacyToggle } from '@/components/migrated-page';
import { useResponsiveMetrics } from '@/theme/responsive';
import { useTheme } from '@/theme/ThemeProvider';

type DialogBackdropProps = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
};

/**
 * The shared outer layer of every screen dialog: a fading Modal with the
 * theme overlay, safe-area padding, tap-outside-to-close, and the global
 * privacy toggle + bug-report button (RN Modals render above Page, so both
 * have to be mounted again here). Screens render their own card inside.
 */
export function DialogBackdrop({ visible, onClose, children }: DialogBackdropProps) {
  const { colors } = useTheme();
  const { t } = useTranslation('common');
  const insets = useSafeAreaInsets();
  const responsive = useResponsiveMetrics();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={[
          styles.backdrop,
          {
            backgroundColor: colors.overlay,
            // Phones get a bottom sheet (thumb reach, same as SelectionShell
            // pickers); larger screens keep a centered dialog. Scroll-wrapped
            // dialogs still center themselves, since a ScrollView fills the backdrop.
            justifyContent: responsive.isPhone ? 'flex-end' : 'center',
            padding: responsive.modalPadding,
            paddingTop: responsive.modalPadding + insets.top,
            paddingBottom: responsive.modalPadding + insets.bottom,
          },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('cancel')}
        />
        <PrivacyToggle />
        <BugReportFab />
        {children}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
});
