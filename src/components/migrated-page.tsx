import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewProps,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePreferencesStore } from '@/stores/preferencesStore';
import { usePrivacyStore } from '@/stores/privacyStore';
import { useTheme } from '@/theme/ThemeProvider';
import { textStyles, typography } from '@/theme/typography';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { useResponsiveMetrics } from '@/theme/responsive';

type PageProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  actions?: ReactNode;
  overlay?: ReactNode;
  /**
   * Extended past plain ScrollViewProps with an optional `ref` -- callers
   * (e.g. budget.tsx, for its "scroll to top" action) need a ref onto the
   * underlying ScrollView, but ScrollViewProps itself doesn't declare `ref`
   * (refs aren't a normal prop in React's types), so spreading a caller's
   * ref through here needs it added explicitly. Works at runtime already
   * (`{...scrollViewProps}` on the ScrollView below forwards it like any
   * other JSX ref), this only fixes the type.
   */
  scrollViewProps?: ScrollViewProps & { ref?: Ref<ScrollView> };
};

type PrivacyToggleProps = {
  /**
   * Whether this mount point sits under something that already reserves
   * the top safe-area inset (e.g. `Page`'s content area, which renders
   * below the Drawer/Stack header - headers already pad themselves for
   * the status bar / notch / Dynamic Island). RN's `Modal` renders in its
   * own full-screen native layer with no header, so every mount inside a
   * `Modal` needs the real top inset added on top of the design offset or
   * the button ends up under the status bar/notch. Defaults to true
   * (safe area applied) since most mount points are inside Modals; `Page`
   * is the one call site that opts out to avoid double-padding.
   */
  topInset?: boolean;
  /**
   * Render in normal layout flow (Page's header row) instead of absolutely
   * positioned in the top-right corner (Modals).
   */
  inline?: boolean;
};

/**
 * The global "hide values" toggle, factored out so it can be dropped into
 * any full-screen overlay — not just `Page`. React Native's `Modal`
 * component presents in its own native layer above everything else in the
 * JS view tree, so a toggle rendered only inside `Page` becomes unreachable
 * behind any `<Modal>` (create/edit forms, `SelectionShell` pickers, etc.).
 * Every screen that opens a `Modal` over money-bearing content should
 * render this again inside that Modal — see SelectionShell.tsx and the
 * create/edit modals in transactions.tsx, transfers.tsx, savings.tsx, and
 * accounts.tsx for the other mount points.
 */
export function PrivacyToggle({ topInset = true, inline = false }: PrivacyToggleProps = {}) {
  const { colors } = useTheme();
  const { t } = useTranslation('common');
  const insets = useSafeAreaInsets();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const toggleHideValues = usePrivacyStore((state) => state.toggleHideValues);
  const top = spacing(4) + (topInset ? insets.top : 0);

  // DS v2: a quiet utility button, not a primary action. Tinted only while
  // values are hidden, so the "masked" state is still obvious at a glance.
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: hideValues }}
      accessibilityLabel={hideValues ? t('dashboard.showValues') : t('dashboard.hideValues')}
      onPress={toggleHideValues}
      hitSlop={4}
      style={({ pressed }) => [
        styles.privacyToggle,
        inline ? null : [styles.privacyToggleFloating, { top }],
        hideValues
          ? { borderColor: colors.primary, backgroundColor: colors.primarySoft }
          : { borderColor: colors.border, backgroundColor: colors.surface },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name={hideValues ? 'eye-off-outline' : 'eye-outline'}
        size={18}
        color={hideValues ? colors.primary : colors.textSecondary}
      />
    </Pressable>
  );
}

