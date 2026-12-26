import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/spacing';

import { useOpenDemo } from '../use-open-demo';

/** "Try the demo", for the homepage and the login screen. */
export function DemoButton() {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const { restoring } = useAuth();
  const { openDemo, isOpening } = useOpenDemo();
  // Until the stored session is read, we can't tell whether to ask before replacing it.
  const disabled = restoring || isOpening;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, busy: isOpening }}
      disabled={disabled}
      onPress={() => void openDemo()}
      style={({ pressed }) => [
        styles.button,
        { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceMuted : colors.surface },
      ]}
    >
      <Text style={[styles.label, { color: isOpening ? colors.textSecondary : colors.text }]}>
        {t(isOpening ? 'demo.opening' : 'demo.try')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing(4.5),
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 14, fontWeight: '700' },
});
