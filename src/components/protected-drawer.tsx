import type { DrawerContentComponentProps } from "expo-router/drawer";
import { Drawer } from "expo-router/drawer";
import { router, useNavigation, usePathname } from "expo-router";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { textStyles, typography } from "@/theme/typography";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useResponsiveMetrics } from "@/theme/responsive";
import { isSystemAdminEmail } from "@/constants/admin-access";
import { NotificationCenter } from "@/components/notification-center";
import { BugReportFab } from "@/components/bug-report-fab";
import { useOnboarding } from "@/features/onboarding";
import type { OnboardingGuideKey } from "@/features/onboarding";

const menuIconMap: Record<string, keyof typeof Ionicons.glyphMap> = {
  dashboard: "home-outline",
  accounts: "wallet-outline",
  transactions: "receipt-outline",
  transfers: "swap-horizontal-outline",
  replenishments: "sync-outline",
  monthlyBudget: "calculator-outline",
  categoryBudgets: "pie-chart-outline",
  tags: "pricetags-outline",
  notes: "document-text-outline",
  savings: "file-tray-full-outline",
  categories: "pricetag-outline",
  members: "people-outline",
  diagnostics: "pulse-outline",
  feedback: "chatbubbles-outline",
  adminFeedback: "file-tray-full-outline",
  settings: "settings-outline",
};

function getGuideKeyForPathname(pathname: string): OnboardingGuideKey | null {
  if (
    pathname === "/" ||
    pathname.endsWith("/(protected)") ||
    pathname.endsWith("/index")
  )
    return "dashboard";

  const section = pathname.split("/").filter(Boolean).at(-1);
  if (section === "transfers") return "transactions";
  return [
    "accounts",
    "transactions",
    "budget",
    "savings",
    "categories",
    "members",
    "settings",
  ].includes(section ?? "")
    ? (section as OnboardingGuideKey)
    : null;
}

function SectionGuideButton({
  guideKey,
}: {
  guideKey: OnboardingGuideKey | null;
}) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const { isLoading, openGuide, shouldShowGuide } = useOnboarding();

  if (!guideKey || isLoading || !shouldShowGuide(guideKey)) return null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("onboarding.sectionGuide")}
      onPress={() => openGuide(guideKey)}
      style={({ pressed }) => [
        styles.guideButton,
        { backgroundColor: colors.primarySoft, borderColor: colors.primary },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name="help-circle-outline" size={18} color={colors.primary} />
      <Text style={[styles.guideLabel, { color: colors.primary }]}>
        {t("onboarding.sectionGuide")}
      </Text>
    </Pressable>
  );
}

// Renders a single Pressable menu toggle, replacing the drawer's built-in
// header toggle button. On web, @react-navigation/drawer's default
// DrawerToggleButton ends up nested inside another button-rendering
// wrapper in the header, which React DOM flags as invalid nesting
// (<button> cannot contain a nested <button>). Supplying our own headerLeft
// sidesteps that entirely — it's just one Pressable dispatching the same
// TOGGLE_DRAWER action the router's own drawer components use internally.
//
// Note: this dispatches a plain action object instead of importing
// DrawerActions from "@react-navigation/native" — since Expo SDK 56,
// expo-router ships its own internal fork of react-navigation and flags
// (and eventually breaks under) direct imports from the standalone
// @react-navigation/native package. useNavigation() itself comes from
// "expo-router" for the same reason.
function DrawerMenuButton() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const navigation = useNavigation();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("drawer.openMenu")}
      onPress={() => navigation.dispatch({ type: "TOGGLE_DRAWER" })}
      hitSlop={8}
      style={({ pressed }) => [styles.menuButton, pressed && styles.pressed]}
    >
      <Ionicons name="menu-outline" size={22} color={colors.text} />
    </Pressable>
  );
}