export function Page({ title, subtitle, children, actions, overlay, scrollViewProps }: PageProps) {
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  // Page's content area already renders below the Drawer/Stack header on
  // native (headerShown is only ever false for the web permanent-drawer
  // layout, where insets are ~0 anyway), so only the bottom inset needs
  // adding here - the header already accounts for the top one. Bottom
  // still needs it: this is a plain ScrollView, and nothing else in the
  // tree reserves room for the iOS home indicator or the Android system
  // nav bar, so the last card would otherwise render underneath it.
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.pageShell}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={[styles.scrollView, { backgroundColor: colors.background }]}
        {...scrollViewProps}
        contentContainerStyle={[
          styles.page,
          {
            backgroundColor: colors.background,
            padding: responsive.pagePadding,
            paddingBottom: responsive.pagePadding + insets.bottom,
            gap: responsive.pageGap,
          },
        ]}
      >
        <View style={[styles.pageInner, { gap: responsive.pageGap }]}>
        {/* DS v2: flat header (no card, no brand kicker) so content is the
            first thing on screen. The privacy toggle sits in the title row
            instead of floating over the page. */}
        <View
          style={[
            styles.header,
            {
              gap: responsive.headerGap,
              flexDirection: responsive.isPhone ? 'column' : 'row',
              alignItems: responsive.isPhone ? 'stretch' : 'flex-end',
            },
          ]}
        >
          <View style={styles.headerTitleRow}>
            <View style={styles.headerCopy}>
              <Text
                accessibilityRole="header"
                style={[
                  styles.title,
                  {
                    color: colors.text,
                    fontSize: responsive.titleFontSize,
                    lineHeight: responsive.titleLineHeight,
                  },
                ]}
              >
                {title}
              </Text>
              {subtitle ? (
                <Text
                  style={[
                    styles.subtitle,
                    {
                      color: colors.textSecondary,
                      fontSize: responsive.bodyFontSize,
                      lineHeight: responsive.bodyLineHeight,
                    },
                  ]}
                >
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {responsive.isPhone ? <PrivacyToggle inline /> : null}
          </View>
          {actions || !responsive.isPhone ? (
            <View style={[styles.headerActions, responsive.isPhone && styles.headerActionsCompact]}>
              {actions}
              {responsive.isPhone ? null : <PrivacyToggle inline />}
            </View>
          ) : null}
        </View>

        <View style={[styles.pageBody, { gap: responsive.pageGap }]}>{children}</View>
        </View>
      </ScrollView>
      {/* The global "hide values" toggle lives in the header row above.
          Any screen that opens a native `Modal` over this content must
          still render <PrivacyToggle /> inside that Modal, since Modals
          present in their own layer above this one. */}
      {overlay}
    </View>
  );
}

type CardProps = {
  children: ReactNode;
};

export function Card({ children }: CardProps) {
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          padding: responsive.cardPadding,
          gap: responsive.cardGap,
        },
      ]}
    >
      {children}
    </View>
  );
}

type SectionProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  action?: ReactNode;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
};

