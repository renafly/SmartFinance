import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatCurrency } from '@/components/migrated-page';
import { displayCurrency } from '@/shared/lib/mask-currency';
import { usePrivacyStore } from '@/stores/privacyStore';
import { darkColors } from '@/theme/colors';
import { typography } from '@/theme/typography';

/** Buttons are 36 high; a finger gets 44. */
export const TOUCH = { top: 4, bottom: 4 };

/** A web button says it is on with aria-pressed, which native doesn't know. */
export const pressedState = (on: boolean) =>
  Platform.OS === 'web' ? { 'aria-pressed': on } : { accessibilityState: { selected: on } };

export const BLOCK_PADDING = 20;

/** Amounts for Home. While hidden, a minus would still say which way the money goes. */
export function useHomeMoney() {
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const money = (value: number) => displayCurrency(formatCurrency(hideValues ? Math.abs(value) : value), hideValues);
  return { hideValues, money };
}

type HomeBlockProps = {
  title: string;
  link?: { label: string; onPress: () => void };
  background?: string;
  ink?: string;
  muted?: string;
  children: ReactNode;
};

/** A solid block with a title and a link: the frame of each Home section. */
export function HomeBlock({
  title,
  link,
  background = darkColors.surface,
  ink = darkColors.foreground,
  muted = darkColors.textSecondary,
  children,
}: HomeBlockProps) {
  return (
    <View style={[styles.block, { backgroundColor: background }]}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: ink }]}>
          {title}
        </Text>
        {link ? (
          <Pressable accessibilityRole="link" onPress={link.onPress} hitSlop={TOUCH} style={styles.link}>
            <Text style={[styles.linkText, { color: muted }]}>{link.label}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

type BlockButtonProps = {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  background?: string;
  color?: string;
  disabled?: boolean;
};

export function BlockButton({
  label,
  onPress,
  accessibilityLabel,
  background = darkColors.background,
  color = darkColors.foreground,
  disabled,
}: BlockButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={TOUCH}
      style={[styles.button, { backgroundColor: background }, disabled && { opacity: 0.5 }]}
    >
      <Text style={[styles.linkText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const semibold = { fontFamily: typography.fontFamily.semibold } as const;

const styles = StyleSheet.create({
  // grows to the height of its neighbour when two share a row
  block: { flexGrow: 1, borderRadius: 24, padding: BLOCK_PADDING, gap: 14 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { ...semibold, flexShrink: 1, fontSize: 22, lineHeight: 28, letterSpacing: -0.66 },
  link: { minHeight: 36, justifyContent: 'center', flexShrink: 0 },
  linkText: { ...semibold, fontSize: 14, lineHeight: 20 },
  button: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