export function ProtectedDrawerLayout() {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const usePermanentDrawer = Platform.OS === "web" && responsive.isDesktop;

  return (
    <View style={styles.drawerRoot}>
    <Drawer
      screenOptions={
        {
          headerShown: !usePermanentDrawer,
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerTitleStyle: {
            color: colors.text,
            fontSize: typography.fontSize[16],
            fontWeight: typography.fontWeight.bold,
          },
          headerLeft: () => <DrawerMenuButton />,
          drawerStyle: [
            styles.drawer,
            {
              width: responsive.isPhone
                ? Math.min(responsive.width * 0.88, 320)
                : spacing(70),
              backgroundColor: colors.surface,
              borderRightColor: colors.border,
              borderRightWidth: StyleSheet.hairlineWidth,
            },
          ],
          drawerType: usePermanentDrawer ? "permanent" : "front",
          overlayColor: colors.overlay,
        } as any
      }
      drawerContent={DrawerContent}
    >
      <Drawer.Screen name="index" options={{ title: t("drawer.dashboard") }} />
      <Drawer.Screen
        name="accounts"
        options={{ title: t("drawer.accounts") }}
      />
      <Drawer.Screen
        name="transactions"
        options={{ title: t("drawer.transactions") }}
      />
      <Drawer.Screen
        name="transfers"
        options={{
          title: t("drawer.transfers"),
          drawerItemStyle: { display: "none" },
        }}
      />
      <Drawer.Screen
        name="replenishments"
        options={{ title: t("drawer.replenishments") }}
      />
      <Drawer.Screen
        name="budget"
        options={{ title: t("drawer.monthlyBudget") }}
      />
      <Drawer.Screen
        name="category-budgets"
        options={{ title: t("drawer.categoryBudgets") }}
      />
      <Drawer.Screen name="tags" options={{ title: t("drawer.tags") }} />
      <Drawer.Screen name="notes" options={{ title: t("drawer.notes") }} />
      <Drawer.Screen name="savings" options={{ title: t("drawer.savings") }} />
      <Drawer.Screen
        name="categories"
        options={{ title: t("drawer.categories") }}
      />
      <Drawer.Screen name="members" options={{ title: t("drawer.members") }} />
      {/* Feedback and Admin feedback stay reachable as routes (Settings
          links to both), but are hidden from the drawer's own nav list
          since Settings already surfaces them, same pattern as Transfers. */}
      <Drawer.Screen
        name="feedback"
        options={{
          title: t("drawer.feedback"),
          drawerItemStyle: { display: "none" },
        }}
      />
      <Drawer.Screen
        name="admin-feedback"
        options={{
          title: t("drawer.adminFeedback"),
          drawerItemStyle: { display: "none" },
        }}
      />
      {/* Reached from the Transactions screen's "Import statement" action. */}
      {/* Reached from Settings → Automatic tracking (Android, feature flag). */}
      <Drawer.Screen
        name="notification-inbox"
        options={{
          title: t("notificationInbox.title"),
          drawerItemStyle: { display: "none" },
        }}
      />
      <Drawer.Screen
        name="import-statement"
        options={{
          title: t("statementImport.title"),
          drawerItemStyle: { display: "none" },
        }}
      />
      <Drawer.Screen
        name="diagnostics"
        options={{ title: t("drawer.diagnostics") }}
      />
      <Drawer.Screen
        name="settings"
        options={{ title: t("drawer.settings") }}
      />
    </Drawer>
    <BugReportFab />
    </View>
  );
}