export function Section({ title, subtitle, children, action, collapsible = false, defaultCollapsed = false }: SectionProps) {
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);
  const isExpanded = !isCollapsed;

  return (
    <View style={[styles.section, { gap: responsive.cardGap }]}>
      <View style={[styles.sectionHeader, responsive.isPhone && styles.sectionHeaderCompact]}>
        <Pressable
          disabled={!collapsible}
          accessibilityRole={collapsible ? 'button' : undefined}
          accessibilityState={collapsible ? { expanded: isExpanded } : undefined}
          onPress={() => setIsCollapsed((current) => !current)}
          style={({ pressed }) => [styles.sectionHeading, pressed && collapsible && styles.pressed]}
        >
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.text,
                fontSize: responsive.sectionTitleFontSize,
              },
            ]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[
                styles.sectionSubtitle,
                {
                  color: colors.textSecondary,
                },
              ]}
            >
              {subtitle}
            </Text>
          ) : null}
        </Pressable>
        {collapsible ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${isExpanded ? 'Collapse' : 'Expand'} ${title}`}
            accessibilityState={{ expanded: isExpanded }}
            onPress={() => setIsCollapsed((current) => !current)}
            hitSlop={4}
            style={({ pressed }) => [styles.sectionToggle, { borderColor: colors.border }, pressed && styles.pressed]}
          >
            <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
          </Pressable>
        ) : null}
        {action ? <View>{action}</View> : null}
      </View>
      {isExpanded ? children : null}
    </View>
  );
}

type PillProps = {
  label: string;
  active?: boolean;
  onPress?: () => void;
};

export function Pill({ label, active, onPress }: PillProps) {
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const content = <Text style={[styles.pillText, { color: active ? colors.primary : colors.textSecondary }]}>{label}</Text>;
  // DS v2 selected state: soft accent fill + accent text, not a solid block.
  const toneStyle = { backgroundColor: active ? colors.primarySoft : colors.surface, borderColor: active ? colors.primary : colors.border };
  const responsiveStyle = {
    paddingHorizontal: responsive.isPhone ? spacing(2.25) : spacing(3),
    paddingVertical: responsive.isPhone ? spacing(1.5) : spacing(2),
  };

  if (!onPress) {
    return <View style={[styles.pill, responsiveStyle, toneStyle]}>{content}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      // Pills are ~28px tall on phones; extend the touch area to 44px.
      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
      style={({ pressed }) => [styles.pill, responsiveStyle, toneStyle, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** Optional leading icon. */
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
};

export function Button({ label, onPress, variant = 'primary', icon, disabled }: ButtonProps) {
  const { colors, mode } = useTheme();
  const responsive = useResponsiveMetrics();
  const tone = {
    primary: { backgroundColor: colors.primary, borderColor: colors.primary, color: colors.primaryForeground },
    secondary: { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
    ghost: { backgroundColor: 'transparent', borderColor: 'transparent', color: colors.text },
    danger: { backgroundColor: colors.destructive, borderColor: colors.destructive, color: colors.destructiveForeground },
  }[variant];

  // In the Ultra theme, the primary action gets a violet-to-cyan gradient
  // and a soft colored glow instead of a flat fill, to match that theme's
  // more premium, high-contrast look. Every other theme keeps the plain
  // flat-fill button used across the rest of the app.
  const isUltraPrimary = mode === 'ultra' && variant === 'primary';

  const button = (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.button,
        {
          paddingHorizontal: responsive.buttonPaddingHorizontal,
          paddingVertical: responsive.buttonPaddingVertical,
          minHeight: responsive.isPhone ? 44 : 40,
        },
        isUltraPrimary
          ? [styles.ultraButton, { borderColor: 'transparent' }]
          : { backgroundColor: tone.backgroundColor, borderColor: tone.borderColor },
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {isUltraPrimary ? (
        <LinearGradient
          colors={[colors.gradientFrom, colors.gradientTo]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {icon ? <Ionicons name={icon} size={16} color={tone.color} /> : null}
      <Text style={[styles.buttonText, { color: tone.color }]}>
        {label}
      </Text>
    </Pressable>
  );

  // The gradient button clips its own content (overflow: hidden, so the
  // gradient respects the rounded corners), which would also clip its own
  // shadow if the shadow lived on that same view. Wrapping it in an
  // unclipped View lets the glow spread outside the rounded corners instead
  // of being cut off at the edge.
  if (isUltraPrimary) {
    return <View style={[styles.ultraGlowWrap, { shadowColor: colors.glow }]}>{button}</View>;
  }

  return button;
}

type FieldProps = TextInputProps & {
  label: string;
};

export function Field({ label, style, onFocus, onBlur, ...props }: FieldProps) {
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{label}</Text>
      <TextInput
        {...props}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          styles.input,
          {
            backgroundColor: colors.surfaceMuted,
            borderColor: focused ? colors.primary : colors.border,
            color: colors.text,
            paddingHorizontal: responsive.fieldPaddingHorizontal,
            paddingVertical: responsive.fieldPaddingVertical,
            fontSize: responsive.bodyFontSize,
            lineHeight: responsive.bodyLineHeight,
          },
          style,
        ]}
        placeholderTextColor={colors.textSecondary}
      />
    </View>
  );
}

export function formatCurrency(value: number | string | null | undefined) {
  const num = typeof value === 'number' ? value : Number(value ?? 0);
  const currency = usePreferencesStore.getState().currency;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number.isFinite(num) ? num : 0);
}

export function formatDate(value?: string | null) {
  if (!value) return 'n/a';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

export function formatDateTime(value?: string | null) {
  if (!value) return 'n/a';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

const styles = StyleSheet.create({
  pageShell: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  page: {
    flexGrow: 1,
    width: '100%',
  },
  pageInner: {
    flex: 1,
    width: '100%',
    // DS v2: keep content readable on wide monitors.
    maxWidth: 1200,
    alignSelf: 'center',
  },
  header: {
    width: '100%',
    justifyContent: 'space-between',
  },
  headerTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(3),
  },
  headerCopy: {
    flex: 1,
    gap: spacing(1),
  },
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing(2),
  },
  headerActionsCompact: {
    width: '100%',
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  pageBody: {
    flex: 1,
    width: '100%',
    alignSelf: 'stretch',
  },
  title: {
    ...textStyles.title,
  },
  subtitle: {
    ...textStyles.body,
  },
  card: {
    width: '100%',
    alignSelf: 'stretch',
    borderRadius: radius.xxl,
    borderWidth: 1,
  },
  section: {
    width: '100%',
    alignSelf: 'stretch',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(3),
  },
  sectionHeaderCompact: {
    flexDirection: 'column',
  },
  sectionHeading: {
    flex: 1,
  },
  sectionToggle: {
    width: spacing(8),
    height: spacing(8),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.full,
  },
  sectionTitle: {
    fontWeight: textStyles.heading.fontWeight,
  },
  sectionSubtitle: {
    marginTop: spacing(1),
    ...textStyles.label,
    fontWeight: textStyles.body.fontWeight,
  },
  pill: {
    borderRadius: radius.full,
    borderWidth: 1,
  },
  pillText: {
    fontSize: typography.fontSize[12],
    fontWeight: typography.fontWeight.semibold,
  },
  pressed: {
    opacity: 0.85,
  },
  privacyToggle: {
    width: spacing(10),
    height: spacing(10),
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyToggleFloating: {
    position: 'absolute',
    right: spacing(4),
    // top is applied inline (see PrivacyToggle component) so it can
    // include the safe-area top inset when rendered inside a Modal.
    zIndex: 10,
  },
  button: {
    flexDirection: 'row',
    gap: spacing(2),
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  ultraButton: {
    overflow: 'hidden',
  },
  ultraGlowWrap: {
    borderRadius: radius.md,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 1,
    shadowRadius: 14,
    elevation: 6,
  },
  buttonText: {
    fontSize: typography.fontSize[14],
    fontWeight: typography.fontWeight.semibold,
  },
  disabled: {
    opacity: 0.5,
  },
  field: {
    gap: spacing(1.5),
  },
  fieldLabel: {
    ...textStyles.label,
  },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
  },
});
