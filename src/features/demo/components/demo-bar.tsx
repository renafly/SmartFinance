import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { textStyles } from '@/theme/typography';

import { useResetDemo } from '../use-reset-demo';

/** Under every signed-in screen of the shared demo account: says what it is and resets it. */
export function DemoBar() {
  const { isDemo } = useAuth();
  return isDemo ? <Bar /> : null;
}

function Bar() {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { resetDemo, isResetting } = useResetDemo();

  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: colors.surfaceMuted, borderColor: colors.border, paddingBottom: insets.bottom + spacing(1.5) },
      ]}
    >
      <Text style={[styles.text, { color: colors.textSecondary }]}>{t('demo.bar')}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isResetting, busy: isResetting }}
        disabled={isResetting}
        onPress={() => void resetDemo()}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: pressed ? colors.surfaceSelected : colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.label, { color: isResetting ? colors.textSecondary : colors.text }]}>
          {t(isResetting ? 'demo.resetting' : 'demo.reset')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingTop: spacing(1.5),
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  text: { ...textStyles.caption, flexShrink: 1 },
  button: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing(4),
    borderRadius: radius.md,
    borderWidth: 1,
  },
  label: { ...textStyles.label },
});