function DrawerContent(props: DrawerContentComponentProps) {
  const { t } = useTranslation("common");
  const pathname = usePathname();
  const { logout, profile, session } = useAuth();
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const closeDrawerAfterNavigate =
    Platform.OS !== "web" || !responsive.isDesktop;
  const canViewDiagnostics = isSystemAdminEmail(
    profile?.email,
    session?.user.email,
  );
  const guideKey = getGuideKeyForPathname(pathname);
  const navigateTo = (href: string) => {
    router.push(href as any);
    if (closeDrawerAfterNavigate) {
      props.navigation.closeDrawer();
    }
  };
  const displayName =
    profile?.full_name?.trim() || profile?.email || session?.user.email || "";
  const email = profile?.email ?? session?.user.email ?? "";
  const initials =
    displayName
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?";

  const menuGroups: {
    title: string;
    items: {
      key: keyof typeof menuIconMap;
      label: string;
      href: string;
    }[];
  }[] = [
    {
      title: t("drawer.overview"),
      items: [
        { key: "dashboard", label: t("drawer.dashboard"), href: "/(protected)" },
        { key: "accounts", label: t("drawer.accounts"), href: "/(protected)/accounts" },
        { key: "transactions", label: t("drawer.transactions"), href: "/(protected)/transactions" },
        { key: "notes", label: t("drawer.notes"), href: "/(protected)/notes" },
      ],
    },
    {
      title: t("drawer.moneyMovement"),
      items: [
        { key: "replenishments", label: t("drawer.replenishments"), href: "/(protected)/replenishments" },
        { key: "monthlyBudget", label: t("drawer.monthlyBudget"), href: "/(protected)/budget" },
        { key: "categoryBudgets", label: t("drawer.categoryBudgets"), href: "/(protected)/category-budgets" },
        { key: "tags", label: t("drawer.tags"), href: "/(protected)/tags" },
        { key: "savings", label: t("drawer.savings"), href: "/(protected)/savings" },
      ],
    },
    {
      title: t("drawer.administration"),
      items: [
        { key: "categories", label: t("drawer.categories"), href: "/(protected)/categories" },
        { key: "members", label: t("drawer.members"), href: "/(protected)/members" },
        ...(canViewDiagnostics
          ? [{ key: "diagnostics" as const, label: t("drawer.diagnostics"), href: "/(protected)/diagnostics" }]
          : []),
        { key: "settings", label: t("drawer.settings"), href: "/(protected)/settings" },
      ],
    },
  ];

  // One body for web and native (they used to be two copies, and native had
  // no grouping). Native gets extra top room since there's no web chrome.
  return (
    <ScrollView
      style={[styles.drawerContent, { backgroundColor: colors.surface }]}
      contentContainerStyle={[
        styles.drawerScrollContent,
        { paddingTop: Platform.OS === "web" ? spacing(5) : spacing(6) },
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.brand}>
        <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
          <Text style={[styles.brandMarkText, { color: colors.primaryForeground }]}>
            {t("drawer.brand").charAt(0)}
          </Text>
        </View>
        <Text style={[styles.brandTitle, { color: colors.text }]}>
          {t("drawer.brand")}
        </Text>
      </View>

      <NotificationCenter />

      <SectionGuideButton guideKey={guideKey} />

      <View style={styles.groupedMenu}>
        {menuGroups.map((group) => (
          <View key={group.title} style={styles.groupBlock}>
            <Text style={[styles.groupHeading, { color: colors.textSecondary }]}>
              {group.title}
            </Text>
            <View style={styles.navList}>
              {group.items.map((item) => {
                const active = pathname === item.href;
                const iconName = menuIconMap[item.key] ?? "ellipse-outline";

                return (
                  <Pressable
                    key={item.href}
                    accessibilityRole="link"
                    accessibilityState={{ selected: active }}
                    onPress={() => navigateTo(item.href)}
                    style={({ pressed, hovered }: any) => [
                      styles.navItem,
                      active
                        ? { backgroundColor: colors.primarySoft }
                        : (pressed || hovered) && { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Ionicons
                      name={iconName}
                      size={18}
                      color={active ? colors.primary : colors.textSecondary}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.navLabel,
                        active
                          ? { color: colors.primary, fontWeight: typography.fontWeight.semibold }
                          : { color: colors.text },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </View>

      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
          <Text style={[styles.avatarText, { color: colors.primary }]}>{initials}</Text>
        </View>
        <View style={styles.profileCopy}>
          <Text numberOfLines={1} style={[styles.profileName, { color: colors.text }]}>
            {displayName}
          </Text>
          {email && email !== displayName ? (
            <Text numberOfLines={1} style={[styles.profileEmail, { color: colors.textSecondary }]}>
              {email}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("logout")}
          onPress={() => void logout()}
          hitSlop={6}
          style={({ pressed, hovered }: any) => [
            styles.logoutButton,
            (pressed || hovered) && { backgroundColor: colors.destructiveSoft },
          ]}
        >
          <Ionicons name="log-out-outline" size={18} color={colors.destructive} />
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles: any = StyleSheet.create({
  drawerRoot: { flex: 1 },
  drawer: {},
  drawerScrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing(3),
    paddingBottom: spacing(4),
    gap: spacing(4),
  },
  drawerContent: {
    flex: 1,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(2.5),
    paddingHorizontal: spacing(2),
  },
  brandMark: {
    width: 28,
    height: 28,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkText: {
    fontSize: typography.fontSize[14],
    fontWeight: typography.fontWeight.bold as any,
  },
  brandTitle: {
    ...textStyles.subheading,
    fontSize: 17,
  },
  navList: {
    gap: spacing(0.5),
  },
  groupedMenu: {
    gap: spacing(5),
  },
  groupBlock: {
    gap: spacing(1.5),
  },
  groupHeading: {
    ...textStyles.overline,
    paddingHorizontal: spacing(2.5),
  },
  navItem: {
    minHeight: 40,
    paddingHorizontal: spacing(2.5),
    borderRadius: radius.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(3),
  },
  navLabel: {
    ...textStyles.body,
    flex: 1,
  },
  footer: {
    marginTop: "auto",
    paddingTop: spacing(3),
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(2.5),
    paddingHorizontal: spacing(1),
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    ...textStyles.caption,
    fontWeight: typography.fontWeight.semibold as any,
  },
  profileCopy: {
    flex: 1,
    minWidth: 0,
  },
  profileName: {
    ...textStyles.label,
    fontWeight: typography.fontWeight.semibold as any,
  },
  profileEmail: {
    ...textStyles.caption,
    fontWeight: typography.fontWeight.regular as any,
  },
  logoutButton: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  guideButton: {
    minHeight: 40,
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(2),
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing(2),
  },
  guideLabel: {
    ...textStyles.label,
    fontWeight: typography.fontWeight.semibold as any,
  },
  menuButton: {
    width: 40,
    height: 40,
    marginLeft: spacing(2),
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.85,
  },
});
