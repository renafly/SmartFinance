import { Ionicons } from "@expo/vector-icons";
import { type ReactNode } from "react";
import { Platform, Pressable, Switch, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { SelectionShell } from "@/components/selection-shell";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { useTheme } from "@/theme/ThemeProvider";

import { moveSection, type HomeConfig, type HomeSection } from "../home-config";
import type { DashboardAccount } from "../types";

const TARGET = 44;

const CARD_SETTINGS = ["showMainNumber", "showDailyAmount", "showTimeline"] as const;
const COUNT_SETTINGS = ["countBills", "countPlannedMoves", "countExpectedIncome"] as const;

/** The whole row is the control: a bare Switch is smaller than 44 px. The
 * Switch inside only draws the state, so a press cannot fire twice. */
function SwitchRow({
  label,
  text,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  text?: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      aria-checked={checked}
      disabled={disabled}
      onPress={onToggle}
      // react-native-web ignores Space on switches and lets it scroll the panel
      {...(Platform.OS === "web"
        ? {
            onKeyDown: (event: { key: string; repeat: boolean; preventDefault(): void }) => {
              if (event.key !== " ") return;
              event.preventDefault();
              if (!event.repeat && !disabled) onToggle();
            },
          }
        : null)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: spacing(2),
        minWidth: TARGET,
        minHeight: TARGET,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      {text ? <Text style={{ flex: 1, color: colors.text }}>{text}</Text> : null}
      <View style={{ pointerEvents: "none" }} aria-hidden importantForAccessibility="no-hide-descendants">
        <Switch
          value={checked}
          disabled={disabled}
          // on web the drawn checkbox would otherwise be a second tab stop
          ref={(input: any) => {
            if (Platform.OS === "web") input?.setAttribute("tabindex", "-1");
          }}
        />
      </View>
    </Pressable>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: spacing(1) }}>
      <Text
        accessibilityRole="header"
        style={{
          color: colors.textSecondary,
          fontSize: typography.fontSize[13],
          fontWeight: typography.fontWeight.semibold,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Choices for Home. Every action saves at once through `onChange`. */
export function CustomizeHomePanel({
  visible,
  onClose,
  config,
  canEdit,
  available,
  accounts,
  onChange,
}: {
  visible: boolean;
  onClose(): void;
  config: HomeConfig;
  canEdit: boolean;
  available: readonly HomeSection[];
  accounts: DashboardAccount[];
  onChange(next: HomeConfig): void;
}) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const sections = config.sectionOrder.filter((section) => available.includes(section));

  const toggled = <T,>(list: T[], item: T) =>
    list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

  const settingRow = (key: (typeof CARD_SETTINGS)[number] | (typeof COUNT_SETTINGS)[number]) => {
    const label = t(`dashboard.home.customize.${key}`);
    return (
      <SwitchRow
        key={key}
        label={label}
        text={label}
        checked={config[key]}
        disabled={!canEdit}
        onToggle={() => onChange({ ...config, [key]: !config[key] })}
      />
    );
  };

  const moveButton = (section: HomeSection, name: string, by: -1 | 1) => {
    const disabled = !canEdit || section === sections[by < 0 ? 0 : sections.length - 1];
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(`dashboard.home.customize.${by < 0 ? "moveUp" : "moveDown"}`, { name })}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() =>
          onChange({ ...config, sectionOrder: moveSection(config.sectionOrder, section, by, available) })
        }
        style={{
          width: TARGET,
          height: TARGET,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.35 : 1,
        }}
      >
        <Ionicons name={by < 0 ? "chevron-up" : "chevron-down"} size={18} color={colors.text} />
      </Pressable>
    );
  };

  return (
    <SelectionShell
      visible={visible}
      title={t("dashboard.home.customize.title")}
      closeLabel={t("insights.wageFlow.close")}
      onClose={onClose}
    >
      <View style={{ gap: spacing(4) }}>
        {canEdit ? null : (
          <Text accessibilityRole="alert" style={{ color: colors.destructive }}>
            {t("dashboard.home.settingsUnavailable")}
          </Text>
        )}
        <Group title={t("dashboard.home.customize.sections")}>
          {sections.map((section) => {
            const name = t(`dashboard.home.customize.section.${section}`);
            return (
              <View key={section} style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}>
                <Text style={{ flex: 1, color: colors.text }}>{name}</Text>
                {moveButton(section, name, -1)}
                {moveButton(section, name, 1)}
                <SwitchRow
                  label={t("dashboard.home.customize.show", { name })}
                  checked={!config.hiddenSections.includes(section)}
                  disabled={!canEdit}
                  onToggle={() =>
                    onChange({ ...config, hiddenSections: toggled(config.hiddenSections, section) })
                  }
                />
              </View>
            );
          })}
        </Group>
        <Group title={t("dashboard.home.customize.card")}>{CARD_SETTINGS.map(settingRow)}</Group>
        <Group title={t("dashboard.home.customize.counting")}>{COUNT_SETTINGS.map(settingRow)}</Group>
        <Group title={t("dashboard.home.customize.accounts")}>
          {accounts.map((account) => (
            <SwitchRow
              key={account.id}
              label={account.name}
              text={account.name}
              checked={!config.excludedAccountIds.includes(account.id)}
              disabled={!canEdit}
              onToggle={() =>
                onChange({ ...config, excludedAccountIds: toggled(config.excludedAccountIds, account.id) })
              }
            />
          ))}
        </Group>
      </View>
    </SelectionShell>
  );
}
